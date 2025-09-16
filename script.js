/* Retro OS Portfolio — core implementation
   - boot & shutdown
   - desktop icons drag/drop & right click
   - windows (create / drag / resize / controls)
   - taskbar & start menu
   - notepad persistence (localStorage)
   - photos & videos viewer
   - recycle bin with restore & delete
   - control panel (themes & wallpaper)
   - wallpaper picker & drag-to-trash
   - music player controls
*/

const BOOT_MS = 17000;           // boot duration (17s)
let zIndex = 300;
const TASKBAR = document.getElementById('taskbar');
const DESKTOP = document.getElementById('desktop');
const BOOT = document.getElementById('boot-screen');
const START_BTN = document.getElementById('start-btn');
const START_MENU = document.getElementById('start-menu');
const DESKTOP_CTX = document.getElementById('desktop-context');
const TASK_LIST = document.getElementById('task-list');
const CLOCK = document.getElementById('clock');

// Helpers placed early to avoid hoisting issues
function escapeHtml(str){
  return String(str).replace(/[&<>"']/g, function(s){
    return ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;','\'':'&#39;'})[s];
  });
}

const ICONS_ORDER_KEY = 'desktop-icons-order';
const NOTEPAD_KEY = 'notepad-content';
const RECYCLE_KEY = 'recycle-items';
const THEME_KEY = 'retro-theme';
const WALLPAPER_KEY = 'retro-wallpaper';
const SOUND_TOGGLE_KEY = 'retro-sound';
const SOUNDS = {
  startup: 'assets/sounds/startup.mp3',
  shutdown: 'assets/sounds/shutdown.mp3',
  click: 'assets/sounds/click.mp3',
  error: 'assets/sounds/error.mp3',
  recycle: 'assets/sounds/recycle.mp3',
  minimize: 'assets/sounds/click.mp3',
  maximize: 'assets/sounds/click.mp3'
};
function playSound(name){
  try{
    if(localStorage.getItem(SOUND_TOGGLE_KEY) === null){
      localStorage.setItem(SOUND_TOGGLE_KEY,'1');
    }
    if(localStorage.getItem(SOUND_TOGGLE_KEY) !== '1') return;
    const src = SOUNDS[name];
    if(!src) return;
    const a = new Audio(src);
    a.volume = 0.8;
    a.play().catch(()=>{});
  }catch(e){}
}

const DEFAULT_WALLPAPERS = [
  'assets/wallpapers/default.png',
  'assets/wallpapers/wallpaper1.jpg',
  'assets/wallpapers/wallpaper2.jpg',
  'assets/wallpapers/wallpaper3.jpg'
];

/* music playlist (use sample mp3s or put your own) */
const PLAYLIST = [
  {title:'Retro Loop', src:'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-1.mp3'},
  {title:'Ambient Vintage', src:'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-2.mp3'}
];
let currentTrack = 0;
let audio = new Audio(PLAYLIST[0].src);
let isPlaying = false;

const CLICK_DELAY_MS = 0;

/* boot */
document.addEventListener('DOMContentLoaded', () => {
  initBoot();
  attachDesktopIconEvents();
  // Define attachGlobalEvents if missing
  if(typeof attachGlobalEvents !== 'function'){
    window.attachGlobalEvents = function(){
      document.addEventListener('click', (e)=>{
        if(!e.target.closest || !e.target.closest('.context-menu')) hideContextMenus();
        if(!BOOT || BOOT.style.display==='none') playSound('click');
      });
      window.addEventListener('resize', ()=> hideContextMenus());
      document.addEventListener('keydown', (e)=>{ if(e.key==='Escape') hideContextMenus(); });
    };
  }
  attachGlobalEvents();
  initClock();
  loadThemeAndWallpaper();
  loadRecycleToMemory(); // ensure recycle exists
  restoreIconPositions();
  initPlayer();
  // attempt restore of windows after refresh (best-effort)
  setTimeout(restoreWindowPositions, 100);
});
// Ensure desktop shows after full boot duration and play startup sound
window.addEventListener('load', ()=> { try{ setTimeout(()=>playSound('startup'), 0); }catch{} });
setTimeout(()=>{ try{ forceShowDesktop(); }catch{} }, BOOT_MS + 500);

function forceShowDesktop(){
  if(BOOT){ BOOT.style.display='none'; }
  if(DESKTOP) DESKTOP.hidden=false;
  if(TASKBAR) TASKBAR.hidden=false;
}

/* Boot sequence */
function initBoot(){
  // ensure startup sound plays at boot start
  playSound('startup');
  setTimeout(()=> {
    BOOT.style.transition = 'opacity .5s';
    BOOT.style.opacity = 0;
    setTimeout(()=> BOOT.remove(), 600);
    DESKTOP.hidden = false;
    TASKBAR.hidden = false;
  }, BOOT_MS);
}

/* Shutdown */
function shutdown(){
  // hide desktop and show shutdown screen
  const overlay = document.createElement('div');
  overlay.style.position='fixed';overlay.style.inset=0;overlay.style.background='#000';overlay.style.color='#fff';overlay.style.display='flex';overlay.style.alignItems='center';overlay.style.justifyContent='center';overlay.style.zIndex=99999;
  overlay.innerHTML = '<div><h2>Shutting down Retro OS...</h2></div>';
  document.body.appendChild(overlay);
  playSound('shutdown');
  setTimeout(()=> location.reload(), 1200);
}

/* -------------------------
   Desktop icons drag/drop
   ------------------------- */
function attachDesktopIconEvents(){
  const isTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
  // enable drag of each icon
  DESKTOP.querySelectorAll('.icon').forEach(icon=>{
    // Desktop drag only on non-touch devices
    if(!isTouch){
      icon.addEventListener('dragstart', iconDragStart);
      icon.addEventListener('dragend', iconDragEnd);
      icon.addEventListener('mousedown', startManualIconMove);
    }
    // open handlers
    icon.addEventListener('dblclick', iconDblClick, {passive:true});
    icon.addEventListener('click', iconSingleClick, {passive:true});
    // touch tap to open
    if(isTouch){
      let tx=0, ty=0;
      icon.addEventListener('touchstart', (e)=>{ const t=e.changedTouches[0]; tx=t.clientX; ty=t.clientY; }, {passive:true});
      icon.addEventListener('touchend', (e)=>{
        const t=e.changedTouches[0];
        const moved = Math.hypot(t.clientX-tx, t.clientY-ty) > 10;
        if(!moved){ const action = icon.getAttribute('data-action'); dispatchIconAction(action); }
      }, {passive:true});
    }
    // right click per icon
    icon.addEventListener('contextmenu', e => {
      e.preventDefault();
      showIconContextMenu(e.currentTarget, e.pageX, e.pageY);
    });
    // focusable for keyboard
    icon.setAttribute('tabindex','0');
    icon.addEventListener('keydown', (e)=>{
      if(e.key==='Enter'){ const action = icon.getAttribute('data-action'); dispatchIconAction(action); }
      if(e.key==='F2'){ beginInlineRename(icon); }
      if(e.key==='Delete'){ moveIconToRecycle(icon.getAttribute('data-id')); }
    });
  });

  // desktop dragover to allow drop to recycle bin
  document.addEventListener('dragover', e=> e.preventDefault());
  document.addEventListener('drop', e=>{
    e.preventDefault();
    // if dropped on recycle bin icon -> delete
    const target = document.elementFromPoint(e.clientX, e.clientY);
    if(target){
      const recycleIcon = document.querySelector('.icon[data-id="recycle"]');
      if(recycleIcon && recycleIcon.contains(target)){
        // find dragged element id
        const draggedId = e.dataTransfer.getData('text/plain');
        if(draggedId){
          moveIconToRecycle(draggedId);
        }
      }
    }
  });

  // desktop right-click context
  DESKTOP.addEventListener('contextmenu', e => {
    e.preventDefault();
    showContextMenu(e.pageX, e.pageY);
  });
  // robust single-click open via delegation (works across devices)
  DESKTOP.addEventListener('click', (e)=>{
    const icon = e.target && e.target.closest && e.target.closest('.icon');
    if(!icon) return;
    if(manualMove && manualMove.started) return; // ignore if dragging
    const action = icon.getAttribute('data-action');
    if(action) dispatchIconAction(action);
  }, {passive:true});
}

