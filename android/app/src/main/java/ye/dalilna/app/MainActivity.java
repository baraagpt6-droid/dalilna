package ye.dalilna.app;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.os.Build;
import android.os.Bundle;
import android.os.CancellationSignal;
import android.os.Handler;
import android.os.Looper;
import android.webkit.GeolocationPermissions;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.ServiceWorkerController;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.view.Gravity;
import android.view.View;
import android.widget.FrameLayout;
import android.widget.Toast;

import com.google.android.gms.ads.AdListener;
import com.google.android.gms.ads.AdRequest;
import com.google.android.gms.ads.AdSize;
import com.google.android.gms.ads.AdView;
import com.google.android.gms.ads.LoadAdError;
import com.google.android.gms.ads.MobileAds;
import com.google.android.ump.ConsentInformation;
import com.google.android.ump.ConsentRequestParameters;
import com.google.android.ump.UserMessagingPlatform;
import com.google.android.gms.common.ConnectionResult;
import com.google.android.gms.common.GoogleApiAvailability;
import com.google.android.libraries.identity.googleid.GetGoogleIdOption;
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential;
import com.google.android.libraries.identity.googleid.GoogleIdTokenParsingException;

import org.json.JSONObject;

import java.util.concurrent.Executor;

import androidx.credentials.ClearCredentialStateRequest;
import androidx.credentials.Credential;
import androidx.credentials.CredentialManager;
import androidx.credentials.CredentialManagerCallback;
import androidx.credentials.CustomCredential;
import androidx.credentials.GetCredentialRequest;
import androidx.credentials.GetCredentialResponse;
import androidx.credentials.exceptions.ClearCredentialException;
import androidx.credentials.exceptions.GetCredentialException;
import androidx.webkit.WebViewAssetLoader;
import androidx.core.view.WindowCompat;

public class MainActivity extends Activity {
    private static final int REQ_AUDIO = 301;
    private static final int REQ_LOCATION = 302;
    private static final int REQ_FILE = 303;
    private static final String REMOTE_APP_URL = "https://baraagpt6-droid.github.io/dalilna/";
    private static final String LOCAL_APP_URL = "https://appassets.androidplatform.net/assets/index.html";
    private static final String PREFS = "dalilna_web_runtime";
    private static final String KEY_STORAGE = "local_storage_snapshot";
    private static final String KEY_REMOTE_READY = "remote_content_ready";
    private static final String KEY_LAST_REMOTE_ATTEMPT = "last_remote_attempt_ms";
    private static final int MAX_STORAGE_BYTES = 4 * 1024 * 1024;

    private WebView webView;
    private WebViewAssetLoader assetLoader;
    private FrameLayout rootLayout;
    private AdView adView;
    private ConsentInformation consentInformation;
    private boolean adsInitialized = false;
    private boolean adsSdkReady = false;
    private boolean adRequested = false;
    private boolean adLoaded = false;
    private boolean detailScreenVisible = false;
    private boolean adsDestroyed = false;
    private boolean adViewPaused = true;
    private android.content.SharedPreferences preferences;
    private boolean fallbackLoading = false;
    private CredentialManager credentialManager;
    private boolean googleSignInInProgress = false;
    private final Executor mainExecutor = command -> new Handler(Looper.getMainLooper()).post(command);
    private PermissionRequest pendingWebPermission;
    private GeolocationPermissions.Callback pendingGeoCallback;
    private String pendingGeoOrigin;
    private ValueCallback<Uri[]> fileChooserCallback;

    private final class DalilnaNativeBridge {
        @JavascriptInterface
        public int getVersionCode() {
            return BuildConfig.VERSION_CODE;
        }

        @JavascriptInterface
        public String getVersionName() {
            return BuildConfig.VERSION_NAME;
        }

        @JavascriptInterface
        public String loadLocalStorage() {
            return preferences.getString(KEY_STORAGE, "{}");
        }

        @JavascriptInterface
        public void saveLocalStorage(String snapshot) {
            if (snapshot == null || snapshot.length() > MAX_STORAGE_BYTES) return;
            try {
                preferences.edit().putString(KEY_STORAGE, snapshot).apply();
            } catch (Exception ignored) { }
        }

