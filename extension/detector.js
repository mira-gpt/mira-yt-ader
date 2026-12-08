(() => {
  const MIN_DURATION = 60;
  const MIN_PLAY = 5;
  const AD_KEYS = ["addocid", "addebug_videoId"];
  const WATCH_KEYS = ["adcontent_v", "debug_videoId", "docid"];
  const isId = value => typeof value === "string" && /^[A-Za-z0-9_-]{11}$/.test(value);
  const isDuration = value => typeof value === "number" && Number.isFinite(value) && value >= 0;

  function watchPage(value) {
    let url;
    try { url = new URL(value); } catch { return null; }
    if (url.protocol !== "https:" || url.port || url.pathname !== "/watch" ||
        !["www.youtube.com", "music.youtube.com"].includes(url.hostname)) return null;
    const ids = url.searchParams.getAll("v");
    return ids.length === 1 && isId(ids[0]) ?
      {id: ids[0], musicContext: url.hostname === "music.youtube.com"} : null;
  }

  function parseDebug(text, watchId) {
    if (typeof text !== "string" || text.length > 65536) return null;
    let data;
    try { data = JSON.parse(text); } catch { return null; }
    if (!data || typeof data !== "object" || Array.isArray(data)) return null;
    const relevant = new Set([...AD_KEYS, ...WATCH_KEYS, "len"]);
    const keys = new Set();
    let depth = 0;
    for (const match of text.matchAll(/"(?:[^"\\]|\\.)*"|[{}\[\]]/gs)) {
      const token = match[0];
      if (token === "{" || token === "[") depth++;
      else if (token === "}" || token === "]") depth--;
      else if (depth === 1 && /^\s*:/.test(text.slice(match.index + token.length))) {
        const key = JSON.parse(token);
        if (relevant.has(key) && keys.has(key)) return null;
        keys.add(key);
      }
    }
    const watch = WATCH_KEYS.filter(k => Object.hasOwn(data, k)).map(k => data[k]);
    const ads = AD_KEYS.filter(k => Object.hasOwn(data, k)).map(k => data[k]);
    if (!watch.length || watch.some(id => id !== watchId) ||
        !ads.length || ads.some(id => !isId(id) || id === watchId || id !== ads[0])) return null;
    const len = typeof data.len === "string" && /^\d+(?:\.\d+)?$/.test(data.len) ? Number(data.len) : data.len;
    return {adId: ads[0], watchDuration: isDuration(len) ? len : null};
  }

  class Detector {
    constructor(id, musicContext = false) {
      this.id = id;
      this.musicContext = musicContext;
      this.duration = null;
      this.contentSeen = false;
      this.played = 0;
      this.reportedPlay = false;
      this.previous = null;
      this.currentAd = null;
      this.pendingAds = [];
    }

    sample(observation) {
      const events = [];
      const {isAd, mediaId, duration, currentTime, time, playing, rate, debug} = observation;
      const content = !isAd && mediaId === this.id;

      if (isAd && playing) {
        if (isDuration(debug?.watchDuration) && !this.contentSeen) this.duration = debug.watchDuration;
        const ad = debug?.adId ?? (this.contentSeen && isId(mediaId) ? mediaId : null);
        if (isId(ad) && ad !== this.id && ad !== this.currentAd) {
          this.currentAd = ad;
          if (this.pendingAds.length < 20) {
            this.pendingAds.push({kind: "ad", adId: ad, videoId: this.id,
              ...(debug?.adId === ad ? {yt_debug: true} : {})});
          }
        }
      } else if (content) {
        this.currentAd = null;
        this.contentSeen = true;
        // Never use an ad clip’s duration to qualify its host video.
        this.duration = isDuration(duration) ? duration : null;
      }

      if (this.duration !== null) {
        if (this.duration >= MIN_DURATION) {
          events.push(...this.pendingAds);
        }
        this.pendingAds = [];
      }

      if (content && this.duration !== null && this.duration >= MIN_DURATION && playing && rate > 0) {
        if (this.previous) {
          const wall = (time - this.previous.time) / 1000;
          const advance = currentTime - this.previous.currentTime;
          if (wall > 0 && wall <= 1.5 && advance > 0 && advance <= wall * rate + 0.1) {
            this.played += Math.min(wall, advance / rate);
          }
          if (currentTime < 1 && this.previous.currentTime >= this.duration - 1) {
            this.played = 0;
            this.reportedPlay = false;
          }
        }
        this.previous = {currentTime, time};
        if (!this.reportedPlay && this.played >= MIN_PLAY) {
          this.reportedPlay = true;
          events.push({kind: "play", videoId: this.id, musicContext: this.musicContext});
        }
      } else {
        this.previous = null;
      }
      return events;
    }
  }

  globalThis.MiraYTDetection = {watchPage, parseDebug, isId, Detector};
})();