/* drag handlers */
let draggedEl = null;
function iconDragStart(e){
  const id = e.currentTarget.getAttribute('data-id');
  draggedEl = e.currentTarget;
  e.dataTransfer.setData('text/plain', id);
  e.dataTransfer.effectAllowed = 'move';
}
function iconDragEnd(e){
  draggedEl = null;
}

/* manual reposition (click & move) */
let manualMove = {el:null, startX:0, startY:0, offsetX:0, offsetY:0, started:false};
function startManualIconMove(e){
  const el = e.currentTarget;
  // only left mouse, not if double-click
  if(e.button !== 0) return;
  manualMove.el = el;
  manualMove.startX = e.clientX;
  manualMove.startY = e.clientY;
  const rect = el.getBoundingClientRect();
  manualMove.offsetX = e.clientX - rect.left;
  manualMove.offsetY = e.clientY - rect.top;
  manualMove.started = false; // will switch to true once user moves past threshold
  document.addEventListener('mousemove', manualMoveHandler);
  document.addEventListener('mouseup', manualMoveEnd);
}
function manualMoveHandler(e){
  if(!manualMove.el) return;
  const dx = Math.abs(e.clientX - manualMove.startX);
  const dy = Math.abs(e.clientY - manualMove.startY);
  // only start moving after a small threshold to avoid interfering with click
  if(!manualMove.started && (dx > 4 || dy > 4)){
    const rect = manualMove.el.getBoundingClientRect();
    manualMove.el.style.position = 'absolute';
    manualMove.el.style.left = rect.left + 'px';
    manualMove.el.style.top = rect.top + 'px';
    manualMove.el.style.zIndex = ++zIndex;
    manualMove.started = true;
  }
  if(manualMove.started){
    manualMove.el.style.left = (e.clientX - manualMove.offsetX) + 'px';
    manualMove.el.style.top  = (e.clientY - manualMove.offsetY) + 'px';
  }
}
function manualMoveEnd(){
  if(!manualMove.el) return;
  // snap back to grid: append to desktop to reflow or save absolute pos
  // we'll save positions in localStorage (simple)
  if(manualMove.started){
    saveIconPositions();
  }
  manualMove.el = null;
  document.removeEventListener('mousemove', manualMoveHandler);
  document.removeEventListener('mouseup', manualMoveEnd);
}

/* save/restore icon positions */
function saveIconPositions(){
  const arr = [];
  DESKTOP.querySelectorAll('.icon').forEach(icon=>{
    const id = icon.getAttribute('data-id');
    const left = icon.style.left || '';
    const top = icon.style.top || '';
    arr.push({id,left,top});
  });
  localStorage.setItem(ICONS_ORDER_KEY, JSON.stringify(arr));
}
function restoreIconPositions(){
  const json = localStorage.getItem(ICONS_ORDER_KEY);
  if(!json) return;
  try{
    const arr = JSON.parse(json);
    arr.forEach(item=>{
      const el = DESKTOP.querySelector(`.icon[data-id="${item.id}"]`);
      if(el){
        if(item.left) el.style.left = item.left;
        if(item.top) el.style.top = item.top;
        if(item.left) el.style.position = 'absolute';
      }
    });
  }catch(e){ console.warn('icon restore failed', e); }
}

/* -------------------------
   Right-click context menus
   ------------------------- */
function showContextMenu(x,y){
  DESKTOP_CTX.style.left = x + 'px';
  DESKTOP_CTX.style.top = y + 'px';
  DESKTOP_CTX.hidden = false;
}
function hideContextMenus(){ DESKTOP_CTX.hidden = true; hideIconMenu(); START_MENU.hidden = true; }

/* icon-specific menu (rename/props/delete) */
let iconMenuEl = null;
function showIconContextMenu(iconEl,x,y){
  hideIconMenu();
  iconMenuEl = document.createElement('ul');
  iconMenuEl.className = 'context-menu';
  iconMenuEl.style.left = x + 'px';
  iconMenuEl.style.top = y + 'px';
  iconMenuEl.innerHTML = `<li onclick="openIcon('${iconEl.getAttribute('data-id')}')">Open</li>
                          <li onclick="beginInlineRenameEl('${iconEl.getAttribute('data-id')}')">Rename</li>
                          <li onclick="moveIconToRecycle('${iconEl.getAttribute('data-id')}')">Delete</li>
                          <li onclick="showProperties('${iconEl.getAttribute('data-id')}')">Properties</li>`;
  document.body.appendChild(iconMenuEl);
}
function hideIconMenu(){ if(iconMenuEl){ iconMenuEl.remove(); iconMenuEl = null; } }

function openIcon(id){
  hideIconMenu();
  const action = document.querySelector(`.icon[data-id="${id}"]`).getAttribute('data-action');
  dispatchIconAction(action);
}
function renameIcon(id){
  hideIconMenu();
  const el = document.querySelector(`.icon[data-id="${id}"]`);
  beginInlineRename(el);
}
function showProperties(id){
  hideIconMenu();
  alert('Properties for ' + id + ' (fake).');
}

/* Inline rename */
function beginInlineRenameEl(id){ const el = document.querySelector(`.icon[data-id="${id}"]`); if(el) beginInlineRename(el); }
function beginInlineRename(icon){
  const span = icon.querySelector('span');
  const cur = span.textContent;
  const input = document.createElement('input');
  input.type='text'; input.value = cur; input.style.width='72px'; input.style.fontSize='12px';
  span.replaceWith(input); input.focus(); input.select();
  const commit = ()=>{ const nv = input.value.trim() || cur; const s = document.createElement('span'); s.textContent = nv; input.replaceWith(s); };
  input.addEventListener('keydown', (e)=>{ if(e.key==='Enter') commit(); if(e.key==='Escape'){ input.value=cur; commit(); }});
  input.addEventListener('blur', commit);
}

