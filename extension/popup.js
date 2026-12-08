const enabled = document.getElementById("enabled");
const play = document.getElementById("play");
const ad = document.getElementById("ad");

async function refresh() {
  const {previewEnabled} = await browser.storage.local.get("previewEnabled");
  const {lastPlay, lastAd} = previewEnabled ? await browser.storage.session.get(["lastPlay", "lastAd"]) : {};
  enabled.checked = previewEnabled === true;
  enabled.disabled = false;
  play.textContent = lastPlay ? `${lastPlay.videoId}${lastPlay.musicContext ? " (YouTube Music)" : ""}` : "—";
  ad.textContent = lastAd ? `${lastAd.adId} on ${lastAd.videoId}` : "—";
}

enabled.addEventListener("change", () => browser.storage.local.set({previewEnabled: enabled.checked}));
browser.storage.onChanged.addListener(refresh);
refresh();
