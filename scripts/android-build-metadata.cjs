"use strict";

function validateAndroidBuildMetadata({ version, gradleSource }) {
  if (!version || typeof version !== "object" || Array.isArray(version)) {
    throw new Error("version.json must contain a JSON object.");
  }

  const versionName = typeof version.version === "string" ? version.version.trim() : "";
  const androidVersionName = typeof version.androidVersion === "string"
    ? version.androidVersion.trim()
    : "";

  if (
    !versionName ||
    versionName !== androidVersionName ||
    !/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/.test(versionName)
  ) {
    throw new Error(
      "version.json must contain matching non-empty version and androidVersion values in a safe version format."
    );
  }

  const versionCode = version.versionCode;
  const androidVersionCode = version.androidVersionCode;

  if (
    !Number.isSafeInteger(versionCode) ||
    versionCode <= 0 ||
    !Number.isSafeInteger(androidVersionCode) ||
    androidVersionCode <= 0 ||
    versionCode !== androidVersionCode
  ) {
    throw new Error(
      "version.json must contain matching positive safe integer versionCode and androidVersionCode values."
    );
  }

  if (typeof gradleSource !== "string" || !gradleSource.trim()) {
    throw new Error("Android Gradle source is required for version validation.");
  }

  const gradleVersionNameMatch = gradleSource.match(
    /^\s*versionName\s*=\s*(.*?)\s*$/m
  );

  if (!gradleVersionNameMatch) {
    throw new Error("Android Gradle defaultConfig must declare versionName.");
  }

  const gradleVersionNameExpression = gradleVersionNameMatch[1].trim();
  const gradleVersionName = /^"([^"]+)"$/.test(gradleVersionNameExpression)
    ? gradleVersionNameExpression.slice(1, -1)
    : gradleVersionNameExpression === "androidVersionName" &&
        /val\s+androidVersionName\s*=\s*versionMetadataString\("androidVersion"\)/.test(gradleSource)
      ? androidVersionName
      : null;

  if (gradleVersionName !== androidVersionName) {
    throw new Error("Android Gradle versionName must match version.json androidVersion.");
  }

  const versionCodeSourceMatch = gradleSource.match(
    /^\s*val\s+versionCodeForBuild\s*=\s*versionMetadataInt\("androidVersionCode"\)\s*$/m
  );
  const gradleVersionCodeMatch = gradleSource.match(
    /^\s*versionCode\s*=\s*(.+?)\s*$/m
  );

  if (!gradleVersionCodeMatch) {
    throw new Error("Android Gradle defaultConfig must declare versionCode.");
  }

  const gradleVersionCodeExpression = gradleVersionCodeMatch[1].trim();
  let gradleVersionCode;

  if (/^\d+$/.test(gradleVersionCodeExpression)) {
    gradleVersionCode = Number(gradleVersionCodeExpression);
  } else if (
    gradleVersionCodeExpression === "versionCodeForBuild" &&
    versionCodeSourceMatch
  ) {
    gradleVersionCode = androidVersionCode;
  } else {
    throw new Error(
      "Android Gradle versionCode must be a positive integer or versionCodeForBuild sourced from version.json androidVersionCode."
    );
  }

  if (
    !Number.isSafeInteger(gradleVersionCode) ||
    gradleVersionCode <= 0 ||
    gradleVersionCode !== androidVersionCode
  ) {
    throw new Error("Android Gradle versionCode must match version.json androidVersionCode.");
  }

  return { versionName, versionCode };
}

module.exports = { validateAndroidBuildMetadata };
