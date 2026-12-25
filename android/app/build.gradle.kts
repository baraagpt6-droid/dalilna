import java.util.Properties

plugins {
    id("com.android.application")
}

val firebaseAndroidConfigFile = file("google-services.json")
if (firebaseAndroidConfigFile.isFile) {
    apply(plugin = "com.google.gms.google-services")
}

val adsConfig = Properties().apply {
    val configFile = rootProject.file("android/ads.properties")
    if (configFile.exists()) configFile.inputStream().use { load(it) }
}

fun adsValue(envName: String, propertyName: String, fallback: String = ""): String {
    val fromEnvironment = System.getenv(envName)?.trim().orEmpty()
    if (fromEnvironment.isNotEmpty()) return fromEnvironment
    return adsConfig.getProperty(propertyName, fallback).trim()
}

val testAdMobAppId = adsValue(
    "DALILNA_TEST_ADMOB_APP_ID",
    "test.appId",
    "ca-app-pub-3940256099942544~3347511713"
)
val testBannerAdUnitId = adsValue(
    "DALILNA_TEST_ADMOB_BANNER_AD_UNIT_ID",
    "test.bannerAdUnitId",
    "ca-app-pub-3940256099942544/9214589741"
)
val releaseAdMobAppId = adsValue("ADMOB_APP_ID", "release.appId")
val releaseBannerAdUnitId = adsValue("ADMOB_BANNER_AD_UNIT_ID", "release.bannerAdUnitId")

val persistentKeystorePath = System.getenv("ANDROID_KEYSTORE_FILE")
val persistentKeystorePassword = System.getenv("KEYSTORE_PASSWORD")
    ?.takeIf { it.isNotBlank() }
    ?: System.getenv("ANDROID_KEYSTORE_PASSWORD")
val persistentKeyAlias = System.getenv("KEY_ALIAS")
    ?.takeIf { it.isNotBlank() }
    ?: System.getenv("ANDROID_KEY_ALIAS")
val persistentKeyPassword = System.getenv("KEY_PASSWORD")
    ?.takeIf { it.isNotBlank() }
    ?: System.getenv("ANDROID_KEY_PASSWORD")
val persistentSigningConfigured = listOf(
    persistentKeystorePath,
    persistentKeystorePassword,
    persistentKeyAlias,
    persistentKeyPassword
).all { !it.isNullOrBlank() }

android {
    namespace = "ye.dalilna.app"
    compileSdk = 36

    // version.json is the single source of truth for the binary and embedded OTA update.
    val versionMetadataText = rootProject.file("version.json").readText(Charsets.UTF_8)
    fun versionMetadataInt(key: String): Int {
        val value = Regex("\"$key\"\\s*:\\s*(\\d+)")
            .find(versionMetadataText)?.groupValues?.get(1)
            ?: error("version.json must declare numeric $key")
        return value.toInt()
    }
    fun versionMetadataString(key: String): String {
        return Regex("\"$key\"\\s*:\\s*\"([^\"]+)\"")
            .find(versionMetadataText)?.groupValues?.get(1)
            ?: error("version.json must declare string $key")
    }
    val webVersionName = versionMetadataString("version")
    val androidVersionName = versionMetadataString("androidVersion")
    val declaredWebVersionName = versionMetadataString("webVersion")
    check(webVersionName == androidVersionName && androidVersionName == declaredWebVersionName) {
        "version.json version, webVersion and androidVersion values must match."
    }
    val versionCodeForBuild = versionMetadataInt("androidVersionCode")
    check(versionMetadataInt("versionCode") == versionCodeForBuild) {
        "versionCode and androidVersionCode in version.json must match."
    }

    val persistentSigning = if (persistentSigningConfigured) {
        signingConfigs.create("persistent") {
            storeFile = file(persistentKeystorePath!!)
            storePassword = persistentKeystorePassword
            keyAlias = persistentKeyAlias
            keyPassword = persistentKeyPassword
        }
    } else null

    defaultConfig {
        applicationId = "ye.dalilna.app"
        minSdk = 24
        targetSdk = 36
        versionCode = versionCodeForBuild
        versionName = androidVersionName
        manifestPlaceholders["adMobAppId"] = testAdMobAppId
    }

    buildTypes {
        debug {
            applicationIdSuffix = ".debug"
            versionNameSuffix = "-debug"
            manifestPlaceholders["adMobAppId"] = testAdMobAppId
            buildConfigField("String", "ADMOB_APP_ID", "\"$testAdMobAppId\"")
            buildConfigField("String", "ADMOB_BANNER_AD_UNIT_ID", "\"$testBannerAdUnitId\"")
            if (persistentSigning != null) signingConfig = persistentSigning
        }
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )

            val configuredReleaseAppId = releaseAdMobAppId.ifBlank { testAdMobAppId }
            val configuredReleaseBannerId = releaseBannerAdUnitId.ifBlank { testBannerAdUnitId }
            manifestPlaceholders["adMobAppId"] = configuredReleaseAppId
            buildConfigField("String", "ADMOB_APP_ID", "\"$configuredReleaseAppId\"")
            buildConfigField("String", "ADMOB_BANNER_AD_UNIT_ID", "\"$configuredReleaseBannerId\"")
            if (persistentSigning != null) signingConfig = persistentSigning
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    buildFeatures {
        buildConfig = true
    }
}

