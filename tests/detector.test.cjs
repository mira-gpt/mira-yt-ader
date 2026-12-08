const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {test} = require('node:test');
const {createContext, runInContext} = require('node:vm');

require('../extension/detector.js');
const {watchPage, parseDebug, Detector} = globalThis.MiraYTDetection;
const videoId = 'Zi16o7cgNa8';
const adId = 'aLGBKqODZZg';
const watch = `https://www.youtube.com/watch?v=${videoId}`;
const ad = {kind: 'ad', adId, videoId};
const rawDebug = JSON.stringify({addocid: adId, addebug_videoId: adId, adcontent_v: videoId,
  docid: videoId, len: '243', adlen: '6.021', cpn: 'never-forward-this'});
const sample = values => ({isAd: false, mediaId: videoId, duration: 60, currentTime: 0,
  time: 0, rate: 1, playing: true, ...values});

test('only canonical HTTPS watch pages are sampled', () => {
  assert.deepEqual(watchPage(watch), {id: videoId, musicContext: false});
  assert.deepEqual(watchPage(watch.replace('www.', 'music.')), {id: videoId, musicContext: true});
  for (const url of [watch.replace('youtube.com', 'youtube.com.evil.test'), watch.replace('https', 'http'),
    watch.replace('/watch', '/shorts'), `${watch}&v=${videoId}`, 'not a URL']) assert.equal(watchPage(url), null);
});

test('debug parsing accepts only an unambiguous ad for the current video', () => {
  assert.deepEqual(parseDebug(rawDebug, videoId), {adId, watchDuration: 243});
  for (const input of ['{}', 'null', '[]', 'broken', JSON.stringify({addocid: adId, docid: adId}),
    JSON.stringify({addocid: videoId, docid: videoId}), JSON.stringify({addocid: 'bad', docid: videoId}),
    `{"addocid":"${adId}","\u0061ddocid":"${adId}","docid":"${videoId}"}`]) {
    assert.equal(parseDebug(input, videoId), null);
  }
});

test('a short ad qualifies on a long host; 59 seconds does not', () => {
  const adSample = sample({isAd: true, mediaId: adId, duration: 6, debug: {adId, watchDuration: 243}});
  const detector = new Detector(videoId);
  assert.deepEqual(detector.sample(adSample), [ad]);
  assert.deepEqual(detector.sample(adSample), []);
  const short = new Detector(videoId);
  assert.deepEqual(short.sample({...adSample, debug: {adId, watchDuration: 59}}), []);
});

test('a preroll without main duration waits for the actual host video', () => {
  const preroll = sample({isAd: true, mediaId: adId, duration: 6, debug: {adId, watchDuration: null}});
  for (const [duration, expected] of [[60, [ad]], [59, []]]) {
    const detector = new Detector(videoId);
    assert.deepEqual(detector.sample(preroll), []);
    assert.deepEqual(detector.sample(sample({duration})), expected);
  }
});

test('a different player ID only counts during active ad playback', () => {
  const detector = new Detector(videoId);
  detector.sample(sample());
  assert.deepEqual(detector.sample(sample({mediaId: adId})), []);
  assert.deepEqual(detector.sample(sample({mediaId: adId, isAd: true, playing: false})), []);
  assert.deepEqual(detector.sample(sample({mediaId: adId, isAd: true})), [ad]);
});

test('history needs five seconds of actual playback on an eligible video', () => {
  for (const [duration, expected] of [[60, [{kind: 'play', videoId, musicContext: false}]], [59, []]]) {
    const detector = new Detector(videoId);
    detector.sample(sample({duration}));
    assert.deepEqual(detector.sample(sample({duration, time: 250, currentTime: 40})), []); // seek
    const events = [];
    for (let i = 1; i <= 21; i++) {
      events.push(...detector.sample(sample({duration, time: (i + 1) * 250, currentTime: 40 + i / 4})));
    }
    assert.deepEqual(events, expected);
  }
});

test('the watch script samples debug info automatically only after opt-in', async () => {
  let tick, onChange, calls = [];
  const output = [];
  const context = createContext({URL, location: {href: watch}, performance: {now: () => 0},
    setInterval: fn => { tick = fn; return 1; }, clearInterval: () => { tick = null; },
    document: {getElementById: () => ({
      querySelector: () => ({duration: 6, currentTime: 0, readyState: 4, playbackRate: 1}),
      classList: {contains: name => name === 'ad-showing'},
      wrappedJSObject: {getDebugText: full => {calls.push(full); return rawDebug; }},
    })},
    browser: {storage: {local: {get: async () => ({})}, onChanged: {addListener: fn => {onChange = fn;}}},
      runtime: {sendMessage: async msg => output.push(JSON.parse(JSON.stringify(msg)))}}});
  for (const name of ['detector.js', 'watch.js']) {
    runInContext(readFileSync(`${__dirname}/../extension/${name}`, 'utf8'), context);
  }
  await Promise.resolve();
  assert.equal(tick, undefined);
  onChange({previewEnabled: {newValue: true}}, 'local');
  tick();
  tick();
  assert.deepEqual(calls, [true, true]);
  assert.deepEqual(output, [{type: 'preview', event: ad}]);
  onChange({previewEnabled: {newValue: false}}, 'local');
  assert.equal(tick, null);
});

