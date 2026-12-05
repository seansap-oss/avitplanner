const KEY = 'avitplanner.workspace-layout.v1';
const defaults = {
  library: { dock: 'left', width: 224, height: 390, x: 14, y: 46, collapsed: false },
  inspector: { dock: 'right', width: 258, height: 420, x: 360, y: 46, collapsed: false }
};
const clamp = (value, min, max) => Math.min(Math.max(min, max), Math.max(min, value));
const numeric = (value, fallback) => Number.isFinite(value) ? value : fallback;

export function configureWorkspaceLayout(workspace) {
  let state = structuredClone(defaults);
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    for (const [id, fallback] of Object.entries(defaults)) {
      const earlier = saved?.[id];
      if (earlier && ['left', 'right', 'floating'].includes(earlier.dock)) {
        state[id] = { dock: earlier.dock, collapsed: earlier.collapsed === true };
        for (const key of ['width', 'height', 'x', 'y']) state[id][key] = numeric(earlier[key], fallback[key]);
      }
    }
  } catch {}
  const panels = [...workspace.querySelectorAll('[data-dock-panel]')];
  const small = matchMedia('(max-width: 760px)');
  let active = null;
  let raised = '';
  const smallOpen = new Set();

  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch {}
  }

  function limits(item) {
    const width = clamp(item.width, 170, Math.min(560, workspace.clientWidth - 12));
    const height = clamp(item.height, 155, workspace.clientHeight - 12);
    return { width, height, x: clamp(item.x, 6, workspace.clientWidth - width - 6),
      y: clamp(item.y, 6, workspace.clientHeight - height - 6) };
  }

  function folded(id, item) {
    return item.collapsed || (small.matches && item.dock !== 'floating' && !smallOpen.has(id));
  }
  function actualDock(id, item) {
    return small.matches && !folded(id, item) ? 'floating' : item.dock;
  }

  function arrange() {
    const left = [];
    const right = [];
    for (const element of panels) {
      const id = element.dataset.dockPanel;
      const item = state[id];
      const collapsed = folded(id, item);
      const dock = actualDock(id, item);
      const frame = limits(small.matches && item.dock !== 'floating' && !active
        ? { ...item, x: item.dock === 'left' ? 10 : workspace.clientWidth - item.width - 12, y: 42 }
        : item);
      element.dataset.dock = dock;
      element.classList.toggle('dock-collapsed', collapsed);
      element.classList.toggle('dock-raised', raised === id);
      for (const [key, value] of Object.entries(frame)) element.style.setProperty('--dock-' + key, value + 'px');
      element.querySelector('[data-float]').setAttribute('aria-pressed', item.dock === 'floating');
      if (dock !== 'floating') (dock === 'left' ? left : right).push({ element, frame, item: { ...item, collapsed } });
    }
    const cap = Math.floor(workspace.clientWidth * 0.31);
    const setSide = (side, slots) => {
      const group = Math.max(0, ...slots.map(slot => slot.item.collapsed ? 34 : clamp(slot.frame.width, 150, cap)));
      workspace.style.setProperty('--' + side + '-dock', group + 'px');
      slots.forEach((slot, index) => {
        const weights = slots.map(item => item.item.collapsed ? 0 : Math.max(130, item.item.height));
        const total = weights.reduce((sum, value) => sum + value, 0);
        const px = slots.filter(item => item.item.collapsed).length * 34;
        const available = Math.max(0, workspace.clientHeight - px);
        const height = slot.item.collapsed ? 34 : (total ? available * weights[index] / total : 0);
        const start = slots.slice(0, index).reduce((sum, item, offset) => sum + (item.item.collapsed ? 34 : available * weights[offset] / total), 0);
        slot.element.style.setProperty('--dock-width', group + 'px');
        slot.element.style.setProperty('--dock-height', height + 'px');
        slot.element.style.setProperty('--dock-y', start + 'px');
      });
    };
    setSide('left', left);
    setSide('right', right);
  }

  function floatFrom(element) {
    const bounds = element.getBoundingClientRect();
    const origin = workspace.getBoundingClientRect();
    return { x: bounds.left - origin.left, y: bounds.top - origin.top };
  }

  function finish(remember = true) {
    active = null;
    workspace.classList.remove('dock-dragging');
    arrange();
    if (remember) save();
  }

  function snap(id, dock) {
    state[id].dock = dock;
    state[id].collapsed = false;
    finish();
  }

  for (const element of panels) {
    const id = element.dataset.dockPanel;
    const grip = element.querySelector('[data-dock-grip]');
    const resize = element.querySelector('[data-dock-resize]');
    for (const anchor of element.querySelectorAll('[data-dock-side]')) anchor.onclick = () => snap(id, anchor.dataset.dockSide);
    element.querySelector('[data-float]').onclick = () => {
      if (state[id].dock === 'floating') return snap(id, defaults[id].dock);
      Object.assign(state[id], floatFrom(element), { dock: 'floating' });
      raised = id;
      finish();
    };
    element.querySelector('[data-collapse]').onclick = () => { state[id].collapsed = true; smallOpen.delete(id); finish(); };
    element.querySelector('[data-restore-panel]').onclick = () => { state[id].collapsed = false; smallOpen.add(id); raised = id; finish(); };
    element.addEventListener('pointerdown', () => { if (raised !== id) { raised = id; arrange(); } });
    grip.addEventListener('keydown', event => {
      if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
      event.preventDefault();
      if (event.shiftKey && ['ArrowLeft', 'ArrowRight'].includes(event.key)) return snap(id, event.key === 'ArrowLeft' ? 'left' : 'right');
      if (state[id].dock !== 'floating') Object.assign(state[id], floatFrom(element), { dock: 'floating' });
      state[id].x += event.key === 'ArrowLeft' ? -14 : event.key === 'ArrowRight' ? 14 : 0;
      state[id].y += event.key === 'ArrowUp' ? -14 : event.key === 'ArrowDown' ? 14 : 0;
      Object.assign(state[id], limits(state[id]));
      finish();
    });

    for (const [handle, mode] of [[grip, 'move'], [resize, 'size']]) {
      handle.addEventListener('pointerdown', event => {
        if (event.button !== 0) return;
        const { x, y } = floatFrom(element);
        active = { id, mode, pointer: event.pointerId, startX: event.clientX, startY: event.clientY, panelX: x, panelY: y,
          width: element.offsetWidth, height: element.offsetHeight, dock: actualDock(id, state[id]), moved: false };
        handle.setPointerCapture(event.pointerId);
      });
      handle.addEventListener('pointermove', event => {
        if (active?.id !== id || active.mode !== mode || active.pointer !== event.pointerId) return;
        const dx = event.clientX - active.startX;
        const dy = event.clientY - active.startY;
        if (!active.moved && Math.hypot(dx, dy) < 4) return;
        active.moved = true;
        workspace.classList.add('dock-dragging');
        if (mode === 'move') Object.assign(state[id], { dock: 'floating', x: active.panelX + dx, y: active.panelY + dy });
        else {
          state[id].width = active.width + (active.dock === 'right' ? -dx : dx);
          if (active.dock === 'floating' || event.shiftKey) state[id].height = active.height + dy;
        }
        Object.assign(state[id], limits(state[id]));
        arrange();
      });
      handle.addEventListener('pointerup', event => {
        if (active?.id !== id || active.mode !== mode) return;
        if (active.moved && mode === 'move' && !small.matches) {
          const { left, right } = workspace.getBoundingClientRect();
          if (event.clientX < left + 48) return snap(id, 'left');
          if (event.clientX > right - 48) return snap(id, 'right');
        }
        finish();
      });
      handle.addEventListener('lostpointercapture', () => { if (active?.id === id && active.mode === mode) finish(); });
    }
  }
  new ResizeObserver(arrange).observe(workspace);
  small.addEventListener('change', arrange);
  arrange();
  return { reset() { state = structuredClone(defaults); smallOpen.clear(); raised = ''; finish(); } };
}

export function configureFullscreen(button, status) {
  const refresh = () => {
    const full = Boolean(document.fullscreenElement);
    const label = full ? 'Exit fullscreen' : 'Enter fullscreen';
    button.setAttribute('aria-pressed', String(full));
    button.setAttribute('aria-label', label);
    button.title = label;
  };
  button.onclick = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    } catch {
      status('Use the AVITPlanner Windows launcher for a window without browser tabs or the address bar.', true);
    }
  };
  document.addEventListener('fullscreenchange', refresh);
  refresh();
}
