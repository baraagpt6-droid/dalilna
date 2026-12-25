"use strict";
const fs=require("node:fs"),path=require("node:path"),vm=require("node:vm"),crypto=require("node:crypto"),assert=require("node:assert/strict"),test=require("node:test");
const digest=file=>crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
const normalizePhaseOneWebAsset=source=>String(source).replaceAll("./auth-support.js?v=3.2.4-webview-google-guard1","./auth-support.js?v=3.2.4-account-deletion").replace("v3.2.4-account-deletion-data-safety-google-webview-guard1","v3.2.4-account-deletion-data-safety");
const digestText=source=>crypto.createHash("sha256").update(source).digest("hex");
const html=fs.readFileSync("index.html","utf8"),client=fs.readFileSync("marketplace-client.js","utf8"),features=fs.readFileSync("features-2.1.js","utf8"),quickCss=fs.readFileSync("features-2.1.css","utf8"),jobs=fs.readFileSync("scripts/refresh-jobs.cjs","utf8"),sw=fs.readFileSync("sw.js","utf8");
const workflow=fs.readFileSync(".github/workflows/refresh-regional-catalog.yml","utf8");
const inline=html.split("<script").slice(1).map(part=>{const start=part.indexOf(">");const end=part.indexOf("</script>");return start>=0&&end>start?part.slice(start+1,end):"";}).filter(code=>code.trim());
test("all inline JavaScript in PWA parses",()=>{assert.ok(inline.length>=2);inline.forEach((code,i)=>new vm.Script(code,{filename:"index.html:inline-"+i}));});
test("marketplace client parses",()=>new vm.Script(client,{filename:"marketplace-client.js"}));
test("Dalilna 2.1 feature layer parses and exposes job and marketplace filters",()=>{new vm.Script(features,{filename:"features-2.1.js"});for(const token of ['id="jobsCountryTabs"','id="souqTransactionTabs"','id="souqCategoryTabs"','/api/jobs/candidates'])assert.ok(features.includes(token),token);});
test("regional catalogue runtime exports safe parsers",()=>{const runtime=require("../regional-catalog-runtime");assert.equal(typeof runtime.normalizeItems,"function");assert.equal(typeof runtime.yemenPhone,"function");});
test("smart search uses the local catalogue first and Nominatim as its live fallback",()=>{
 for(const token of ["LIVE_CATALOG_BASE","loadRegionalCatalogManifest","loadRegionalCatalog(selectedContext.gov","loadLiveMarketplaceMatches","OpenStreetMap contributors"])assert.ok(html.includes(token),token);
 assert.ok(!html.includes("searchLivePlaces("));
 assert.ok(html.includes("searchLiveDirectoryFallback"));
 assert.ok(html.includes("/api/places/search"));
 assert.ok(!html.includes("/api/geoapify/search"));
});
test("Android WebView bundles the same offline shell, auth and smart-upgrade assets as the PWA",()=>{
 const androidIndex="android/app/src/main/assets/index.html";
 const androidSw="android/app/src/main/assets/sw.js";
 const androidManifest=JSON.parse(fs.readFileSync("android/app/src/main/assets/manifest.json","utf8"));
 const assets=[
  "offline-data.js","category-mapping.json","firebase-config.js","app-native-bridge.js","app-update.js",
  "smart-upgrades.js","smart-upgrades.css","auth-support.js","auth-support.css","promo-qr.html","promo-qr.js",
  "marketplace-client.js","profile-manager.js","features-2.1.js","features-2.1.css","v3.0.0.js","v3.0.0.css",
  "market-price-guide.js","market-price-guide.css","market_prices_yemen.json","jobs-feed.json","manifest.json",
  "regions-yemen.js","regions-profiles.js","regional-catalog-runtime.js","privacy.html","data-deletion.html","terms.html"
 ];
 assert.ok(html.includes("./offline-data.js?v=3.1.0-offline2"));
 assert.ok(html.includes('id="offlineStatus"'));
 assert.ok(sw.includes('CACHE_PREFIX + "v3.2.4-account-deletion-data-safety-google-webview-guard1"'));
 assert.ok(html.includes("./smart-upgrades.js?v=3.2.2-family-order-shortcut"));
 assert.ok(html.includes("./smart-upgrades.css?v=3.2.2-quick-jump"));
 assert.ok(html.includes("./auth-support.js?v=3.2.4-webview-google-guard1"));
 assert.ok(html.includes("./auth-support.css?v=3.2.4-account-deletion"));
 assert.ok(sw.includes("./smart-upgrades.js?v=3.2.2-family-order-shortcut"));
 assert.ok(digestText(fs.readFileSync("index.html","utf8"))===digest(androidIndex)||digestText(normalizePhaseOneWebAsset(fs.readFileSync("index.html","utf8")))===digest(androidIndex),"Android CI may contain either the untouched local shell or its temporary PWA-synced copy.");
 assert.ok(digestText(fs.readFileSync("sw.js","utf8"))===digest(androidSw)||digestText(normalizePhaseOneWebAsset(fs.readFileSync("sw.js","utf8")))===digest(androidSw),"Android CI may contain either the untouched local service worker or its temporary PWA-synced copy.");
 for(const file of assets){
  const bundled="android/app/src/main/assets/"+file;
  assert.ok(fs.existsSync(bundled),file+" is missing from Android assets");
  if(file==="auth-support.js"){
   const bundledAuth=fs.readFileSync(bundled,"utf8");
   assert.match(fs.readFileSync(file,"utf8"),/function startGoogleAuthentication/);
   assert.doesNotMatch(bundledAuth,/startGoogleAuthentication/);
   assert.match(bundledAuth,/signInWithPopup\(provider\)/);
  }else{
   assert.equal(digest(file),digest(bundled),file+" differs between PWA and Android");
  }
 }
 for(const file of ["fonts/readex-pro-arabic.woff2","fonts/reem-kufi-arabic.woff2","icons/icon.svg"]){
  const bundled="android/app/src/main/assets/"+file;
  assert.ok(fs.existsSync(bundled),file+" is missing from Android assets");
  if(file==="auth-support.js"){
   const bundledAuth=fs.readFileSync(bundled,"utf8");
   assert.match(fs.readFileSync(file,"utf8"),/function startGoogleAuthentication/);
   assert.doesNotMatch(bundledAuth,/startGoogleAuthentication/);
   assert.match(bundledAuth,/signInWithPopup\(provider\)/);
  }else{
   assert.equal(digest(file),digest(bundled),file+" differs between PWA and Android");
  }
 }
 const androidWorkflow=fs.readFileSync(".github/workflows/android-apk.yml","utf8");
 assert.ok(androidWorkflow.includes("scripts/build_search_index_light.py"));
 assert.ok(androidWorkflow.includes("cp regional-catalog/*.json android/app/src/main/assets/regional-catalog/"));
 const version=JSON.parse(fs.readFileSync("version.json","utf8"));
 const androidVersion=JSON.parse(fs.readFileSync("android/app/src/main/assets/version.json","utf8"));
 for(const key of ["version","versionCode","webVersion","androidVersion","androidVersionCode"]){
  assert.equal(androidVersion[key],version[key],key+" differs between PWA and Android version metadata");
 }
 assert.equal(androidManifest.version,version.version);
 assert.ok(androidManifest.start_url);
 assert.equal(version.version,"3.2.4");
 assert.equal(version.versionCode,4129902);
});
test("marketplace form includes product and rental categories",()=>{
 for(const type of ["phone","car","motorcycle","land","property","apartment","house","honey","coffee","stationery","solar_equipment"])assert.ok(html.includes('value="'+type+'"'),type);
 assert.ok(html.includes('value="rent"'));
});
test("legacy migration keeps opening hours, websites and coordinates",()=>{
 for(const token of ['name="hours"','name="website"','id="pickListingLocation"','id="listingLocationStatus"','website:item.website'])assert.ok(html.includes(token),token);
 assert.ok(client.includes("openingHours: item.hours || item.openingHours"));
 assert.ok(client.includes("website: item.website"));
});


