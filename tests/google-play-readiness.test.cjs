const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");

test("Android production configuration targets API 36 and enables safe R8 shrinking", () => {
  const gradle = read("android/app/build.gradle.kts");
  assert.match(gradle, /compileSdk\s*=\s*36/);
  assert.match(gradle, /targetSdk\s*=\s*36/);
  assert.match(gradle, /versionName\s*=\s*androidVersionName/);
  assert.match(gradle, /isMinifyEnabled\s*=\s*true/);
  assert.match(gradle, /proguard-rules\.pro/);
  assert.match(gradle, /play-services-ads:25\.5\.0/);
  assert.match(gradle, /user-messaging-platform:4\.0\.0/);
});

test("Android manifest uses configurable AdMob app ID and explicit permissions", () => {
  const manifest = read("android/app/src/main/AndroidManifest.xml");
  assert.match(manifest, /com\.google\.android\.gms\.ads\.APPLICATION_ID/);
  assert.match(manifest, /\$\{adMobAppId\}/);
  assert.match(manifest, /android\.permission\.INTERNET/);
  assert.match(manifest, /android\.permission\.ACCESS_FINE_LOCATION/);
  assert.match(manifest, /android\.permission\.ACCESS_COARSE_LOCATION/);
  assert.match(manifest, /android:allowBackup="false"/);
});

test("AdMob defaults are Google test IDs; production IDs are configurable and not hard-coded", () => {
  const config = read("android/ads.properties");
  assert.match(config, /test\.appId=ca-app-pub-3940256099942544~3347511713/);
  assert.match(config, /test\.bannerAdUnitId=ca-app-pub-3940256099942544\/9214589741/);
  assert.match(config, /release\.appId=\s*$/m);
  assert.match(config, /release\.bannerAdUnitId=\s*$/m);
});

test("privacy policy contains bilingual disclosures, official contact and code-accurate privacy details", () => {
  const policy = read("privacy.html");
  for (const term of ["arabicPolicy", "englishPolicy", "Google Mobile Ads", "Google Gemini", "Firebase", "الموقع الجغرافي", "المفضلة", "المحل", "البحث الصوتي", "الميكروفون", "HTTPS", "Dalilna Team", "dalilnasupport@gmail.com", "Web Speech API", "Nominatim", "Photon", "Overpass", "سجلات الخادم", "لا يحذف صف قاعدة البيانات تلقائياً"]) {
    assert.ok(policy.includes(term), `privacy.html must disclose: ${term}`);
  }
  assert.ok(!policy.includes("baraagpt6@gmail.com"));
  assert.ok(!policy.includes("لم يتم اعتماد بريد رسمي"));
  assert.ok(!policy.includes("Not configured yet"));
  assert.match(policy, /mailto:dalilnasupport@gmail\.com/);
});