/* Desktop selection rectangle */
let selStart=null, selRectEl=null;
function desktopSelectStart(e){
  if(e.target.closest('.icon')) return; // let icon drag handle its own
  selStart = {x:e.pageX, y:e.pageY};
  selRectEl = document.createElement('div'); selRectEl.className='select-rect';
  selRectEl.style.left = selStart.x+'px'; selRectEl.style.top = selStart.y+'px';
  document.body.appendChild(selRectEl);
  document.addEventListener('mousemove', desktopSelectMove);
  document.addEventListener('mouseup', desktopSelectEnd);
  // clear current selection
  DESKTOP.querySelectorAll('.icon.selected').forEach(i=> i.classList.remove('selected'));
}
function desktopSelectMove(e){
  const x = Math.min(e.pageX, selStart.x); const y = Math.min(e.pageY, selStart.y);
  const w = Math.abs(e.pageX - selStart.x); const h = Math.abs(e.pageY - selStart.y);
  selRectEl.style.left = x+'px'; selRectEl.style.top = y+'px'; selRectEl.style.width = w+'px'; selRectEl.style.height = h+'px';
  const r = selRectEl.getBoundingClientRect();
  DESKTOP.querySelectorAll('.icon').forEach(icon=>{
    const b = icon.getBoundingClientRect();
    const overlap = !(r.right < b.left || r.left > b.right || r.bottom < b.top || r.top > b.bottom);
    icon.classList.toggle('selected', overlap);
  });
}
function desktopSelectEnd(){
  document.removeEventListener('mousemove', desktopSelectMove);
  document.removeEventListener('mouseup', desktopSelectEnd);
  if(selRectEl){ selRectEl.remove(); selRectEl=null; }
  selStart=null;
}

/* -------------------------
   Icon actions
   ------------------------- */
function iconDblClick(e){
  const action = e.currentTarget.getAttribute('data-action');
  dispatchIconAction(action);
}
function iconSingleClick(e){
  // prevent treating mousedown drag threshold as a click-open
  if(manualMove && manualMove.started) return;
  const action = e.currentTarget.getAttribute('data-action');
  dispatchIconAction(action);
}
function dispatchIconAction(action){
  switch(action){
    case 'openMyComputer': openMyComputer(); break;
    case 'openMyApps': openMyApps(); break;
    case 'openPhotos': openPhotos(); break;
    case 'openVideos': openVideos(); break;
    case 'openRecycleBin': openRecycleBin(); break;
    case 'openNotepad': openNotepad(); break;
    case 'openReadme': openReadme(); break;
    case 'openPaintApp': openPaintApp(); break;
    case 'openCalculator': openCalculator(); break;
    case 'openMinesweeper': openMinesweeper(); break;
    default: console.log('unknown action', action);
  }
}

/* move icon to recycle (soft delete) */
function moveIconToRecycle(id){
  const el = DESKTOP.querySelector(`.icon[data-id="${id}"]`);
  if(!el) return;
  // add to recycle list
  const items = JSON.parse(localStorage.getItem(RECYCLE_KEY) || '[]');
  const label = el.querySelector('span')?.textContent || id;
  items.push({id,label,removedAt:Date.now()});
  localStorage.setItem(RECYCLE_KEY, JSON.stringify(items));
  // hide icon
  el.style.display = 'none';
  alert(`${label} moved to Recycle Bin.`);
  playSound('recycle');
}

/* load recycle structure */
function loadRecycleToMemory(){
  if(!localStorage.getItem(RECYCLE_KEY)) localStorage.setItem(RECYCLE_KEY, JSON.stringify([]));
}

/* restore icon from recycle */
function restoreFromRecycle(id){
  const items = JSON.parse(localStorage.getItem(RECYCLE_KEY)||'[]');
  const idx = items.findIndex(it => it.id === id);
  if(idx === -1) return;
  items.splice(idx,1);
  localStorage.setItem(RECYCLE_KEY, JSON.stringify(items));
  // show icon again
  const el = DESKTOP.querySelector(`.icon[data-id="${id}"]`);
  if(el) el.style.display = '';
}

/* permanently delete from recycle */
function deleteFromRecycle(id){
  let items = JSON.parse(localStorage.getItem(RECYCLE_KEY)||'[]');
  items = items.filter(it=> it.id !== id);
  localStorage.setItem(RECYCLE_KEY, JSON.stringify(items));
  alert('Item permanently deleted.');
}

/* -------------------------
   Taskbar & Start menu
   ------------------------- */
START_BTN.addEventListener('click', (e)=>{
  e.stopPropagation();
  START_MENU.hidden = !START_MENU.hidden;
});
document.addEventListener('click', (e)=>{
  const inside = e.target.closest && (e.target.closest('#start-menu') || e.target.closest('#start-btn'));
  if(!inside) START_MENU.hidden = true;
});
document.addEventListener('keydown', (e)=>{ if(e.key==='Escape') START_MENU.hidden = true; });
// Start menu keyboard navigation
document.addEventListener('keydown', (e)=>{
  if(START_MENU.hidden) return;
  const items = Array.from(START_MENU.querySelectorAll('li'));
  const current = document.activeElement.closest && document.activeElement.closest('#start-menu li');
  let idx = Math.max(0, items.indexOf(current));
  if(e.key==='ArrowDown'){ idx = (idx+1)%items.length; items[idx].focus?.(); e.preventDefault(); }
  if(e.key==='ArrowUp'){ idx = (idx-1+items.length)%items.length; items[idx].focus?.(); e.preventDefault(); }
  if(e.key==='Enter'){ current?.click(); }
});

/* Create window helper */
function createWindow(title, html, opts={}) {
  const win = document.createElement('div');
  win.className = 'window';
  win.style.width = (opts.width || 460) + 'px';
  win.style.height = (opts.height || 300) + 'px';
  win.style.left = (opts.left || (80 + Math.random()*140)) + 'px';
  win.style.top = (opts.top || (60 + Math.random()*80)) + 'px';
  win.style.zIndex = ++zIndex;

  win.innerHTML = `
    <div class="titlebar">
      <div class="title">${escapeHtml(title)}</div>
      <div class="controls">
        <button class="minimize" title="Minimize">_</button>
        <button class="maximize" title="Maximize">◻</button>
        <button class="close" title="Close">X</button>
      </div>
    </div>
    <div class="content">${html}</div>
    <div class="resizer"></div>
  `;

  document.body.appendChild(win);
  makeDraggable(win);
  makeResizable(win);
  wireWindowControls(win, title);
  addToTaskbar(win, title);
  if(window.innerWidth <= 720) win.classList.add('mobile-fullscreen');
  // backreference for restore
  if(win._meta && win._meta.taskBtn) win._meta.taskBtn._win = win;
  return win;
}

/* Taskbar integration */
function addToTaskbar(win, title){
  const btn = document.createElement('div');
  btn.className = 'task-item';
  btn.textContent = title;
  btn.onclick = () => {
    if(win.style.display === 'none') {
      win.style.display = 'flex';
      win.style.zIndex = ++zIndex;
      btn.classList.add('active');
    } else if(document.activeElement === btn || win.style.zIndex < zIndex){
      // toggle minimize/restore
      if(getComputedStyle(win).display !== 'none'){
        win.style.display = 'none';
        btn.classList.remove('active');
    } else {
        win.style.display = 'flex';
      win.style.zIndex = ++zIndex;
        btn.classList.add('active');
      }
    }
  };
  TASK_LIST.appendChild(btn);
  // store reference
  if(!win._meta) win._meta = {};
  win._meta.taskBtn = btn;
  // allow drag-to-pin future (no-op placeholder)
  btn.draggable = true;
  btn.addEventListener('dragstart', e=>{ e.dataTransfer.setData('text/plain', 'task:'+title); });
}

