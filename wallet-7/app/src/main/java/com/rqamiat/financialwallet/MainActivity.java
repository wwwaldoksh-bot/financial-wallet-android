package com.rqamiat.financialwallet;

import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.webkit.*;
import android.widget.*;
import androidx.biometric.BiometricManager;
import androidx.biometric.BiometricPrompt;
import androidx.core.content.ContextCompat;
import androidx.fragment.app.FragmentActivity;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.*;
import java.util.concurrent.Executors;
import java.util.concurrent.ExecutorService;

public final class MainActivity extends FragmentActivity {
    private static final String HOME = "file:///android_asset/htmlapp/root/index.html";
    private static final int PICK = 1001, SAVE = 1002;
    private WebView web;
    private LinearLayout lockCover;
    private SharedPreferences prefs;
    private BiometricPrompt prompt;
    private boolean locked, prompting, foreground, externalPicker;
    private int purpose; // 0=unlock, 1=enable, 2=disable
    private ValueCallback<Uri[]> chooser;
    private String pendingExport;
    private final ExecutorService files = Executors.newSingleThreadExecutor();

    private boolean enabled() { return prefs.getBoolean("biometric", false); }
    private int authenticators() {
        return (Build.VERSION.SDK_INT >= 30 ? BiometricManager.Authenticators.BIOMETRIC_STRONG
            : BiometricManager.Authenticators.BIOMETRIC_WEAK) | BiometricManager.Authenticators.DEVICE_CREDENTIAL;
    }
    private boolean available() {
        return BiometricManager.from(this).canAuthenticate(authenticators()) == BiometricManager.BIOMETRIC_SUCCESS;
    }
    private void updateBioStatus() {
        if (web != null) web.evaluateJavascript("if(typeof setBiometricStatus==='function')setBiometricStatus("+enabled()+","+available()+")", null);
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

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        prefs = getSharedPreferences("wallet_security", MODE_PRIVATE);
        FrameLayout frame = new FrameLayout(this);
        frame.setBackgroundColor(Color.WHITE);
        web = new WebView(this);
        frame.addView(web, new FrameLayout.LayoutParams(-1, -1));
        lockCover = new LinearLayout(this);
        lockCover.setOrientation(LinearLayout.VERTICAL);
        lockCover.setGravity(Gravity.CENTER);
        lockCover.setPadding(32,32,32,32);
        lockCover.setBackgroundColor(Color.rgb(16,45,37));
        TextView title = new TextView(this);
        title.setText("المحفظة المالية");
        title.setTextSize(26);
        title.setTextColor(Color.WHITE);
        title.setGravity(Gravity.CENTER);
        lockCover.addView(title, new LinearLayout.LayoutParams(-1,-2));
        Button retry = new Button(this);
        retry.setText("فتح بالبصمة");
        retry.setOnClickListener(v -> authenticate(0));
        LinearLayout.LayoutParams bp=new LinearLayout.LayoutParams(-1,-2);
        bp.topMargin=28;
        lockCover.addView(retry,bp);
        frame.addView(lockCover,new FrameLayout.LayoutParams(-1,-1));
        setContentView(frame);
        cover(enabled());
        prompt = new BiometricPrompt(this, ContextCompat.getMainExecutor(this), new BiometricPrompt.AuthenticationCallback() {
            @Override public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult result) {
                prompting=false;
                if(purpose==1) prefs.edit().putBoolean("biometric",true).apply();
                if(purpose==2) prefs.edit().putBoolean("biometric",false).apply();
                cover(false);
                updateBioStatus();
            }
            @Override public void onAuthenticationError(int code, CharSequence message) {
                prompting=false;
                if(enabled() && locked) cover(true);
                updateBioStatus();
            }
        });
        frame.setOnApplyWindowInsetsListener((v, insets) -> {
            if (Build.VERSION.SDK_INT >= 30) {
                android.graphics.Insets safe = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                v.setPadding(safe.left, safe.top, safe.right, safe.bottom);
            } else {
                v.setPadding(insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(),insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom());
            }
            return insets;
        });
        getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
        getWindow().setStatusBarColor(Color.WHITE);
        getWindow().setNavigationBarColor(Color.WHITE);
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
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) { return !HOME.equals(request.getUrl().toString()); }
            @Override public void onPageFinished(WebView view, String url) {
                if (HOME.equals(url)) {
                    view.evaluateJavascript("if(typeof download==='function'){download=function(content,name,type){WalletAndroid.save(String(content),String(name),String(type));};}",null);
                    updateBioStatus();
                }
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (locked) { callback.onReceiveValue(null); return true; }
                if (chooser != null) chooser.onReceiveValue(null);
                chooser=callback;
                try {
                    Intent i=new Intent(Intent.ACTION_OPEN_DOCUMENT);
                    i.addCategory(Intent.CATEGORY_OPENABLE);
                    i.setType("*/*");
                    externalPicker=true;
                    startActivityForResult(i,PICK);
                } catch(Exception ex){ externalPicker=false; chooser.onReceiveValue(null);chooser=null; }
                return true;
            }
        });
        web.loadUrl(HOME);
    }
    @Override protected void onResume() {
        super.onResume();
        foreground=true;
        if(enabled()&&locked&&!prompting&&!externalPicker) web.post(()->authenticate(0));
    }
    @Override protected void onPause() {
        foreground=false;
        if(enabled()) cover(true);
        super.onPause();
    }
    private void export(String content,String filename,String mime) {
        if(locked||pendingExport!=null||content.length()>20_000_000)return;
        pendingExport=content;
        Intent i=new Intent(Intent.ACTION_CREATE_DOCUMENT);
        i.addCategory(Intent.CATEGORY_OPENABLE);
        i.setType(mime.startsWith("text/csv")?"text/csv":"application/json");
        i.putExtra(Intent.EXTRA_TITLE,filename.replaceAll("[^A-Za-z0-9._-]","_"));
        try{externalPicker=true;startActivityForResult(i,SAVE);}
        catch(Exception ex){externalPicker=false;pendingExport=null;Toast.makeText(this,"تعذر فتح نافذة الحفظ",Toast.LENGTH_LONG).show();}
    }
    private final class Bridge {
        @JavascriptInterface public void status(){runOnUiThread(()->updateBioStatus());}
        @JavascriptInterface public void toggleBiometric(){runOnUiThread(()->{if(!locked)authenticate(enabled()?2:1);});}
        @JavascriptInterface public void save(String content,String filename,String mime){runOnUiThread(()->export(content,filename,mime));}
        @JavascriptInterface public void snapshot(String content){
            if(content.length()>20_000_000)return;
            files.execute(()->{
                File directory=new File(getFilesDir(),"wallet-backups");
                if(!directory.exists()&&!directory.mkdirs())return;
                String day=new SimpleDateFormat("yyyy-MM-dd",Locale.US).format(new Date());
                android.util.AtomicFile file=new android.util.AtomicFile(new File(directory,day+".json"));
                FileOutputStream stream=null;
                try{
                    stream=file.startWrite();stream.write(content.getBytes(StandardCharsets.UTF_8));file.finishWrite(stream);
                    File[] list=directory.listFiles((d,n)->n.endsWith(".json"));
                    if(list!=null){Arrays.sort(list,Comparator.comparing(File::getName).reversed());for(int i=7;i<list.length;i++)if(!list[i].delete())break;}
                }catch(IOException ex){if(stream!=null)file.failWrite(stream);}
            });
        }
        @JavascriptInterface public void exportSnapshot(){
            runOnUiThread(()->{
                if(locked)return;
                File directory=new File(getFilesDir(),"wallet-backups");
                File[] list=directory.listFiles((d,n)->n.endsWith(".json"));
                if(list==null||list.length==0){Toast.makeText(MainActivity.this,"لا توجد نسخة تلقائية محفوظة",Toast.LENGTH_LONG).show();return;}
                Arrays.sort(list,Comparator.comparing(File::getName).reversed());
                try(FileInputStream in=new FileInputStream(list[0]);ByteArrayOutputStream buf=new ByteArrayOutputStream()){
                    byte[] chunk=new byte[8192];int n;
                    while((n=in.read(chunk))!=-1){buf.write(chunk,0,n);if(buf.size()>20_000_000)throw new IOException();}
                    export(buf.toString("UTF-8"),"financial-wallet-auto-"+list[0].getName(),"application/json");
                }catch(IOException ex){Toast.makeText(MainActivity.this,"تعذر قراءة النسخة",Toast.LENGTH_LONG).show();}
            });
        }
        @JavascriptInterface public void checkUpdates(){runOnUiThread(()->{
            if(locked)return;
            try{startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse("https://github.com/wwwaldoksh-bot/financial-wallet-android/actions/workflows/wallet-7-apk.yml")));}
            catch(Exception ex){Toast.makeText(MainActivity.this,"تعذر فتح صفحة الإصدارات",Toast.LENGTH_LONG).show();}
        });}
    }
    @Override protected void onActivityResult(int request,int result,Intent data) {
        super.onActivityResult(request,result,data);
        if(request==PICK && chooser!=null){
            chooser.onReceiveValue(result==RESULT_OK&&data!=null&&data.getData()!=null?new Uri[]{data.getData()}:null);chooser=null;externalPicker=false;
        }else if(request==SAVE){
            String content=pendingExport;pendingExport=null;externalPicker=false;
            if(result==RESULT_OK&&data!=null&&data.getData()!=null&&content!=null){
                try(OutputStream out=getContentResolver().openOutputStream(data.getData(),"wt")){
                    if(out==null)throw new IOException();
                    out.write(content.getBytes(StandardCharsets.UTF_8));
                    Toast.makeText(this,"تم حفظ الملف",Toast.LENGTH_SHORT).show();
                }catch(Exception ex){Toast.makeText(this,"تعذر حفظ الملف",Toast.LENGTH_LONG).show();}
            }
        }
    }
    @Override protected void onDestroy(){files.shutdown();super.onDestroy();}
}