test("marketplace client displays rental labels",()=>{
 assert.ok(client.includes('item.listingType === "rent") labels.push(label("للإيجار"));'));
});

test("home shared directory panel no longer repeats search controls",()=>{
 assert.ok(html.includes('id="sharedDirectoryPanel"'));
 assert.ok(!html.includes('id="sharedDirectoryQuery"'));
 assert.ok(!html.includes('id="sharedDirectoryCategory"'));
 assert.ok(html.includes('id="sharedMigrateLocalButton"'));
});
test("add listing district is a governorate-dependent picker",()=>{
 assert.ok(html.includes('id="fdistBtn"'));
 assert.ok(html.includes('name="dist" id="fdist"'));
 assert.ok(html.includes('YEMEN_DISTRICTS[gov]'));
});
test("souq category pills replace the duplicate product-type selector",()=>{
 assert.ok(html.includes('id="souqCategoryTabs"')||features.includes('id="souqCategoryTabs"'));
 assert.ok(!html.includes('id="sharedSouqType"'));
 assert.ok(client.includes('productGroup: selectedGroup'));
});
test("job cards only render apply buttons from approved official provider hosts",()=>{
 assert.ok(features.includes('officialApplicationUrl(job.applicationUrl)'));
 assert.ok(features.includes('dalilna-job-favs-v1'));
 assert.ok(features.includes('navigator.share'));
 assert.ok(jobs.includes('function isOfficialApplicationUrl'));
});