/* Window controls wiring */
function wireWindowControls(win, title){
  const closeBtn = win.querySelector('.close');
  const minBtn = win.querySelector('.minimize');
  const maxBtn = win.querySelector('.maximize');

  let isMax = false;
  let prev = {};

  closeBtn.onclick = () => {
    if(win._meta && win._meta.taskBtn) win._meta.taskBtn.remove();
    win.remove();
    saveWindowPositions();
  };
  minBtn.onclick = () => {
    setTimeout(()=>{ win.style.display = 'none'; }, CLICK_DELAY_MS);
    playSound('minimize');
    if(win._meta && win._meta.taskBtn) win._meta.taskBtn.classList.remove('active');
  };
  maxBtn.onclick = () => {
    if(!isMax){
      playSound('maximize');
      prev = {left:win.style.left, top:win.style.top, width:win.style.width, height:win.style.height};
      win.style.left = '8px';
      win.style.top = '8px';
      win.style.width = (window.innerWidth - 16) + 'px';
      win.style.height = (window.innerHeight - 80) + 'px';
      isMax = true;
    } else {
      win.style.left = prev.left || win.style.left;
      win.style.top  = prev.top  || win.style.top;
      win.style.width = prev.width || win.style.width;
      win.style.height = prev.height || win.style.height;
      isMax = false;
    }
  };
  win.addEventListener('mousedown', ()=> win.style.zIndex = ++zIndex);
  win.addEventListener('mouseup', saveWindowPositionsThrottled);
}

/* Draggable windows */
function makeDraggable(win){
  const title = win.querySelector('.titlebar');
  let dragging = false, startX=0, startY=0, startL=0, startT=0;
  title.addEventListener('mousedown', (e)=>{
    if(e.target.tagName === 'BUTTON') return;
    dragging = true;
    playSound('click');
    startX = e.clientX; startY = e.clientY;
    startL = parseInt(win.style.left) || win.getBoundingClientRect().left;
    startT = parseInt(win.style.top)  || win.getBoundingClientRect().top;
    document.addEventListener('mousemove', drag);
    document.addEventListener('mouseup', drop);
  });
  function drag(e){
    if(!dragging) return;
    win.style.left = (startL + (e.clientX - startX)) + 'px';
    win.style.top  = (startT + (e.clientY - startY)) + 'px';
  }
  function drop(){
    dragging = false;
    document.removeEventListener('mousemove', drag);
    document.removeEventListener('mouseup', drop);
    saveWindowPositionsThrottled();
  }
}

/* Resizable windows by bottom-right handle */
function makeResizable(win){
  const handle = win.querySelector('.resizer');
  let resizing=false, sx=0, sy=0, sw=0, sh=0;
  handle.addEventListener('mousedown', (e)=>{
    resizing = true;
    sx = e.clientX; sy = e.clientY;
    const rect = win.getBoundingClientRect();
    sw = rect.width; sh = rect.height;
    document.addEventListener('mousemove', resize);
    document.addEventListener('mouseup', stop);
  });
  function resize(e){
    if(!resizing) return;
    const nx = Math.max(260, sw + (e.clientX - sx));
    const ny = Math.max(140, sh + (e.clientY - sy));
    win.style.width = nx + 'px';
    win.style.height = ny + 'px';
  }
  function stop(){
    resizing = false;
    document.removeEventListener('mousemove', resize);
    document.removeEventListener('mouseup', stop);
    saveWindowPositionsThrottled();
  }
}

/* Persist window positions */
const WINDOW_POS_KEY = 'retro-window-positions';
function saveWindowPositions(){
  const data = Array.from(document.querySelectorAll('.window')).map((w,i)=>({
    title: w.querySelector('.title')?.textContent || `win-${i}`,
    left: w.style.left, top: w.style.top, width: w.style.width, height: w.style.height, display: w.style.display
  }));
  localStorage.setItem(WINDOW_POS_KEY, JSON.stringify(data));
}
const saveWindowPositionsThrottled = throttle(saveWindowPositions, 400);
function restoreWindowPositions(){
  try{
    const json = localStorage.getItem(WINDOW_POS_KEY);
    if(!json) return;
    const arr = JSON.parse(json);
    arr.forEach(item=>{
      // best-effort: match by title button
      const btn = Array.from(document.querySelectorAll('.task-item')).find(b=>b.textContent===item.title);
      const win = btn ? btn._win : null;
      if(win){
        if(item.left) win.style.left = item.left;
        if(item.top) win.style.top = item.top;
        if(item.width) win.style.width = item.width;
        if(item.height) win.style.height = item.height;
        if(item.display) win.style.display = item.display;
      }
    });
  }catch(e){}
}

function throttle(fn, wait){
  let t=0, lastArgs=null;
  return function(...args){
    lastArgs=args;
    const now=Date.now();
    if(now-t>wait){ t=now; fn.apply(this,lastArgs); }
  }
}

/* -------------------------
   Apps implementations
   ------------------------- */

/* My Computer -> C:\Abiram and E:\Media */
function openMyComputer(){
  const html = `
    <div>
      <div style="padding:8px;border:1px solid #ddd;margin-bottom:8px;cursor:pointer" onclick="openAboutWindow()">
        <strong>C:\\Abiram</strong><div style="font-size:12px;color:#555">About Me & Resume</div>
      </div>
      <div style="padding:8px;border:1px solid #ddd;margin-bottom:8px;cursor:pointer" onclick="openProjectsFolder()">
        <strong>D:\\Projects</strong><div style="font-size:12px;color:#555">All personal/technical projects</div>
      </div>
      <div style="padding:8px;border:1px solid #ddd;margin-bottom:8px;cursor:pointer" onclick="openMediaFolder()">
        <strong>E:\\Media</strong><div style="font-size:12px;color:#555">Photos / Videos / Audio</div>
      </div>
      <div style="padding:8px;border:1px solid #ddd;cursor:pointer" onclick="openDownloadsFolder()">
        <strong>F:\\Downloads</strong><div style="font-size:12px;color:#555">Fun or public resources</div>
      </div>
    </div>
  `;
  createWindow('My Computer', html, {width:520,height:320});
}

function openProjectsFolder(){
  // Reuse My Apps window as a projects directory
  openMyApps();
}

/* About -> opens content window with resume download link */
function openAboutWindow(){
  const aboutHtml = `
    <div style="font-family:Tahoma,'Segoe UI',sans-serif">
      <h2>About Abiram</h2>
      <p>Engineering student, builder, creator. This is a retro OS-styled portfolio.</p>
      <h3>Resume</h3>
      <p><a href="#" onclick="downloadResume()">Download Resume (PDF)</a></p>
      <h3>Contact</h3>
      <ul>
        <li>Email: <a href="mailto:abirambijoy@gmail.com">abirambijoy@gmail.com</a></li>
        <li>WhatsApp: <a href="https://wa.me/919061892761" target="_blank">+91 9061892761</a></li>
        <li>GitHub: <a href="https://github.com/JustRamm" target="_blank">JustRamm</a></li>
        <li>LinkedIn: <a href="https://www.linkedin.com/in/abiram-t-bijoy?utm_source=share&utm_campaign=share_via&utm_content=profile&utm_medium=android_app" target="_blank">Abiram T. Bijoy</a></li>
      </ul>
    </div>
  `;
  createWindow('C:\\Abiram - About Me', aboutHtml, {width:520,height:360});
}
function downloadResume(){
  alert('Replace this handler to link to your actual resume PDF (upload to assets/ and point URL).');
}

/* E:\Media -> open Photos folder */
function openMediaFolder(){
  const html = `
    <div>
      <div style="padding:8px;border:1px solid #ddd;margin-bottom:8px;cursor:pointer" onclick="openPhotos()">
        <strong>Photos</strong><div style="font-size:12px;color:#555">View photo gallery</div>
      </div>
      <div style="padding:8px;border:1px solid #ddd;margin-bottom:8px;cursor:pointer" onclick="openVideos()">
        <strong>Videos</strong><div style="font-size:12px;color:#555">Watch videos</div>
      </div>
      <div style="padding:8px;border:1px solid #ddd;cursor:pointer" onclick="openAudioFolder()">
        <strong>Audio</strong><div style="font-size:12px;color:#555">Music and sounds</div>
      </div>
    </div>
  `;
  createWindow('E:\\Media', html, {width:420,height:260});
}

