"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { validateAndroidBuildMetadata } = require("../scripts/android-build-metadata.cjs");

const gradleSource = (name, versionCodeExpression = "versionCodeForBuild") => [
  'val versionCodeForBuild = versionMetadataInt("androidVersionCode")',
  "android {",
  "    defaultConfig {",
  "        versionCode = " + versionCodeExpression,
  '        versionName = "' + name + '"',
  "    }",
  "}"
].join("\n");

const metadata = (name, code) => ({
  version: name,
  androidVersion: name,
  versionCode: code,
  androidVersionCode: code
});

test("accepts the current 3.2.4 release metadata and Gradle identity", () => {
  assert.deepEqual(
    validateAndroidBuildMetadata({
      version: metadata("3.2.4", 4129902),
      gradleSource: gradleSource("3.2.4")
    }),
    { versionName: "3.2.4", versionCode: 4129902 }
  );
});

test("accepts a future monthly release without workflow version pins", () => {
  assert.deepEqual(
    validateAndroidBuildMetadata({
      version: metadata("3.2.5", 4129903),
      gradleSource: gradleSource("3.2.5")
    }),
    { versionName: "3.2.5", versionCode: 4129903 }
  );
});

test("accepts a literal Gradle versionCode when it matches version.json", () => {
  assert.deepEqual(
    validateAndroidBuildMetadata({
      version: metadata("3.2.5", 4129903),
      gradleSource: gradleSource("3.2.5", "4129903")
    }),
    { versionName: "3.2.5", versionCode: 4129903 }
  );
});

test("rejects mismatched version and androidVersion names", () => {
  assert.throws(
    () => validateAndroidBuildMetadata({
      version: { ...metadata("3.2.5", 4129903), androidVersion: "3.2.4" },
      gradleSource: gradleSource("3.2.5")
    }),
    /matching non-empty version and androidVersion/
  );
});

test("rejects mismatched, non-integer, or unsafe version codes", () => {
  const cases = [
    { ...metadata("3.2.5", 4129903), androidVersionCode: 4129902 },
    { ...metadata("3.2.5", 4129903), versionCode: "4129903" },
    { ...metadata("3.2.5", 4129903), androidVersionCode: 0 },
    { ...metadata("3.2.5", 4129903), androidVersionCode: Number.MAX_SAFE_INTEGER + 1 }
  ];

  for (const version of cases) {
    assert.throws(
      () => validateAndroidBuildMetadata({
        version,
        gradleSource: gradleSource("3.2.5")
      }),
      /matching positive safe integer/
    );
  }
});

test("rejects a Gradle versionName mismatch", () => {
  assert.throws(
    () => validateAndroidBuildMetadata({
      version: metadata("3.2.5", 4129903),
      gradleSource: gradleSource("3.2.4")
    }),
    /Gradle versionName must match/
  );
});

test("rejects a Gradle versionCode mismatch or an unbound expression", () => {
  assert.throws(
    () => validateAndroidBuildMetadata({
      version: metadata("3.2.5", 4129903),
      gradleSource: gradleSource("3.2.5", "4129902")
    }),
    /Gradle versionCode must match/
  );

  assert.throws(
    () => validateAndroidBuildMetadata({
      version: metadata("3.2.5", 4129903),
      gradleSource: gradleSource("3.2.5", "generatedVersionCode")
    }),
    /must be a positive integer or versionCodeForBuild/
  );
});
