const enabled = document.getElementById("enabled");
const play = document.getElementById("play");
const ad = document.getElementById("ad");
const report = document.getElementById("report");
const reportStatus = document.getElementById("report-status");
const {consent} = globalThis.MiraYTReports;

async function refresh() {
  const {previewEnabled, reportAdsEnabled} = await browser.storage.local.get(["previewEnabled", "reportAdsEnabled"]);
  const {lastPlay, lastAd, lastReportStatus} = await browser.storage.session.get(["lastPlay", "lastAd", "lastReportStatus"]);
  enabled.checked = previewEnabled === true;
  enabled.disabled = false;
  report.checked = reportAdsEnabled === true && await browser.permissions.contains(consent);
  report.disabled = false;
  play.textContent = previewEnabled && lastPlay ? `${lastPlay.videoId}${lastPlay.musicContext ? " (YouTube Music)" : ""}` : "—";
  ad.textContent = previewEnabled && lastAd ? `${lastAd.adId} on ${lastAd.videoId}` : "—";
  reportStatus.textContent = report.checked ? lastReportStatus || "Waiting for an ad" : "Off";
}

enabled.addEventListener("change", () => browser.storage.local.set({previewEnabled: enabled.checked}));
document.getElementById("open-account").addEventListener("click", () => {
  browser.runtime.openOptionsPage().catch(() => {
    reportStatus.textContent = "Open YT Ader’s Options from Firefox’s Add-ons Manager.";
  });
});
report.addEventListener("change", async () => {
  if (!report.checked) {
    await browser.storage.local.set({reportAdsEnabled: false});
    return;
  }
  try {
    const granted = await browser.permissions.request(consent);
    await browser.storage.local.set({reportAdsEnabled: granted});
  } catch {
    await browser.storage.local.set({reportAdsEnabled: false});
  }
  await refresh();
});
browser.storage.onChanged.addListener(refresh);
browser.permissions.onRemoved.addListener(refresh);
refresh();
