(() => {
  const bar = document.querySelector('.window-titlebar');
  const bridge = window.seynWindow;
  if (!bar || !bridge) return;
  const maximize = bar.querySelector('[data-window="toggleMaximize"]');
  function update(maximized) {
    if (typeof maximized !== 'boolean') return;
    maximize.title = maximized ? 'Restore window' : 'Maximize window';
    maximize.setAttribute('aria-label', maximize.title);
    maximize.firstElementChild.textContent = maximized ? '↙' : '+';
    bar.hidden = false;
  }
  const unsubscribe = bridge.onMaximized(update);
  window.addEventListener('unload', unsubscribe, { once: true });
  bridge.state().then(update).catch(() => {});
  for (const button of bar.querySelectorAll('button')) {
    button.addEventListener('click', () => { bridge[button.dataset.window]().catch(() => {}); });
  }
})();