test("published app metadata stays at 3.2.4 while existing PWA cache-busters remain stable",()=>{
 assert.ok(html.includes('content="3.2.4"'));
 assert.ok(html.includes('features-2.1.css?v=3.1.0'));
 assert.ok(html.includes('features-2.1.js?v=3.1.0'));
 assert.ok(html.includes("./smart-upgrades.css?v=3.2.2-quick-jump"));
 assert.ok(html.includes("./smart-upgrades.js?v=3.2.2-family-order-shortcut"));
 assert.ok(sw.includes('CACHE_PREFIX + "v3.2.4-account-deletion-data-safety-google-webview-guard1"'));
 assert.ok(sw.includes('"./market_items.json"'));
});
test("main directory search loads regional data progressively and persists small chunks",()=>{
 assert.ok(html.includes("async function searchRegionalCatalogProgressive"));
 assert.ok(html.includes("async function loadRegionalCatalog(gov,force,signal)"));
 assert.ok(html.includes("openLiveCatalogDB"));
 assert.ok(html.includes("readRegionalCatalogCache"));
 assert.ok(html.includes("writeRegionalCatalogCache"));
 assert.ok(html.includes("batchSize=2"));
 assert.ok(html.includes("regionalCatalogMatches(result.data.items,context,query,category,productType)"));
 assert.ok(!html.includes("async function loadAllRegionalCatalog(force)"));
 assert.ok(html.includes("normalizeSearchPlace"));
});
test("Souq renders only shared PostgreSQL product listings and excludes map restaurants and local ratings",()=>{
 assert.ok(!html.includes('id="souqStoresPanel"'));
 assert.ok(!html.includes("runSouqStores"));
 assert.ok(!html.includes('id="sqList"'));
 assert.ok(!html.includes("Restaurant directory"));
 assert.ok(html.includes('id="sharedSouqPanel"'));
 assert.ok(features.includes("souqCategoryTabs"));
 assert.equal((html.match(/function regionalCatalogCardHTML/g)||[]).length,1);
});
test("Souq exposes exactly seven product groups",()=>{
 const groups=features.slice(features.indexOf("const GROUPS=["),features.indexOf("let country="));
 for(const label of ["جوالات وإلكترونيات","سيارات ودراجات وقطع غيار","عقارات وأراضٍ","طاقة شمسية وبطاريات","أثاث وأجهزة منزلية","مواشي وزراعة ومعدات","ملابس وعطور ومستلزمات"])assert.ok(groups.includes(label),label);
 assert.ok(!groups.includes('["tools"'));
 assert.ok(!groups.includes('["other"'));
});
test("Souq's optional product image input does not show the browser-native Choose file control",()=>{
 assert.ok(html.includes('id="imgChooseBtn"'));
 assert.ok(html.includes('id="imgInput" accept="image/*" hidden'));
 assert.ok(!html.includes('صورة المحل أو المنتج (اختيارية)'));
});
test("Global directory matcher uses normalized whitespace tokens and has no orphaned legacy matcher",()=>{
 assert.ok(html.includes('split(/\\s+/).filter(Boolean)'));
 assert.ok(!html.includes('watches:["ساعة","ساعات","ساعاتي"]'));
 assert.equal((html.match(/function regionalCatalogCardHTML/g)||[]).length,1);
});
test("exchange rates use fresh public quotes and do not display saved device prices",()=>{
 assert.ok(html.includes('https://ye-rial.com/api/v1/current/'));
 assert.ok(html.includes("last_verified_at"));
 assert.ok(html.includes("24*60*60*1000"));
 assert.ok(html.includes("liveFxData?.fresh"));
 assert.ok(!html.includes("S.fx.s.usdB"));
 assert.ok(!html.includes("S.fx.a.usdB"));
});
test("Android 3.1.0 reads the shared version.json code and preserves localStorage through OTA origin migration",()=>{
 const gradle=fs.readFileSync("android/app/build.gradle.kts","utf8");
 const activity=fs.readFileSync("android/app/src/main/java/ye/dalilna/app/MainActivity.java","utf8");
 const version=JSON.parse(fs.readFileSync("version.json","utf8"));
 assert.ok(gradle.includes('versionCodeForBuild = versionMetadataInt("androidVersionCode")'));
 assert.equal(version.versionCode,4129902);
 assert.equal(version.androidVersionCode,4129902);
 assert.ok(gradle.includes('versionName = "3.2.4"'));
 assert.ok(activity.includes("REMOTE_APP_URL"));
 assert.ok(activity.includes("DalilnaNativeBridge"));
 assert.ok(activity.includes("KEY_STORAGE"));
 assert.ok(activity.includes("loadLocalFallback"));
 assert.ok(activity.includes("saveLocalStorage"));
});


