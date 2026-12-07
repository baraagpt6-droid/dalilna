"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const root=path.resolve(__dirname,".."),read=name=>fs.readFileSync(path.join(root,name),"utf8");
test("v3 app files load in PWA while offline-first enhancements remain isolated from Android WebView",()=>{
 const html=read("index.html");
 const androidHtml=read("android/app/src/main/assets/index.html");
 const androidJs=read("android/app/src/main/assets/v3.0.0.js");
 const androidSw=read("android/app/src/main/assets/sw.js");
 assert.ok(html.includes("v3.0.0.css?v=3.1.0-profile-polish1"));
 assert.ok(html.includes("v3.0.0.js?v=3.1.0-profile-identity1"));
 assert.ok(html.includes("./offline-data.js?v=3.1.0-offline2"));
 assert.ok(read("sw.js").includes("v3.2.2-offline-first5-auth-session-profile-assistant-bidi-family2"));
 assert.ok(!androidHtml.includes("offline-data.js"));
 assert.ok(!androidHtml.includes('id="offlineStatus"'));
 assert.ok(!androidJs.includes("window.DalilnaOffline"));
 assert.ok(androidSw.includes("v3.1.0-ui-unified1"));
});
test("saved hub, animation, job filters and local assistant source labels are wired",()=>{
 const js=read("v3.0.0.js"),features=read("features-2.1.js"),app=read("index.html");
 assert.doesNotThrow(()=>new Function(js));
 assert.doesNotThrow(()=>new Function(features));
 assert.ok(js.includes("dalilna:favorite-change"));assert.ok(js.includes("cubic-bezier"));assert.ok(js.includes("savedHubDialog"));
 assert.ok(features.includes("jobsInlineSearch"));assert.ok(features.includes("jobsSavedFilter"));assert.ok(features.includes("dalilna-job-favs-records-v1"));
 assert.ok(features.includes("التقديم عبر صفحة المصدر"));assert.ok(app.includes("assistant-origin-badge"));assert.ok(app.includes("المجيب: دليلنا المحلي"));
});
