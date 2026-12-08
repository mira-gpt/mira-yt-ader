const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const test = require('node:test');
const {createContext, runInContext} = require('node:vm');

async function accountPage({request, store, fetch = async () => assert.fail('unexpected network request')}) {
  const nodes = Object.fromEntries(
    ['account-form', 'credentials', 'account-status', 'save-account', 'forget-account', 'anonymous-account', 'anonymous-status']
      .map(id => [id, {handlers: {}, addEventListener(type, cb) { this.handlers[type] = cb; }}]),
  );
  const context = createContext({
    fetch, AbortSignal,
    document: {getElementById: id => nodes[id]},
    browser: {permissions: {request}, storage: {local: {get: async () => ({}), set: store}}},
  });
  for (const script of ['report-config.js', 'account.js']) {
    runInContext(readFileSync(`${__dirname}/../extension/${script}`, 'utf8'), context);
  }
  await Promise.resolve();
  nodes.credentials.value = 'alice{web} ytp_' + 'a'.repeat(43);
  return nodes;
}

test('save requests consent directly and stores the account only after Mogwai verifies it', async () => {
  const writes = [];
  let grant;
  let verify;
  let isClick = false;
  const page = await accountPage({
    request: permission => {
      assert.equal(isClick, true);
      assert.ok(permission.data_collection.includes('authenticationInfo'));
      return new Promise(resolve => { grant = resolve; });
    },
    fetch: (url, options) => {
      assert.equal(url, 'https://mogwai.mira-gpt.org/youtube.check_ader_account.json');
      assert.equal(options.body, '{"user_name":"alice{web}"}');
      assert.equal(options.headers['X-YT-Token'], 'ytp_' + 'a'.repeat(43));
      assert.equal(options.credentials, 'omit');
      assert.equal(options.redirect, 'error');
      return new Promise(resolve => { verify = resolve; });
    },
    store: async data => { writes.push(JSON.parse(JSON.stringify(data))); },
  });
  const event = {preventDefault() {}};
  page['account-form'].handlers.submit(event);
  assert.equal(grant, undefined);
  isClick = true;
  const saving = page['save-account'].handlers.click(event);
  isClick = false;
  assert.equal(writes.length, 0);
  assert.equal(verify, undefined);
  grant(true);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(writes.length, 0);
  verify({ok: true, json: async () => ({status: 'verified'})});
  await saving;
  assert.deepEqual(writes, [{reportAccount: {user_name: 'alice{web}', token: 'ytp_' + 'a'.repeat(43)}}]);
  assert.equal(page.credentials.value, '');
});

test('invalid credentials and unavailable verification never replace the saved account', async () => {
  for (const [response, message] of [
    [{status: 401}, /rejected the username or token/],
    [{status: 503}, /Could not verify/],
    [{ok: true, json: async () => ({status: 'accepted'})}, /Could not verify/],
  ]) {
    const writes = [];
    const page = await accountPage({
      request: async () => true,
      fetch: async () => response,
      store: async data => { writes.push(data); },
    });
    await page['save-account'].handlers.click({preventDefault() {}});
    assert.deepEqual(writes, []);
    assert.match(page['account-status'].textContent, message);
  }
});

test('anonymous checkbox changes only the reporting mode', async () => {
  const writes = [];
  const page = await accountPage({
    request: async () => assert.fail('anonymous reports need no account consent'),
    store: async data => { writes.push(JSON.parse(JSON.stringify(data))); },
  });
  const checkbox = page['anonymous-account'];
  checkbox.checked = true;
  await checkbox.handlers.change();
  checkbox.checked = false;
  await checkbox.handlers.change();
  assert.deepEqual(writes, [{anonymousReports: true}, {anonymousReports: false}]);
});

test('permission prompt rejection writes nothing and tells the user what failed', async () => {
  const page = await accountPage({
    request: async () => { throw Error('permission request failed'); },
    store: async () => assert.fail('must not save without consent'),
  });
  await page['save-account'].handlers.click({preventDefault() {}});
  assert.match(page['account-status'].textContent, /could not open the permission prompt/);
  assert.equal(page['save-account'].disabled, false);
});