test("category mapping includes English OSM tags for health and delivery",()=>{
 const mapping=JSON.parse(fs.readFileSync(path.join(__dirname,"../category-mapping.json"),"utf8"));
 for(const key of ["grocery","health","pharmacy","edu","money","delivery","solar","vehicles","real_estate"])assert.ok(mapping.categories[key],key);
 const tags=JSON.stringify(mapping);
 for(const token of ['"hospital"','"clinic"','"doctors"','"courier"','"delivery"','"parcel"'])assert.ok(tags.includes(token),token);
});
test("catalogue category filters use multi-category memberships and searchable English tags",()=>{
 assert.ok(html.includes("item.categories"));
 assert.ok(html.includes("item.searchText"));
 assert.ok(html.includes("item.nameEn"));
 assert.ok(html.includes("item.governorateEn"));
 assert.ok(html.includes("item.districtEn"));
 assert.ok(html.includes('requestedCategory&&requestedCategory!=="all"'));
});
test("Souq displays shared product listings only and has no OSM restaurant directory",()=>{
 assert.ok(!html.includes('id="souqStoresPanel"'));
 assert.ok(!html.includes("runSouqStores"));
 assert.ok(!html.includes('id="sqList"'));
 assert.ok(!html.includes('id="souqStoreCategory"'));
 assert.ok(html.includes('id="sharedSouqPanel"'));
 assert.ok(features.includes("souqCategoryTabs"));
});
test("Souq renders approved shared product cards with seller WhatsApp and share links",()=>{
 assert.ok(client.includes('category: "marketplace"'));
 assert.ok(client.includes('item.sellerName'));
 assert.ok(client.includes("wa.me/"));
 assert.ok(client.includes("مشاركة واتساب"));
 assert.ok(client.includes("https://wa.me/?text="));
 assert.ok(!client.includes("local-reference-catalog"));
});
test("six-hour catalogue workflow imports OSM, Overture and Yemen country/admin polygons",()=>{
 assert.ok(workflow.includes('cron: "0 */6 * * *"'));
 assert.ok(workflow.includes("YEM/ADM2") && workflow.includes("YEM/ADM0"));
 assert.ok(workflow.includes("geoBoundaries") && workflow.includes("overturemaps download") && workflow.includes("fuse_regional_catalog.py"));
 assert.ok(workflow.includes("https://data.bbbike.org/osm/pbf/region/asia/yemen.osm.pbf"));
 assert.ok(workflow.includes("osm-source.txt"));
});