function openDownloadsFolder(){
  const html = `
    <h3>F:\\Downloads</h3>
    <ul>
      <li><a href="#" onclick="alert('Add your public resources here.')">Sample resource</a></li>
    </ul>
  `;
  createWindow('F:\\Downloads', html, {width:420,height:260});
}

function openAudioFolder(){
  const html = `
    <h3>Audio</h3>
    <p>Coming soon. Add tracks in assets/media/audio and we can wire a player.</p>
  `;
  createWindow('Audio', html, {width:420,height:240});
}

/* My Apps */
function openMyApps(){
  const html = `
    <h4>Projects</h4>
    <div style="display:flex;gap:12px;flex-wrap:wrap">
      <div style="width:160px;border:1px solid #ccc;padding:8px;cursor:pointer" onclick="createWindow('Retro OS Portfolio','<div><b>Retro OS Portfolio</b><p>This desktop-style portfolio. Explore icons, apps, and themes.</p><p><button onclick=\\\"openMyComputer()\\\">Open My Computer</button></p></div>',{width:520,height:260})">
        <img src="assets/icons/mycomputer.png" style="width:48px"><div>Retro OS Portfolio</div>
      </div>
      <div style="width:160px;border:1px solid #ccc;padding:8px;cursor:pointer" onclick="createWindow('Minesweeper','<div><b>Minesweeper</b><p>Classic logic game.</p><p><button onclick=\\\"openMinesweeper()\\\">Play</button></p></div>',{width:420,height:220})">
        <img src="assets/icons/minesweeper.png" style="width:48px"><div>Minesweeper</div>
      </div>
      <div style="width:160px;border:1px solid #ccc;padding:8px;cursor:pointer" onclick="createWindow('Paint','<div><b>Paint</b><p>Brush, eraser, palette, undo, and save.</p><p><button onclick=\\\"openPaintApp()\\\">Open Paint</button></p></div>',{width:420,height:240})">
        <img src="assets/icons/paint.png" style="width:48px"><div>Paint</div>
      </div>
      <div style="width:160px;border:1px solid #ccc;padding:8px;cursor:pointer" onclick="createWindow('Calculator','<div><b>Calculator</b><p>Classic 4-op calculator.</p><p><button onclick=\\\"openCalculator()\\\">Open Calculator</button></p></div>',{width:420,height:220})">
        <img src="assets/icons/calculator.png" style="width:48px"><div>Calculator</div>
      </div>
    </div>
    <hr style="margin:10px 0">
    <h4>Social</h4>
    <div style="display:flex;gap:12px;flex-wrap:wrap">
      <div style="text-align:center;cursor:pointer" onclick="window.open('https://wa.me/919061892761','_blank')">
        <img src="assets/icons/social/whatsapp.png"><div>WhatsApp</div>
      </div>
      <div style="text-align:center;cursor:pointer" onclick="window.open('mailto:abirambijoy@gmail.com')">
        <img src="assets/icons/social/email.png"><div>Email</div>
      </div>
      <div style="text-align:center;cursor:pointer" onclick="window.open('https://www.instagram.com/iiim.ram?igsh=MTFkeHV4emI3ZDBhdw==','_blank')">
        <img src="assets/icons/social/instagram.png"><div>Instagram</div>
      </div>
      <div style="text-align:center;cursor:pointer" onclick="window.open('https://github.com/JustRamm','_blank')">
        <img src="assets/icons/social/github.png"><div>GitHub</div>
      </div>
      <div style="text-align:center;cursor:pointer" onclick="window.open('https://www.linkedin.com/in/abiram-t-bijoy?utm_source=share&utm_campaign=share_via&utm_content=profile&utm_medium=android_app','_blank')">
        <img src="assets/icons/social/linkedin.png"><div>LinkedIn</div>
      </div>
    </div>
  `;
  createWindow('My Apps', html, {width:560,height:400});
}

/* Photos app */
function openPhotos(){
  const html = `
    <h3>Photo Gallery</h3>
    <p>Loading local photos from assets/media/photos...</p>
    <div id="photos-grid" style="display:flex;gap:8px;flex-wrap:wrap"></div>
  `;
  const win = createWindow('Photos', html, {width:720,height:480});
  const grid = win.querySelector('#photos-grid');
  loadLocalPhotos().then(srcs => {
    if(!srcs.length){ grid.innerHTML = '<div>No photos found. Add images to assets/media/photos.</div>'; return; }
    grid.innerHTML = srcs.map(src=>`<img src="${src}" style="width:240px;height:150px;object-fit:cover;cursor:pointer" onerror=\"this.onerror=null;this.src='assets/icons/photos.png';this.style.objectFit='contain'\" onclick=\"openImageViewer('${src}')\">`).join('');
  });
}
/* Paint app */
function openPaintApp(){
  const html = `
    <div style="display:flex;gap:8px;height:100%">
      <div style="width:140px">
        <div style="margin-bottom:8px"><button onclick=\"paintSetTool('brush')\">Brush</button> <button onclick=\"paintSetTool('eraser')\">Eraser</button></div>
        <div style="margin-bottom:8px">
          <input type="color" id="paint-color" value="#000000" style="width:100%">
        </div>
        <div id="paint-palette" style="display:grid;grid-template-columns:repeat(5,22px);gap:4px;margin-bottom:8px"></div>
        <div style="margin-bottom:8px">
          <input type="range" id="paint-size" min="1" max="30" value="5" style="width:100%">
        </div>
        <div style="display:flex;flex-direction:column;gap:6px">
          <button onclick=\"paintUndo()\">Undo</button>
          <button onclick=\"paintClear()\">Clear</button>
          <button onclick=\"paintSave()\">Save</button>
        </div>
      </div>
      <canvas id="paint-canvas" width="640" height="420" style="border:1px solid #000;background:#fff;flex:1"></canvas>
    </div>
  `;
  const win = createWindow('Paint', html, {width:820,height:520});
  initPaint(win);
}

