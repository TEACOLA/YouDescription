const DEFAULT_SETTINGS = {
  rssMode: true,
  snippetLength: 140,
  minLikeRate: 0,
  maxDurationMinutes: 0,
  showFloatingToggle: true
};

function t(key, substitutions) {
  try {
    const msg = substitutions !== undefined
      ? chrome.i18n.getMessage(key, substitutions)
      : chrome.i18n.getMessage(key);
    return msg || key;
  } catch {
    return key;
  }
}

function applyI18n() {
  document.documentElement.lang = chrome.i18n.getUILanguage();
  document.querySelectorAll('[data-i18n]').forEach((el) => {
    const msg = chrome.i18n.getMessage(el.dataset.i18n);
    if (msg) el.textContent = msg;
  });
  document.querySelectorAll('[data-i18n-aria]').forEach((el) => {
    const msg = chrome.i18n.getMessage(el.dataset.i18nAria);
    if (msg) el.setAttribute('aria-label', msg);
  });
}

async function initPopup() {
  applyI18n();
  const rssModeEl = document.getElementById('rssMode');
  const snippetLengthEl = document.getElementById('snippetLength');
  const minLikeRateEl = document.getElementById('minLikeRate');
  const maxDurationEl = document.getElementById('maxDurationMinutes');
  const showFloatingToggleEl = document.getElementById('showFloatingToggle');
  const cacheStatsEl = document.getElementById('cacheStats');
  const clearCacheBtn = document.getElementById('clearCache');

  const { settings = DEFAULT_SETTINGS } = await chrome.storage.local.get('settings');
  const merged = { ...DEFAULT_SETTINGS, ...settings };

  rssModeEl.checked = Boolean(merged.rssMode);
  const validLengths = [0, 70, 140, 280];
  const currentLen = validLengths.includes(Number(merged.snippetLength))
    ? Number(merged.snippetLength)
    : DEFAULT_SETTINGS.snippetLength;
  snippetLengthEl.value = String(currentLen);
  const validRates = [0, 1, 2, 4];
  const currentRate = validRates.includes(Number(merged.minLikeRate))
    ? Number(merged.minLikeRate)
    : DEFAULT_SETTINGS.minLikeRate;
  minLikeRateEl.value = String(currentRate);
  const validDurations = ['0', '60', '10', '3', 'titanic'];
  const rawDuration = String(merged.maxDurationMinutes ?? DEFAULT_SETTINGS.maxDurationMinutes);
  const currentDuration = validDurations.includes(rawDuration)
    ? rawDuration
    : String(DEFAULT_SETTINGS.maxDurationMinutes);
  maxDurationEl.value = currentDuration;
  showFloatingToggleEl.checked = Boolean(merged.showFloatingToggle);

  const updateCacheStats = async () => {
    const res = await chrome.runtime.sendMessage({ type: 'GET_CACHE_STATS' });
    const count = res?.count ?? 0;
    cacheStatsEl.textContent = t('cacheStats', [String(count)]);
  };

  await updateCacheStats();

  const saveSettings = async () => {
    const nextSettings = {
      rssMode: rssModeEl.checked,
      snippetLength: Number(snippetLengthEl.value),
      minLikeRate: Number(minLikeRateEl.value),
      maxDurationMinutes: maxDurationEl.value === 'titanic' ? 'titanic' : Number(maxDurationEl.value),
      showFloatingToggle: showFloatingToggleEl.checked
    };
    await chrome.storage.local.set({ settings: nextSettings });
  };

  rssModeEl.addEventListener('change', saveSettings);
  snippetLengthEl.addEventListener('change', saveSettings);
  minLikeRateEl.addEventListener('change', saveSettings);
  maxDurationEl.addEventListener('change', saveSettings);
  showFloatingToggleEl.addEventListener('change', saveSettings);

  clearCacheBtn.addEventListener('click', async () => {
    await chrome.runtime.sendMessage({ type: 'CLEAR_CACHE' });
    await updateCacheStats();
    clearCacheBtn.textContent = t('clearCacheDone');
    setTimeout(() => {
      clearCacheBtn.textContent = t('clearCacheBtn');
    }, 1200);
  });
}

document.addEventListener('DOMContentLoaded', initPopup);