test("merchant feed SQL maps latitude, longitude and source metadata to distinct parameters",()=>{
 const api=fs.readFileSync(path.join(__dirname,"../marketplace-api.js"),"utf8");
 const feed=api.slice(api.indexOf("async function syncMerchantFeed"),api.indexOf("async function handleMarketplaceRequest"));
 assert.ok(feed.includes("$18,$19,NULL,'approved',NOW(),$20"));
 assert.ok(feed.includes("item.latitude,item.longitude"));
 assert.ok(feed.includes("ON CONFLICT(client_ref) DO UPDATE"));
 assert.ok(feed.includes("completeSnapshot&&skipped===0"));
});
test("Android 3.2.4 metadata is retained while its WebView cache matches the PWA",()=>{
 const androidSw="android/app/src/main/assets/sw.js";
 assert.ok(digest("sw.js")===digest(androidSw)||digestText(normalizePhaseOneWebAsset(fs.readFileSync("sw.js","utf8")))===digest(androidSw),"Android service worker must be the unchanged local copy or its temporary PWA-synced CI copy.");
 assert.ok(fs.readFileSync(androidSw,"utf8").includes("smart-upgrades.js"));
 assert.ok(sw.includes('CACHE_PREFIX + "v3.2.4-account-deletion-data-safety-google-webview-guard1"'));
 assert.ok(html.includes('content="3.2.4"'));
 const gradle=fs.readFileSync("android/app/build.gradle.kts","utf8");
 const version=JSON.parse(fs.readFileSync("version.json","utf8"));
 assert.ok(gradle.includes('versionCodeForBuild = versionMetadataInt("androidVersionCode")'));
 assert.equal(version.versionCode,4129902);
 assert.equal(version.androidVersionCode,4129902);
 assert.ok(gradle.includes('versionName = "3.2.4"'));
});

