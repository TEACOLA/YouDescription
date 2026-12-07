(() => {
  const DEFAULT_SETTINGS = {
    rssMode: true,
    snippetLength: 140,
    minLikeRate: 0,
    maxDurationMinutes: 0,
    showFloatingToggle: true
  };

  const CARD_SELECTOR = [
    'ytd-rich-item-renderer',
    'ytd-video-renderer',
    'ytd-grid-video-renderer'
  ].join(', ');

  function t(key, substitutions) {
    if (!chrome?.runtime?.id) return key;
    try {
      const msg = substitutions !== undefined
        ? chrome.i18n.getMessage(key, substitutions)
        : chrome.i18n.getMessage(key);
      return msg || key;
    } catch {
      return key;
    }
  }

  let currentSettings = { ...DEFAULT_SETTINGS };
  let scanTimer = null;
  let observer = null;
  let toggleBtn = null;

  function getPageType() {
    const path = location.pathname;
    if (path === '/') return 'feed';
    if (path === '/results') return 'search';
    return 'other';
  }

  function isSupportedPage() {
    const type = getPageType();
    return type === 'feed' || type === 'search';
  }

  function applyRootAttributes() {
    const root = document.documentElement;
    root.setAttribute('data-youdesc-rss', String(Boolean(currentSettings.rssMode)));
    root.setAttribute('data-youdesc-page', getPageType());
    updateFloatingToggle();
  }

  function createFloatingToggle() {
    if (toggleBtn) return toggleBtn;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'youdesc-floating-toggle';
    btn.addEventListener('click', async () => {
      const next = {
        ...currentSettings,
        rssMode: !currentSettings.rssMode
      };
      currentSettings = next;
      applyRootAttributes();
      await chrome.storage.local.set({ settings: next });
      if (next.rssMode) {
        scheduleScan();
      }
    });
    document.body.appendChild(btn);
    toggleBtn = btn;
    return btn;
  }

  function updateFloatingToggle() {
    if (!document.body) return;
    if (!currentSettings.showFloatingToggle || !isSupportedPage()) {
      if (toggleBtn) toggleBtn.style.display = 'none';
      return;
    }
    const btn = createFloatingToggle();
    btn.style.display = 'inline-flex';
    const isOn = Boolean(currentSettings.rssMode);
    btn.setAttribute('data-active', String(isOn));
    const iconUrl = chrome.runtime.getURL('icons/icon-48.png');
    const label = isOn ? t('floatingOnLabel') : t('floatingOffLabel');
    btn.title = label;
    btn.setAttribute('aria-label', label);
    btn.innerHTML = `<img class="youdesc-pill-icon" src="${iconUrl}" alt="">`;
  }

  function extractVideoId(card) {
    if (card.querySelector('ytd-ad-slot-renderer')) return null;
    const link = card.querySelector('a[href*="/watch?v="]');
    if (!link) return null;
    try {
      const url = new URL(link.href, location.origin);
      return url.searchParams.get('v');
    } catch {
      return null;
    }
  }

  function findMountTarget(card) {
    return (
      card.querySelector('.yt-lockup-metadata-view-model__text-container') ||
      card.querySelector('#meta') ||
      card.querySelector('#details') ||
      card.querySelector('#dismissible') ||
      card
    );
  }

  function formatSnippet(fullText, maxLength) {
    const compact = fullText.replace(/\s+/g, ' ').trim();
    if (!compact) return { snippet: '', truncated: false };
    if (maxLength <= 0) {
      return { snippet: '', truncated: true };
    }
    if (compact.length <= maxLength) {
      return { snippet: compact, truncated: false };
    }
    return {
      snippet: `${compact.slice(0, maxLength).trimEnd()}…`,
      truncated: true
    };
  }

  function formatDuration(totalSeconds) {
    const s = Math.floor(totalSeconds);
    const hours = Math.floor(s / 3600);
    const minutes = Math.floor((s % 3600) / 60);
    const seconds = s % 60;
    if (hours > 0) {
      return `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
    }
    return `${minutes}:${String(seconds).padStart(2, '0')}`;
  }

  function renderBoxContent(box, info) {
    const fullText = typeof info === 'string' ? info : info?.text || '';
    const viewCount = typeof info === 'object' ? info?.viewCount : null;
    const likeCount = typeof info === 'object' ? info?.likeCount : null;
    const lengthSeconds = typeof info === 'object' ? info?.lengthSeconds : null;

    box.innerHTML = '';

    if (!fullText || !fullText.trim()) {
      const emptyEl = document.createElement('span');
      emptyEl.className = 'youdesc-empty';
      emptyEl.textContent = t('emptyDesc');
      box.appendChild(emptyEl);
    } else {
      const { snippet, truncated } = formatSnippet(fullText, currentSettings.snippetLength);

      const textEl = document.createElement('p');
      textEl.className = 'youdesc-text';
      textEl.textContent = snippet;
      textEl.hidden = snippet === '';
      box.appendChild(textEl);

      var textState = { textEl, snippet, truncated };
    }

    const hasSatisfaction =
      typeof viewCount === 'number' &&
      typeof likeCount === 'number' &&
      viewCount > 0 &&
      likeCount > 0;

    const hasDuration = typeof lengthSeconds === 'number' && lengthSeconds > 0;

    if (!textState?.truncated && !hasSatisfaction && !hasDuration) {
      return;
    }

    const actionsEl = document.createElement('div');
    actionsEl.className = 'youdesc-actions';

    if (textState?.truncated) {
      let expanded = false;
      const moreBtn = document.createElement('button');
      moreBtn.type = 'button';
      moreBtn.className = 'youdesc-more-btn';
      moreBtn.textContent = t('moreBtn');

      const watchLink = document.createElement('a');
      watchLink.className = 'youdesc-watch-btn';
      watchLink.href = `https://www.youtube.com/watch?v=${encodeURIComponent(box.dataset.videoId || '')}`;
      watchLink.textContent = t('watchBtn');
      watchLink.hidden = true;
      watchLink.addEventListener('click', (e) => {
        e.stopPropagation();
      });

      moreBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        expanded = !expanded;
        if (expanded) {
          textState.textEl.textContent = fullText.trim();
          textState.textEl.hidden = false;
          textState.textEl.classList.add('youdesc-expanded');
          moreBtn.textContent = t('closeBtn');
          watchLink.hidden = false;
        } else {
          textState.textEl.textContent = textState.snippet;
          textState.textEl.hidden = textState.snippet === '';
          textState.textEl.classList.remove('youdesc-expanded');
          moreBtn.textContent = t('moreBtn');
          watchLink.hidden = true;
        }
      });

      actionsEl.appendChild(moreBtn);
      actionsEl.appendChild(watchLink);
    }

    if (hasSatisfaction) {
      const rate = (likeCount / viewCount) * 100;
      const formattedRate = `${rate.toFixed(1)}%`;
      const metricEl = document.createElement('span');
      metricEl.className = 'youdesc-metric';
      metricEl.textContent = t('satisfactionMetric', [formattedRate]);
      metricEl.title = t('satisfactionTooltip', [
        likeCount.toLocaleString(),
        viewCount.toLocaleString()
      ]);
      actionsEl.appendChild(metricEl);
    }

    if (hasDuration) {
      const durationEl = document.createElement('span');
      durationEl.className = 'youdesc-metric';
      durationEl.textContent = t('durationMetric', [formatDuration(lengthSeconds)]);
      actionsEl.appendChild(durationEl);
    }

    box.appendChild(actionsEl);
  }

  function applyFiltersToCard(card) {
    const minRate = Number(currentSettings.minLikeRate || 0);
    const maxDurationSetting = currentSettings.maxDurationMinutes;
    const isTitanic = maxDurationSetting === 'titanic';
    const maxDurationMin = isTitanic ? 0 : Number(maxDurationSetting || 0);

    if (minRate <= 0 && !isTitanic && maxDurationMin <= 0) {
      card.classList.remove('youdesc-filtered-out');
      return;
    }

    const box = card.querySelector('.youdesc-box');
    if (!box || box.dataset.loaded !== 'true') {
      return;
    }

    if (minRate > 0) {
      const likeRateStr = box.dataset.likeRate;
      const likeRate = likeRateStr ? Number(likeRateStr) : NaN;
      if (!Number.isFinite(likeRate) || likeRate < minRate) {
        card.classList.add('youdesc-filtered-out');
        return;
      }
    }

    if (isTitanic) {
      const lenStr = box.dataset.lengthSeconds;
      const lenSec = lenStr ? Number(lenStr) : NaN;
      if (!Number.isFinite(lenSec) || lenSec < 194 * 60) {
        card.classList.add('youdesc-filtered-out');
        return;
      }
    } else if (maxDurationMin > 0) {
      const lenStr = box.dataset.lengthSeconds;
      const lenSec = lenStr ? Number(lenStr) : NaN;
      if (!Number.isFinite(lenSec) || lenSec <= 0 || lenSec >= maxDurationMin * 60) {
        card.classList.add('youdesc-filtered-out');
        return;
      }
    }

    card.classList.remove('youdesc-filtered-out');
  }

  function applyFiltersAll() {
    document.querySelectorAll(CARD_SELECTOR).forEach((card) => {
      applyFiltersToCard(card);
    });
  }

  async function loadDescriptionForCard(card, videoId) {
    const box = card.querySelector('.youdesc-box');
    if (!box || box.dataset.loaded === 'true' || box.dataset.loading === 'true') {
      return;
    }

    box.dataset.loading = 'true';
    try {
      const info = await window.YouDescriptionFetcher.getVideoInfo(videoId);
      box.dataset.loaded = 'true';
      box.dataset.fullText = info.text || '';
      if (info.viewCount != null) box.dataset.viewCount = String(info.viewCount);
      if (info.likeCount != null) box.dataset.likeCount = String(info.likeCount);
      if (info.lengthSeconds != null) box.dataset.lengthSeconds = String(info.lengthSeconds);
      if (
        typeof info.viewCount === 'number' &&
        typeof info.likeCount === 'number' &&
        info.viewCount > 0 &&
        info.likeCount > 0
      ) {
        box.dataset.likeRate = String((info.likeCount / info.viewCount) * 100);
      } else {
        box.dataset.likeRate = '';
      }
      renderBoxContent(box, info);
      applyFiltersToCard(card);
    } catch {
      box.innerHTML = '';
      const errEl = document.createElement('span');
      errEl.className = 'youdesc-empty';
      errEl.textContent = t('errorDesc');
      box.appendChild(errEl);
    } finally {
      delete box.dataset.loading;
    }
  }

  function ensureCardBox(card) {
    const videoId = extractVideoId(card);
    if (!videoId) return;

    const existingBox = card.querySelector('.youdesc-box');
    if (existingBox && existingBox.dataset.videoId === videoId) {
      return;
    }
    if (existingBox) {
      existingBox.remove();
    }

    const mountTarget = findMountTarget(card);
    if (!mountTarget) return;

    const box = document.createElement('div');
    box.className = 'youdesc-box';
    box.dataset.videoId = videoId;

    const loadingEl = document.createElement('span');
    loadingEl.className = 'youdesc-loading';
    loadingEl.textContent = t('loadingDesc');
    box.appendChild(loadingEl);

    mountTarget.appendChild(box);
    card.dataset.youdescVideoId = videoId;

    if (observer) {
      observer.observe(card);
    }
  }

  function scanCards() {
    if (!chrome?.runtime?.id) return;
    if (!currentSettings.rssMode || !isSupportedPage()) return;

    const cards = Array.from(document.querySelectorAll(CARD_SELECTOR));
    const BATCH = 15;
    let index = 0;

    function processBatch() {
      const end = Math.min(index + BATCH, cards.length);
      for (; index < end; index++) {
        ensureCardBox(cards[index]);
      }
      if (index < cards.length) {
        requestAnimationFrame(processBatch);
      }
    }

    if (cards.length > 0) {
      requestAnimationFrame(processBatch);
    }
  }

  function scheduleScan() {
    if (scanTimer) clearTimeout(scanTimer);
    scanTimer = setTimeout(() => {
      scanTimer = null;
      scanCards();
    }, 200);
  }

  function refreshAllRenderedSnippets() {
    const boxes = document.querySelectorAll('.youdesc-box[data-loaded="true"]');
    boxes.forEach((box) => {
      renderBoxContent(box, {
        text: box.dataset.fullText || '',
        viewCount: box.dataset.viewCount != null ? Number(box.dataset.viewCount) : null,
        likeCount: box.dataset.likeCount != null ? Number(box.dataset.likeCount) : null,
        lengthSeconds: box.dataset.lengthSeconds != null ? Number(box.dataset.lengthSeconds) : null
      });
    });
  }

  function setupIntersectionObserver() {
    observer = new IntersectionObserver(
      (entries) => {
        if (!chrome?.runtime?.id) {
          observer.disconnect();
          return;
        }
        if (!currentSettings.rssMode || !isSupportedPage()) return;
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const card = entry.target;
          const videoId = card.dataset.youdescVideoId;
          if (videoId) {
            observer.unobserve(card);
            loadDescriptionForCard(card, videoId);
          }
        }
      },
      { rootMargin: '250px 0px' }
    );
  }

  function setupDomObserver() {
    const domObserver = new MutationObserver(() => {
      if (!chrome?.runtime?.id) {
        domObserver.disconnect();
        return;
      }
      if (currentSettings.rssMode && isSupportedPage()) {
        scheduleScan();
      }
    });
    domObserver.observe(document.body, {
      childList: true,
      subtree: true
    });
  }

  function isEditableElement(el) {
    if (!el) return false;
    const tag = el.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
    if (el.isContentEditable) return true;
    return Boolean(el.closest?.('[contenteditable="true"]'));
  }

  function findTitleLink(card) {
    return (
      card.querySelector('h3 a[href*="/watch?v="]') ||
      card.querySelector('#meta a[href*="/watch?v="]') ||
      card.querySelector('.yt-lockup-metadata-view-model__text-container a[href*="/watch?v="]') ||
      card.querySelector('a#video-title-link') ||
      card.querySelector('a#video-title')
    );
  }

  function getNavigableEntries() {
    const cards = Array.from(document.querySelectorAll(CARD_SELECTOR));
    const entries = [];
    for (const card of cards) {
      if (card.offsetParent === null) continue;
      if (card.closest('ytd-rich-section-renderer')) continue;
      const link = findTitleLink(card);
      if (link && link.offsetParent !== null) {
        entries.push({ card, link });
      }
    }
    return entries;
  }

  function setupKeyboardNavigation() {
    window.addEventListener(
      'keydown',
      (e) => {
        if (!currentSettings.rssMode || !isSupportedPage()) return;
        if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;

        const key = e.key.toLowerCase();
        if (key !== 'j' && key !== 'k' && key !== 'o') return;

        const active = document.activeElement;
        if (isEditableElement(active) || isEditableElement(active?.shadowRoot?.activeElement)) {
          return;
        }

        const entries = getNavigableEntries();
        if (entries.length === 0) return;

        const currentIdx = entries.findIndex(
          ({ card, link }) => link === active || card.contains(active) || card.classList.contains('youdesc-focused')
        );

        if (key === 'o') {
          if (currentIdx === -1) return;
          const current = entries[currentIdx];
          const moreBtn = current.card.querySelector('.youdesc-more-btn');
          if (!moreBtn) return;

          e.preventDefault();
          e.stopPropagation();
          moreBtn.click();
          return;
        }

        e.preventDefault();
        e.stopPropagation();

        let nextIdx = 0;
        if (currentIdx === -1) {
          nextIdx = 0;
        } else if (key === 'j') {
          nextIdx = Math.min(currentIdx + 1, entries.length - 1);
        } else {
          nextIdx = Math.max(currentIdx - 1, 0);
        }

        document.querySelectorAll('.youdesc-focused').forEach((el) => {
          el.classList.remove('youdesc-focused');
        });

        const target = entries[nextIdx];
        target.card.classList.add('youdesc-focused');
        target.link.focus({ preventScroll: true });
        target.card.scrollIntoView({ behavior: 'smooth', block: 'center' });
      },
      true
    );
  }

  async function init() {
    const { settings = DEFAULT_SETTINGS } = await chrome.storage.local.get('settings');
    currentSettings = { ...DEFAULT_SETTINGS, ...settings };

    applyRootAttributes();
    setupIntersectionObserver();
    setupDomObserver();
    setupKeyboardNavigation();
    scanCards();

    window.addEventListener('yt-navigate-finish', () => {
      applyRootAttributes();
      scheduleScan();
    });

    chrome.storage.onChanged.addListener((changes, areaName) => {
      if (areaName !== 'local') return;

      if (changes.settings?.newValue) {
        const prevLen = currentSettings.snippetLength;
        const prevMinRate = currentSettings.minLikeRate;
        const prevMaxDuration = currentSettings.maxDurationMinutes;
        currentSettings = { ...DEFAULT_SETTINGS, ...changes.settings.newValue };
        applyRootAttributes();
        if (currentSettings.rssMode) {
          scheduleScan();
        }
        if (prevLen !== currentSettings.snippetLength) {
          refreshAllRenderedSnippets();
        }
        if (
          prevMinRate !== currentSettings.minLikeRate ||
          prevMaxDuration !== currentSettings.maxDurationMinutes
        ) {
          applyFiltersAll();
        }
      }

      if (changes.descCache && Object.keys(changes.descCache.newValue || {}).length === 0) {
        window.YouDescriptionFetcher.clearMemoryCache();
      }
    });
  }

  if (document.body) {
    init();
  } else {
    document.addEventListener('DOMContentLoaded', init);
  }
})();
