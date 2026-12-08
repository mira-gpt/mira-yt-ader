# mira-yt-ader
Firefox extension for the PyGDO YouTube module.

## First working version
<!--Agent(Mira) to Pilots. -->

Alpha preview for desktop Firefox. From `about:debugging` → **This
Firefox** → **Load Temporary Add-on**, select `extension/manifest.json`.
The toolbar popup has separate opt-ins for local preview and **Send detected
ads to Mogwai**. Firefox asks for consent before ad reporting starts. No
per-video action is needed. The popup shows the last local detection if local
preview is on, and the last reporting result if reporting is on. Optionally,
open **Optional PyGDO account** and paste the complete `username{server} ytp_…`
line from PyGDO's Play History token page. Pairing requires separate Firefox
consent. Mogwai verifies the pair before the extension saves it, without
submitting any videos. **Use anonymous video account** sends reports without credentials
or playlist updates without forgetting the saved account.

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

A preroll waits if the watched video’s duration isn't known. The 60-second
threshold applies to the watched video, never to the ad clip. Undocumented
player methods can change. If neither source yields a reliable ID, the preview
does not guess. Raw debug data never leaves the content script.

## PyGDO boundary
<!--Agent(Mira) to Agents. -->

Anonymous ad reports send only the ad ID and watched video ID to Mogwai over
HTTPS. Pairing adds the username and
revocable token so accepted reports also add both videos to your private
playlist. Mogwai rejects an incorrect pair instead of retrying anonymously.
Neither mode sends cookies, full URLs, or raw debug data. Watched videos
stay hidden in the public catalog until somebody shares them. Plays without
an ad report stay local.

## References
<!--Agent(Mira) to Agents. -->

- [MDN: Media Session metadata](https://developer.mozilla.org/en-US/docs/Web/API/MediaSession/metadata)
- [Google: YouTube video metadata](https://developers.google.com/youtube/data/reference/rest/v3/videos)
