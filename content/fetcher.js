(() => {
  const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
  const MAX_CACHE_ENTRIES = 500;
  const MAX_CONCURRENCY = 2;
  const REQUEST_DELAY_MS = 150;

  const memoryCache = new Map();
  const inFlight = new Map();
  const queue = [];
  let activeCount = 0;
  let storageLoaded = false;
  let storageFlushTimer = null;

  async function ensureStorageLoaded() {
    if (storageLoaded) return;
    storageLoaded = true;
    try {
      const { descCache = {} } = await chrome.storage.local.get('descCache');
      const now = Date.now();
      for (const [videoId, entry] of Object.entries(descCache)) {
        if (
          entry &&
          typeof entry.text === 'string' &&
          'viewCount' in entry &&
          'lengthSeconds' in entry &&
          now - (entry.ts || 0) < CACHE_TTL_MS
        ) {
          memoryCache.set(videoId, entry);
        }
      }
    } catch {
      // Ignore storage read errors if extension context invalidated
    }
  }

  function scheduleStorageFlush() {
    if (storageFlushTimer) return;
    storageFlushTimer = setTimeout(async () => {
      storageFlushTimer = null;
      try {
        const entries = Array.from(memoryCache.entries())
          .sort((a, b) => (b[1].ts || 0) - (a[1].ts || 0))
          .slice(0, MAX_CACHE_ENTRIES);
        const obj = Object.fromEntries(entries);
        await chrome.storage.local.set({ descCache: obj });
      } catch {
        // Ignore storage write errors
      }
    }, 800);
  }

  /**
   * Extract a balanced JSON object literal starting right after `marker`.
   */
  function extractJsonObject(html, marker) {
    const idx = html.indexOf(marker);
    if (idx === -1) return null;
    const start = html.indexOf('{', idx + marker.length);
    if (start === -1) return null;

    let depth = 0;
    let inString = false;
    let escaped = false;

    for (let i = start; i < html.length; i++) {
      const ch = html[i];
      if (inString) {
        if (escaped) {
          escaped = false;
        } else if (ch === '\\') {
          escaped = true;
        } else if (ch === '"') {
          inString = false;
        }
        continue;
      }

      if (ch === '"') {
        inString = true;
      } else if (ch === '{') {
        depth++;
      } else if (ch === '}') {
        depth--;
        if (depth === 0) {
          try {
            return JSON.parse(html.slice(start, i + 1));
          } catch {
            return null;
          }
        }
      }
    }
    return null;
  }

  function decodeHtmlEntities(str) {
    const textarea = document.createElement('textarea');
    textarea.innerHTML = str;
    return textarea.value;
  }

  function parseCompactCount(str) {
    if (typeof str === 'number' && Number.isFinite(str)) return str;
    if (typeof str !== 'string') return null;
    const cleaned = str.replace(/,/g, '').trim();
    if (/^\d+$/.test(cleaned)) {
      return Number(cleaned);
    }
    const enMatch = cleaned.match(/^([\d.]+)\s*([KMB])$/i);
    if (enMatch) {
      const num = parseFloat(enMatch[1]);
      const mult = { K: 1e3, M: 1e6, B: 1e9 }[enMatch[2].toUpperCase()];
      return Math.round(num * mult);
    }
    const jaMatch = cleaned.match(/^([\d.]+)\s*(万|億)$/);
    if (jaMatch) {
      const num = parseFloat(jaMatch[1]);
      const mult = jaMatch[2] === '万' ? 1e4 : 1e8;
      return Math.round(num * mult);
    }
    return null;
  }

  function extractLikeCountFromHtml(html) {
    const directMatch = html.match(/"likeCount":\s*"?(\d+)"?/);
    if (directMatch) {
      return Number(directMatch[1]);
    }

    const likeButtonMatch = html.match(
      /"likeButtonViewModel":\s*\{[\s\S]{0,1500}?"accessibilityText":\s*"([^"]+)"/
    );
    if (likeButtonMatch) {
      const numMatch = likeButtonMatch[1].match(/([\d,]+)/);
      if (numMatch) {
        return Number(numMatch[1].replace(/,/g, ''));
      }
    }

    const factoidMatch = html.match(
      /"factoidRenderer":\s*\{\s*"value":\s*\{\s*"simpleText":\s*"([^"]+)"\s*\},\s*"label":\s*\{\s*"simpleText":\s*"(?:Likes|高評価)"/
    );
    if (factoidMatch) {
      return parseCompactCount(factoidMatch[1]);
    }

    return null;
  }

  function extractVideoInfoFromHtml(html) {
    let text = '';
    let viewCount = null;
    let lengthSeconds = null;

    const markers = [
      'var ytInitialPlayerResponse = ',
      'ytInitialPlayerResponse = '
    ];

    for (const marker of markers) {
      const data = extractJsonObject(html, marker);
      const details = data?.videoDetails;
      if (details) {
        if (typeof details.shortDescription === 'string') {
          text = details.shortDescription;
        }
        if (details.viewCount != null) {
          const parsedViews = Number(details.viewCount);
          if (Number.isFinite(parsedViews) && parsedViews >= 0) {
            viewCount = parsedViews;
          }
        }
        if (details.lengthSeconds != null) {
          const parsedLen = Number(details.lengthSeconds);
          if (Number.isFinite(parsedLen) && parsedLen > 0) {
            lengthSeconds = parsedLen;
          }
        }
        break;
      }
    }

    if (!text) {
      const metaMatch =
        html.match(/<meta\s+name="description"\s+content="([^"]*)"/i) ||
        html.match(/<meta\s+property="og:description"\s+content="([^"]*)"/i);

      if (metaMatch && metaMatch[1]) {
        text = decodeHtmlEntities(metaMatch[1]);
      }
    }

    const likeCount = extractLikeCountFromHtml(html);

    return { text, viewCount, likeCount, lengthSeconds };
  }

  async function fetchVideoInfo(videoId) {
    const url = `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`;
    const response = await fetch(url, {
      credentials: 'omit',
      headers: {
        Accept: 'text/html'
      }
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const html = await response.text();
    return extractVideoInfoFromHtml(html);
  }

  function processQueue() {
    while (activeCount < MAX_CONCURRENCY && queue.length > 0) {
      const task = queue.shift();
      activeCount++;
      (async () => {
        try {
          const info = await fetchVideoInfo(task.videoId);
          const entry = {
            text: info.text,
            viewCount: info.viewCount,
            likeCount: info.likeCount,
            lengthSeconds: info.lengthSeconds,
            ts: Date.now()
          };
          memoryCache.set(task.videoId, entry);
          scheduleStorageFlush();
          task.resolve(info);
        } catch (err) {
          task.reject(err);
        } finally {
          inFlight.delete(task.videoId);
          setTimeout(() => {
            activeCount--;
            processQueue();
          }, REQUEST_DELAY_MS);
        }
      })();
    }
  }

  async function getVideoInfo(videoId) {
    if (!videoId) return { text: '', viewCount: null, likeCount: null, lengthSeconds: null };
    await ensureStorageLoaded();

    const cached = memoryCache.get(videoId);
    if (cached && Date.now() - cached.ts < CACHE_TTL_MS) {
      return {
        text: cached.text,
        viewCount: cached.viewCount ?? null,
        likeCount: cached.likeCount ?? null,
        lengthSeconds: cached.lengthSeconds ?? null
      };
    }

    if (inFlight.has(videoId)) {
      return inFlight.get(videoId);
    }

    const promise = new Promise((resolve, reject) => {
      queue.push({ videoId, resolve, reject });
      processQueue();
    });

    inFlight.set(videoId, promise);
    return promise;
  }

  function clearMemoryCache() {
    memoryCache.clear();
  }

  window.YouDescriptionFetcher = {
    getVideoInfo,
    clearMemoryCache
  };
})();