tasks.configureEach {
    if (name == "preReleaseBuild") {
        doFirst {
            check(releaseAdMobAppId.matches(Regex("ca-app-pub-[0-9]{16}~[0-9]{10}"))) {
                "A real ADMOB_APP_ID must be configured before building a release."
            }
            check(releaseBannerAdUnitId.matches(Regex("ca-app-pub-[0-9]{16}/[0-9]{10}"))) {
                "A real ADMOB_BANNER_AD_UNIT_ID must be configured before building a release."
            }
            check(persistentSigningConfigured) {
                "The persistent Android release keystore is required for a signed release."
            }
            check(firebaseAndroidConfigFile.isFile) {
                "google-services.json is required for a signed Release build."
            }
            val firebaseRoot = groovy.json.JsonSlurper()
                .parseText(firebaseAndroidConfigFile.readText(Charsets.UTF_8)) as? Map<*, *>
            val firebaseProject = firebaseRoot?.get("project_info") as? Map<*, *>
            check(firebaseProject?.get("project_id") == "dalilna-yemen-app") {
                "google-services.json must belong to the Dalilna Yemen Firebase project."
            }
            val firebaseClients = firebaseRoot?.get("client") as? List<*>
            val androidClient = firebaseClients?.firstOrNull { client ->
                val clientInfo = (client as? Map<*, *>)?.get("client_info") as? Map<*, *>
                val androidInfo = clientInfo?.get("android_client_info") as? Map<*, *>
                androidInfo?.get("package_name") == "ye.dalilna.app"
            } as? Map<*, *>
            check(androidClient != null) {
                "google-services.json must contain the ye.dalilna.app Android client."
            }
            val oauthClients = androidClient["oauth_client"] as? List<*>
            val webOAuthClients = oauthClients?.filter { oauthClient ->
                (oauthClient as? Map<*, *>)?.get("client_type")?.toString() == "3"
            }.orEmpty()
            check(webOAuthClients.isNotEmpty()) {
                "google-services.json must contain a Web OAuth client for default_web_client_id."
            }
            val validAndroidOAuthClients = oauthClients?.filter { oauthClient ->
                val oauthMap = oauthClient as? Map<*, *>
                if (oauthMap?.get("client_type")?.toString() != "1") {
                    false
                } else {
                    val androidInfo = oauthMap["android_info"] as? Map<*, *>
                    val oauthPackage = androidInfo?.get("package_name")?.toString()
                    val certificateHash = androidInfo?.get("certificate_hash")?.toString().orEmpty()
                    oauthPackage == "ye.dalilna.app" && certificateHash.isNotBlank()
                }
            }.orEmpty()
            check(validAndroidOAuthClients.isNotEmpty()) {
                "google-services.json must contain an Android OAuth client for ye.dalilna.app with a certificate_hash."
            }
        }
    }
}

dependencies {
    implementation("androidx.webkit:webkit:1.12.1")
    implementation("androidx.core:core:1.15.0")
    implementation("androidx.credentials:credentials:1.6.0")
    implementation("androidx.credentials:credentials-play-services-auth:1.6.0")
    implementation("com.google.android.libraries.identity.googleid:googleid:1.2.1")
    implementation("com.google.android.gms:play-services-ads:25.5.0")
    implementation("com.google.android.ump:user-messaging-platform:4.0.0")
}