        @JavascriptInterface
        public void markRemoteReady() {
            preferences.edit().putBoolean(KEY_REMOTE_READY, true).apply();
        }

        @JavascriptInterface
        public void switchToRemote() {
            runOnUiThread(() -> {
                if (webView == null) return;
                String current = webView.getUrl();
                if (current == null || !current.startsWith("https://appassets.androidplatform.net/")) return;
                long last = preferences.getLong(KEY_LAST_REMOTE_ATTEMPT, 0L);
                long now = System.currentTimeMillis();
                if (now - last < 30000L) return;
                preferences.edit().putLong(KEY_LAST_REMOTE_ATTEMPT, now).apply();
                fallbackLoading = false;
                webView.loadUrl(REMOTE_APP_URL);
            });
        }

        @JavascriptInterface
        public void setDetailBannerVisible(boolean visible) {
            runOnUiThread(() -> setDetailBannerVisibleOnUi(visible));
        }

        @JavascriptInterface
        public void showPrivacyOptionsForm() {
            runOnUiThread(MainActivity.this::openPrivacyOptionsForm);
        }

        @JavascriptInterface
        public void startGoogleSignIn() {
            runOnUiThread(MainActivity.this::startNativeGoogleSignIn);
        }

        @JavascriptInterface
        public void clearGoogleCredentialState() {
            runOnUiThread(() -> {
                if (webView == null) return;
                String currentUrl = webView.getUrl();
                Uri currentUri = currentUrl == null ? null : Uri.parse(currentUrl);
                if (isTrustedAppUrl(currentUri)) clearGoogleCredentialStateOnUi();
            });
        }
    }

    @SuppressLint({"SetJavaScriptEnabled", "JavascriptInterface"})
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        WindowCompat.setDecorFitsSystemWindows(getWindow(), true);
        getWindow().setStatusBarColor(android.graphics.Color.rgb(24, 20, 17));
        getWindow().setNavigationBarColor(android.graphics.Color.rgb(18, 14, 12));

