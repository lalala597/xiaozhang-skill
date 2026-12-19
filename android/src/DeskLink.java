package cn.xiaozhang.studio;

import android.content.Context;
import android.webkit.*;
import android.util.AtomicFile;
import android.util.Log;
import javax.net.ssl.*;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.security.cert.CertificateFactory;
import java.util.*;
import java.util.concurrent.*;
import org.json.JSONObject;

final class DeskLink {
    private String address;
    private final Context ctx;
    private final WebView web;
    private final String secret;
    private final ExecutorService syncPool=Executors.newFixedThreadPool(2);
    private final ExecutorService aiPool=Executors.newFixedThreadPool(2);
    private final ConcurrentHashMap<String,String> responses=new ConcurrentHashMap<>();
    private volatile boolean stopped;
    private volatile int preferred=0;
    private final ConcurrentHashMap<String,String> digests=new ConcurrentHashMap<>();
    private void cache(AtomicFile file,byte[] data){
        synchronized(disk){
            FileOutputStream out=null;
            try{
                out=file.startWrite();out.write(data);file.finishWrite(out);out=null;
                digests.put(file.getBaseFile().getName(),hex(MessageDigest.getInstance("SHA-256").digest(data)));
            }catch(Exception failure){if(out!=null)file.failWrite(out);}
        }
    }
    private void reflectSave(String path,String payload,String response){
        if(!path.equals("canvas-save")&&!path.equals("save"))return;
        try{
            JSONObject ack=new JSONObject(response);
            JSONObject req=new JSONObject(payload);
            if(path.equals("canvas-save")){
                String op=req.optString("op","save");
                String bid=req.optString("id","main");
                if(bid.isEmpty())bid="main";
                if(!bid.matches("[a-z0-9_-]{1,40}"))return;
                AtomicFile f=store("canvas",new JSONObject().put("id",bid).toString());
                if(("delete".equals(op)&&ack.optBoolean("ok"))||ack.optBoolean("deleted")){
                    synchronized(disk){
                        f.getBaseFile().delete();
                        new File(f.getBaseFile().getPath()+".bak").delete();
                        digests.remove(f.getBaseFile().getName());
                    }
                    return;
                }
                if(!"save".equals(op)||!req.has("board")||!ack.has("rev")||ack.optBoolean("conflict"))return;
                synchronized(disk){
                    if(!f.getBaseFile().exists())return;
                    JSONObject old=new JSONObject(new String(f.readFully(),StandardCharsets.UTF_8));
                    if(old.optLong("rev",-1)>=ack.getLong("rev"))return;
                    old.put("rev",ack.getLong("rev")).put("board",req.get("board"));
                    if(ack.has("boards"))old.put("boards",ack.get("boards"));
                    if(ack.has("deletedIds"))old.put("deletedIds",ack.get("deletedIds"));
                    cache(f,old.toString().getBytes(StandardCharsets.UTF_8));
                }
                return;
            }
            if(!ack.has("rev")||ack.optBoolean("conflict"))return;
            AtomicFile f=store("open","{}");
            synchronized(disk){
                if(!f.getBaseFile().exists())return;
                JSONObject old=new JSONObject(new String(f.readFully(),StandardCharsets.UTF_8));
                if(old.optLong("rev",-1)>=ack.getLong("rev"))return;
                old.put("rev",ack.getLong("rev")).put("data",req.get("data"));
                cache(f,old.toString().getBytes(StandardCharsets.UTF_8));
            }
        }catch(Exception ignore){Log.i("PaperSync","Will refresh cache on next read");}
    }
    private final Object disk=new Object();
    private SSLSocketFactory factory;
    private static String hex(byte[] data){
        StringBuilder b=new StringBuilder();
        for(byte x:data)b.append(String.format(Locale.ROOT,"%02x",x&255));
        return b.toString();
    }
    DeskLink(WebView view){
        web=view;ctx=view.getContext().getApplicationContext();
        android.content.SharedPreferences prefs=ctx.getSharedPreferences("paper-desk",0);
        org.json.JSONObject pair;
        try{pair=new org.json.JSONObject(prefs.getString("pair","{}"));}catch(Exception e){pair=new org.json.JSONObject();}
        address=pair.optString("ip");
        secret=pair.optString("token");
        try(InputStream in=new ByteArrayInputStream(pair.optString("cert").getBytes(StandardCharsets.UTF_8))){
            KeyStore trust=KeyStore.getInstance(KeyStore.getDefaultType());trust.load(null);
            trust.setCertificateEntry("Mac",CertificateFactory.getInstance("X.509").generateCertificate(in));
            TrustManagerFactory tm=TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm());
            tm.init(trust);
            SSLContext sc=SSLContext.getInstance("TLS");sc.init(null,tm.getTrustManagers(),null);
            factory=sc.getSocketFactory();
        }catch(Exception ex){Log.w("PaperSync","No computer certificate");}
    }
    private byte[] read(InputStream in)throws IOException{
        try(InputStream s=in; ByteArrayOutputStream out=new ByteArrayOutputStream()){
            byte[] b=new byte[32768];int n;
            while((n=s.read(b))!=-1){if(n+out.size()>25000000)throw new IOException("length");out.write(b,0,n);}
            return out.toByteArray();
        }
    }
    private AtomicFile store(String path,String body)throws Exception{
        if("reading".equals(path)){
            JSONObject q=new JSONObject(body);
            if(q.optString("op","").matches("column|translate|toggle|more"))return null;
            String key=q.optString("id",""),version=q.optString("version","");
            if(!key.isEmpty()&&!key.matches("[wzdgc][a-f0-9]{10,26}"))throw new IOException();
            if(!version.isEmpty()&&!version.matches("[a-f0-9]{20}"))throw new IOException();
            path+="-"+key+"-"+version;
            if(key.isEmpty()&&q.optBoolean("archive",false))path+="-archive";
        }else if("recent".equals(path)){
            String date=new JSONObject(body).getString("start");
            if(!date.matches("[0-9]{4}-[0-9]{2}-[0-9]{2}"))throw new IOException();
            path+="-"+date;
        }else if("thread".equals(path)){
            JSONObject q=new JSONObject(body);
            String tid=q.getString("tid");
            if(!tid.matches("[A-Za-z0-9_-]{8,64}"))throw new IOException();
            path+="-"+tid+(q.optBoolean("includeAi",false)?"-ai":"");
        }else if("canvas".equals(path)){
            String bid=(body!=null&&body.trim().startsWith("{"))?new JSONObject(body).optString("id",""):"";
            if(!bid.isEmpty()){
                if(!bid.matches("[a-z0-9_-]{1,40}"))throw new IOException();
                if(!"main".equals(bid))path+="-"+bid;
            }
        }else if(!"open".equals(path))return null;
        return new AtomicFile(new File(ctx.getFilesDir(),"desk-"+path+".json"));
    }
    private static String cleanHeader(String v){
        if(v==null)return null;
        String s=v.replaceAll("[\\r\\n]+","").trim();
        if(s.isEmpty())return null;
        return s.length()>80?s.substring(0,80):s;
    }
    private String lookup(String path,String body)throws Exception{
        return lookup(path,body,null,null,null,0);
    }
    private String lookup(String path,String body,String agent,String entry,String sessionId,int customReadTimeoutMs)throws Exception{
        AtomicFile file=store(path,body);
        boolean loadMore="reading".equals(path)&&"more".equals(new JSONObject(body).optString("op"));
        byte[] payload=body.getBytes(StandardCharsets.UTF_8);
        if(factory==null||payload.length>23000000)throw new IOException();
        String cAgent=cleanHeader(agent),cEntry=cleanHeader(entry),cSession=cleanHeader(sessionId);
        boolean sent=false;
        int first=preferred;
        for(int pass=0;pass<1;pass++){
            int i=(first+pass)%2;
            HttpsURLConnection c=(HttpsURLConnection)new URL("https://"+address+":19386/"+path).openConnection(Proxy.NO_PROXY);
            try{
                int rto=customReadTimeoutMs>0?customReadTimeoutMs:(file!=null||loadMore||"canvas-save".equals(path)||"chat-search".equals(path)?22000:480000);
                c.setSSLSocketFactory(factory);c.setConnectTimeout(5200);c.setReadTimeout(rto);
                c.setInstanceFollowRedirects(false);c.setDoOutput(true);c.setRequestMethod("POST");
                c.setRequestProperty("Content-Type","application/json");c.setRequestProperty("Authorization","Bearer "+secret);
                if(cAgent!=null)c.setRequestProperty("X-Paper-Agent",cAgent);
                if(cEntry!=null)c.setRequestProperty("X-Paper-Entry",cEntry);
                if(cSession!=null)c.setRequestProperty("X-Paper-Session",cSession);
                if(file!=null){
                    String hash=digests.get(file.getBaseFile().getName());
                    if(hash!=null)c.setRequestProperty("If-None-Match",hash);
                    c.setRequestProperty("Accept-Encoding","gzip");
                }
                c.setFixedLengthStreamingMode(payload.length);
                try(OutputStream out=c.getOutputStream()){sent=true;out.write(payload);}
                int status=c.getResponseCode();
                if(status==304&&file!=null){
                    preferred=i;
                    synchronized(disk){return new String(file.readFully(),StandardCharsets.UTF_8);}
                }
                if(status!=200){
                    if(status==403)continue;
                    if(status==503&&file!=null)break;
                    if((status==400||status==404||status==409||status==503)&&c.getErrorStream()!=null){
                        String errBody=new String(read(c.getErrorStream()),StandardCharsets.UTF_8);
                        if(errBody.trim().startsWith("{"))return errBody;
                    }
                    return "{\"error\":\"电脑暂时无法完成，请稍后重试\"}";
                }
                InputStream in=c.getInputStream();
                if("gzip".equalsIgnoreCase(c.getContentEncoding()))in=new java.util.zip.GZIPInputStream(in);
                byte[] data=read(in);preferred=i;
                if("listen".equals(path))return "{\"audio\":\""+android.util.Base64.encodeToString(data,android.util.Base64.NO_WRAP)+"\"}";
                String content=new String(data,StandardCharsets.UTF_8);
                if(file!=null){
                    cache(file,data);
                    if("reading".equals(path)){
                        JSONObject article=new JSONObject(content);
                        if(article.has("version")){
                            JSONObject query=new JSONObject().put("id",article.getString("id"));
                            if(!new JSONObject(body).has("version")) {
                                query.put("version",article.getString("version"));
                                cache(store(path,query.toString()),data);
                            }
                        }
                    }
                }else if("reading".equals(path)){
                    JSONObject v=new JSONObject(content);
                    if (v.has("items"))cache(store(path,new JSONObject().put("archive",new JSONObject(body).optBoolean("archive",false)).toString()),data);
                    if (v.has("version")){
                        JSONObject query=new JSONObject().put("id",v.getString("id"));
                        cache(store(path,query.toString()),data);
                        query.put("version",v.getString("version"));
                        cache(store(path,query.toString()),data);
                    }
                }else reflectSave(path,body,content);
                Log.i("PaperSync","online "+path+" bytes="+data.length+" via="+"TLS");
                return content;
            }catch(IOException e){
                Log.i("PaperSync",path+" "+e.getClass().getSimpleName());
                if(sent&&file==null)break;
            }finally{c.disconnect();}
        }
        if(file!=null)synchronized(disk){
            if(file.getBaseFile().isFile()){
                String cached=new String(file.readFully(),StandardCharsets.UTF_8);
                if(!cached.isEmpty()&&cached.charAt(0)=='{')
                    return "{\"_cached\":true,"+cached.substring(1);
            }
        }
        throw new IOException();
    }
    String syncLookup(String path,String body,String agent,String entry,String sessionId)throws Exception{
        if(stopped)throw new IOException("stopped");
        if(path==null||!path.matches("canvas-history|sources-search|canvas-ops"))throw new IllegalArgumentException("route");
        return lookup(path,body!=null?body:"{}",agent,entry,sessionId,12000);
    }
    @JavascriptInterface public String result(String id){return responses.remove(id);}
    @JavascriptInterface public void request(String id,String route,String payload){
        if(stopped||id==null||!id.matches("[0-9a-f-]{36}")||route==null||payload==null
            ||!route.matches("reading|open|recent|thread|chat-search|canvas|canvas-save|canvas-ops|canvas-history|sources-search|save|write|related|split|discuss|listen"))return;
        boolean ai=route.matches("write|related|split|discuss|listen");
        if ("reading".equals(route)) {
            try { ai=new JSONObject(payload).optString("op","").matches("translate|column"); }
            catch(Exception ignored){}
        }
        ExecutorService targetPool=ai?aiPool:syncPool;
        try{
            targetPool.execute(()->{
                String r;
                try{r=lookup(route,payload);}catch(Exception e){r="{\"error\":\"暂时没连到电脑，请检查同一 Wi-Fi 或 Tailscale\"}";}
                if(stopped)return;
                responses.put(id,r);
                web.post(()->{if(!stopped)web.evaluateJavascript("window.deskDone?.('"+id+"')",ok->responses.remove(id));});
            });
        }catch(RejectedExecutionException ignored){}
    }
    void stop(){stopped=true;syncPool.shutdownNow();aiPool.shutdownNow();responses.clear();}
}