let paint = {tool:'brush', drawing:false, ctx:null, color:'#000000', size:5, lastX:0, lastY:0, history:[]};
function initPaint(win){
  const canvas = win.querySelector('#paint-canvas');
  const ctx = canvas.getContext('2d');
  paint.ctx = ctx;
  const colorEl = win.querySelector('#paint-color');
  const sizeEl = win.querySelector('#paint-size');
  colorEl.addEventListener('change', ()=> paint.color = colorEl.value);
  sizeEl.addEventListener('input', ()=> paint.size = parseInt(sizeEl.value,10));
  // palette
  const colors = ['#000000','#ffffff','#ff0000','#00ff00','#0000ff','#ffff00','#ff00ff','#00ffff','#7f7f7f','#964B00','#ffa500','#008080','#800080','#808000','#c0c0c0'];
  const pal = win.querySelector('#paint-palette'); pal.innerHTML = colors.map(c=>`<div data-c="${c}" style="width:22px;height:22px;border:1px solid #000;background:${c};cursor:pointer"></div>`).join('');
  pal.querySelectorAll('div').forEach(d=> d.addEventListener('click', ()=>{ paint.color = d.getAttribute('data-c'); colorEl.value = paint.color; }));
  const pos = e => {
    const r = canvas.getBoundingClientRect();
    return {x: e.clientX - r.left, y: e.clientY - r.top};
  };
  const snapshot = ()=> paint.history.push(paint.ctx.getImageData(0,0,canvas.width,canvas.height));
  const start = e=>{ paint.drawing=true; snapshot(); const p=pos(e); paint.lastX=p.x; paint.lastY=p.y; };
  const move = e=>{
    if(!paint.drawing) return;
    const p=pos(e);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = paint.size;
    if(paint.tool==='brush'){
      ctx.strokeStyle = paint.color;
      ctx.beginPath(); ctx.moveTo(paint.lastX, paint.lastY); ctx.lineTo(p.x, p.y); ctx.stroke();
    } else {
      ctx.clearRect(p.x - paint.size/2, p.y - paint.size/2, paint.size, paint.size);
    }
    paint.lastX=p.x; paint.lastY=p.y;
  };
  const end = ()=> paint.drawing=false;
  canvas.addEventListener('mousedown', start);
  canvas.addEventListener('mousemove', move);
  document.addEventListener('mouseup', end);
}
function paintSetTool(t){ paint.tool=t; }
function paintClear(){ if(paint.ctx){ const c=paint.ctx.canvas; paint.history.push(paint.ctx.getImageData(0,0,c.width,c.height)); paint.ctx.clearRect(0,0,c.width,c.height);} }
function paintSave(){ if(paint.ctx){ const url = paint.ctx.canvas.toDataURL('image/png'); const a=document.createElement('a'); a.href=url; a.download='paint.png'; a.click(); } }
function paintUndo(){ if(paint.ctx && paint.history.length){ const img = paint.history.pop(); paint.ctx.putImageData(img,0,0); } }

