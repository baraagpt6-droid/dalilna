"use strict";

const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const assert = require("node:assert/strict");

const root = path.resolve(__dirname, "..");
const authSource = fs.readFileSync(path.join(root, "auth-support.js"), "utf8");
const sw = fs.readFileSync(path.join(root, "sw.js"), "utf8");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const {
  startGoogleAuthentication,
  signInWithNativeGoogleIdToken
} = require(path.join(root, "auth-support.js"));

test("3.2.4 Android WebView without a native Google bridge blocks popup and preserves email fields", async () => {
  const messages = [];
  let popupCalls = 0;
  const emailFields = {
    identity: { disabled: false },
    password: { disabled: false }
  };
  const browserRoot = {
    DalilnaNative: {},
    document: {
      querySelector(selector) {
        if (selector === "#authIdentity") return emailFields.identity;
        if (selector === "#authPassword") return emailFields.password;
        return null;
      }
    }
  };
  const cloudAuth = {
    async signInWithPopup() {
      popupCalls += 1;
      return { user: { uid: "unexpected-popup-user" } };
    }
  };

  const result = await startGoogleAuthentication(
    browserRoot,
    cloudAuth,
    {},
    message => messages.push(message)
  );

  assert.deepEqual(result, { mode: "native-unavailable" });
  assert.equal(popupCalls, 0);
  assert.equal(messages.length, 1);
  assert.match(messages[0], /تسجيل الدخول عبر Google داخل التطبيق يتطلب تحديث التطبيق القادم/);
  assert.match(messages[0], /الدخول أو إنشاء حساب بالبريد الإلكتروني وكلمة المرور/);
  assert.equal(emailFields.identity.disabled, false);
  assert.equal(emailFields.password.disabled, false);
  assert.match(authSource, /cloudAuth\.signInWithEmailAndPassword\(identity, password\)/);
  assert.match(authSource, /cloudAuth\.createUserWithEmailAndPassword\(identity, password\)/);
});

test("future Android WebView delegates Google sign-in to the native bridge instead of using a popup", async () => {
  let nativeCalls = 0;
  let popupCalls = 0;
  const browserRoot = {
    DalilnaNative: {
      async startGoogleSignIn() {
        nativeCalls += 1;
      }
    }
  };
  const cloudAuth = {
    async signInWithPopup() {
      popupCalls += 1;
      return { user: { uid: "unexpected-popup-user" } };
    }
  };

  const result = await startGoogleAuthentication(browserRoot, cloudAuth, {});

  assert.deepEqual(result, { mode: "native" });
  assert.equal(nativeCalls, 1);
  assert.equal(popupCalls, 0);
});

test("ordinary browsers without the Android bridge continue using Firebase popup sign-in", async () => {
  let popupCalls = 0;
  const user = { uid: "web-user" };
  const cloudAuth = {
    async signInWithPopup() {
      popupCalls += 1;
      return { user };
    }
  };

  const result = await startGoogleAuthentication({}, cloudAuth, { provider: "google" });

  assert.equal(result.mode, "web");
  assert.equal(result.user, user);
  assert.equal(popupCalls, 1);
});

test("Google popup is still the ordinary-browser path and the existing redirect-result listener remains intact", () => {
  assert.match(authSource, /cloudAuth\.signInWithPopup\(provider\)/);
  assert.match(authSource, /auth\.getRedirectResult\(\)/);
});

test("Google native-auth cache generation is bumped with the Android WebView entry point", () => {
  assert.match(sw, /const CACHE_NAME = CACHE_PREFIX \+ "v3\.2\.6-oauth-insets-diagnostics1"/);
  assert.match(sw, /auth-support\.js\?v=3\.2\.6-oauth-insets-diagnostics1/);
  assert.match(html, /auth-support\.js\?v=3\.2\.6-oauth-insets-diagnostics1/);
});

test("Google feedback is rendered immediately below the button with an accessible live status", () => {
  const buttonStart = html.indexOf('id="authGoogleButton"');
  const buttonEnd = html.indexOf("</button>", buttonStart);
  const statusStart = html.indexOf('<p id="authGoogleStatus"', buttonEnd);
  const statusEnd = html.indexOf("</p>", statusStart);
  const disclosureStart = html.indexOf('id="authGoogleDisclosure"', statusEnd);

  assert.ok(buttonStart >= 0, "Google button exists");
  assert.ok(buttonEnd > buttonStart, "Google button closes");
  assert.ok(statusStart > buttonEnd, "inline status follows the button");
  assert.ok(statusEnd > statusStart, "inline status has a closing tag");
  assert.ok(disclosureStart > statusEnd, "disclosure remains below the status");
  assert.match(html.slice(buttonEnd + "</button>".length, statusStart), /^\s*$/);
  assert.match(html.slice(statusStart, statusEnd), /role="status"/);
  assert.match(html.slice(statusStart, statusEnd), /aria-live="polite"/);
  assert.match(authSource, /googleStatus\.hidden = !text/);
});

