package com.rqamiat.financialwallet;

import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.print.PrintAttributes;
import android.print.PrintManager;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.webkit.*;
import android.widget.*;
import androidx.activity.OnBackPressedCallback;
import androidx.biometric.BiometricManager;
import androidx.biometric.BiometricPrompt;
import androidx.core.content.ContextCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import androidx.fragment.app.FragmentActivity;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.text.SimpleDateFormat;
import java.util.*;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

public final class MainActivity extends FragmentActivity {
    private static final String HOME = "file:///android_asset/htmlapp/root/index.html";
    private static final int PICK = 1001, SAVE = 1002;
    private static final String VAULT_ALIAS = "rqamiat-wallet-aes-v8";
    private static final byte[] MAGIC = new byte[]{'R','Q','W','8'};
    private static final int MAX_VAULT = 20_000_000;
    private static final int MAX_RECEIPT = 2_000_000;
    private static final int LIGHT_BG = 0xFFF3F8FA;
    private static final int DARK_BG = 0xFF0E1F1A;

    private FrameLayout rootFrame;
    private WebView web;
    private LinearLayout lockCover;
    private SharedPreferences prefs;
    private BiometricPrompt prompt;
    private boolean locked, prompting, foreground, externalPicker;
    private int purpose; // 0=unlock, 1=enable, 2=disable
    private ValueCallback<Uri[]> chooser;
    private byte[] pendingExport;
    private String pendingQuickAction;
    private boolean pageLoaded;
    private final ExecutorService files = Executors.newSingleThreadExecutor();
    private WebView reportWeb;