/* Calculator */
function openCalculator(){
  const html = `
    <div style="display:grid;grid-template-columns:repeat(4,60px);gap:6px;align-items:center">
      <input id="calc-display" style="grid-column:span 4;height:36px;text-align:right;padding:6px;border:1px solid #000" value="0" readonly>
      ${['7','8','9','/','4','5','6','*','1','2','3','-','0','.','=','+'].map(k=>`<button onclick=\"calcPress('${k}')\">${k}</button>`).join('')}
      <button style="grid-column:span 2" onclick="calcClear()">C</button>
      <button style="grid-column:span 2" onclick="calcBack()">⌫</button>
    </div>
  `;
  createWindow('Calculator', html, {width:300,height:300});
}
let calcExpr = '';
function calcPress(k){
  const disp = document.getElementById('calc-display');
  if(!disp) return;
  if(k==='='){
    try{ disp.value = String(Function('return('+calcExpr+')')()); addRecentDoc('Calculator'); }
    catch{ disp.value = 'Error'; playSound('error'); }
    calcExpr = disp.value;
  } else {
    calcExpr += k;
    disp.value = calcExpr;
  }
}
function calcClear(){ calcExpr=''; const d=document.getElementById('calc-display'); if(d) d.value='0'; }
function calcBack(){ calcExpr=calcExpr.slice(0,-1); const d=document.getElementById('calc-display'); if(d) d.value=calcExpr||'0'; }

function loadLocalPhotos(){
  // Strategy 1: try to fetch directory listing (works on many static servers including Python http.server)
  const folderUrl = 'assets/media/photos/';
  // Strategy 0: look for a manifest index.json that lists file names
  return fetch(folderUrl + 'index.json', {cache:'no-store'})
    .then(r => r.ok ? r.json() : Promise.reject('no manifest'))
    .then(arr => Array.isArray(arr) ? arr.map(name => folderUrl + name) : Promise.reject('bad manifest'))
    .catch(() => {
      // Strategy 1: try directory listing
      return fetch(folderUrl, {cache:'no-store'})
    .then(r => r.text())
    .then(html => {
      const matches = Array.from(html.matchAll(/href=["']([^"']+\.(?:jpg|jpeg|png))["']/ig));
      const paths = matches
        .map(m => decodeURIComponent(m[1]))
        .filter(p => !p.startsWith('?'))
        .map(p => (p.startsWith('http') ? p : (folderUrl + p.replace(/^\.\/?/, ''))));
      const unique = Array.from(new Set(paths));
      if(unique.length) return unique;
      throw new Error('No images parsed');
    })
    .catch(() => {
      // Strategy 2: probe common names photo1..photo40 plus existing known files
      const candidates = [];
      const exts = ['jpg','jpeg','png'];
      for(let i=1;i<=40;i++){
        exts.forEach(ext=> candidates.push(`assets/media/photos/photo${i}.${ext}`));
      }
      candidates.unshift('assets/media/photos/photo1.jpg','assets/media/photos/photo2.jpg');
      const checks = candidates.map(src => new Promise(res => {
        const img = new Image();
        img.onload = () => res(src);
        img.onerror = () => res(null);
        img.src = src + '?v=' + Date.now();
      }));
      return Promise.all(checks).then(list => list.filter(Boolean));
    });
    });
}
function openImageViewer(src){
  const html = `<div style="display:flex;align-items:center;justify-content:center;height:100%"><img src="${src}" style="max-width:100%;max-height:100%;object-fit:contain"></div>`;
  createWindow('Photo Viewer', html, {width:720,height:500});
}

/* Videos app */
function openVideos(){
  const html = `
    <h3>Videos</h3>
    <div style="display:flex;gap:12px;flex-wrap:wrap">
      <video src="assets/media/videos/video1.mp4" controls style="width:320px;height:180px;background:#000"></video>
      <video src="assets/media/videos/video2.mp4" controls style="width:320px;height:180px;background:#000"></video>
    </div>
  `;
  createWindow('Videos', html, {width:760,height:520});
}

/* Recycle Bin */
function openRecycleBin(){
  const items = JSON.parse(localStorage.getItem(RECYCLE_KEY)||'[]');
  const rows = items.map(it=>`<tr><td>${escapeHtml(it.label)}</td><td>${new Date(it.removedAt).toLocaleString()}</td><td>
    <button onclick="restoreFromRecycle('${it.id}')">Restore</button>
    <button onclick="deleteFromRecycle('${it.id}')">Delete</button>
  </td></tr>`).join('');
  const html = `
    <h3>Recycle Bin</h3>
    <table style="width:100%;border-collapse:collapse">
      <thead><tr><th style="text-align:left">Item</th><th style="text-align:left">Removed</th><th>Actions</th></tr></thead>
      <tbody>${rows || '<tr><td colspan="3">Empty</td></tr>'}</tbody>
    </table>
  `;
  createWindow('Recycle Bin', html, {width:560,height:360});
}

/* Minesweeper (simple) */
function openMinesweeper(){
  const size=9, mines=10; let grid=[], revealed=[], flagged=[], started=false, timer=0, interval=null;
  const html = `
    <div style="display:flex;gap:8px;align-items:center;margin-bottom:6px">
      <div>Time: <span id="ms-time">0</span></div>
      <div>Mines: <span id="ms-mines">${mines}</span></div>
      <button onclick="msReset()">Reset</button>
    </div>
    <div id="ms-grid" style="display:grid;grid-template-columns:repeat(${size},26px);gap:2px"></div>
  `;
  const win = createWindow('Minesweeper', html, {width:360,height:420});
  function init(){
    grid = Array(size*size).fill(0); revealed=Array(size*size).fill(false); flagged=Array(size*size).fill(false);
    // place mines
    let placed=0; while(placed<mines){ const i=Math.floor(Math.random()*grid.length); if(grid[i]!==-1){ grid[i]=-1; placed++; }}
    // counts
    for(let y=0;y<size;y++) for(let x=0;x<size;x++){ const i=y*size+x; if(grid[i]===-1) continue; let c=0; for(let dy=-1;dy<=1;dy++) for(let dx=-1;dx<=1;dx++){ if(!dx&&!dy) continue; const nx=x+dx, ny=y+dy; if(nx>=0&&ny>=0&&nx<size&&ny<size && grid[ny*size+nx]===-1) c++; } grid[i]=c; }
    render(); started=false; timer=0; updateTime(); if(interval) clearInterval(interval);
  }
  function updateTime(){ const el=win.querySelector('#ms-time'); if(el) el.textContent=String(timer); }
  function tick(){ timer++; updateTime(); }
  function render(){
    const g = win.querySelector('#ms-grid');
    g.innerHTML = '';
    for(let i=0;i<grid.length;i++){
      const b=document.createElement('button'); b.style.width='26px'; b.style.height='26px'; b.style.border='2px outset #fff'; b.dataset.i=i;
      if(revealed[i]){ b.style.border='1px solid #777'; if(grid[i]===-1){ b.textContent='💣'; b.style.background='#fdd'; } else if(grid[i]>0){ b.textContent=grid[i]; }
      } else if(flagged[i]){ b.textContent='⚑'; }
      b.oncontextmenu = (e)=>{ e.preventDefault(); if(revealed[i]) return; flagged[i]=!flagged[i]; render(); };
      b.onclick = ()=>{
        if(!started){ started=true; interval=setInterval(tick,1000); }
        reveal(i);
      };
      g.appendChild(b);
    }
  }
  function reveal(i){ if(revealed[i]||flagged[i]) return; revealed[i]=true; if(grid[i]===-1){ end(false); return; } if(grid[i]===0){ flood(i); } render(); checkWin(); }
  function flood(i){ const q=[i]; while(q.length){ const k=q.pop(); const x=k%size, y=(k/size|0); for(let dy=-1;dy<=1;dy++) for(let dx=-1;dx<=1;dx++){ const nx=x+dx, ny=y+dy; if(nx>=0&&ny>=0&&nx<size&&ny<size){ const ni=ny*size+nx; if(!revealed[ni] && grid[ni]!==-1){ revealed[ni]=true; if(grid[ni]===0) q.push(ni); } } } }
  function checkWin(){ if(revealed.filter(Boolean).length === grid.length - mines) end(true); }
  function end(winGame){ clearInterval(interval); alert(winGame?'You win!':'Boom!'); }
  window.msReset = ()=>{ init(); };
  init();
}

/* Notepad */
function openNotepad(){
  let saved = localStorage.getItem(NOTEPAD_KEY) || '';
  if(!saved){
    saved = `Hi, I am Abiram\\n\\nWelcome to my retro OS portfolio.\\n- Open My Computer to explore folders\\n- Try Minesweeper, Paint, and Calculator\\n- Right-click the desktop for options`;
  }
  const html = `
    <div style="display:flex;flex-direction:column;height:100%">
      <textarea id="notepad-ta" style="flex:1;width:100%;height:100%;font-family:'Courier New',monospace;font-size:14px">${escapeHtml(saved)}</textarea>
      <div style="padding:6px 0">
        <button onclick="saveNotepad()">Save</button>
        <button onclick="clearNotepad()">Clear</button>
      </div>
    </div>
  `;
  createWindow('Notepad.txt', html, {width:520,height:380});
}
function saveNotepad(){
  const ta = document.getElementById('notepad-ta');
  if(ta){ localStorage.setItem(NOTEPAD_KEY, ta.value); alert('Saved.'); }
}
function clearNotepad(){
  const ta = document.getElementById('notepad-ta');
  if(ta){ ta.value=''; localStorage.removeItem(NOTEPAD_KEY); }
}

/* ReadMe */
function openReadme(){
  const html = `
    <h3>ReadMe.txt</h3>
    <pre>
Retro OS Portfolio — Abiram

This is a vintage Windows-style desktop that showcases my work:
- My Computer → folders for About/Projects/Media/Downloads
- My Apps → open app demos like Minesweeper, Paint, Calculator
- Recycle Bin → scrapped/unfinished/fun experiments
- Notepad.txt → personal intro

Tips:
- Double-click or single-click icons to open
- Drag windows; use the taskbar to restore/minimize
- Control Panel → theme, wallpaper, CRT effect
    </pre>
  `;
  createWindow('ReadMe.txt', html, {width:520,height:320});
}

/* Control Panel / Theme & Wallpaper */
function openControlPanel(){
  const html = `
    <h3>Control Panel</h3>
    <div>
      <div style="margin-bottom:10px">
        <label>Theme:
          <select id="theme-select">
            <option value="theme-win95">Windows 95</option>
            <option value="theme-win98">Windows 98</option>
            <option value="theme-winxp">Windows XP</option>
          </select>
        </label>
        <button onclick="cycleTheme()">Cycle Theme</button>
        <button onclick="openWallpaperPicker()">Change Wallpaper</button>
      </div>
      <div>
        <label><input type="checkbox" id="sound-toggle"> Enable sounds</label>
      </div>
    </div>
  `;
  const win = createWindow('Control Panel', html, {width:420,height:220});
  const chk = win.querySelector('#sound-toggle');
  if(chk) chk.checked = (localStorage.getItem(SOUND_TOGGLE_KEY) === '1');
  if(chk) chk.addEventListener('change', ()=>{
    localStorage.setItem(SOUND_TOGGLE_KEY, chk.checked ? '1':'0');
  });
  const sel = win.querySelector('#theme-select');
  if(sel){
    const saved = localStorage.getItem(THEME_KEY) || 'theme-win95';
    sel.value = saved;
    sel.addEventListener('change', ()=>{
      document.body.classList.remove('theme-win95','theme-win98','theme-winxp');
      document.body.classList.add(sel.value);
      localStorage.setItem(THEME_KEY, sel.value);
    });
  }
}

function cycleTheme(){
  const themes = ['theme-win95','theme-win98','theme-winxp'];
  const cur = document.body.classList.value.match(/theme-[^\s]+/);
  const curName = cur ? cur[0] : themes[0];
  const idx = themes.indexOf(curName);
  const next = themes[(idx+1)%themes.length];
  document.body.classList.remove(curName);
  document.body.classList.add(next);
  localStorage.setItem(THEME_KEY, next);
}

function openWallpaperPicker(){
  const html = `
    <h3>Choose Wallpaper</h3>
    <div style="display:flex;gap:10px;flex-wrap:wrap">
      ${DEFAULT_WALLPAPERS.map(src=>`<img src="${src}" style="width:180px;height:110px;object-fit:cover;cursor:pointer;border:1px solid #888" onclick=\"setWallpaper('${src}')\">`).join('')}
    </div>
    <hr style="margin:10px 0">
    <label><input type="checkbox" id="crt-toggle"> Enable CRT filter (scanlines)</label>
    <div style="font-size:12px;color:#444">Adds scanlines, vignette and subtle flicker at 60Hz.</div>
    <hr style="margin:10px 0">
    <div>
      <strong>Wallpaper Style:</strong>
      <label><input type="radio" name="fit" value="tile"> Tile</label>
      <label><input type="radio" name="fit" value="center"> Center</label>
      <label><input type="radio" name="fit" value="stretch"> Stretch</label>
    </div>
  `;
  const win = createWindow('Wallpaper', html, {width:620,height:360});
  const crt = document.getElementById('crt-toggle');
  if(crt){
    crt.checked = localStorage.getItem('crt-enabled') === '1' || document.body.classList.contains('crt');
    crt.addEventListener('change', ()=>{
      document.body.classList.toggle('crt', crt.checked);
      document.body.classList.toggle('crt-vignette', crt.checked);
      document.body.classList.toggle('crt-flicker', crt.checked);
      localStorage.setItem('crt-enabled', crt.checked ? '1' : '0');
    });
  }
  const val = localStorage.getItem('wp-fit') || 'stretch';
  win.querySelectorAll('input[name="fit"]').forEach(r=>{
    r.checked = (r.value===val);
    r.addEventListener('change', ()=> setWallpaperFit(r.value));
  });
}
function setWallpaper(url){
  document.body.style.backgroundImage = `url('${url}')`;
  localStorage.setItem(WALLPAPER_KEY, url);
}

/* Start menu routing */
function openAppFromStart(id){
  switch(id){
    case 'about': openAboutWindow(); break;
    case 'photos': openPhotos(); break;
    case 'videos': openVideos(); break;
    default: break;
  }
  START_MENU.hidden = true;
}

/* Run dialog */
function openRunDialog(){
  const html = `
    <div>
      <div style="margin-bottom:8px">Type the name of a program, folder, document, or Internet resource, and Windows will open it for you.</div>
      <input id="run-input" style="width:100%;padding:6px;border:1px solid #888" placeholder="e.g., notepad, photos, videos" />
      <div style="margin-top:10px;display:flex;gap:8px;justify-content:flex-end">
        <button onclick="confirmRun()">OK</button>
        <button onclick="this.closest('.window').querySelector('.close').click()">Cancel</button>
      </div>
    </div>
  `;
  const win = createWindow('Run', html, {width:420,height:180});
  const input = win.querySelector('#run-input');
  input.focus();
  input.addEventListener('keydown', e=>{ if(e.key==='Enter') confirmRun(); });
}
/* Shutdown panel */
function openShutdownPanel(){
  const html = `
    <div style="display:flex;gap:12px;align-items:center;justify-content:center">
      <div style="text-align:center"><div>🟢</div><button onclick=\"shutdown()\">Turn Off</button></div>
      <div style="text-align:center"><div>🔄</div><button onclick=\"location.reload()\">Restart</button></div>
      <div style="text-align:center"><div>🔒</div><button onclick=\"alert('Lock screen coming soon')\">Lock</button></div>
    </div>
  `;
  createWindow('Turn Off Computer', html, {width:360,height:180});
}

/* Recent documents manager */
const RECENT_DOCS_KEY = 'retro-recent-docs';
function addRecentDoc(name){
  let list = [];
  try{ list = JSON.parse(localStorage.getItem(RECENT_DOCS_KEY)||'[]'); }catch{}
  list = [name, ...list.filter(n=>n!==name)].slice(0,8);
  localStorage.setItem(RECENT_DOCS_KEY, JSON.stringify(list));
  renderRecentDocs();
}
function renderRecentDocs(){
  const ul = document.getElementById('recent-docs'); if(!ul) return;
  let list = [];
  try{ list = JSON.parse(localStorage.getItem(RECENT_DOCS_KEY)||'[]'); }catch{}
  ul.innerHTML = list.map(n=>`<li onclick=\"alert('Opening ${n}')\">${n}</li>`).join('');
}
document.addEventListener('DOMContentLoaded', renderRecentDocs);
function confirmRun(){
  const input = document.querySelector('#run-input');
  const cmd = (input?.value || '').trim().toLowerCase();
  const map = {
    'notepad': openNotepad,
    'photos': openPhotos,
    'videos': openVideos,
    'about': openAboutWindow,
    'apps': openMyApps,
    'computer': openMyComputer,
    'recycle': openRecycleBin
  };
  if(map[cmd]) map[cmd]();
  else alert("Windows cannot find '" + cmd + "'.");
}

