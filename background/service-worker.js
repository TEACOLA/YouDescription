const DEFAULT_SETTINGS = {
  rssMode: true,
  snippetLength: 140,
  minLikeRate: 0,
  maxDurationMinutes: 0,
  showFloatingToggle: true
};

chrome.runtime.onInstalled.addListener(async () => {
  const existing = await chrome.storage.local.get(['settings', 'descCache']);
  if (!existing.settings) {
    await chrome.storage.local.set({ settings: DEFAULT_SETTINGS });
  }
  if (!existing.descCache) {
    await chrome.storage.local.set({ descCache: {} });
  }
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  (async () => {
    if (message?.type === 'CLEAR_CACHE') {
      await chrome.storage.local.set({ descCache: {} });
      sendResponse({ ok: true });
      return;
    }

    if (message?.type === 'GET_CACHE_STATS') {
      const { descCache = {} } = await chrome.storage.local.get('descCache');
      sendResponse({ count: Object.keys(descCache).length });
      return;
    }

    sendResponse({ ok: false });
  })();
  return true;
});
