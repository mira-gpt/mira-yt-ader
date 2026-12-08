(() => {
  if (browser.extension?.inIncognitoContext) return;
  const {watchPage, parseDebug, isId, Detector} = globalThis.MiraYTDetection;
  let interval = null;
  let detector = null;

  // These are probes of undocumented YouTube methods, not a browser API.
  // Only copied primitives leave this adapter; never save the debug payload.
  function readPlayer(player, watchId, isAd) {
    let mediaId = null, debug = null;
    try {
      const id = player.wrappedJSObject?.getVideoData?.()?.video_id;
      if (isId(id)) mediaId = id;
    } catch { /* unavailable player signal */ }
    if (isAd) {
      try {
        // The current player's Copy debug info menu calls getDebugText(true).
        // Fetch the same text without invoking the menu or touching clipboard.
        debug = parseDebug(player.wrappedJSObject?.getDebugText?.(true), watchId);
      } catch { /* absent or unreadable diagnostics */ }
    }
    return {mediaId, debug};
  }

  function sample() {
    const watch = watchPage(location.href);
    if (!watch) {
      detector = null;
      return;
    }
    if (detector?.id !== watch.id) detector = new Detector(watch.id, watch.musicContext);
    const player = document.getElementById("movie_player");
    const video = player?.querySelector("video.html5-main-video");
    if (!video) return;
    const isAd = player.classList.contains("ad-showing") || player.classList.contains("ad-interrupting");
    const playing = !video.paused && !video.ended && !video.seeking && video.readyState >= 2;
    const {mediaId, debug} = readPlayer(player, watch.id, isAd && playing);
    for (const event of detector.sample({
      isAd, mediaId, debug, duration: video.duration, currentTime: video.currentTime,
      playing,
      rate: video.playbackRate, time: performance.now(),
    })) browser.runtime.sendMessage({type: "preview", event}).catch(() => {});
  }

  function setEnabled(enabled) {
    if (enabled === true && interval === null) interval = setInterval(sample, 250);
    else if (enabled !== true && interval !== null) {
      clearInterval(interval);
      interval = null;
      detector = null;
    }
  }

  let revision = 0;
  let previewEnabled = false, reportAdsEnabled = false;
  function updateOptions(options) {
    if (Object.hasOwn(options, "previewEnabled")) previewEnabled = options.previewEnabled === true;
    if (Object.hasOwn(options, "reportAdsEnabled")) reportAdsEnabled = options.reportAdsEnabled === true;
    setEnabled(previewEnabled || reportAdsEnabled);
  }
  browser.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && (changes.previewEnabled || changes.reportAdsEnabled)) {
      revision++;
      updateOptions(Object.fromEntries(Object.entries(changes).map(([key, value]) => [key, value.newValue])));
    }
  });
  browser.storage.local.get(["previewEnabled", "reportAdsEnabled"]).then(options => {
    if (!revision) updateOptions(options);
  }).catch(() => {});
})();
