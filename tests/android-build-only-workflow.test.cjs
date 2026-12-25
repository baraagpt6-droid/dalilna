"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");

const workflow = fs.readFileSync(".github/workflows/android-build-only.yml", "utf8");
const legacyAndroidWorkflow = fs.readFileSync(".github/workflows/android-apk.yml", "utf8");

test("manual Android build workflow uses the selected release branch", () => {
  assert.match(workflow, /^on:\s*\n\s+workflow_dispatch:/m);
  assert.match(workflow, /ref:\s*\$\{\{\s*github\.ref\s*\}\}/);
  assert.match(workflow, /permissions:\s*\n\s+contents:\s*read/m);
});

test("manual Android build workflow configures persistent signing and Firebase web config", () => {
  for (const name of [
    "ANDROID_KEYSTORE_BASE64",
    "ANDROID_KEYSTORE_PASSWORD",
    "ANDROID_KEY_ALIAS",
    "ANDROID_KEY_PASSWORD"
  ]) {
    assert.ok(workflow.includes("secrets." + name), "Missing " + name);
  }
  for (const name of [
    "DALILNA_FIREBASE_API_KEY",
    "DALILNA_FIREBASE_AUTH_DOMAIN",
    "DALILNA_FIREBASE_PROJECT_ID",
    "DALILNA_FIREBASE_APP_ID"
  ]) {
    assert.ok(workflow.includes("vars." + name), "Missing " + name);
  }
  assert.ok(workflow.includes("dalilna-yemen-app"));
});

test("manual Android build workflow verifies signed APK and AAB", () => {
  assert.ok(workflow.includes(":android:app:assembleRelease"));
  assert.ok(workflow.includes(":android:app:bundleRelease"));
  assert.ok(workflow.includes("jarsigner -verify"));
  assert.ok(workflow.includes("apksigner"));
  assert.ok(workflow.includes("android/app/build/outputs/apk/release/output-metadata.json"));
  assert.ok(workflow.includes("upload-keystore-fingerprints.txt"));
  assert.ok(workflow.includes("aab-signing-fingerprints.txt"));
  assert.ok(workflow.includes("release-artifact-metadata/r8/mapping.txt"));
  assert.ok(workflow.includes("release-artifact-metadata/r8/usage.txt"));
  assert.ok(workflow.includes("release-artifact-metadata/r8/configuration.txt"));
  assert.ok(workflow.includes("release-artifact-metadata/r8/seeds.txt"));
  assert.ok(workflow.includes("Collect R8 mapping and shrinker reports"));
  assert.ok(workflow.includes("outputs/mapping/release"));
  assert.ok(workflow.includes("cmp -s release-artifact-metadata/upload-keystore-fingerprints.txt release-artifact-metadata/aab-signing-fingerprints.txt"));
  assert.ok(workflow.includes("validateAndroidBuildMetadata"));
  assert.ok(workflow.includes("steps.release-version.outputs.version"));
  assert.ok(workflow.includes("steps.release-version.outputs.version_code"));
  assert.ok(workflow.includes("EXPECTED_VERSION_NAME"));
  assert.ok(workflow.includes("EXPECTED_VERSION_CODE"));
  assert.ok(!workflow.includes("3.2.4"), "Workflow must not pin a historical versionName.");
  assert.ok(!workflow.includes("4129902"), "Workflow must not pin a historical versionCode.");
});

test("manual Android build workflow only uploads artifacts and cannot publish releases", () => {
  assert.ok(workflow.includes("actions/upload-artifact@v4"));
  assert.ok(workflow.includes("app-release.apk"));
  assert.ok(workflow.includes("app-release.aab"));
  for (const forbidden of [
    "google-github-actions/auth",
    "stage_google_play_draft.py",
    "gh release upload",
    "actions/deploy-pages",
    "workflow_dispatch: {}"
  ]) {
    assert.ok(!workflow.includes(forbidden), "Unexpected publish action: " + forbidden);
  }
  assert.match(workflow, /persist-credentials:\s*false/);
});

test("release branch dispatch calls the reusable build-only workflow and skips the Closed testing publisher", () => {
  assert.ok(legacyAndroidWorkflow.includes("[release-build-only]"));
  assert.ok(legacyAndroidWorkflow.includes("github.ref != 'refs/heads/release/v3.2.4-account-deletion'"));
  assert.ok(legacyAndroidWorkflow.includes("uses: ./.github/workflows/android-build-only.yml"));
  assert.ok(legacyAndroidWorkflow.includes("secrets: inherit"));
  assert.ok(legacyAndroidWorkflow.includes("github.ref == 'refs/heads/release/v3.2.4-account-deletion'"));
  assert.ok(workflow.includes("workflow_call:"));
});