test("Play Data safety worksheet accounts for optional Firebase accounts and deletion", () => {
  const safety = read("GOOGLE_PLAY_DATA_SAFETY.md");
  const csv = read("data-safety.csv");
  assert.match(safety, /Google Mobile Ads SDK/);
  assert.ok(safety.includes("Google Mobile Ads (AdMob) SDK"));
  assert.match(safety, /Advertising ID/);
  assert.match(safety, /Firebase Authentication/);
  assert.match(safety, /email address/i);
  assert.match(safety, /user IDs/i);
  assert.match(safety, /in-app.*deletion|delete.*in-app/i);
  assert.match(safety, /No Firebase Analytics/i);
  assert.match(safety, /AdMob/);
  assert.match(safety, /Audio files.*voice or sound recordings/i);
  assert.match(safety, /voice/i);
  assert.match(csv, /PSL_ACM_USER_ID_PASSWORD","TRUE"/);
  assert.match(csv, /PSL_ACM_OAUTH","TRUE"/);
  assert.match(csv, /PSL_ACM_NONE","FALSE"/);
  assert.match(csv, /PSL_ACCOUNT_DELETION_URL","","https:\/\/baraagpt6-droid\.github\.io\/dalilna\/data-deletion\.html/);
  assert.match(csv, /PSL_DATA_TYPES_PERSONAL","PSL_EMAIL","TRUE"/);
  assert.match(csv, /PSL_DATA_TYPES_PERSONAL","PSL_USER_ACCOUNT","TRUE"/);
  assert.match(csv, /PSL_DATA_USAGE_RESPONSES:PSL_EMAIL:PSL_DATA_USAGE_COLLECTION_AND_SHARING","PSL_DATA_USAGE_ONLY_COLLECTED","TRUE"/);
  assert.match(csv, /PSL_DATA_USAGE_RESPONSES:PSL_USER_ACCOUNT:DATA_USAGE_COLLECTION_PURPOSE","PSL_ACCOUNT_MANAGEMENT","TRUE"/);
  assert.doesNotMatch(safety, /No centralized customer or merchant account registration/i);
});

test("privacy policy is linked from the profile/account dialog and Android assets sync it", () => {
  const html = read("index.html");
  const workflow = read(".github/workflows/android-apk.yml");
  assert.match(html, /id="profilePrivacyLink"[^>]*href="\.\/privacy\.html"/);
  assert.match(workflow, /privacy\.html/);
  assert.match(workflow, /app-release\.aab/);
  assert.match(workflow, /bundleRelease/);
});

test("public marketing page and neutral static build are prepared", () => {
  const landing = read("store/index.html");
  const builder = read("scripts/build-static-site.cjs");
  const packageJson = JSON.parse(read("package.json"));
  assert.match(landing, /دليلنا/);
  assert.match(landing, /Dalilna Team/);
  assert.match(landing, /dalilnasupport@gmail\.com/);
  assert.match(landing, /mailto:dalilnasupport@gmail\.com/);
  assert.match(builder, /store\/index\.html/);
  assert.match(builder, /data-deletion\.html/);
  assert.match(builder, /outputDirectory: "dist"/);
  assert.equal(packageJson.scripts["build:static"], "node scripts/build-static-site.cjs");
});

test("voice search explains microphone processing before requesting recognition", () => {
  const html = read("index.html");
  assert.match(html, /voiceDisclosure/);
  assert.match(html, /window\.confirm\(voiceDisclosure\)/);
  assert.match(html, /الميكروفون/);
  const activity = read("android/app/src/main/java/ye/dalilna/app/MainActivity.java");
  assert.match(activity, /REMOTE_APP_URL/);
  assert.doesNotMatch(activity, /legacy.*host/i);
});

test("Android bundled policy pages match current public policy and deletion files", () => {
  assert.equal(read("privacy.html"), read("android/app/src/main/assets/privacy.html"));
  assert.equal(read("data-deletion.html"), read("android/app/src/main/assets/data-deletion.html"));
  assert.equal(read("terms.html"), read("android/app/src/main/assets/terms.html"));
});

test("the public store page is deployed separately from the PWA application route", () => {
  const landing = read("store/index.html");
  const pagesWorkflow = read(".github/workflows/deploy-pages.yml");
  assert.ok(landing.includes('rel="canonical" href="https://baraagpt6-droid.github.io/dalilna/store/"'));
  assert.ok(landing.includes('href="../privacy.html"'));
  assert.ok(landing.includes('href="../terms.html"'));
  assert.ok(pagesWorkflow.includes("cp store/index.html _site/store/index.html"));
  assert.ok(pagesWorkflow.includes("test -s _site/store/index.html"));
});

test("production runtime contains no legacy static-host origin or migration branch", () => {
  const files = [
    "index.html",
    "server.js",
    "app-native-bridge.js",
    "android/app/src/main/java/ye/dalilna/app/MainActivity.java",
    "android/app/src/main/assets/index.html",
    "android/app/src/main/assets/app-native-bridge.js",
    ".github/workflows/deploy-pages.yml",
    ".github/workflows/android-apk.yml",
    "package.json"
  ];
  const source = files.map(read).join("\\n").toLowerCase();
  const provider = ["net", "lify"].join("");
  const legacyOrigin = ["dalilna-ftny", provider, "app"].join(".");
  assert.equal(source.includes(provider), false);
  assert.equal(source.includes(legacyOrigin), false);
});

test("Android update notices and settings route only to the official Google Play listing", () => {
  const workflow = read(".github/workflows/android-apk.yml");
  const gradle = read("android/app/build.gradle.kts");
  const version = JSON.parse(read("version.json"));
  const update = read("app-update.js");
  const html = read("index.html");
  const customerScript = read("v3.0.0.js");
  assert.ok(gradle.includes('applicationId = "ye.dalilna.app"'));
  assert.ok(gradle.includes('applicationIdSuffix = ".debug"'));
  assert.ok(workflow.includes("assembleRelease"));
  assert.ok(workflow.includes("outputs/apk/release/app-release.apk"));
  assert.ok(workflow.includes("ACTUAL_PACKAGE_NAME"));
  const buildToolsAssignment = workflow.indexOf('BUILD_TOOLS="$SDK_ROOT/build-tools/$BUILD_TOOLS_VERSION"');
  const packageCheck = workflow.indexOf("ACTUAL_PACKAGE_NAME=");
  assert.ok(buildToolsAssignment >= 0 && packageCheck > buildToolsAssignment, "package verification must run after Android build-tools are initialized");
  assert.ok(workflow.includes('version.androidStoreUrl = "https://play.google.com/store/apps/details?id=ye.dalilna.app"'));
  assert.ok(workflow.includes('v.androidStoreUrl = "https://play.google.com/store/apps/details?id=ye.dalilna.app"'));
  assert.equal(version.androidVersion, "3.2.5");
  assert.equal(version.androidStoreUrl, "https://play.google.com/store/apps/details?id=ye.dalilna.app");
  assert.equal(Object.hasOwn(version, "androidReleaseUrl"), false);
  assert.ok(update.includes("getVersionName"));
  assert.ok(update.includes("PLAY_STORE_URL"));
  assert.ok(update.includes("window.location.assign(PLAY_STORE_URL)"));
  assert.doesNotMatch(update, /github\.com|androidReleaseUrl|app-release\.apk/i);
  assert.ok(html.includes('id="profileStoreUpdateLink" href="https://play.google.com/store/apps/details?id=ye.dalilna.app"'));
  assert.ok(html.includes("يُحفظ اسم المستفيد واسم المحل ورقم الجوال الموحد محلياً على هذا الجهاز، ولا تمثل هذه البيانات حساباً مركزياً موثقاً."));
  assert.ok(html.includes('id="profileEditForm"'));
  assert.ok(customerScript.includes("api.openProfileEditor("));
  assert.doesNotMatch(customerScript, /v3CustomerDialog|v3CustomerRegisterBtn/);
  const bundledVersion = JSON.parse(read("android/app/src/main/assets/version.json"));
  for (const key of ["version", "versionCode", "webVersion", "androidVersion", "androidVersionCode"]) {
    assert.equal(bundledVersion[key], version[key], "Android version metadata field is stale: " + key);
  }
  assert.equal(read("app-update.js"), read("android/app/src/main/assets/app-update.js"));
});