        preferences = getSharedPreferences(PREFS, MODE_PRIVATE);
        assetLoader = new WebViewAssetLoader.Builder()
                .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this))
                .build();

        rootLayout = new FrameLayout(this);
        rootLayout.setBackgroundColor(android.graphics.Color.rgb(24, 20, 17));

        webView = new WebView(this);
        rootLayout.addView(webView, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));

        // Standard banner: bottom-center, shown only while the details dialog is open.
        try {
            adView = new AdView(this);
            adView.setAdUnitId(BuildConfig.ADMOB_BANNER_AD_UNIT_ID);
            adView.setAdSize(AdSize.BANNER);
            adView.setBackgroundColor(android.graphics.Color.rgb(24, 20, 17));
            adView.setVisibility(View.GONE);
            FrameLayout.LayoutParams adParams = new FrameLayout.LayoutParams(
                    dp(320), dp(50), Gravity.BOTTOM | Gravity.CENTER_HORIZONTAL);
            rootLayout.addView(adView, adParams);
        } catch (RuntimeException ignored) {
            adView = null;
        }
        setContentView(rootLayout);
        beginAdsConsentFlow();
        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(true);
        settings.setSupportMultipleWindows(false);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setMediaPlaybackRequiresUserGesture(true);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) settings.setSafeBrowsingEnabled(true);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            ServiceWorkerController.getInstance().getServiceWorkerWebSettings().setCacheMode(WebSettings.LOAD_DEFAULT);
        }

        webView.addJavascriptInterface(new DalilnaNativeBridge(), "DalilnaNative");
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public android.webkit.WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                return assetLoader.shouldInterceptRequest(request.getUrl());
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (isTrustedAppUrl(uri)) return false;
                String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase();
                if ("https".equals(scheme) || "http".equals(scheme) || "tel".equals(scheme) || "mailto".equals(scheme)) {
                    try {
                        startActivity(new Intent(Intent.ACTION_VIEW, uri));
                    } catch (Exception e) {
                        Toast.makeText(MainActivity.this, "لا يوجد تطبيق مناسب لفتح الرابط", Toast.LENGTH_SHORT).show();
                    }
                    return true;
                }
                return true;
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                super.onReceivedError(view, request, error);
                if (request.isForMainFrame() && isRemoteAppUrl(request.getUrl())) {
                    loadLocalFallback();
                }
            }

            @Override
            public void onReceivedHttpError(WebView view, WebResourceRequest request, android.webkit.WebResourceResponse response) {
                super.onReceivedHttpError(view, request, response);
                if (request.isForMainFrame() && response.getStatusCode() >= 400
                        && isRemoteAppUrl(request.getUrl())) {
                    loadLocalFallback();
                }
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                Uri finishedUri = Uri.parse(url);
                if (isRemoteAppUrl(finishedUri)) {
                    fallbackLoading = false;
                    preferences.edit().putBoolean(KEY_REMOTE_READY, true).apply();
                } else if (url.startsWith("https://appassets.androidplatform.net/assets/")) {
                    fallbackLoading = false;
                }
                updatePrivacyOptionsVisibility();
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback callback) {
                // WebView permission callbacks may originate from an iframe. Only
                // the Dalilna app origins may use the device's location permission.
                if (!isTrustedOrigin(origin)) {
                    callback.invoke(origin, false, false);
                    return;
                }
                if (checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED ||
                    checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED) {
                    callback.invoke(origin, true, false);
                } else {
                    pendingGeoOrigin = origin;
                    pendingGeoCallback = callback;
                    requestPermissions(new String[]{Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION}, REQ_LOCATION);
                }
            }

            @Override
            public void onPermissionRequest(PermissionRequest request) {
                runOnUiThread(() -> {
                    if (request.getOrigin() == null || !isTrustedOrigin(request.getOrigin().toString())) {
                        request.deny();
                        return;
                    }
                    boolean onlyAudio = request.getResources().length > 0;
                    for (String resource : request.getResources()) {
                        if (!PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(resource)) onlyAudio = false;
                    }
                    if (!onlyAudio) {
                        request.deny();
                    } else if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
                        request.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE});
                    } else {
                        pendingWebPermission = request;
                        requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, REQ_AUDIO);
                    }
                });
            }

            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (fileChooserCallback != null) fileChooserCallback.onReceiveValue(null);
                fileChooserCallback = callback;
                Intent intent = new Intent(Intent.ACTION_GET_CONTENT);
                intent.addCategory(Intent.CATEGORY_OPENABLE);
                intent.setType("image/*");
                try {
                    startActivityForResult(Intent.createChooser(intent, "اختر صورة"), REQ_FILE);
                    return true;
                } catch (Exception e) {
                    fileChooserCallback = null;
                    return false;
                }
            }
        });

        if (preferences.getBoolean(KEY_REMOTE_READY, false)) {
            preferences.edit().putLong(KEY_LAST_REMOTE_ATTEMPT, System.currentTimeMillis()).apply();
            webView.loadUrl(REMOTE_APP_URL);
        } else {
            // Start from the bundled app. Users can switch to the official PWA from the update prompt.
            webView.loadUrl(LOCAL_APP_URL);
        }
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG);
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    private boolean hasValidatedInternetConnection() {
        try {
            ConnectivityManager connectivityManager =
                    (ConnectivityManager) getSystemService(CONNECTIVITY_SERVICE);
            Network network = connectivityManager == null ? null : connectivityManager.getActiveNetwork();
            NetworkCapabilities capabilities = connectivityManager == null || network == null
                    ? null : connectivityManager.getNetworkCapabilities(network);
            return capabilities != null
                    && capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
                    && capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED);
        } catch (RuntimeException ignored) {
            return false;
        }
    }

    private void startNativeGoogleSignIn() {
        if (isFinishing() || webView == null) return;

        String currentUrl = webView.getUrl();
        Uri currentUri = currentUrl == null ? null : Uri.parse(currentUrl);
        if (!isTrustedAppUrl(currentUri)) {
            reportNativeGoogleError("تعذر بدء تسجيل Google من صفحة غير موثوقة. افتح تطبيق دليلنا ثم أعد المحاولة.");
            return;
        }
        if (googleSignInInProgress) {
            reportNativeGoogleError("طلب تسجيل Google قيد التنفيذ بالفعل. أكمل النافذة الحالية ثم حاول مجدداً.");
            return;
        }
        if (!hasValidatedInternetConnection()) {
            reportNativeGoogleError("تعذر الاتصال بالإنترنت. تحقق من الاتصال ثم أعد تسجيل الدخول عبر Google، أو استخدم البريد وكلمة المرور.");
            return;
        }

        int playServicesStatus = GoogleApiAvailability.getInstance()
                .isGooglePlayServicesAvailable(this);
        if (playServicesStatus != ConnectionResult.SUCCESS) {
            reportNativeGoogleError("خدمات Google Play غير متاحة أو تحتاج إلى تحديث. حدّث خدمات Google Play ثم أعد المحاولة، أو استخدم البريد وكلمة المرور.");
            return;
        }

        int webClientIdResource = getResources().getIdentifier(
                "default_web_client_id", "string", getPackageName());
        if (webClientIdResource == 0) {
            reportNativeGoogleError("إعداد Google غير مكتمل في هذا الإصدار. حدّث التطبيق عند توفر النسخة الجديدة، أو استخدم البريد وكلمة المرور.");
            return;
        }
        String serverClientId = getString(webClientIdResource);
        if (serverClientId == null || serverClientId.trim().isEmpty()) {
            reportNativeGoogleError("لم يُنشأ معرّف OAuth Web المطلوب لتسجيل Google. استخدم البريد وكلمة المرور حالياً.");
            return;
        }

        try {
            if (credentialManager == null) {
                credentialManager = CredentialManager.create(this);
            }

            GetGoogleIdOption googleOption = new GetGoogleIdOption.Builder()
                    .setServerClientId(serverClientId)
                    .setFilterByAuthorizedAccounts(false)
                    .setAutoSelectEnabled(false)
                    .build();
            GetCredentialRequest request = new GetCredentialRequest.Builder()
                    .addCredentialOption(googleOption)
                    .build();

            googleSignInInProgress = true;
            credentialManager.getCredentialAsync(
                    this,
                    request,
                    new CancellationSignal(),
                    mainExecutor,
                    new CredentialManagerCallback<GetCredentialResponse, GetCredentialException>() {
                        @Override
                        public void onResult(GetCredentialResponse response) {
                            googleSignInInProgress = false;
                            if (webView == null || isFinishing()) return;
                            String resultUrl = webView.getUrl();
                            Uri resultUri = resultUrl == null ? null : Uri.parse(resultUrl);
                            if (!isTrustedAppUrl(resultUri)) return;

                            Credential credential = response == null ? null : response.getCredential();
                            if (!(credential instanceof CustomCredential)
                                    || !GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL
                                    .equals(credential.getType())) {
                                reportNativeGoogleError("لم يُرجع Google بيانات تسجيل دخول صالحة. اختر حساب Google ثم أعد المحاولة.");
                                return;
                            }

                            try {
                                GoogleIdTokenCredential googleCredential =
                                        GoogleIdTokenCredential.createFrom(
                                                ((CustomCredential) credential).getData());
                                String idToken = googleCredential.getIdToken();
                                if (idToken == null || idToken.trim().isEmpty()) {
                                    reportNativeGoogleError("لم يُرجع حساب Google رمز التحقق المطلوب. أعد المحاولة.");
                                    return;
                                }
                                String script = "(function(token){"
                                        + "var auth=window.DalilnaAuthSupport;"
                                        + "if(auth&&typeof auth.acceptNativeGoogleIdToken==='function'){"
                                        + "auth.acceptNativeGoogleIdToken(token);"
                                        + "}else if(auth&&typeof auth.reportNativeGoogleError==='function'){"
                                        + "auth.reportNativeGoogleError('تعذر إكمال تهيئة المصادقة داخل التطبيق.');"
                                        + "}"
                                        + "})(" + JSONObject.quote(idToken) + ");";
                                webView.evaluateJavascript(script, null);
                            } catch (GoogleIdTokenParsingException | RuntimeException error) {
                                reportNativeGoogleError("تعذر قراءة بيانات حساب Google. حدّث خدمات Google Play ثم أعد المحاولة.");
                            }
                        }

                        @Override
                        public void onError(GetCredentialException error) {
                            googleSignInInProgress = false;
                            if (webView == null || isFinishing()) return;
                            String current = webView.getUrl();
                            Uri currentPage = current == null ? null : Uri.parse(current);
                            if (!isTrustedAppUrl(currentPage)) return;

                            String type = error == null ? "" : error.getClass().getSimpleName();
                            String message;
                            if (type.contains("Cancellation")) {
                                message = "ألغيت اختيار حساب Google. يمكنك إعادة المحاولة متى شئت.";
                            } else if (type.contains("NoCredential")) {
                                message = "لم نعثر على حساب Google متاح على هذا الجهاز. أضف حساب Google إلى الهاتف ثم أعد المحاولة، أو استخدم البريد وكلمة المرور.";
                            } else if (type.contains("Network") || !hasValidatedInternetConnection()) {
                                message = "انقطع الاتصال أثناء تسجيل Google. تحقق من الإنترنت ثم أعد المحاولة.";
                            } else if (type.contains("ProviderConfiguration") || type.contains("PlayServices")) {
                                message = "موفر بيانات اعتماد Google أو خدمات Google Play غير متاح. حدّث خدمات Google Play ثم أعد المحاولة.";
                            } else {
                                message = "تعذر فتح اختيار حساب Google. تحقق من خدمات Google Play والإنترنت ثم أعد المحاولة، أو استخدم البريد وكلمة المرور.";
                            }
                            reportNativeGoogleError(message);
                        }
                    }
            );
        } catch (RuntimeException error) {
            googleSignInInProgress = false;
            reportNativeGoogleError("تعذر تشغيل مدير بيانات اعتماد Google على هذا الجهاز. حدّث خدمات Google Play ثم أعد المحاولة.");
        }
    }

    private void reportNativeGoogleError(String message) {
        googleSignInInProgress = false;
        if (webView == null || isFinishing()) return;
        String currentUrl = webView.getUrl();
        Uri currentUri = currentUrl == null ? null : Uri.parse(currentUrl);
        if (!isTrustedAppUrl(currentUri)) return;
        String script = "if(window.DalilnaAuthSupport&&"
                + "typeof window.DalilnaAuthSupport.reportNativeGoogleError==='function'){"
                + "window.DalilnaAuthSupport.reportNativeGoogleError("
                + JSONObject.quote(message == null ? "تعذر تسجيل الدخول عبر Google." : message)
                + ");}";
        webView.evaluateJavascript(script, null);
    }

    private void clearGoogleCredentialStateOnUi() {
        try {
            if (credentialManager == null) {
                credentialManager = CredentialManager.create(this);
            }
            credentialManager.clearCredentialStateAsync(
                    new ClearCredentialStateRequest(),
                    null,
                    mainExecutor,
                    new CredentialManagerCallback<Void, ClearCredentialException>() {
                        @Override
                        public void onResult(Void result) { }

                        @Override
                        public void onError(ClearCredentialException error) { }
                    }
            );
        } catch (RuntimeException ignored) { }
    }

    private void beginAdsConsentFlow() {
        try {
            consentInformation = UserMessagingPlatform.getConsentInformation(this);
            ConsentRequestParameters parameters = new ConsentRequestParameters.Builder().build();
            consentInformation.requestConsentInfoUpdate(
                    this,
                    parameters,
                    () -> {
                        // This callback is asynchronous, so guard UMP calls inside the callback too.
                        try {
                            UserMessagingPlatform.loadAndShowConsentFormIfRequired(this, formError -> {
                                try {
                                    updatePrivacyOptionsVisibility();
                                    if (detailScreenVisible) requestAdsIfAllowed();
                                } catch (RuntimeException ignored) { }
                            });
                        } catch (RuntimeException ignored) {
                            updatePrivacyOptionsVisibility();
                            if (detailScreenVisible) requestAdsIfAllowed();
                        }
                    },
                    requestConsentError -> {
                        try {
                            updatePrivacyOptionsVisibility();
                            if (detailScreenVisible) requestAdsIfAllowed();
                        } catch (RuntimeException ignored) { }
                    }
            );
        } catch (RuntimeException error) {
            // Consent failure disables ads only; the directory remains usable.
            try { updatePrivacyOptionsVisibility(); } catch (RuntimeException ignored) { }
        }
    }

    private void updatePrivacyOptionsVisibility() {
        try {
            if (webView == null || adsDestroyed) return;
            boolean required = consentInformation != null
                    && consentInformation.getPrivacyOptionsRequirementStatus()
                    == ConsentInformation.PrivacyOptionsRequirementStatus.REQUIRED;
            String script = "(function(){var button=document.getElementById('privacyOptionsEntry');"
                    + "if(button)button.hidden=" + (!required) + ";})();";
            webView.evaluateJavascript(script, null);
        } catch (RuntimeException ignored) { }
    }

    private void openPrivacyOptionsForm() {
        try {
            if (consentInformation == null || adsDestroyed || isFinishing()) return;
            UserMessagingPlatform.showPrivacyOptionsForm(this, formError -> {
                try {
                    updatePrivacyOptionsVisibility();
                    if (detailScreenVisible) requestAdsIfAllowed();
                } catch (RuntimeException ignored) { }
            });
        } catch (RuntimeException ignored) { }
    }

    private void requestAdsIfAllowed() {
        try {
            if (!detailScreenVisible || adsInitialized || consentInformation == null || adsDestroyed
                    || isFinishing() || !consentInformation.canRequestAds()) return;
            adsInitialized = true;
            MobileAds.initialize(this, initializationStatus -> {
                try {
                    runOnUiThread(() -> {
                        try {
                            if (adsDestroyed || isFinishing()) return;
                            adsSdkReady = true;
                            if (detailScreenVisible) loadBannerAd();
                        } catch (RuntimeException ignored) { }
                    });
                } catch (RuntimeException ignored) { }
            });
        } catch (RuntimeException ignored) {
            adsInitialized = false;
            adsSdkReady = false;
        }
    }

    private void setDetailBannerVisibleOnUi(boolean visible) {
        detailScreenVisible = visible;
        try {
            if (adView == null || adsDestroyed || isFinishing()) return;
            if (!visible) {
                adView.setVisibility(View.GONE);
                pauseDetailBanner();
                return;
            }

            resumeDetailBanner();
            if (adLoaded) {
                adView.setVisibility(View.VISIBLE);
            } else {
                adView.setVisibility(View.INVISIBLE);
                if (adsSdkReady) loadBannerAd();
                else requestAdsIfAllowed();
            }
        } catch (RuntimeException ignored) {
            try { if (adView != null) adView.setVisibility(View.GONE); }
            catch (RuntimeException ignoredAgain) { }
        }
    }

    private void pauseDetailBanner() {
        if (adView == null || adsDestroyed || adViewPaused) return;
        try {
            adView.pause();
            adViewPaused = true;
        } catch (RuntimeException ignored) {
            // Keep the banner hidden even when the SDK cannot pause cleanly.
            adViewPaused = true;
        }
    }

    private void resumeDetailBanner() {
        if (adView == null || adsDestroyed || !adViewPaused) return;
        try {
            adView.resume();
            adViewPaused = false;
        } catch (RuntimeException ignored) {
            adViewPaused = true;
        }
    }

    private void loadBannerAd() {
        try {
            if (adView == null || adsDestroyed || isFinishing() || !adsSdkReady
                    || !detailScreenVisible || adRequested) return;
            adRequested = true;
            adView.setAdListener(new AdListener() {
                @Override
                public void onAdLoaded() {
                    try {
                        runOnUiThread(() -> {
                            try {
                                if (adView == null || adsDestroyed) return;
                                adLoaded = true;
                                adView.setVisibility(detailScreenVisible ? View.VISIBLE : View.GONE);
                            } catch (RuntimeException ignored) { }
                        });
                    } catch (RuntimeException ignored) { }
                }

                @Override
                public void onAdFailedToLoad(LoadAdError error) {
                    try {
                        runOnUiThread(() -> {
                            try {
                                if (adView == null || adsDestroyed) return;
                                adLoaded = false;
                                adRequested = false;
                                adView.setVisibility(View.GONE);
                            } catch (RuntimeException ignored) { }
                        });
                    } catch (RuntimeException ignored) { }
                }
            });
            adView.loadAd(new AdRequest.Builder().build());
        } catch (RuntimeException ignored) {
            adRequested = false;
            adLoaded = false;
            try { if (adView != null) adView.setVisibility(View.GONE); }
            catch (RuntimeException ignoredAgain) { }
        }
    }

    private boolean isRemoteAppUrl(Uri uri) {
        if (!isTrustedHttpsOrigin(uri)
                || !"baraagpt6-droid.github.io".equalsIgnoreCase(uri.getHost())) return false;
        String path = uri.getPath();
        return path != null && ("/dalilna".equals(path) || "/dalilna/".equals(path) || path.startsWith("/dalilna/"));
    }

    private boolean isTrustedHttpsOrigin(Uri uri) {
        if (uri == null || !"https".equalsIgnoreCase(uri.getScheme())) return false;
        if (uri.getPort() != -1 && uri.getPort() != 443) return false;
        String userInfo = uri.getUserInfo();
        return userInfo == null || userInfo.isEmpty();
    }

    private boolean isTrustedOrigin(String origin) {
        if (origin == null || origin.isEmpty()) return false;
        try {
            Uri uri = Uri.parse(origin);
            if (!isTrustedHttpsOrigin(uri)) return false;
            String host = uri.getHost();
            return "baraagpt6-droid.github.io".equalsIgnoreCase(host)
                    || "appassets.androidplatform.net".equalsIgnoreCase(host);
        } catch (RuntimeException ignored) {
            return false;
        }
    }

    private boolean isLocalAssetUrl(Uri uri) {
        return isTrustedHttpsOrigin(uri)
                && "appassets.androidplatform.net".equalsIgnoreCase(uri.getHost())
                && uri.getPath() != null
                && uri.getPath().startsWith("/assets/");
    }

    private boolean isTrustedAppUrl(Uri uri) {
        return isLocalAssetUrl(uri) || isRemoteAppUrl(uri);
    }

    private void loadLocalFallback() {
        if (webView == null || fallbackLoading) return;
        fallbackLoading = true;
        webView.post(() -> {
            if (webView != null) webView.loadUrl(LOCAL_APP_URL);
        });
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == REQ_AUDIO && pendingWebPermission != null) {
            boolean granted = grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED;
            if (granted) pendingWebPermission.grant(pendingWebPermission.getResources());
            else pendingWebPermission.deny();
            pendingWebPermission = null;
        } else if (requestCode == REQ_LOCATION && pendingGeoCallback != null) {
            boolean granted = false;
            for (int result : grantResults) if (result == PackageManager.PERMISSION_GRANTED) granted = true;
            pendingGeoCallback.invoke(pendingGeoOrigin, granted, false);
            pendingGeoCallback = null;
            pendingGeoOrigin = null;
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == REQ_FILE && fileChooserCallback != null) {
            Uri[] result = null;
            if (resultCode == RESULT_OK && data != null && data.getData() != null) result = new Uri[]{data.getData()};
            fileChooserCallback.onReceiveValue(result);
            fileChooserCallback = null;
        }
    }

    @Override
    protected void onPause() {
        if (detailScreenVisible) pauseDetailBanner();
        super.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (detailScreenVisible) {
            resumeDetailBanner();
            try {
                if (adView != null && !adsDestroyed) {
                    if (adLoaded) adView.setVisibility(View.VISIBLE);
                    else if (adsSdkReady) loadBannerAd();
                }
            } catch (RuntimeException ignored) { }
        }
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) webView.goBack();
        else super.onBackPressed();
    }

    @Override
    protected void onDestroy() {
        adsDestroyed = true;
        detailScreenVisible = false;
        adViewPaused = true;
        try {
            if (adView != null) {
                adView.setVisibility(View.GONE);
                adView.destroy();
                adView = null;
            }
        } catch (RuntimeException ignored) { }
        try {
            if (webView != null) {
                webView.stopLoading();
                webView.loadUrl("about:blank");
                webView.destroy();
                webView = null;
            }
        } catch (RuntimeException ignored) { }
        super.onDestroy();
    }
}
