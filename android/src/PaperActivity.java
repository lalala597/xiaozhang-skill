package cn.xiaozhang.studio;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.Intent;
import android.os.*;
import android.view.*;
import android.webkit.*;
import android.graphics.*;
import android.graphics.pdf.PdfRenderer;
import android.net.Uri;
import android.util.AtomicFile;
import android.util.TypedValue;
import android.graphics.drawable.GradientDrawable;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.Toast;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.*;
import java.util.concurrent.*;
import org.json.JSONObject;

public final class PaperActivity extends Activity {
    private static final String HOME="https://paper.invalid/";
    private static final int IMPORT=7,EXPORT=8,PDF=9;
    private final ExecutorService jobs=Executors.newSingleThreadExecutor();
    private final ExecutorService diskJobs=Executors.newSingleThreadExecutor();
    private final Object diskLock=new Object();
    private final ConcurrentHashMap<String,String> pendingWrites=new ConcurrentHashMap<>();
    private WebView browser;
    private InkInput ink;
    private DeskLink desk;
    private Button fastBtn;
    private boolean fastSupported;
    private Boolean lastFastShown=null,lastFastOn=null;
    private static final String DESK="https://desk.paper.invalid/";
    private static final String KEY_RE="board|shared|boards-index|shared-[a-z0-9_-]{1,40}|ops-log|ops-log-[a-z0-9_-]{1,40}|dsh-sessions|pdf-[0-9a-f]{64}-[0-9]{1,6}";
    private boolean atDesk;
    boolean isAtDesk(){return atDesk;}
    View getInkView(){return ink;}
    private void switchDesk(boolean remote){
        if(ended||atDesk==remote)return;
        if(!remote)browser.clearFocus();
        atDesk=remote;ink.config("");ready=false;
        browser.loadUrl((remote?DESK:HOME)+"index.html");
    }
    private String outgoing;
    private volatile String transfer;
    private final Object lock=new Object();
    private PdfRenderer pdf;
    private File pdfCache;
    private String activeId;
    private boolean ready=false;
    private volatile boolean ended=false;
    private String delayed;
    private void report(String text){runOnUiThread(()->{if(!ended)Toast.makeText(this,text,Toast.LENGTH_SHORT).show();});}
    @Override @SuppressLint("SetJavaScriptEnabled")
    public void onCreate(Bundle b){
        super.onCreate(b);
        getWindow().setStatusBarColor(0xfffbfaf4);
        getWindow().setNavigationBarColor(0xfffbfaf4);
        getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR|View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
        browser=new WebView(this){
            @Override public boolean onTouchEvent(MotionEvent e){
                if(ink!=null&&ink.handle(e))return true;
                if(e.getActionMasked()==MotionEvent.ACTION_DOWN&&(e.getToolType(0)==MotionEvent.TOOL_TYPE_STYLUS||e.getToolType(0)==MotionEvent.TOOL_TYPE_ERASER))requestUnbufferedDispatch(e);
                return super.onTouchEvent(e);
            }
        };
        WebSettings cfg=browser.getSettings();cfg.setJavaScriptEnabled(true);cfg.setDomStorageEnabled(true);
        cfg.setAllowContentAccess(false);cfg.setAllowFileAccess(false);cfg.setSupportZoom(false);
        cfg.setCacheMode(WebSettings.LOAD_NO_CACHE);cfg.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        browser.setOverScrollMode(View.OVER_SCROLL_NEVER);browser.setBackgroundColor(0xfffaf8f1);
        browser.setWebViewClient(new WebViewClient(){
            @Override public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest r){return true;}
            @Override public WebResourceResponse shouldInterceptRequest(WebView w,WebResourceRequest req){
                Uri u=req.getUrl();String name=u.getPath();
                boolean remote="desk.paper.invalid".equals(u.getAuthority());
                if(!"https".equals(u.getScheme())||(!remote&&!"paper.invalid".equals(u.getAuthority()))||name==null)return denied();
                if(remote&&name.equals("/index.html"))name="/desk.html";
                try{
                    if(name.matches("/paper/[0-9a-f]{64}/[0-9]{1,6}\\.png")){
                        String[] words=name.split("/");
                        byte[] bytes=page(words[2],Integer.parseInt(words[3].split("\\.")[0]));
                        if(bytes==null)return denied();
                        return answer("image/png",new ByteArrayInputStream(bytes));
                    }
                    if(!name.matches("/(index.html|desk.html|desk.js|desklink.js|style.css|board.css|board.js|offline.js|ink.js)"))return denied();
                    String type=name.endsWith("js")?"text/javascript":name.endsWith("css")?"text/css":"text/html";
                    return answer(type,getAssets().open(name.substring(1)));
                }catch(Exception|OutOfMemoryError ex){return denied();}
            }
            @Override public void onPageFinished(WebView w,String url){if(url.equals(HOME+"index.html")){ready=true;if(delayed!=null){sendInfo(delayed);delayed=null;}}}
        });
        browser.setWebChromeClient(new WebChromeClient());
        if(getSharedPreferences("paper-desk",0).contains("pair")){
            desk=new DeskLink(browser);
            browser.addJavascriptInterface(desk,"DeskLink");
        }
        browser.addJavascriptInterface(new Bridge(),"PaperDevice");
        FrameLayout root=new FrameLayout(this);
        ink=new InkInput(browser);
        fastSupported=BigmeFastLayer.isSupported();
        fastBtn=new Button(this);
        fastBtn.setAllCaps(false);
        fastBtn.setTextSize(TypedValue.COMPLEX_UNIT_SP,13.5f);
        fastBtn.setMinHeight(0);fastBtn.setMinimumHeight(0);
        fastBtn.setMinWidth(0);fastBtn.setMinimumWidth(0);
        fastBtn.setPadding(dp(14),0,dp(14),0);
        fastBtn.setElevation(dp(4));
        fastBtn.setVisibility(View.GONE);
        fastBtn.setOnClickListener(v->{if(ink!=null)ink.setFastMode(!ink.isFastMode());});
        FrameLayout.LayoutParams btnLp=new FrameLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT,dp(36),Gravity.TOP|Gravity.END);
        btnLp.rightMargin=dp(18);
        btnLp.topMargin=dp(128);
        ink.bindFastHost(root,fastBtn,this::updateFastButton,reason->report("快刷异常，已自动切回普通模式"));
        updateFastButton();
        root.addView(browser,-1,-1);root.addView(ink,-1,-1);root.addView(fastBtn,btnLp);
        setContentView(root);browser.loadUrl(HOME+"index.html");
        Intent in=getIntent();
        if(Intent.ACTION_VIEW.equals(in.getAction())&&in.getData()!=null&&"content".equals(in.getData().getScheme()))openBook(in.getData());
    }
    private WebResourceResponse denied(){return new WebResourceResponse("text/plain","utf-8",404,"Missing",null,new ByteArrayInputStream(new byte[0]));}
    private WebResourceResponse answer(String kind,InputStream s){
        return new WebResourceResponse(kind,kind.startsWith("image/")?null:"utf-8",200,"OK",Collections.singletonMap("Cache-Control","no-store"),s);
    }
    private File target(String key){
        if(key==null||!key.matches(KEY_RE))throw new IllegalArgumentException();
        return new File(getFilesDir(),key+".json");
    }
    private volatile boolean checked;
    private void pressureSummary(String data){
        if(checked)return;checked=true;
        try{
            org.json.JSONArray ts=new JSONObject(data).getJSONObject("board").getJSONArray("strokes");
            int[] bins=new int[10];int n=0;
            for(int i=Math.max(0,ts.length()-15);i<ts.length();i++){
                org.json.JSONArray pts=ts.getJSONObject(i).getJSONArray("points");
                for(int j=0;j<pts.length();j++){
                    double pressure=pts.getJSONArray(j).optDouble(2,-1);
                    if(pressure>=0&&pressure<=1){bins[Math.min(9,(int)(10*pressure))]++;n++;}
                }
            }
            android.util.Log.i("PaperInk","Restored count="+ts.length()+" pressure distribution "+n+" "+java.util.Arrays.toString(bins));
        }catch(Exception ignored){}
    }
    private boolean writeAtomic(String key,String val){
        AtomicFile f=new AtomicFile(target(key));FileOutputStream out=null;
        try{out=f.startWrite();out.write(val.getBytes(StandardCharsets.UTF_8));f.finishWrite(out);return true;}
        catch(Exception e){if(out!=null)f.failWrite(out);return false;}
    }
    private void drainWrite(String key){
        synchronized(diskLock){
            String val=pendingWrites.get(key);
            if(val==null)return;
            if(writeAtomic(key,val))pendingWrites.remove(key,val);
            else report("本机保存失败");
        }
    }
    private void flushPendingWrites(){
        synchronized(diskLock){
            for(String key:new ArrayList<>(pendingWrites.keySet())){
                String val=pendingWrites.get(key);
                if(val!=null&&writeAtomic(key,val))pendingWrites.remove(key,val);
            }
        }
    }
    public final class Bridge{
        @JavascriptInterface public void desk(boolean open){runOnUiThread(()->switchDesk(open));}
        @JavascriptInterface public void penZone(String spec){
            if(spec!=null&&spec.length()<16000)runOnUiThread(()->{if(!ended)ink.config(spec);});
        }
        @JavascriptInterface public String load(String key){
            try{
                if(key==null||!key.matches(KEY_RE))return "";
                String pending=pendingWrites.get(key);
                if(pending!=null){
                    if(("board".equals(key)||"shared".equals(key)||key.startsWith("shared-"))&&!checked)jobs.execute(()->pressureSummary(pending));
                    return pending;
                }
                synchronized(diskLock){
                    String pendingInner=pendingWrites.get(key);
                    if(pendingInner!=null){
                        if(("board".equals(key)||"shared".equals(key)||key.startsWith("shared-"))&&!checked)jobs.execute(()->pressureSummary(pendingInner));
                        return pendingInner;
                    }
                    File f=target(key);
                    if(!f.exists()&&!new File(f.getPath()+".bak").exists())return "";
                    String data=new String(new AtomicFile(f).readFully(),StandardCharsets.UTF_8);
                    if(("board".equals(key)||"shared".equals(key)||key.startsWith("shared-"))&&!checked)jobs.execute(()->pressureSummary(data));
                    return data;
                }
            }catch(Exception e){report("暂时无法读到本机画板");return "read-error";}
        }
        @JavascriptInterface public boolean keep(String key,String val){
            synchronized(diskLock){
                boolean ok=writeAtomic(key,val);
                if(ok)pendingWrites.remove(key);
                return ok;
            }
        }
        @JavascriptInterface public void keepAsync(String key,String val){
            if(key==null||val==null||!key.matches(KEY_RE))return;
            pendingWrites.put(key,val);
            if(!ended){
                try{diskJobs.execute(()->drainWrite(key));}
                catch(RejectedExecutionException ignored){}
            }
        }
        @JavascriptInterface public boolean drop(String key){
            if(key==null||!key.matches("shared|shared-[a-z0-9_-]{1,40}"))return false;
            synchronized(diskLock){
                pendingWrites.remove(key);
                File f=target(key);
                boolean ok=!f.exists()||f.delete();
                File bak=new File(f.getPath()+".bak");
                if(bak.exists())bak.delete();
                return ok;
            }
        }
        @JavascriptInterface public void pickTransfer(){
            runOnUiThread(()->{try{startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT).setType("*/*").addCategory(Intent.CATEGORY_OPENABLE),IMPORT);}catch(Exception e){report("没有打开文件");}});
        }
        @JavascriptInterface public String takeTransfer(){String tmp=transfer;transfer=null;return tmp;}
        @JavascriptInterface public void pickPdf(){
            runOnUiThread(()->{try{startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT).setType("application/pdf").addCategory(Intent.CATEGORY_OPENABLE),PDF);}catch(Exception e){report("系统文件选择器没有打开");}});
        }
        @JavascriptInterface public void share(String s){
            runOnUiThread(()->{outgoing=s;
                try{startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("application/json").putExtra(Intent.EXTRA_TITLE,"小张的画板.json"),EXPORT);}
                catch(Exception e){report("未找到保存位置");outgoing=null;}
            });
        }
        @JavascriptInterface public void releasePdf(){jobs.execute(()->{synchronized(lock){closePdf();}});}
    }
    protected void onActivityResult(int request,int result,Intent data){
        super.onActivityResult(request,result,data);
        Uri uri=result==RESULT_OK&&data!=null?data.getData():null;
        if(uri!=null&&!"content".equals(uri.getScheme()))uri=null;
        final Uri u=uri;
        if(request==IMPORT&&u!=null)jobs.execute(()->{
            try(InputStream in=getContentResolver().openInputStream(u);ByteArrayOutputStream out=new ByteArrayOutputStream()){
                byte[] bytes=new byte[32768];int n;
                while((n=in.read(bytes))!=-1){if(out.size()+n>16000000)throw new IOException();out.write(bytes,0,n);}
                String raw=new String(out.toByteArray(),StandardCharsets.UTF_8);
                org.json.JSONObject obj=new org.json.JSONObject(raw);
                if("xiaozhang-pair-v1".equals(obj.optString("format"))){
                    String host=obj.getString("ip");
                    if(!host.matches("[0-9.]{7,15}")||!obj.getString("token").matches("[0-9a-f]{64}")||raw.length()>8192)throw new IOException();
                    java.security.cert.CertificateFactory.getInstance("X.509").generateCertificate(new java.io.ByteArrayInputStream(obj.getString("cert").getBytes(StandardCharsets.UTF_8)));
                    runOnUiThread(()->{
                        if(ended)return;
                        String old=getSharedPreferences("paper-desk",0).getString("pair",null);
                        if(old!=null&&!old.equals(raw)){report("已配对其他电脑，请先导出全部画板，并清除应用数据后再配对");return;}
                        new android.app.AlertDialog.Builder(this).setTitle("与自己的电脑配对？")
                        .setMessage("地址 "+host+" 。配对后画板将和这台电脑同步。请只导入你自己生成的配对文件。请先备份已有画板。")
                        .setNegativeButton("取消",null).setPositiveButton("配对",(dialog,which)->{
                            getSharedPreferences("paper-desk",0).edit().putString("pair",raw).apply();
                            report("配对已保存，重新打开应用后开始同步");
                        }).show();
                    });
                    return;
                }
                transfer=raw;
                runOnUiThread(()->{if(!ended)browser.evaluateJavascript("window.loadTransfer?.()",null);});
            }catch(Exception ex){report("未读到有效的画板副本");}
        });
        if(request==EXPORT){
            final String text=outgoing;outgoing=null;
            if(u!=null&&text!=null)jobs.execute(()->{
                try(OutputStream out=getContentResolver().openOutputStream(u,"wt")){out.write(text.getBytes(StandardCharsets.UTF_8));report("画板副本已导出");}
                catch(Exception ex){report("副本没有保存成功");}
            });
        }
        if(request==PDF&&u!=null)openBook(u);
    }
    private void sendInfo(String s){
        if(ended)return;if(!ready){delayed=s;return;}
        browser.evaluateJavascript("if(window.readPdf){window.readPdf("+s+")}else{window.waitingPdf="+s+"}",null);
    }
    private void openBook(Uri u){
        jobs.execute(()->{
            File tmp=null;
            try{
                tmp=File.createTempFile("book",".pdf",getCacheDir());
                MessageDigest md=MessageDigest.getInstance("SHA-256");
                try(InputStream in=getContentResolver().openInputStream(u);FileOutputStream out=new FileOutputStream(tmp)){
                    byte[] buf=new byte[65536];int n;
                    while((n=in.read(buf))!=-1){if(ended)throw new IOException();md.update(buf,0,n);out.write(buf,0,n);}
                }
                StringBuilder id=new StringBuilder();for(byte b:md.digest())id.append(String.format(Locale.ROOT,"%02x",b&255));
                int count;String hash=id.toString();
                synchronized(lock){
                    if(ended)throw new IOException();
                    closePdf();
                    ParcelFileDescriptor fd=ParcelFileDescriptor.open(tmp,ParcelFileDescriptor.MODE_READ_ONLY);
                    try{pdf=new PdfRenderer(fd);}catch(Exception ex){fd.close();throw ex;}
                    pdfCache=tmp;tmp=null;activeId=hash;count=pdf.getPageCount();
                }
                if(count==0)throw new IOException();
                String s=new JSONObject().put("id",hash).put("pages",count).toString();
                runOnUiThread(()->sendInfo(s));
            }catch(Exception|OutOfMemoryError ex){report("这份 PDF 没有打开，请确认文件完整且无需密码");}
            finally{if(tmp!=null)tmp.delete();}
        });
    }
    private byte[] page(String hash,int p)throws Exception{
        synchronized(lock){
            if(pdf==null||!hash.equals(activeId)||p>=pdf.getPageCount())return null;
            try(PdfRenderer.Page page=pdf.openPage(p)){
                int width=page.getWidth(),height=page.getHeight();
                double scale=Math.min(2700.0/Math.max(width,height),Math.sqrt(4600000.0/width/height));
                Bitmap bm=Bitmap.createBitmap(Math.max(1,(int)Math.round(width*scale)),Math.max(1,(int)Math.round(height*scale)),Bitmap.Config.ARGB_8888);
                try{
                    bm.eraseColor(Color.WHITE);page.render(bm,null,null,PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY);
                    ByteArrayOutputStream bytes=new ByteArrayOutputStream();bm.compress(Bitmap.CompressFormat.PNG,100,bytes);return bytes.toByteArray();
                }finally{bm.recycle();}
            }
        }
    }
    private void closePdf(){if(pdf!=null){pdf.close();pdf=null;}if(pdfCache!=null){pdfCache.delete();pdfCache=null;}activeId=null;}
    @Override public void onBackPressed(){
        browser.evaluateJavascript("window.closeBook ? window.closeBook() : false",r->{if(!"true".equals(r)){if(atDesk)switchDesk(false);else moveTaskToBack(true);}});
    }
    @Override public void onWindowFocusChanged(boolean focus){
        super.onWindowFocusChanged(focus);
        if(ink!=null&&!ended)ink.focus(focus);
    }
    @Override protected void onPause(){
        if(ink!=null)ink.pause();
        flushPendingWrites();
        super.onPause();
    }
    @Override protected void onResume(){
        super.onResume();if(ink!=null&&hasWindowFocus())ink.focus(true);
    }
    private int dp(int v){
        return Math.round(TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP,v,getResources().getDisplayMetrics()));
    }
    private void updateFastButton(){
        if(fastBtn==null||ink==null)return;
        boolean show=fastSupported&&ink.isFastZoneActive();
        boolean on=show&&ink.isFastMode();
        if(Boolean.valueOf(show).equals(lastFastShown)&&(!show||Boolean.valueOf(on).equals(lastFastOn)))return;
        lastFastShown=show;lastFastOn=on;
        fastBtn.setVisibility(show?View.VISIBLE:View.GONE);
        if(!show)return;
        fastBtn.setText(on?"快刷 · 开":"快刷");
        GradientDrawable bg=new GradientDrawable();
        bg.setCornerRadius(dp(18));
        bg.setStroke(Math.max(1,dp(1)),on?0xff156551:0xffaab5ad);
        bg.setColor(on?0xff156551:0xffffffff);
        fastBtn.setBackground(bg);
        fastBtn.setTextColor(on?0xffffffff:0xff273832);
    }
    @Override public void onDestroy(){
        if(ink!=null){ink.pause();ink.destroy();}
        ended=true;flushPendingWrites();diskJobs.shutdown();jobs.execute(()->{synchronized(lock){closePdf();}});jobs.shutdown();

        if(desk!=null)desk.stop();browser.removeJavascriptInterface("DeskLink");browser.removeJavascriptInterface("PaperDevice");browser.destroy();super.onDestroy();
    }
}