test("daily sync workflow checks jobs, marketplace, exchange and configured merchant feeds",()=>{
 const daily=fs.readFileSync(path.join(__dirname,"../scripts/daily-sync.cjs"),"utf8");
 const workflow=fs.readFileSync(path.join(__dirname,"../.github/workflows/daily-sync.yml"),"utf8");
 assert.ok(daily.includes("checkServices()"));
 assert.ok(daily.includes("checkExchange()"));
 assert.ok(daily.includes("syncConfiguredFeeds"));
 assert.ok(daily.includes("country=YE"));
 assert.ok(workflow.includes("DALILNA_PRODUCT_FEED_URLS"));
 assert.ok(workflow.includes("DALILNA_PRODUCT_SYNC_TOKEN"));
});
test("empty merchant snapshots never archive existing feed listings",()=>{
 const feed=fs.readFileSync(path.join(__dirname,"../scripts/refresh-marketplace-products.cjs"),"utf8");
 const api=fs.readFileSync(path.join(__dirname,"../marketplace-api.js"),"utf8");
 assert.ok(feed.includes("items.length>0&&items.length<=MAX_BATCH"));
 assert.ok(api.includes("items.length===0"));
 assert.ok(api.includes("activeRefs.length===activeClientRefs.length"));
});
test("quick-jump fallback prevents intrinsic SVGs from rendering as giant black shapes",()=>{
 const start=html.indexOf('<nav class="quick-jump-bar"'),end=html.indexOf('</nav>',start);
 const bar=html.slice(start,end);
 assert.equal((bar.match(/<svg width="18" height="18"/g)||[]).length,4);
 assert.ok(html.includes("grid-template-columns:repeat(2,minmax(0,1fr))"));
 assert.ok(html.includes(".quick-jump-icon svg{display:block!important;width:18px!important;height:18px!important"));
 assert.ok(bar.includes('id="quickJumpExpatOrder"'));
 assert.ok(html.includes('.quick-jump-btn{display:flex;min-width:0;min-height:48px;align-items:center;justify-content:center;gap:6px;padding:6px 5px;border:1px solid var(--line);border-radius:13px;background:var(--card);color:var(--ink);font:600 11.5px \'Readex Pro\',Tahoma,sans-serif;text-decoration:none;white-space:normal;text-align:center;overflow:hidden}'));
});
test("regional catalogue manifest loads quickly while full offline warming runs after Service Worker activation",()=>{
 assert.ok(html.includes('loadRegionalCatalogManifest(false).then(()=>checkRemoteVersionSilently())'));
 assert.ok(html.includes('manifest.json?v=3.1.0'));
 assert.ok(html.includes('cache:"no-store"'));
 assert.ok(html.includes('districtCounts.length!==335'));
 assert.ok(!html.includes('loadRegionalCatalogManifest(false).then(()=>warmUnifiedSearchIndex(false))'));
 assert.ok(html.includes('navigator.serviceWorker.ready'));
 assert.ok(html.includes('requestOfflineCatalogueWarmup()'));
 assert.ok(sw.includes('DALILNA_WARM_OFFLINE_CATALOG'));
});
test("service worker refreshes regional data and the profile/Add hub assets from the network",()=>{
 assert.ok(sw.includes('CACHE_PREFIX + "v3.2.4-account-deletion-data-safety-google-webview-guard1"'));
 assert.ok(sw.includes('url.pathname.includes("/regional-catalog/")'));
 assert.ok(sw.includes('url.pathname.endsWith("/app-update.js")'));
 assert.ok(sw.includes('fetch(request, { cache: "no-store" })'));
 assert.ok(sw.includes('app-update.js?v=3.1.0-store-safe1'));
 assert.ok(sw.includes('v3.0.0.js?v=3.1.0-profile-identity1'));
 assert.ok(sw.includes('v3.0.0.css?v=3.1.0-profile-polish1'));
 assert.ok(sw.includes('features-2.1.css?v=3.1.0'));
 assert.ok(sw.includes('./smart-upgrades.js?v=3.2.2-family-order-shortcut'));
 assert.ok(sw.includes('./smart-upgrades.css?v=3.2.2-quick-jump'));
});

test("home results stay mounted in a stable slot and can move to the top search panel",()=>{for(const token of ['id="homeListSlot"','id="latestT"','id="list"','id="searchResultsTop"','id="searchResultList"','id="clearSearch"'])assert.ok(html.includes(token),token);});

test("home quick jump bar points to existing exchange, calculator and emergency cards",()=>{
 for(const token of ['id="quickJumpBar"','data-quick-jump="fxBox"','data-quick-jump="fxCalcBox"','data-quick-jump="emBox"','id="fxCalcBox"'])assert.ok(html.includes(token),token);
 assert.ok(features.includes('scrollIntoView({behavior:"smooth",block:"start"})'));
 assert.ok(features.includes('quick-jump-highlight'));
});
test("emergency contacts remain direct tel links and include a return-to-search control",()=>{
 assert.ok(html.includes('href="tel:'));
 assert.ok(html.includes('id="emBackToTop"'));
 assert.ok(features.includes('event.target.closest("#emBackToTop")'));
});