test("ordinary-browser popup and privacy failures provide actionable inline guidance", () => {
  assert.match(authSource, /"auth\/popup-blocked": "[^"]*النوافذ المنبثقة[^"]*Shields/);
  assert.match(authSource, /"auth\/web-storage-unsupported": "[^"]*ملفات الارتباط[^"]*قيود الخصوصية/);
  assert.match(authSource, /message => showGoogleStatus\(message, "error"\)/);
  assert.match(authSource, /reportNativeGoogleError\(firebaseErrorMessage\(error\)\)/);
  assert.match(authSource, /showGoogleStatus\("جارٍ تجهيز تسجيل الدخول عبر Google…", "loading"\)/);
});

test("current Android WebView gets the update-required guidance below the Google button", () => {
  assert.match(authSource, /nativeGoogleUpdateRequired/);
  assert.match(authSource, /إصدار التطبيق الحالي لا يدعم تسجيل Google داخل WebView/);
  assert.match(authSource, /استخدم البريد الإلكتروني وكلمة المرور الآن/);
  assert.match(authSource, /message => showGoogleStatus\(message, "error"\)/);
});

test("Android native Google sign-in uses Credential Manager and the trusted WebView origin", () => {
  const nativeSource = fs.readFileSync(
    path.join(root, "android/app/src/main/java/ye/dalilna/app/MainActivity.java"),
    "utf8"
  );

  assert.match(nativeSource, /public void startGoogleSignIn\(\)/);
  assert.match(nativeSource, /if \(!isTrustedAppUrl\(currentUri\)\)/);
  assert.match(nativeSource, /GetGoogleIdOption\.Builder\(\)/);
  assert.match(nativeSource, /setServerClientId\(serverClientId\)/);
  assert.match(nativeSource, /setFilterByAuthorizedAccounts\(false\)/);
  assert.match(nativeSource, /credentialManager\.getCredentialAsync\(/);
  assert.match(nativeSource, /if \(!isTrustedAppUrl\(resultUri\)\) return/);
  assert.match(nativeSource, /JSONObject\.quote\(idToken\)/);
  assert.match(nativeSource, /acceptNativeGoogleIdToken/);
  assert.match(nativeSource, /clearCredentialStateAsync\(/);
  assert.match(nativeSource, /Google Play/);
  assert.doesNotMatch(nativeSource, /localStorage|sessionStorage|Log\.[diwe]\([^\n]*idToken/);
});

test("native Google ID token is exchanged for a Firebase Web credential without persisting the token", async () => {
  const token = "test-only-google-id-token";
  const credential = { provider: "google", token };
  const user = { uid: "firebase-user", email: "user@example.test" };
  let receivedCredential = null;
  const firebaseAuthNamespace = {
    GoogleAuthProvider: {
      credential(value) {
        assert.equal(value, token);
        return credential;
      }
    }
  };
  const cloudAuth = {
    async signInWithCredential(value) {
      receivedCredential = value;
      return { user };
    }
  };

  const result = await signInWithNativeGoogleIdToken(
    cloudAuth,
    firebaseAuthNamespace,
    token
  );

  assert.equal(result, user);
  assert.equal(receivedCredential, credential);
  assert.match(authSource, /async function acceptNativeGoogleIdToken\(idToken\)/);
  assert.match(authSource, /completeProviderSession\(user\)/);
  assert.match(authSource, /root\.DalilnaAuthSupport\.acceptNativeGoogleIdToken = acceptNativeGoogleIdToken/);
  assert.match(authSource, /root\.DalilnaAuthSupport\.reportNativeGoogleError = reportNativeGoogleError/);
  assert.doesNotMatch(authSource, /localStorage\.setItem\([^\n]*idToken|sessionStorage\.setItem\([^\n]*idToken/);
});

test("native Google ID token exchange rejects empty tokens and invalid Firebase credentials", async () => {
  const firebaseAuthNamespace = {
    GoogleAuthProvider: {
      credential(value) {
        return { token: value };
      }
    }
  };
  const cloudAuth = {
    async signInWithCredential(value) {
      return value?.token ? { user: { uid: "firebase-user" } } : {};
    }
  };

  await assert.rejects(
    signInWithNativeGoogleIdToken(cloudAuth, firebaseAuthNamespace, ""),
    /auth\/no-user-credential/
  );
  await assert.rejects(
    signInWithNativeGoogleIdToken(cloudAuth, {}, "token"),
    /firebase-google-provider-unavailable/
  );
  await assert.rejects(
    signInWithNativeGoogleIdToken({}, firebaseAuthNamespace, "token"),
    /firebase-auth-unavailable/
  );
  await assert.rejects(
    signInWithNativeGoogleIdToken({
      async signInWithCredential() { return {}; }
    }, firebaseAuthNamespace, "token"),
    /auth\/no-user-credential/
  );
});

test("native Google Credential Manager exceptions expose only safe CRED codes and release the UI", () => {
  const nativeSource = fs.readFileSync(
    path.join(root, "android/app/src/main/java/ye/dalilna/app/MainActivity.java"),
    "utf8"
  );

  for (const exceptionName of [
    "NoCredentialException",
    "GetCredentialProviderConfigurationException",
    "GetCredentialUnsupportedException",
    "GetCredentialInterruptedException",
    "GetCredentialCancellationException",
    "GetCredentialCustomException",
    "GetCredentialUnknownException"
  ]) {
    assert.match(nativeSource, new RegExp("instanceof\\s+" + exceptionName));
  }
  for (const code of [
    "CRED_NO_ACCOUNT",
    "CRED_PROVIDER_MISSING",
    "CRED_UNSUPPORTED",
    "CRED_INTERRUPTED",
    "CRED_CANCELLED",
    "CRED_CUSTOM",
    "CRED_NETWORK",
    "CRED_INIT_FAILED",
    "CRED_UNKNOWN"
  ]) {
    assert.ok(nativeSource.includes(code), "Missing safe diagnostic code " + code);
  }
  assert.match(nativeSource, /googleSignInInProgress = false/);
  assert.match(nativeSource, /mainExecutor/);
  assert.match(authSource, /nativeGooglePending = false/);
  assert.match(authSource, /if \(button\) button\.disabled = false/);
  assert.doesNotMatch(nativeSource, /error\.getMessage\(\)|Log\.[diwe]\([^\n]*idToken/);
  assert.doesNotMatch(nativeSource, /Throwable\.printStackTrace|printStackTrace\(/);
  assert.match(nativeSource, /setFilterByAuthorizedAccounts\(false\)/);
  assert.match(nativeSource, /setAutoSelectEnabled\(false\)/);
  assert.match(nativeSource, /CredentialManager\.create\(this\)/);
  assert.match(nativeSource, /getCredentialAsync\(\s*this,/);
});

test("Android WindowInsets protect status bar, cutout and keyboard without browser-specific CSS changes", () => {
  const nativeSource = fs.readFileSync(
    path.join(root, "android/app/src/main/java/ye/dalilna/app/MainActivity.java"),
    "utf8"
  );
  const cssSource = fs.readFileSync(path.join(root, "android/app/src/main/assets/auth-support.css"), "utf8");

  assert.match(nativeSource, /WindowCompat\.setDecorFitsSystemWindows\(getWindow\(\), false\)/);
  assert.match(nativeSource, /setAppearanceLightStatusBars\(false\)/);
  assert.match(nativeSource, /setAppearanceLightNavigationBars\(false\)/);
  assert.match(nativeSource, /WindowInsetsCompat\.Type\.systemBars\(\)/);
  assert.match(nativeSource, /WindowInsetsCompat\.Type\.displayCutout\(\)/);
  assert.match(nativeSource, /WindowInsetsCompat\.Type\.ime\(\)/);
  assert.match(nativeSource, /Math\.max\(safeBars\.bottom, imeInsets\.bottom\)/);
  assert.match(nativeSource, /WindowInsetsCompat\.CONSUMED/);
  assert.doesNotMatch(cssSource, /env\(safe-area-inset-top/);
});

test("native Google credential state is cleared on sign-out and successful cloud-account deletion", () => {
  const signOutBlock = authSource.slice(
    authSource.indexOf("function signOutProvider()"),
    authSource.indexOf("async function reauthenticateFirebaseUser")
  );
  const deleteBlock = authSource.slice(
    authSource.indexOf("async function deleteSignedInAccount()"),
    authSource.indexOf("const openDialog")
  );

  assert.match(signOutBlock, /clearNativeGoogleCredentialState\(\)/);
  assert.match(deleteBlock, /clearNativeGoogleCredentialState\(\)/);
  assert.match(authSource, /nativeBridge\.clearGoogleCredentialState\(\)/);
});

test("Google Services configuration and Credential Manager dependencies are release-gated", () => {
  const gradle = fs.readFileSync(path.join(root, "android/app/build.gradle.kts"), "utf8");
  const rootGradle = fs.readFileSync(path.join(root, "build.gradle.kts"), "utf8");
  const keepResource = fs.readFileSync(path.join(root, "android/app/src/main/res/raw/keep.xml"), "utf8");
  const workflow = fs.readFileSync(path.join(root, ".github/workflows/android-build-only.yml"), "utf8");

  assert.match(keepResource, /tools:keep="@string\/default_web_client_id"/);
  assert.match(rootGradle, /com\.google\.gms\.google-services.*4\.6\.0/);
  assert.match(gradle, /androidx\.credentials:credentials:1\.6\.0/);
  assert.match(gradle, /credentials-play-services-auth:1\.6\.0/);
  assert.match(gradle, /googleid:1\.2\.1/);
  assert.match(gradle, /default_web_client_id/);
  assert.match(gradle, /validAndroidOAuthClients/);
  assert.match(gradle, /client_type.*1/);
  assert.match(gradle, /certificateHash\.isNotBlank\(\)/);
  assert.match(gradle, /client_type.*3/);
  assert.match(gradle, /preReleaseBuild/);
  assert.match(workflow, /DALILNA_GOOGLE_SERVICES_JSON_BASE64/);
  assert.match(workflow, /Number\(client\.client_type\) === 1/);
  assert.match(workflow, /Number\(client\.client_type\) === 3/);
  assert.match(workflow, /certificate_hash/);
  assert.match(workflow, /github\.event_name != 'pull_request'/);
});
