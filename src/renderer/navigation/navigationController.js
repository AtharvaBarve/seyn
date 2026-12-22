(function expose(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.SeynNavigation = api;
}(typeof window !== "undefined" ? window : globalThis, () => {
  function create({ state, publishState, compactContext, refreshRecommendations, player, playerActions }) {
    let previousScrollTop = 0;
    let restoreScroll = false;
    function navigate(route) {
      let { previousView, panelOpen } = state;
      restoreScroll = route === 'collapse-now';
      if (route === 'now' && state.currentView !== 'now') {
        previousScrollTop = document.getElementById('viewRoot').scrollTop;
        previousView = state.currentView;
      } else if (!restoreScroll && compactContext.matches) {
        panelOpen = false;
      }
      const currentView = restoreScroll ? previousView : route;
      publishState({ previousView, panelOpen, currentView });
      if (route === 'search') focusSearch();
      if (currentView === 'home') void refreshRecommendations();
    }
    function focusSearch() { document.getElementById('globalSearch')?.focus(); }
    function routeReady() {
      if (state.currentView === 'search') focusSearch();
      document.getElementById('viewRoot').scrollTop = restoreScroll ? previousScrollTop : 0;
      restoreScroll = false;
    }
    function setPanel(panel) { publishState({ panel, panelOpen: true }); }
    let contextTrigger;
    function closePanel() {
      publishState({ panelOpen: false });
      requestAnimationFrame(() => {
        const fallback = state.currentView === 'now'
          ? document.querySelector('.now-panel-actions [data-context="' + state.panel + '"]')
          : document.getElementById(state.panel === 'lyrics' ? 'playerLyrics' : 'playerQueue');
        (contextTrigger?.isConnected && contextTrigger.offsetWidth ? contextTrigger : fallback)?.focus();
      });
    }
    function togglePanel(panel, trigger) {
      contextTrigger = trigger;
      if (state.panelOpen && state.panel === panel) closePanel();
      else {
        setPanel(panel);
        requestAnimationFrame(() => document.querySelector('.panel-tab.active')?.focus());
      }
    }
    function bind() {
      compactContext.addEventListener('change', () => {
        if (compactContext.matches && state.panelOpen) {
          if (document.getElementById('contextPanel')?.contains(document.activeElement)) closePanel();
          else publishState({ panelOpen: false });
        } else publishState({});
      });
      document.addEventListener('keydown', (event) => {
        if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
          event.preventDefault();
          if (state.currentView === 'now') navigate('search');
          else focusSearch();
          return;
        }
        if (event.defaultPrevented || document.querySelector('dialog[open]')) return;
        const active = document.activeElement;
        const typing = active && (['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON'].includes(active.tagName) || active.isContentEditable);
        if (typing || event.metaKey || event.ctrlKey || event.altKey) return;
        if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
          event.preventDefault();
          const offset = event.key === 'ArrowRight' ? 5 : -5;
          playerActions.seek((Number(player.currentTime) || 0) + offset);
        } else if (event.key === ' ') {
          event.preventDefault();
          playerActions.toggle();
        }
      });
    }
    return { navigate, focusSearch, routeReady, setPanel, closePanel, togglePanel, bind };
  }
  return { create };
}));