    private int dp(int v) {
        return Math.round(TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v, getResources().getDisplayMetrics()));
    }

    private synchronized SecretKey dataKey(boolean create) throws Exception {
        KeyStore store = KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        if (store.containsAlias(VAULT_ALIAS)) return (SecretKey) store.getKey(VAULT_ALIAS, null);
        if (!create) throw new IOException("Missing encryption key");
        KeyGenerator gen = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        gen.init(new KeyGenParameterSpec.Builder(VAULT_ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256).setRandomizedEncryptionRequired(true).build());
        return gen.generateKey();
    }

    private synchronized byte[] seal(byte[] raw, String context) throws Exception {
        Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
        c.init(Cipher.ENCRYPT_MODE, dataKey(true));
        c.updateAAD(context.getBytes(StandardCharsets.UTF_8));
        byte[] iv = c.getIV(), ct = c.doFinal(raw);
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        out.write(MAGIC); out.write(iv.length); out.write(iv); out.write(ct);
        return out.toByteArray();
    }

    private synchronized byte[] unseal(byte[] raw, String context) throws Exception {
        if (raw.length < 34 || !Arrays.equals(Arrays.copyOf(raw, 4), MAGIC) || raw[4] != 12) throw new IOException("Bad vault");
        Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
        c.init(Cipher.DECRYPT_MODE, dataKey(false), new GCMParameterSpec(128, Arrays.copyOfRange(raw, 5, 17)));
        c.updateAAD(context.getBytes(StandardCharsets.UTF_8));
        return c.doFinal(Arrays.copyOfRange(raw, 17, raw.length));
    }

    private File vaultFile(String key) throws IOException {
        if (!Arrays.asList("rqamiat_wallet_local_v4", "rqamiat_financial_wallet_v2", "rqamiat_recurring_v5", "rqamiat_debts_v8", "rqamiat_categories_v8").contains(key))
            throw new IOException("Invalid key");
        File dir = new File(getFilesDir(), "wallet-vault-v8");
        if (!dir.exists() && !dir.mkdirs()) throw new IOException("Cannot create vault");
        return new File(dir, key + ".bin");
    }

    private File receiptFile(String id) throws IOException {
        if (id == null || !id.matches("[A-Za-z0-9_-]{4,64}")) throw new IOException("Invalid receipt id");
        File dir = new File(getFilesDir(), "wallet-receipts");
        if (!dir.exists() && !dir.mkdirs()) throw new IOException("Cannot create receipts dir");
        return new File(dir, id + ".bin");
    }

    private boolean vaultExists(android.util.AtomicFile file) {
        File base = file.getBaseFile();
        return base.exists() || new File(base.getPath() + ".bak").exists();
    }

    private synchronized String vaultReadValue(String key) {
        try {
            android.util.AtomicFile file = new android.util.AtomicFile(vaultFile(key));
            if (!vaultExists(file)) return "!ABSENT";
            byte[] enc = file.readFully();
            if (enc.length > MAX_VAULT + 128) return "!ERROR";
            return new String(unseal(enc, key), StandardCharsets.UTF_8);
        } catch (Exception e) { return "!ERROR"; }
    }

    private synchronized boolean vaultWriteValue(String key, String value) {
        android.util.AtomicFile file = null; FileOutputStream out = null;
        try {
            byte[] plain = value.getBytes(StandardCharsets.UTF_8);
            if (plain.length > MAX_VAULT) return false;
            file = new android.util.AtomicFile(vaultFile(key));
            if (vaultExists(file) && "!ERROR".equals(vaultReadValue(key))) return false;
            byte[] enc = seal(plain, key);
            if (!Arrays.equals(plain, unseal(enc, key))) return false;
            out = file.startWrite(); out.write(enc); file.finishWrite(out); out = null;
            return true;
        } catch (Exception e) {
            if (file != null && out != null) file.failWrite(out);
            return false;
        }
    }

    private synchronized boolean receiptWriteValue(String id, String dataUrl) {
        android.util.AtomicFile file = null; FileOutputStream out = null;
        try {
            byte[] plain = dataUrl.getBytes(StandardCharsets.UTF_8);
            if (plain.length == 0 || plain.length > MAX_RECEIPT) return false;
            file = new android.util.AtomicFile(receiptFile(id));
            byte[] enc = seal(plain, "receipt:" + id);
            out = file.startWrite(); out.write(enc); file.finishWrite(out); out = null;
            return true;
        } catch (Exception e) {
            if (file != null && out != null) file.failWrite(out);
            return false;
        }
    }

    private synchronized String receiptReadValue(String id) {
        try {
            android.util.AtomicFile file = new android.util.AtomicFile(receiptFile(id));
            if (!vaultExists(file)) return "";
            byte[] enc = file.readFully();
            if (enc.length > MAX_RECEIPT + 128) return "";
            return new String(unseal(enc, "receipt:" + id), StandardCharsets.UTF_8);
        } catch (Exception e) { return ""; }
    }

    private synchronized void receiptDeleteValue(String id) {
        try {
            File f = receiptFile(id);
            if (f.exists()) f.delete();
            File bak = new File(f.getPath() + ".bak");
            if (bak.exists()) bak.delete();
        } catch (Exception ignored) {}
    }

    private void encryptLegacySnapshots() {
        File dir = new File(getFilesDir(), "wallet-backups");
        File[] list = dir.listFiles((d, n) -> n.matches("[0-9]{4}-[0-9]{2}-[0-9]{2}\\.json"));
        if (list == null) return;
        for (File source : list) {
            android.util.AtomicFile f = new android.util.AtomicFile(source); FileOutputStream out = null;
            try {
                if (source.length() > MAX_VAULT) continue;
                byte[] original = f.readFully();
                if (original.length >= 4 && Arrays.equals(Arrays.copyOf(original, 4), MAGIC)) continue;
                String day = source.getName().replace(".json", "");
                byte[] encrypted = seal(original, "snapshot:" + day);
                if (!Arrays.equals(original, unseal(encrypted, "snapshot:" + day))) continue;
                out = f.startWrite(); out.write(encrypted); f.finishWrite(out); out = null;
            } catch (Exception e) { if (out != null) f.failWrite(out); }
        }
    }

    private void printReport(String html) {
        if (locked || html.length() > MAX_VAULT) return;
        if (reportWeb != null) { reportWeb.destroy(); reportWeb = null; }
        reportWeb = new WebView(this);
        reportWeb.getSettings().setJavaScriptEnabled(false);
        reportWeb.getSettings().setBlockNetworkLoads(true);
        reportWeb.setWebViewClient(new WebViewClient() {
            @Override public void onPageFinished(WebView view, String url) {
                PrintManager manager = (PrintManager) getSystemService(PRINT_SERVICE);
                if (manager == null) return;
                manager.print("Financial Wallet", view.createPrintDocumentAdapter("Financial Wallet"),
                        new PrintAttributes.Builder().setMediaSize(PrintAttributes.MediaSize.ISO_A4).build());
            }
        });
        reportWeb.loadDataWithBaseURL(null, html, "text/html", "UTF-8", null);
    }

    private boolean enabled() { return prefs.getBoolean("biometric", false); }
    private boolean isDarkPref() { return prefs.getBoolean("dark_theme", false); }

    @SuppressWarnings("deprecation")
    private void applySystemBars(boolean dark) {
        int bg = dark ? DARK_BG : LIGHT_BG;
        if (rootFrame != null) rootFrame.setBackgroundColor(bg);
        if (web != null) web.setBackgroundColor(bg);
        getWindow().setStatusBarColor(bg);
        getWindow().setNavigationBarColor(bg);
        WindowInsetsControllerCompat ctrl = new WindowInsetsControllerCompat(getWindow(), getWindow().getDecorView());
        ctrl.setAppearanceLightStatusBars(!dark);
        ctrl.setAppearanceLightNavigationBars(!dark);
    }

    private int authenticators() {
        return (Build.VERSION.SDK_INT >= 30 ? BiometricManager.Authenticators.BIOMETRIC_STRONG
            : BiometricManager.Authenticators.BIOMETRIC_WEAK) | BiometricManager.Authenticators.DEVICE_CREDENTIAL;
    }

    private boolean available() {
        return BiometricManager.from(this).canAuthenticate(authenticators()) == BiometricManager.BIOMETRIC_SUCCESS;
    }

    private void updateBioStatus() {
        if (web != null) web.evaluateJavascript("if(typeof setBiometricStatus==='function')setBiometricStatus(" + enabled() + "," + available() + ")", null);
    }

    private void cover(boolean show) {
        locked = show;
        if (lockCover != null) lockCover.setVisibility(show ? View.VISIBLE : View.GONE);
        if (web != null) web.setVisibility(show ? View.INVISIBLE : View.VISIBLE);
        if (enabled() || show) getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_SECURE);
    }

    private void authenticate(int action) {
        if (prompting || !foreground || externalPicker) return;
        if (!available()) {
            Toast.makeText(this, "تحقق من إعدادات قفل الشاشة والبصمة في الهاتف", Toast.LENGTH_LONG).show();
            updateBioStatus();
            return;
        }
        purpose = action;
        prompting = true;
        try {
            prompt.authenticate(new BiometricPrompt.PromptInfo.Builder()
                .setTitle(action == 1 ? "تفعيل قفل المحفظة" : action == 2 ? "إلغاء قفل المحفظة" : "فتح المحفظة المالية")
                .setSubtitle("تحقق باستخدام بصمتك أو قفل الشاشة")
                .setAllowedAuthenticators(authenticators())
                .build());
        } catch (RuntimeException ex) {
            prompting = false;
            Toast.makeText(this, "تعذر فتح نافذة المصادقة", Toast.LENGTH_LONG).show();
        }
    }

    private LinearLayout buildLockCover() {
        LinearLayout coverLayout = new LinearLayout(this);
        coverLayout.setOrientation(LinearLayout.VERTICAL);
        coverLayout.setGravity(Gravity.CENTER);
        coverLayout.setPadding(dp(32), dp(32), dp(32), dp(32));
        GradientDrawable bgGrad = new GradientDrawable(
                GradientDrawable.Orientation.TL_BR,
                new int[]{0xFF147D5F, 0xFF0A4A37, 0xFF062C21});
        coverLayout.setBackground(bgGrad);

        ImageView logo = new ImageView(this);
        logo.setImageResource(R.drawable.wallet_icon);
        logo.setScaleType(ImageView.ScaleType.CENTER_CROP);
        GradientDrawable logoBg = new GradientDrawable();
        logoBg.setCornerRadius(dp(24));
        logoBg.setStroke(dp(2), 0x44FFFFFF);
        logo.setBackground(logoBg);
        logo.setClipToOutline(true);
        LinearLayout.LayoutParams lpLogo = new LinearLayout.LayoutParams(dp(84), dp(84));
        lpLogo.bottomMargin = dp(20);
        coverLayout.addView(logo, lpLogo);

        TextView title = new TextView(this);
        title.setText("المحفظة المالية");
        title.setTextSize(TypedValue.COMPLEX_UNIT_SP, 25);
        title.setTypeface(Typeface.DEFAULT_BOLD);
        title.setTextColor(Color.WHITE);
        title.setGravity(Gravity.CENTER);
        coverLayout.addView(title, new LinearLayout.LayoutParams(-1, -2));

        TextView sub = new TextView(this);
        sub.setText("بياناتك مشفّرة ومحمية على جهازك");
        sub.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14);
        sub.setTextColor(0xFFCDE9DC);
        sub.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams lpSub = new LinearLayout.LayoutParams(-1, -2);
        lpSub.topMargin = dp(8);
        lpSub.bottomMargin = dp(32);
        coverLayout.addView(sub, lpSub);

        Button retry = new Button(this);
        retry.setText("فتح بالبصمة");
        retry.setAllCaps(false);
        retry.setTextSize(TypedValue.COMPLEX_UNIT_SP, 16);
        retry.setTypeface(Typeface.DEFAULT_BOLD);
        retry.setTextColor(0xFF0A4A37);
        GradientDrawable btnBg = new GradientDrawable();
        btnBg.setColor(Color.WHITE);
        btnBg.setCornerRadius(dp(999));
        retry.setBackground(btnBg);
        retry.setPadding(dp(28), dp(14), dp(28), dp(14));
        retry.setOnClickListener(v -> authenticate(0));
        LinearLayout.LayoutParams bp = new LinearLayout.LayoutParams(dp(230), -2);
        coverLayout.addView(retry, bp);
        return coverLayout;
    }

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        prefs = getSharedPreferences("wallet_security", MODE_PRIVATE);
        rootFrame = new FrameLayout(this);
        web = new WebView(this);
        rootFrame.addView(web, new FrameLayout.LayoutParams(-1, -1));
        lockCover = buildLockCover();
        rootFrame.addView(lockCover, new FrameLayout.LayoutParams(-1, -1));
        setContentView(rootFrame);
        applySystemBars(isDarkPref());
        cover(enabled());

        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override public void handleOnBackPressed() {
                if (locked || web == null) {
                    setEnabled(false);
                    getOnBackPressedDispatcher().onBackPressed();
                    setEnabled(true);
                    return;
                }
                web.evaluateJavascript(
                    "(typeof handleAndroidBack==='function'?handleAndroidBack():false)",
                    val -> {
                        if (!"true".equals(val)) {
                            setEnabled(false);
                            getOnBackPressedDispatcher().onBackPressed();
                            setEnabled(true);
                        }
                    });
            }
        });

        prompt = new BiometricPrompt(this, ContextCompat.getMainExecutor(this), new BiometricPrompt.AuthenticationCallback() {
            @Override public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult result) {
                prompting = false;
                if (purpose == 1) prefs.edit().putBoolean("biometric", true).apply();
                if (purpose == 2) prefs.edit().putBoolean("biometric", false).apply();
                cover(false);
                updateBioStatus();
                web.evaluateJavascript("if(typeof autoUpdatesNow==='function')autoUpdatesNow()", null);
                dispatchQuickAction();
            }
            @Override public void onAuthenticationError(int code, CharSequence message) {
                prompting = false;
                if (enabled() && locked) cover(true);
                updateBioStatus();
            }
        });

        rootFrame.setOnApplyWindowInsetsListener((v, insets) -> {
            if (Build.VERSION.SDK_INT >= 30) {
                android.graphics.Insets safe = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                v.setPadding(safe.left, safe.top, safe.right, safe.bottom);
            } else {
                v.setPadding(insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(), insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom());
            }
            return insets;
        });

        getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(true);
        settings.setAllowFileAccessFromFileURLs(false);
        settings.setAllowUniversalAccessFromFileURLs(false);
        settings.setBlockNetworkLoads(true);
        settings.setTextZoom(100);
        web.addJavascriptInterface(new Bridge(), "WalletAndroid");
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return !HOME.equals(request.getUrl().toString());
            }
            @Override public void onPageFinished(WebView view, String url) {
                if (HOME.equals(url)) {
                    pageLoaded = true;
                    view.evaluateJavascript("if(typeof download==='function'){download=function(content,name,type){WalletAndroid.save(String(content),String(name),String(type));};}", null);
                    updateBioStatus();
                    dispatchQuickAction();
                }
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (locked) { callback.onReceiveValue(null); return true; }
                if (chooser != null) chooser.onReceiveValue(null);
                chooser = callback;
                try {
                    Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                    i.addCategory(Intent.CATEGORY_OPENABLE);
                    i.setType("*/*");
                    externalPicker = true;
                    startActivityForResult(i, PICK);
                } catch (Exception ex) { externalPicker = false; chooser.onReceiveValue(null); chooser = null; }
                return true;
            }
        });
        web.loadUrl(HOME);
        captureQuickAction(getIntent());
        registerDynamicShortcuts();
        files.execute(this::encryptLegacySnapshots);
    }

    private void registerDynamicShortcuts() {
        if (Build.VERSION.SDK_INT < 25) return;
        try {
            android.content.pm.ShortcutManager sm = getSystemService(android.content.pm.ShortcutManager.class);
            if (sm == null) return;
            List<android.content.pm.ShortcutInfo> list = new ArrayList<>();
            String[][] defs = new String[][]{
                {"quick_deposit", "deposit", getString(R.string.shortcut_deposit_short), getString(R.string.shortcut_deposit_long)},
                {"quick_withdraw", "withdraw", getString(R.string.shortcut_withdraw_short), getString(R.string.shortcut_withdraw_long)},
                {"quick_transfer", "transfer", getString(R.string.shortcut_transfer_short), getString(R.string.shortcut_transfer_long)}
            };
            int[] icons = new int[]{R.drawable.ic_shortcut_deposit, R.drawable.ic_shortcut_withdraw, R.drawable.ic_shortcut_transfer};
            for (int i = 0; i < defs.length; i++) {
                Intent intent = new Intent(this, MainActivity.class);
                intent.setAction(Intent.ACTION_VIEW);
                intent.putExtra("quick_action", defs[i][1]);
                list.add(new android.content.pm.ShortcutInfo.Builder(this, defs[i][0])
                    .setShortLabel(defs[i][2])
                    .setLongLabel(defs[i][3])
                    .setIcon(android.graphics.drawable.Icon.createWithResource(this, icons[i]))
                    .setIntent(intent)
                    .build());
            }
            sm.setDynamicShortcuts(list);
        } catch (Exception ignored) {}
    }

    private void captureQuickAction(Intent intent) {
        if (intent == null) return;
        String act = intent.getStringExtra("quick_action");
        if (Arrays.asList("deposit", "withdraw", "transfer").contains(act)) {
            pendingQuickAction = act;
            intent.removeExtra("quick_action");
            dispatchQuickAction();
        }
    }

    private void dispatchQuickAction() {
        if (pendingQuickAction == null || !pageLoaded || locked || web == null) return;
        String act = pendingQuickAction;
        pendingQuickAction = null;
        web.post(() -> web.evaluateJavascript("if(typeof openQuickAction==='function')openQuickAction('" + act + "')", null));
    }

    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        captureQuickAction(intent);
    }

    @Override protected void onResume() {
        super.onResume();
        foreground = true;
        if (externalPicker && pendingExport == null && chooser == null) externalPicker = false;
        if (enabled() && locked && !prompting && !externalPicker) web.post(() -> authenticate(0));
        else dispatchQuickAction();
    }

    @Override protected void onPause() {
        foreground = false;
        // Do not re-lock when launching the system file picker for backup/export/receipts
        if (enabled() && !externalPicker) cover(true);
        super.onPause();
    }

    private void export(String content, String filename, String mime) {
        exportBytes(content.getBytes(StandardCharsets.UTF_8), filename, mime.startsWith("text/csv") ? "text/csv" : "application/json");
    }

    private void exportBytes(byte[] content, String filename, String mime) {
        if (locked || pendingExport != null || content.length > MAX_VAULT) return;
        pendingExport = content;
        Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        i.addCategory(Intent.CATEGORY_OPENABLE);
        i.setType(mime);
        i.putExtra(Intent.EXTRA_TITLE, filename.replaceAll("[^A-Za-z0-9._-]", "_"));
        try { externalPicker = true; startActivityForResult(i, SAVE); }
        catch (Exception ex) { externalPicker = false; pendingExport = null; Toast.makeText(this, "تعذر فتح نافذة الحفظ", Toast.LENGTH_LONG).show(); }
    }

    private static final String UPDATE_API = "https://api.github.com/repos/wwwaldoksh-bot/financial-wallet-android/releases/latest";
    private static final String RELEASE_PREFIX = "/wwwaldoksh-bot/financial-wallet-android/releases/download/";
    private static final String UPDATE_CERT = "37055b7d70ca9db690c5d4cee31d849d2d38927f9262dcd5ce58fe173bf7ad6c";
    private boolean updateBusy;

    private long installedVersion() throws android.content.pm.PackageManager.NameNotFoundException {
        android.content.pm.PackageInfo p = getPackageManager().getPackageInfo(getPackageName(), 0);
        return Build.VERSION.SDK_INT >= 28 ? p.getLongVersionCode() : p.versionCode;
    }

    private java.net.HttpURLConnection openHttps(String raw, boolean download) throws Exception {
        java.net.URL url = new java.net.URL(raw);
        for (int i = 0; i < 5; i++) {
            String host = url.getHost().toLowerCase(Locale.ROOT);
            if (!"https".equals(url.getProtocol()) || url.getUserInfo() != null || (url.getPort() != -1 && url.getPort() != 443))
                throw new IOException("Invalid URL");
            if (download ? !Arrays.asList("github.com", "release-assets.githubusercontent.com", "objects.githubusercontent.com", "github-releases.githubusercontent.com").contains(host) : !host.equals("api.github.com"))
                throw new IOException("Invalid host");
            java.net.HttpURLConnection c = (java.net.HttpURLConnection) url.openConnection();
            c.setConnectTimeout(12000); c.setReadTimeout(20000); c.setInstanceFollowRedirects(false);
            c.setRequestProperty("User-Agent", "Financial-Wallet-Android");
            if (!download) c.setRequestProperty("Accept", "application/vnd.github+json");
            int code = c.getResponseCode();
            if (code >= 300 && code < 400 && download) {
                String location = c.getHeaderField("Location"); c.disconnect();
                if (location == null) throw new IOException("Missing redirect");
                url = new java.net.URL(url, location); continue;
            }
            return c;
        }
        throw new IOException("Redirect limit");
    }

    private String readLimited(InputStream in, int limit) throws IOException {
        try (InputStream stream = in; ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            byte[] b = new byte[8192]; int n;
            while ((n = stream.read(b)) != -1) { if (out.size() + n > limit) throw new IOException("Too large"); out.write(b, 0, n); }
            return out.toString("UTF-8");
        }
    }

    private void updateToast(String s) { runOnUiThread(() -> Toast.makeText(this, s, Toast.LENGTH_LONG).show()); }

    private static long versionFromTag(String tag) {
        String t = tag.replaceFirst("^[vV]", "");
        if (!t.matches("[0-9]{1,3}\\.[0-9]{1,2}(\\.[0-9]{1,2})?")) return -1;
        String[] p = t.split("\\.");
        return Long.parseLong(p[0]) * 10000 + Long.parseLong(p[1]) * 100 + (p.length > 2 ? Long.parseLong(p[2]) : 0);
    }

    private void checkRelease(boolean silent) {
        if (locked || updateBusy) return;
        if (!getPackageName().equals("com.rqamiat.financialwallet")) { if (!silent) updateToast("التحديث المباشر متاح للإصدار الرسمي فقط"); return; }
        updateBusy = true;
        files.execute(() -> {
            try {
                java.net.HttpURLConnection c = openHttps(UPDATE_API, false); String raw;
                try {
                    if (c.getResponseCode() == 404) { if (!silent) updateToast("لا يوجد إصدار منشور للتحديث بعد"); return; }
                    if (c.getResponseCode() != 200) throw new IOException("Release API error");
                    raw = readLimited(c.getInputStream(), 1_000_000);
                } finally { c.disconnect(); }
                org.json.JSONObject release = new org.json.JSONObject(raw);
                String tag = release.optString("tag_name"); long version = versionFromTag(tag);
                if (version <= installedVersion() || release.optBoolean("draft") || release.optBoolean("prerelease")) {
                    if (!silent) updateToast("لا يوجد تحديث أحدث متاح"); return;
                }
                org.json.JSONArray assets = release.optJSONArray("assets"); String download = null;
                if (assets != null) for (int i = 0; i < assets.length(); i++) {
                    org.json.JSONObject a = assets.getJSONObject(i); String n = a.optString("name"); String u = a.optString("browser_download_url");
                    java.net.URL url = new java.net.URL(u);
                    if (n.matches("Financial[-_]Wallet[-_][0-9.]+\\.apk") && "https".equals(url.getProtocol()) && "github.com".equalsIgnoreCase(url.getHost()) && url.getPath().startsWith(RELEASE_PREFIX) && a.optLong("size", 0) > 0 && a.optLong("size") <= 100_000_000) {
                        download = u; break;
                    }
                }
                if (download == null) { if (!silent) updateToast("الإصدار موجود لكن لا يوجد ملف APK رسمي"); return; }
                String verifiedUrl = download;
                runOnUiThread(() -> {
                    if (!foreground || locked) return;
                    new androidx.appcompat.app.AlertDialog.Builder(this).setTitle("تحديث متاح: " + tag)
                        .setMessage("سيتم تنزيل ملف APK من GitHub والتحقق من معرّف التطبيق وشهادة التوقيع قبل فتح مثبت Android.")
                        .setNegativeButton("لاحقاً", null)
                        .setPositiveButton("تنزيل", (d, w) -> downloadUpdate(verifiedUrl)).show();
                });
            } catch (Exception e) { if (!silent) updateToast("تعذر التحقق من التحديثات. تحقق من الاتصال."); }
            finally { runOnUiThread(() -> updateBusy = false); }
        });
    }

    @SuppressWarnings("deprecation")
    private boolean authenticUpdate(File file) throws Exception {
        android.content.pm.PackageManager pm = getPackageManager();
        android.content.pm.PackageInfo p = pm.getPackageArchiveInfo(file.getAbsolutePath(),
            Build.VERSION.SDK_INT >= 28 ? android.content.pm.PackageManager.GET_SIGNING_CERTIFICATES : android.content.pm.PackageManager.GET_SIGNATURES);
        if (p == null || !getPackageName().equals(p.packageName)) return false;
        long ver = Build.VERSION.SDK_INT >= 28 ? p.getLongVersionCode() : p.versionCode;
        if (ver <= installedVersion()) return false;
        android.content.pm.Signature[] signatures = Build.VERSION.SDK_INT >= 28 ? (p.signingInfo == null ? null : p.signingInfo.getApkContentsSigners()) : p.signatures;
        if (signatures == null || signatures.length != 1) return false;
        byte[] digest = java.security.MessageDigest.getInstance("SHA-256").digest(signatures[0].toByteArray());
        StringBuilder h = new StringBuilder();
        for (byte b : digest) h.append(String.format(Locale.US, "%02x", b & 255));
        return UPDATE_CERT.equals(h.toString());
    }

    private void downloadUpdate(String url) {
        if (locked || updateBusy) return; updateBusy = true; updateToast("جاري تنزيل التحديث والتحقق منه...");
        files.execute(() -> {
            File dir = new File(getCacheDir(), "wallet-updates"); File apk = new File(dir, "financial-wallet-update.apk");
            try {
                if (!dir.exists() && !dir.mkdirs()) throw new IOException("Directory error");
                java.net.HttpURLConnection c = openHttps(url, true);
                try {
                    if (c.getResponseCode() != 200) throw new IOException("Download failed");
                    try (InputStream in = c.getInputStream(); FileOutputStream out = new FileOutputStream(apk, false)) {
                        byte[] b = new byte[8192]; int n; long total = 0;
                        while ((n = in.read(b)) != -1) { total += n; if (total > 100_000_000) throw new IOException("APK too large"); out.write(b, 0, n); }
                    }
                } finally { c.disconnect(); }
                if (!authenticUpdate(apk)) throw new IOException("Wrong signature, package or version");
                runOnUiThread(() -> {
                    if (!foreground || locked) { updateToast("تم التحقق من التحديث. أعد فتح التحديثات لتثبيته."); return; }
                    if (Build.VERSION.SDK_INT >= 26 && !getPackageManager().canRequestPackageInstalls()) {
                        new androidx.appcompat.app.AlertDialog.Builder(this).setTitle("تثبيت التحديث")
                            .setMessage("Android يتطلب السماح لهذا التطبيق بفتح مثبت الحزم. يمكنك السماح بذلك بنفسك ثم إعادة التحقق من التحديث.")
                            .setNegativeButton("إلغاء", null).setPositiveButton("إعدادات Android", (d, w) -> {
                                try { startActivity(new Intent(android.provider.Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getPackageName()))); }
                                catch (Exception ignored) { updateToast("افتح إعدادات Android للسماح بتثبيت التطبيق"); }
                            }).show(); return;
                    }
                    try {
                        Uri uri = androidx.core.content.FileProvider.getUriForFile(this, getPackageName() + ".updates", apk);
                        Intent intent = new Intent(Intent.ACTION_VIEW);
                        intent.setDataAndType(uri, "application/vnd.android.package-archive");
                        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                        startActivity(intent);
                    } catch (Exception e) { updateToast("تعذر فتح مثبت Android"); }
                });
            } catch (Exception ex) { if (apk.exists()) apk.delete(); updateToast("لم يتم تثبيت التحديث: تعذر التنزيل أو التحقق من الهوية والتوقيع"); }
            finally { runOnUiThread(() -> updateBusy = false); }
        });
    }

    private final class Bridge {
        @JavascriptInterface public String vaultRead(String key) { return vaultReadValue(key); }
        @JavascriptInterface public boolean vaultWrite(String key, String value) { return vaultWriteValue(key, value); }
        @JavascriptInterface public boolean receiptSave(String id, String dataUrl) { return receiptWriteValue(id, dataUrl); }
        @JavascriptInterface public String receiptRead(String id) { return receiptReadValue(id); }
        @JavascriptInterface public void receiptDelete(String id) { files.execute(() -> receiptDeleteValue(id)); }
        @JavascriptInterface public String receiptStats() {
            File dir = new File(getFilesDir(), "wallet-receipts");
            File[] list = dir.listFiles((d, n) -> n.endsWith(".bin"));
            int count = 0; long bytes = 0;
            if (list != null) { for (File f : list) { count++; bytes += f.length(); } }
            return "{\"count\":" + count + ",\"bytes\":" + bytes + "}";
        }
        @JavascriptInterface public void shareEncrypted(String content, String filename) {
            if (locked || content == null || content.length() > MAX_VAULT) return;
            files.execute(() -> {
                try {
                    File dir = new File(getCacheDir(), "wallet-shares");
                    if (!dir.exists() && !dir.mkdirs()) throw new IOException("Share dir error");
                    String safeName = (filename == null ? "financial-wallet-encrypted.json" : filename).replaceAll("[^A-Za-z0-9._-]", "_");
                    if (!safeName.endsWith(".json")) safeName += ".json";
                    File target = new File(dir, safeName);
                    try (FileOutputStream out = new FileOutputStream(target, false)) {
                        out.write(content.getBytes(StandardCharsets.UTF_8));
                    }
                    Uri uri = androidx.core.content.FileProvider.getUriForFile(MainActivity.this, getPackageName() + ".updates", target);
                    runOnUiThread(() -> {
                        if (locked || !foreground) return;
                        try {
                            Intent share = new Intent(Intent.ACTION_SEND);
                            share.setType("application/json");
                            share.putExtra(Intent.EXTRA_STREAM, uri);
                            share.putExtra(Intent.EXTRA_SUBJECT, "Financial Wallet Encrypted Backup");
                            share.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                            externalPicker = true;
                            startActivity(Intent.createChooser(share, "مشاركة النسخة المشفّرة"));
                        } catch (Exception ex) {
                            externalPicker = false;
                            updateToast("تعذر فتح قائمة المشاركة");
                        }
                    });
                } catch (Exception ex) {
                    updateToast("تعذر تجهيز النسخة للمشاركة");
                }
            });
        }
        @JavascriptInterface public void setTheme(boolean dark) {
            prefs.edit().putBoolean("dark_theme", dark).apply();
            runOnUiThread(() -> applySystemBars(dark));
        }
        @JavascriptInterface public void printReport(String html) { runOnUiThread(() -> MainActivity.this.printReport(html)); }
        @JavascriptInterface public void status() { runOnUiThread(() -> updateBioStatus()); }
        @JavascriptInterface public void toggleBiometric() { runOnUiThread(() -> { if (!locked) authenticate(enabled() ? 2 : 1); }); }
        @JavascriptInterface public void save(String content, String filename, String mime) { runOnUiThread(() -> export(content, filename, mime)); }
        @JavascriptInterface public void saveBinary(String data, String filename, String mime) {
            if (data.length() > MAX_VAULT || !mime.equals("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")) return;
            try { byte[] bytes = android.util.Base64.decode(data, android.util.Base64.DEFAULT); runOnUiThread(() -> exportBytes(bytes, filename, mime)); }
            catch (IllegalArgumentException ignored) {}
        }
        @JavascriptInterface public void snapshot(String content) {
            if (content.length() > MAX_VAULT) return;
            files.execute(() -> {
                File directory = new File(getFilesDir(), "wallet-backups");
                if (!directory.exists() && !directory.mkdirs()) return;
                String day = new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date());
                android.util.AtomicFile file = new android.util.AtomicFile(new File(directory, day + ".json"));
                FileOutputStream stream = null;
                try {
                    stream = file.startWrite();
                    stream.write(seal(content.getBytes(StandardCharsets.UTF_8), "snapshot:" + day));
                    file.finishWrite(stream);
                    File[] list = directory.listFiles((d, n) -> n.endsWith(".json"));
                    if (list != null) { Arrays.sort(list, Comparator.comparing(File::getName).reversed()); for (int i = 7; i < list.length; i++) if (!list[i].delete()) break; }
                } catch (Exception ex) { if (stream != null) file.failWrite(stream); }
            });
        }
        @JavascriptInterface public void exportSnapshot() {
            // Read and decrypt off the main thread to avoid UI jank/ANR
            files.execute(() -> {
                if (locked) return;
                File directory = new File(getFilesDir(), "wallet-backups");
                File[] list = directory.listFiles((d, n) -> n.endsWith(".json"));
                if (list == null || list.length == 0) { updateToast("لا توجد نسخة تلقائية محفوظة"); return; }
                Arrays.sort(list, Comparator.comparing(File::getName).reversed());
                File latest = list[0];
                try (FileInputStream in = new FileInputStream(latest); ByteArrayOutputStream buf = new ByteArrayOutputStream()) {
                    byte[] chunk = new byte[8192]; int n;
                    while ((n = in.read(chunk)) != -1) { buf.write(chunk, 0, n); if (buf.size() > MAX_VAULT) throw new IOException(); }
                    byte[] bytes = buf.toByteArray();
                    if (bytes.length >= 4 && Arrays.equals(Arrays.copyOf(bytes, 4), MAGIC)) {
                        String day = latest.getName().replace(".json", "");
                        bytes = unseal(bytes, "snapshot:" + day);
                    }
                    String decoded = new String(bytes, StandardCharsets.UTF_8);
                    String fname = "financial-wallet-auto-" + latest.getName();
                    runOnUiThread(() -> export(decoded, fname, "application/json"));
                } catch (Exception ex) { updateToast("تعذر قراءة النسخة"); }
            });
        }
        @JavascriptInterface public void checkUpdates() { runOnUiThread(() -> checkRelease(false)); }
        @JavascriptInterface public void autoCheckUpdates(boolean active) {
            runOnUiThread(() -> {
                if (!active) return;
                long now = System.currentTimeMillis();
                if (now - prefs.getLong("last_update_check", 0) > 86400000L && !locked && !updateBusy) {
                    prefs.edit().putLong("last_update_check", now).apply(); checkRelease(true);
                }
            });
        }
    }

    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request == PICK && chooser != null) {
            chooser.onReceiveValue(result == RESULT_OK && data != null && data.getData() != null ? new Uri[]{data.getData()} : null);
            chooser = null; externalPicker = false;
        } else if (request == SAVE) {
            byte[] content = pendingExport; pendingExport = null; externalPicker = false;
            if (result == RESULT_OK && data != null && data.getData() != null && content != null) {
                try (OutputStream out = getContentResolver().openOutputStream(data.getData(), "wt")) {
                    if (out == null) throw new IOException();
                    out.write(content);
                    Toast.makeText(this, "تم حفظ الملف", Toast.LENGTH_SHORT).show();
                } catch (Exception ex) { Toast.makeText(this, "تعذر حفظ الملف", Toast.LENGTH_LONG).show(); }
            }
        }
    }

    @Override protected void onDestroy() {
        files.shutdown();
        if (reportWeb != null) { reportWeb.destroy(); reportWeb = null; }
        super.onDestroy();
    }
}