/* Clock */
function initClock(){
  function tick(){ CLOCK.textContent = new Date().toLocaleTimeString(); }
  tick();
  setInterval(tick, 1000);
}

/* Global events */
function attachGlobalEvents(){
  document.addEventListener('click', (e)=>{
    if(!e.target.closest || !e.target.closest('.context-menu')) hideContextMenus();
    // global click sound for UI interactions (avoid during boot)
    if(!BOOT || BOOT.style.display==='none') playSound('click');
  });
  window.addEventListener('resize', ()=> hideContextMenus());
  document.addEventListener('keydown', (e)=>{ if(e.key==='Escape') hideContextMenus(); });
}

/* Theme & wallpaper load */
function loadThemeAndWallpaper(){
  const theme = localStorage.getItem(THEME_KEY);
  if(theme){
    const classes = Array.from(document.body.classList).filter(c=>!c.startsWith('theme-'));
    document.body.className = classes.join(' ');
    document.body.classList.add(theme);
  }
  let wp = localStorage.getItem(WALLPAPER_KEY);
  if(!wp){
    // ensure a default local wallpaper is always set
    wp = DEFAULT_WALLPAPERS[0] || 'assets/wallpapers/default.jpg';
    localStorage.setItem(WALLPAPER_KEY, wp);
  }
  // apply and validate; if missing, fall back to default.png
  document.body.style.backgroundImage = `url('${wp}')`;
  const fit = localStorage.getItem('wp-fit') || 'stretch';
  setWallpaperFit(fit);
  const testImg = new Image();
  testImg.onerror = () => {
    const fallback = 'assets/wallpapers/default.png';
    document.body.style.backgroundImage = `url('${fallback}')`;
    localStorage.setItem(WALLPAPER_KEY, fallback);
  };
  testImg.src = wp;
}

function setWallpaperFit(mode){
  const classes = ['fit-tile','fit-center','fit-stretch'];
  document.body.classList.remove(...classes);
  switch(mode){
    case 'tile': document.body.classList.add('fit-tile'); break;
    case 'center': document.body.classList.add('fit-center'); break;
    default: document.body.classList.add('fit-stretch'); mode='stretch';
  }
  localStorage.setItem('wp-fit', mode);
}

/* Music player */
function initPlayer(){
  isPlaying = false;
  audio.pause();
}
function musicToggle(){
  const btn = document.getElementById('player-play');
  if(!btn) return;
  if(isPlaying){ audio.pause(); isPlaying=false; btn.textContent='▶'; }
  else { audio.play().catch(()=>{}); isPlaying=true; btn.textContent='⏸'; }
}
function musicPrev(){
  currentTrack = (currentTrack - 1 + PLAYLIST.length) % PLAYLIST.length;
  audio.src = PLAYLIST[currentTrack].src; audio.play().catch(()=>{}); isPlaying=true;
  const btn = document.getElementById('player-play'); if(btn) btn.textContent='⏸';
}
function musicNext(){
  currentTrack = (currentTrack + 1) % PLAYLIST.length;
  audio.src = PLAYLIST[currentTrack].src; audio.play().catch(()=>{}); isPlaying=true;
  const btn = document.getElementById('player-play'); if(btn) btn.textContent='⏸';
}

/* Desktop helpers */
function refreshDesktop(){ location.reload(); }

/* Utils */
function escapeHtml(str){
  return String(str).replace(/[&<>"']/g, s=>({
    '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;','\'':'&#39;'
  })[s]);
}
}