test('the preview drops debug flags and raw debug info', async () => {
  let onMessage;
  const output = [];
  const context = createContext({URL, browser: {storage: {
    onChanged: {addListener() {}}, local: {get: async () => ({previewEnabled: true})},
    session: {set: async value => output.push(JSON.parse(JSON.stringify(value)))},
  }, runtime: {onMessage: {addListener: listener => {onMessage = listener;}}}}});
  for (const name of ['detector.js', 'background.js']) {
    runInContext(readFileSync(`${__dirname}/../extension/${name}`, 'utf8'), context);
  }
  for (const value of [true, false, undefined, 'true']) {
    await onMessage({type: 'preview', event: {...ad, yt_debug: value, rawDebug}},
      {frameId: 0, url: watch, tab: {incognito: false}});
  }
  assert.deepEqual(output, [
    {lastAd: {adId, videoId}}, {lastAd: {adId, videoId}},
    {lastAd: {adId, videoId}}, {lastAd: {adId, videoId}},
  ]);
});

test('only opted-in ads reach Mogwai, with credentials only after separate account consent', async () => {
  let onMessage, optIn = false, consent = true, accountConsent = false, reportAccount, anonymousReports;
  const sent = [];
  const context = createContext({URL, AbortSignal,
    fetch: async (url, options) => {
      sent.push({url, credentials: options.credentials, redirect: options.redirect,
        token: options.headers['X-YT-Token'], body: JSON.parse(options.body)});
      return {ok: true, json: async () => ({status: 'accepted'})};
    },
    browser: {storage: {onChanged: {addListener() {}}, local: {get: async () => ({reportAdsEnabled: optIn, reportAccount, anonymousReports})},
      session: {set: async () => {}}}, permissions: {
        contains: async request => request.data_collection.includes('authenticationInfo') ? accountConsent : consent},
      runtime: {onMessage: {addListener: listener => {onMessage = listener;}}}}});
  for (const name of ['detector.js', 'report-config.js', 'background.js']) {
    runInContext(readFileSync(`${__dirname}/../extension/${name}`, 'utf8'), context);
  }
  const sender = {frameId: 0, url: watch, tab: {incognito: false}};
  const event = {...ad, yt_debug: true, rawDebug, token: 'never-forward'};
  await onMessage({type: 'preview', event}, sender);
  optIn = true;
  consent = false;
  await onMessage({type: 'preview', event}, sender);
  consent = true;
  await onMessage({type: 'preview', event: {kind: 'play', videoId}}, sender);
  await onMessage({type: 'preview', event}, {...sender, tab: {incognito: true}});
  assert.equal(sent.length, 0);
  await onMessage({type: 'preview', event}, sender);
  await onMessage({type: 'preview', event}, sender);
  assert.deepEqual(sent, [{
    url: 'https://mogwai.mira-gpt.org/youtube.ad_report.json',
    credentials: 'omit', redirect: 'error', token: undefined, body: {ad_id: adId, video_id: videoId},
  }]);
  reportAccount = {user_name: 'alice{web}', token: 'test-secret'};
  await onMessage({type: 'preview', event}, sender);
  assert.equal(sent.length, 1);
  accountConsent = true;
  await onMessage({type: 'preview', event}, sender);
  assert.deepEqual(sent[1], {
    url: 'https://mogwai.mira-gpt.org/youtube.ad_report.json',
    credentials: 'omit', redirect: 'error', token: 'test-secret',
    body: {ad_id: adId, video_id: videoId, user_name: 'alice{web}'},
  });
  anonymousReports = true;
  accountConsent = false;
  const otherAd = '0123456789A';
  await onMessage({type: 'preview', event: {...event, adId: otherAd}}, sender);
  assert.deepEqual(sent[2], {
    url: 'https://mogwai.mira-gpt.org/youtube.ad_report.json',
    credentials: 'omit', redirect: 'error', token: undefined,
    body: {ad_id: otherAd, video_id: videoId},
  });
});
