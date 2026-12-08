const {watchPage, isId} = globalThis.MiraYTDetection;
const records = ["lastPlay", "lastAd"];
let pending = Promise.resolve();
const reported = new Set();

// Serialize writes and clearing so disabling preview also clears queued records.
function enqueue(work) {
  pending = pending.then(work).catch(() => {});
  return pending;
}

browser.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes.previewEnabled?.newValue !== true && changes.previewEnabled) {
    enqueue(() => browser.storage.session.remove(records));
  }
  if (area === "local" && changes.reportAdsEnabled?.newValue !== true && changes.reportAdsEnabled) {
    enqueue(() => browser.storage.session.remove("lastReportStatus"));
  }
});

async function reportAd({adId, videoId}, reportAccount) {
  const {endpoint, consent, accountConsent} = globalThis.MiraYTReports;
  const key = `${reportAccount?.user_name ?? ""}:${adId}:${videoId}`;
  if (reported.has(key) || !await browser.permissions.contains(consent)) return;
  const body = {ad_id: adId, video_id: videoId};
  const headers = {"Content-Type": "application/json"};
  if (reportAccount) {
    if (!await browser.permissions.contains(accountConsent)) {
      await browser.storage.session.set({lastReportStatus: "Account consent required"});
      return;
    }
    body.user_name = reportAccount.user_name;
    headers["X-YT-Token"] = reportAccount.token;
  }
  let status = "Could not send";
  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      credentials: "omit",
      referrerPolicy: "no-referrer",
      redirect: "error",
      signal: AbortSignal.timeout(15000),
    });
    if (response.ok && (await response.json()).status === "accepted") {
      status = "Accepted";
      if (reported.size >= 300) reported.delete(reported.values().next().value);
      reported.add(key);
    } else if (response.status === 503) status = "Reporting unavailable on Mogwai";
    else if (response.status === 429) status = "Mogwai rate limit reached";
    else if (response.status === 422) status = "YouTube metadata unavailable";
    else if (response.status === 401) status = "Username or token rejected";
  } catch { /* No retry queue or request details are stored. */ }
  await browser.storage.session.set({lastReportStatus: status});
}

browser.runtime.onMessage.addListener((message, sender) => {
  if (message?.type !== "preview" || sender.frameId !== 0 || !sender.tab || sender.tab.incognito) return;
  const watch = watchPage(sender.url);
  const event = message.event;
  if (!watch || event?.videoId !== watch.id) return;
  let record;
  if (event.kind === "play") {
    record = {lastPlay: {videoId: watch.id, musicContext: watch.musicContext}};
  } else if (event.kind === "ad" && isId(event.adId) && event.adId !== watch.id) {
    record = {lastAd: {adId: event.adId, videoId: watch.id}};
  } else return;
  return enqueue(async () => {
    const {previewEnabled, reportAdsEnabled, reportAccount, anonymousReports} =
      await browser.storage.local.get(["previewEnabled", "reportAdsEnabled", "reportAccount", "anonymousReports"]);
    if (previewEnabled === true) await browser.storage.session.set(record);
    if (reportAdsEnabled === true && record.lastAd) {
      await reportAd(record.lastAd, anonymousReports === true ? undefined : reportAccount);
    }
  });
});