test("search icon is a working submit button and Enter reveals results",()=>{
 assert.ok(html.includes('id="searchSubmit"'));
 assert.ok(inline.join("\n").includes('$("#searchSubmit").addEventListener("click",renderSearchAndRevealResults)'));
 assert.ok(html.includes('event.key==="Enter"'));
 assert.ok(html.includes('searchRenderTimer=window.setTimeout'));
});
test("emergency card stays visible until search is cleared or back-to-search is pressed",()=>{
 assert.ok(features.includes('if(id==="emBox")document.body.classList.add("quick-jump-reveal-emergency")'));
 assert.ok(!features.includes('classList.remove("quick-jump-reveal-emergency"),1600'));
 assert.ok(features.includes('if(!active)document.body.classList.remove("quick-jump-reveal-emergency")'));
 assert.ok(features.includes('scrollIntoView({behavior:"smooth",block:"start"})'));
});

test("search state observer cannot recursively observe its own hidden updates",()=>{
 const sync=features.slice(features.indexOf("function syncSearch"),features.indexOf("function scrollToQuickTarget"));
 assert.ok(sync.includes("clear.hidden!==shouldHide"));
 assert.ok(features.includes('attributeFilter:["aria-pressed"]'));
 assert.ok(!features.includes('attributeFilter:["aria-pressed","hidden"]'));
});
test("regional catalogue requests are cancelled before a newer search starts and cache against the snapshot",()=>{
 assert.ok(html.includes("liveDirectoryController.abort()"));
 assert.ok(html.includes("controller.signal.aborted"));
 assert.ok(html.includes("searchRegionalCatalogProgressive"));
 assert.ok(html.includes("encodeURIComponent(region.file)+\"?v=\"+encodeURIComponent(manifest.snapshotDate||\"3.1.0\")"));
 assert.ok(html.includes("await writeRegionalCatalogCache(region.file,manifest.snapshotDate,data)"));
});

test("Dalilna quick jump buttons use SVG icons and native anchor targets",()=>{
 assert.ok(html.includes('href="#fxBox"'));
 assert.ok(html.includes('href="#fxCalcBox"'));
 assert.ok(html.includes('href="#emBox"'));
 assert.ok(html.includes('class="quick-jump-icon"'));
 assert.ok(!html.includes('>💱 الصرف والذهب'));
 assert.ok(!html.includes('>🧮 حاسبة التحويل'));
 assert.ok(!html.includes('>🚨 أرقام الطوارئ'));
 assert.ok(features.includes('scrollIntoView({behavior:"smooth",block:"start"})'));
});

test("quick-jump labels wrap inside their own cards on narrow screens",()=>{
 assert.ok(quickCss.includes("grid-template-columns:repeat(3,minmax(0,1fr))"));
 assert.ok(quickCss.includes(".quick-jump-btn > span:last-child"));
 assert.ok(quickCss.includes("white-space:normal"));
 assert.ok(quickCss.includes("overflow-wrap:break-word"));
 assert.ok(quickCss.includes("@media(max-width:380px)"));
 assert.ok(quickCss.includes("min-height:56px"));
});

test("approved listing cards omit empty-image placeholders",()=>{
 assert.ok(!html.includes('shared-listing-image-fallback no-image'));
 assert.ok(!client.includes('shared-listing-image-fallback no-image'));
});
test("currency, gold and emergency areas use matching vector icons",()=>{
 assert.ok(html.includes('class="fx-asset-icon '));
 assert.ok(html.includes('class="emergency-heading"'));
 assert.ok(html.includes('emergency-number-link'));
});

test("shared marketplace cards render safe HTTPS merchant image URLs",()=>{
 assert.ok(client.includes("const imageSource = typeof item.imageData === \"string\""));
 assert.ok(client.includes("remoteImage = parsedImage.protocol === \"https:\""));
 assert.ok(client.includes('img.referrerPolicy = "no-referrer"'));
 assert.ok(client.includes('img.addEventListener("error", () => img.remove()'));
});
