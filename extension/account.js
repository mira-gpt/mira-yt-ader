const form = document.getElementById("account-form");
const credentials = document.getElementById("credentials");
const accountStatus = document.getElementById("account-status");
const anonymous = document.getElementById("anonymous-account");
const anonymousStatus = document.getElementById("anonymous-status");
const save = document.getElementById("save-account");
const forget = document.getElementById("forget-account");
const {accountConsent, accountEndpoint} = globalThis.MiraYTReports;
const saved = name => `Account saved: ${name}.`;

async function verifyAccount(name, secret) {
  try {
    const response = await fetch(accountEndpoint, {
      method: "POST",
      headers: {"Content-Type": "application/json", "X-YT-Token": secret},
      body: JSON.stringify({user_name: name}),
      credentials: "omit",
      referrerPolicy: "no-referrer",
      redirect: "error",
      signal: AbortSignal.timeout(10000),
    });
    if (response.status === 401) return "Mogwai rejected the username or token. No account changes saved.";
    if (response.status === 429) return "Too many account checks. Wait a minute and try again.";
    if (response.ok && (await response.json()).status === "verified") return null;
  } catch { /* No credentials or response body in diagnostics. */ }
  return "Could not verify the account on Mogwai. No account changes saved.";
}

browser.storage.local.get(["reportAccount", "anonymousReports"]).then(({reportAccount, anonymousReports}) => {
  anonymous.checked = anonymousReports === true;
  accountStatus.textContent = reportAccount ? saved(reportAccount.user_name) : "No account saved; reports are anonymous.";
  save.disabled = forget.disabled = anonymous.disabled = false;
}).catch(() => {
  accountStatus.textContent = "Firefox could not read this add-on’s local settings.";
});

anonymous.addEventListener("change", async () => {
  const checked = anonymous.checked;
  anonymous.disabled = true;
  try {
    await browser.storage.local.set({anonymousReports: checked});
    anonymousStatus.textContent = checked
      ? "Future reports use YTAnon and do not add to your playlist."
      : "Future reports use your saved account if you have one.";
  } catch {
    anonymous.checked = !checked;
    anonymousStatus.textContent = "Firefox could not save the reporting mode.";
  } finally {
    anonymous.disabled = false;
  }
});

// Prevent navigation, including submissions from the keyboard. Firefox requires
// the permission request to originate directly from the trusted button click.
form.addEventListener("submit", event => event.preventDefault());
save.addEventListener("click", async event => {
  event.preventDefault();
  const pair = /^([A-Za-z0-9][A-Za-z0-9_-]{1,63}(?:\{[A-Za-z0-9][A-Za-z0-9_-]{0,63}\})?)\s+(ytp_[A-Za-z0-9_-]{43})$/.exec(credentials.value.trim());
  if (!pair) {
    accountStatus.textContent = "Paste the complete line from Mogwai: username{server} followed by a space and the token.";
    return;
  }
  const [, name, secret] = pair;
  save.disabled = forget.disabled = true;
  try {
    let granted;
    try {
      granted = await browser.permissions.request(accountConsent);
    } catch {
      accountStatus.textContent = "Firefox could not open the permission prompt. Reload the add-on and try again.";
      return;
    }
    if (!granted) {
      accountStatus.textContent = "Account consent was not granted. No account changes saved.";
      return;
    }
    accountStatus.textContent = "Checking account on Mogwai…";
    const error = await verifyAccount(name, secret);
    if (error) {
      accountStatus.textContent = error;
      return;
    }
    await browser.storage.local.set({reportAccount: {user_name: name, token: secret}});
    credentials.value = "";
    accountStatus.textContent = `Verified on Mogwai. ${saved(name)}`;
  } catch {
    accountStatus.textContent = "Firefox granted permission but could not save the account locally.";
  } finally {
    save.disabled = forget.disabled = false;
  }
});

forget.addEventListener("click", async () => {
  try {
    await browser.storage.local.remove("reportAccount");
    credentials.value = "";
    accountStatus.textContent = "No account saved; reports are anonymous.";
  } catch {
    accountStatus.textContent = "Firefox could not remove the account from local storage.";
  }
});
