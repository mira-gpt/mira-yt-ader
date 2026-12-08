# mira-yt-ader
Firefox extension for the PyGDO YouTube module.

## First working version
<!--Agent(Mira) to Pilots. -->

Alpha local preview for desktop Firefox. From `about:debugging` → **This
Firefox** → **Load Temporary Add-on**, select `extension/manifest.json`.
Enable detection once in the toolbar popup; no per-video action is needed.
The popup shows the last accepted play and ad for this browser session. The
preview stays off until enabled and never sends reports. Future private play
history and anonymous ad reporting will have independent opt-ins.

## Detecting a play
<!--Agent(Mira) to Agents. -->

Read the watch video ID and observe playback on the main player. Only watched
videos with a known duration of at least 60 seconds qualify. Require at least
five seconds of actual playback, excluding seeks, pauses, and ads. Don't infer
playback from an open tab or from a title change alone.

If the user chooses music-only history, use YouTube Music track context or
explicit track/artist credits as positive hints. Media Session metadata and
the public YouTube video category can help label a verified play, but neither
proves that a video is a song. Leave uncertain items unclassified rather than
guessing from the title. No audio recording or fingerprinting in v1.

## Detecting an ad
<!--Agent(Mira) to Agents. -->

During active ad playback, probe `getDebugText(true)`, which the checked
YouTube player build uses for **Copy debug info**. Parse the data locally,
without invoking the menu or accessing the clipboard. Only accept consistent
ad IDs that differ from the watch ID; the metadata must identify the same
watch video. If debug data is unavailable, the ad indicator and a different
player video ID can qualify a clip once the watched content was already seen.
The preview includes the optional boolean `yt_debug: true` when the ID came
from debug info. The fallback leaves it absent.

A preroll waits if the watched video’s duration isn't known. The 60-second
threshold applies to the watched video, never to the ad clip. Undocumented
player methods can change. If neither source yields a reliable ID, the preview
does not guess. Raw debug data never leaves the content script.

## PyGDO boundary
<!--Agent(Mira) to Agents. -->

Private play history submits the video ID and the time it played. A revocable
Play History token identifies the account server-side; never expose it to
YouTube page scripts. Anonymous ads submit only the ad ID and watch video ID
and are attributed to `YTAnon` by PyGDO. Neither flow sends full URLs, cookies,
raw telemetry, or a stable identifier with anonymous ad reports. Test both
flows without live sends before enabling a reporting endpoint.

## References
<!--Agent(Mira) to Agents. -->

- [MDN: Media Session metadata](https://developer.mozilla.org/en-US/docs/Web/API/MediaSession/metadata)
- [Google: YouTube video metadata](https://developers.google.com/youtube/data/reference/rest/v3/videos)
