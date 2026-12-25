"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const root=path.resolve(__dirname,".."),read=name=>fs.readFileSync(path.join(root,name),"utf8");
test("v3 app files and offline-first enhancements are synchronized into Android WebView",()=>{
 const html=read("index.html");
 const androidHtml=read("android/app/src/main/assets/index.html");
 const androidJs=read("android/app/src/main/assets/v3.0.0.js");
 const androidSw=read("android/app/src/main/assets/sw.js");
 assert.ok(html.includes("v3.0.0.css?v=3.1.0-profile-polish1"));
 assert.ok(html.includes("v3.0.0.js?v=3.1.0-profile-identity1"));
 assert.ok(html.includes("./offline-data.js?v=3.1.0-offline2"));
 assert.ok(html.includes('id="offlineStatus"'));
 assert.ok(html.includes("./smart-upgrades.js?v=3.2.2-family-order-shortcut"));
 assert.ok(html.includes("./auth-support.js?v=3.2.4-account-deletion"));
 assert.ok(read("sw.js").includes("v3.2.4-account-deletion-data-safety"));
 assert.equal(Buffer.compare(Buffer.from(androidHtml),Buffer.from(html)),0,"Android index must match PWA index");
 assert.equal(Buffer.compare(Buffer.from(androidJs),fs.readFileSync(path.join(root,"v3.0.0.js"))),0,"Android profile script must match PWA");
 assert.equal(Buffer.compare(Buffer.from(androidSw),Buffer.from(read("sw.js"))),0,"Android Service Worker must match PWA");
});
test("saved hub, animation, job filters and local assistant source labels are wired",()=>{
 const js=read("v3.0.0.js"),features=read("features-2.1.js"),app=read("index.html");
 assert.doesNotThrow(()=>new Function(js));
 assert.doesNotThrow(()=>new Function(features));
 assert.ok(js.includes("dalilna:favorite-change"));assert.ok(js.includes("cubic-bezier"));assert.ok(js.includes("savedHubDialog"));
 assert.ok(features.includes("jobsInlineSearch"));assert.ok(features.includes("jobsSavedFilter"));assert.ok(features.includes("dalilna-job-favs-records-v1"));
 assert.ok(features.includes("التقديم عبر صفحة المصدر"));assert.ok(app.includes("assistant-origin-badge"));assert.ok(app.includes("المجيب: دليلنا المحلي"));
});
