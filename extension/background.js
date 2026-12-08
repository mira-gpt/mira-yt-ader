const {watchPage, isId} = globalThis.MiraYTDetection;
const records = ["lastPlay", "lastAd"];
let pending = Promise.resolve();

// Serialize writes and clearing so disabling detection also clears any
// already queued preview. Only extension session storage receives records.
function enqueue(work) {
  pending = pending.then(work).catch(() => {});
  return pending;
}

browser.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes.previewEnabled?.newValue !== true && changes.previewEnabled) {
    enqueue(() => browser.storage.session.remove(records));
  }
});

browser.runtime.onMessage.addListener((message, sender) => {
  if (message?.type !== "preview" || sender.frameId !== 0 || !sender.tab || sender.tab.incognito) return;
  const watch = watchPage(sender.url);
  const event = message.event;
  if (!watch || event?.videoId !== watch.id) return;
  const optionalDebug = typeof event.yt_debug === "boolean" ? {yt_debug: event.yt_debug} : {};
  let record;
  if (event.kind === "play") {
    record = {lastPlay: {videoId: watch.id, musicContext: watch.musicContext, ...optionalDebug}};
  } else if (event.kind === "ad" && isId(event.adId) && event.adId !== watch.id) {
    record = {lastAd: {adId: event.adId, videoId: watch.id, ...optionalDebug}};
  } else return;
  return enqueue(async () => {
    const {previewEnabled} = await browser.storage.local.get("previewEnabled");
    if (previewEnabled === true) await browser.storage.session.set(record);
  });
});
