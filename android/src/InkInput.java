package cn.xiaozhang.studio;

import android.graphics.*;
import android.os.*;
import android.util.Log;
import android.view.*;
import android.webkit.WebView;
import android.widget.FrameLayout;
import org.json.*;
import java.util.function.Consumer;

/** Direct Android stylus collection. Finger input remains with the board. */
final class InkInput extends View {
    private static final String TAG="PaperInk";
    private static final int SYSTEM=1, TAIL=2;
    private final WebView web;
    private final Paint brush=new Paint();
    private final RectF dirty=new RectF();
    private final RectF pendingInvalid=new RectF();
    private Zone zone;
    private volatile Stroke current;
    private boolean focused, captured;
    private long stopTouch, revision;
    private InkLayer layer;
    private boolean disabled;
    private boolean fastMode, fastCaptured;
    private volatile boolean fastDrawing;
    private FrameLayout fastHost;
    private View excludeBtn;
    private BigmeFastLayer bigme;
    private Runnable onFastModeChanged;
    private Consumer<String> onFastError;
    private void releaseLayer(){if(layer!=null){layer.close();layer=null;}}
    private void fallbackBuffer(){
        if(buffer==null){
            int w=getWidth(),h=getHeight();
            if(w<=0||h<=0)return;
            buffer=Bitmap.createBitmap(w,h,Bitmap.Config.ARGB_8888);
            fallback=new Canvas(buffer);
        }
    }
    private void releaseFallbackBuffer(){
        buffer=null;fallback=null;dirty.setEmpty();pendingInvalid.setEmpty();
    }
    private void flushFallbackInvalid(){
        if(pendingInvalid.isEmpty())return;
        invalidate((int)Math.floor(pendingInvalid.left),(int)Math.floor(pendingInvalid.top),
            (int)Math.ceil(pendingInvalid.right),(int)Math.ceil(pendingInvalid.bottom));
        pendingInvalid.setEmpty();
    }
    private void recover(){
        disabled=true;
        fallbackBuffer();
        if(layer!=null&&fallback!=null)layer.replay(fallback);
        layer=null;invalidate();
    }
    private void ensureBuffer(){
        if(getWidth()==0||getHeight()==0)return;
        if(Build.VERSION.SDK_INT>=34&&!disabled&&layer==null&&isAttachedToWindow()&&getRootSurfaceControl()!=null){
            try{layer=new InkLayer(this,this::recover);}
            catch(RuntimeException|LinkageError ex){disabled=true;Log.i(TAG,"Safe bitmap preview ("+ex.getMessage()+")");}
        }
        if(layer==null)fallbackBuffer();
    }
    private BitmapShader paper;
    private int lastShade;
    private boolean charcoal;
    private Shader tooth(int color,boolean coal){
        if(paper!=null&&lastShade==color&&charcoal==coal)return paper;
        int size=96;int[] pixels=new int[size*size];
        int state=18367;
        for(int i=0;i<pixels.length;i++){
            state^=state<<13;state^=state>>>17;state^=state<<5;
            int level=state&255;
            if(coal&&i%size!=0)level=(level*2+(pixels[i-1]>>>24))/3;
            pixels[i]=(color&0xffffff)|((level<49?0:Math.min(255,level+48))<<24);
        }
        paper=new BitmapShader(Bitmap.createBitmap(pixels,size,size,Bitmap.Config.ARGB_8888),Shader.TileMode.REPEAT,Shader.TileMode.REPEAT);
        lastShade=color;charcoal=coal;
        if(coal){Matrix m=new Matrix();m.setScale(1.35f,1.65f);paper.setLocalMatrix(m);}
        return paper;
    }
    private Bitmap buffer;
    private Canvas fallback;
    private final Runnable clear=()->{if(current==null)clearPreview();};
    private static final class Zone{
        final String id,kind,shade;
        final float zoom,scale,width,ox,oy,flex;
        final RectF paper;
        final RectF[] masks;
        final int color;
        Zone(JSONObject j,int w,int h)throws Exception{
            id=j.getString("id");kind=j.getString("kind");shade=j.getString("color");
            zoom=(float)j.getDouble("zoom");
            scale=(float)(w/j.getDouble("viewport"));
            width=(float)j.getDouble("width");color=Color.parseColor(shade);
            ox=(float)j.getDouble("ox");oy=(float)j.getDouble("oy");
            flex=(float)Math.max(0.0,Math.min(1.0,j.optDouble("flex",0.5)));
            if(!(zoom>0&&zoom<=10&&scale>0&&scale<=10&&width>0&&width<120))throw new IllegalArgumentException();
            paper=rect(j.getJSONArray("paper"));
            if(!paper.intersect(0,0,w,h))paper.setEmpty();
            JSONArray a=j.getJSONArray("masks");masks=new RectF[a.length()];
            for(int i=0;i<masks.length;i++)masks[i]=rect(a.getJSONArray(i));
        }
        private RectF rect(JSONArray a)throws Exception{
            return new RectF((float)a.getDouble(0)*scale,(float)a.getDouble(1)*scale,(float)a.getDouble(2)*scale,(float)a.getDouble(3)*scale);
        }
        boolean allows(float x,float y){
            if(!paper.contains(x,y))return false;
            for(RectF m:masks)if(m.contains(x,y))return false;
            return true;
        }
    }
    private static final class Stroke{
        final Zone zone;final String kind; float min=1,max=0;
        final StringBuilder points=new StringBuilder(1024);
        float x,y,force,load,vx,vy,speed,holdX,holdY;
        long time,holdSince;
        boolean lead,extend;
        float tipX,tipY;
        int count;
        Stroke(Zone z,int s){zone=z;kind=s==TAIL?"tail":z.kind;}
    }
    InkInput(WebView browser){
        super(browser.getContext());web=browser;

        brush.setStrokeCap(Paint.Cap.ROUND);brush.setStrokeJoin(Paint.Join.ROUND);
        setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_NO);
        setWillNotDraw(false);
    }
    void bindFastHost(FrameLayout host,View btn,Runnable onChanged,Consumer<String> onError){
        fastHost=host;excludeBtn=btn;onFastModeChanged=onChanged;onFastError=onError;
        if(btn!=null)btn.addOnLayoutChangeListener((v,l,t,r,b,ol,ot,or,ob)->syncFastZone());
    }
    boolean isFastMode(){return fastMode;}
    boolean isFastZoneActive(){return zone!=null;}
    void setFastMode(boolean enabled){
        if(enabled&&!BigmeFastLayer.isSupported()){
            if(onFastError!=null)onFastError.accept("当前设备不支持原厂快刷");
            return;
        }
        if(fastMode==enabled)return;
        fastMode=enabled;fastCaptured=false;fastDrawing=false;
        if(enabled){finish();clearPreview();releaseLayer();releaseFallbackBuffer();}
        else if(bigme!=null){bigme.close();}
        refresh();
        if(onFastModeChanged!=null)onFastModeChanged.run();
    }
    void destroy(){
        finish();clearPreview();releaseLayer();releaseFallbackBuffer();
        if(bigme!=null){bigme.destroy();bigme=null;}
    }
    private RectF excludeRect(){
        if(excludeBtn==null||excludeBtn.getVisibility()!=VISIBLE||excludeBtn.getWidth()<=0)return null;
        return new RectF(excludeBtn.getLeft(),excludeBtn.getTop(),excludeBtn.getRight(),excludeBtn.getBottom());
    }
    private BigmeFastLayer.ZoneSnapshot makeSnapshot(){
        Zone z=zone;
        if(z==null)return null;
        return new BigmeFastLayer.ZoneSnapshot(z.id,z.kind,z.shade,z.zoom,z.scale,z.width,z.ox,z.oy,focused,z.paper,z.masks,excludeRect(),z.flex);
    }
    void syncFastZone(){
        if(bigme!=null&&fastMode)bigme.updateZone(makeSnapshot());
    }
    void config(String data){
        boolean wasZone=zone!=null;
        try{
            Zone next=data.isEmpty()?null:new Zone(new JSONObject(data),web.getWidth(),web.getHeight());
            if(zone!=null&&(next==null||!zone.id.equals(next.id)))finish();
            if(next!=null&&(zone==null||!zone.id.equals(next.id)))
                Log.i(TAG,"Pen configured "+(next.id.equals("board")?"board":"PDF")+" scale="+next.scale+" area="+next.paper);
            zone=next;
        }catch(Exception bad){zone=null;Log.w(TAG,"Invalid layout, using touch input");}
        refresh();
        if((zone!=null)!=wasZone&&onFastModeChanged!=null)onFastModeChanged.run();
    }
    void pause(){
        focused=false;finish();captured=false;fastCaptured=false;fastDrawing=false;
        clearPreview();releaseLayer();releaseFallbackBuffer();
        if(bigme!=null)bigme.close();
    }
    void focus(boolean value){
        if(focused==value)return;
        focused=value;
        if(fastMode&&bigme!=null&&(bigme.isConnected()||bigme.isAttaching())){
            if(!value){
                fastCaptured=false;fastDrawing=false;
                bigme.setSuspended(true);
                return;
            }
            if(zone!=null){
                bigme.setSuspended(false);
                bigme.updateZone(makeSnapshot());
                return;
            }
        }
        refresh();
    }
    @Override protected void onDetachedFromWindow(){
        if(bigme!=null)bigme.close();
        releaseLayer();releaseFallbackBuffer();removeCallbacks(clear);super.onDetachedFromWindow();
    }
    private void refresh(){
        if(focused&&zone!=null){
            if(fastMode){
                releaseLayer();releaseFallbackBuffer();
                if(bigme==null&&fastHost!=null){
                    bigme=new BigmeFastLayer(fastHost,excludeBtn,new FastCallback());
                }
                if(bigme!=null){
                    bigme.updateZone(makeSnapshot());
                    bigme.open();
                }
                return;
            }
            if(bigme!=null)bigme.close();
            ensureBuffer();
            if(layer!=null&&current==null){
                switch(zone.kind){
                    case "hard":case "pencil":case "graphite":case "soft":case "coal":
                        layer.prepare(tooth(zone.color,zone.kind.equals("coal")));
                }
            }
            return;
        }
        finish();captured=false;fastCaptured=false;fastDrawing=false;
        clearPreview();releaseLayer();releaseFallbackBuffer();
        if(bigme!=null)bigme.close();
    }
    @Override protected void onSizeChanged(int w,int h,int oldW,int oldH){
        super.onSizeChanged(w,h,oldW,oldH);
        if(oldW!=0){
            if(bigme!=null)bigme.close();
            finish();clearPreview();releaseLayer();releaseFallbackBuffer();
            web.post(()->{if(isAttachedToWindow())web.evaluateJavascript("window.refreshPen?.()",null);});
        }
    }
    @Override protected void onDraw(Canvas canvas){
        if(layer==null&&buffer!=null&&!dirty.isEmpty())canvas.drawBitmap(buffer,0,0,null);
    }
    private void clearPreview(){
        if(layer!=null)layer.clear();
        removeCallbacks(clear);
        if(fallback!=null&&!dirty.isEmpty()){
            int l=(int)Math.floor(dirty.left),t=(int)Math.floor(dirty.top),r=(int)Math.ceil(dirty.right),b=(int)Math.ceil(dirty.bottom);
            fallback.save();fallback.clipRect(l,t,r,b);fallback.drawColor(0,PorterDuff.Mode.CLEAR);fallback.restore();
            dirty.setEmpty();pendingInvalid.setEmpty();
            invalidate(l,t,r,b);
            return;
        }
        dirty.setEmpty();pendingInvalid.setEmpty();
    }
    private boolean allowed(float x,float y){
        if(!focused||zone==null||!zone.allows(x,y))return false;
        if(excludeBtn!=null&&excludeBtn.getVisibility()==VISIBLE&&excludeBtn.getWidth()>0){
            if(x>=excludeBtn.getLeft()&&x<=excludeBtn.getRight()&&y>=excludeBtn.getTop()&&y<=excludeBtn.getBottom())return false;
        }
        return true;
    }
    private boolean begin(int source,float x,float y,float force,long time){
        if(!allowed(x,y))return false;

        if(current!=null)finish();

        revision++;removeCallbacks(clear);
        current=new Stroke(zone,source);
        brush.setShader(null);brush.setColor(zone.color);
        switch(current.kind){
            case "high":brush.setAlpha(105);break;
            case "dashed":brush.setAlpha(150);break;
            case "hard":case "pencil":case "graphite":case "soft":case "coal":
                current.lead=true;
                break;
        }
        point(x,y,force,time,true);
        if(layer!=null)layer.present(time,false,x,y);
        else flushFallbackInvalid();
        return true;
    }
    private void point(float x,float y,float p,long time,boolean isMove){
        Stroke s=current;
        if(s==null)return;
        Zone z=s.zone;
        s.extend=false;
        if(s.count==0){s.holdX=x;s.holdY=y;s.holdSince=time;}
        else if(isMove&&Math.hypot(x-s.holdX,y-s.holdY)>5.5f*z.scale){s.holdX=x;s.holdY=y;s.holdSince=time;}
        if(s.count>0&&Math.abs(s.x-x)<.4f&&Math.abs(s.y-y)<.4f)return;
        float dx=x-s.x,dy=y-s.y;
        long dt=time-s.time;
        if(s.count>0&&dt>0&&dt<=16){
            float vx=dx/dt,vy=dy/dt;
            float dot=s.vx*vx+s.vy*vy,old=s.vx*s.vx+s.vy*s.vy,now=vx*vx+vy*vy;
            float speed=(float)Math.sqrt(now);
            s.speed=.65f*s.speed+.35f*Math.min(1,speed/(1.85f*z.scale));
            // Extrapolate only a short, straight, moving tip. Never append it to the stroke.
            if(s.count>=3&&dot>0&&dot*dot>.84f*old*now&&speed>.35f&&now>old*.25f&&now<old*4f){
                float len=Math.min(12f*speed,12f*z.scale);
                s.tipX=x+len*vx/speed;s.tipY=y+len*vy/speed;s.extend=true;
            }
            s.vx=.3f*s.vx+.7f*vx;s.vy=.3f*s.vy+.7f*vy;
        }else if(dt>16){s.vx=s.vy=s.speed=0;}
        s.time=time;
        p=p>0?Math.min(1,p):(s.count==0?.03f:s.force);
        s.min=Math.min(s.min,p);s.max=Math.max(s.max,p);
        float pp=p*p*p,q=BigmeFastLayer.toneCurve(.18f*p+.82f*pp*pp,z.flex);
        float w=z.width*z.zoom*z.scale;
        if(s.lead){
            if(s.count==1)brush.setShader(tooth(z.color,s.kind.equals("coal")));
            s.load=s.count==0?p:.58f*s.load+.42f*p;
            float load=s.load;
            q=BigmeFastLayer.toneCurve((.28f*load+.72f*load*load*load)*(1-.19f*s.speed),z.flex);
            float slant=(float)Math.abs(.84f*dx+.54f*dy)/Math.max(1f,(float)Math.hypot(dx,dy));
            float angle=1+(slant-.6f)*.26f;
            switch(s.kind){
                case "hard":w*=.32f+.64f*q;break;
                case "coal":w*=(.2f+.85f*q)*angle;break;
                case "soft":w*=(.19f+.94f*q)*angle;break;
                case "graphite":w*=(.24f+.9f*q)*angle;break;
                default:w*=.27f+.85f*q;
            }
            brush.setAlpha((int)(("hard".equals(s.kind)?48:64)+q*("hard".equals(s.kind)?116:165)));
        }else switch(s.kind){
            case "eraser":case "tail":case "lasso":
                brush.setColor(0xff34443e);w=z.scale*1.5f;s.extend=false;break;
            case "mono":
                w*=BigmeFastLayer.flexWidth(.72f,.48f,q,z.flex,.55f,1.45f);break;
            case "steel":
                w*=BigmeFastLayer.flexWidth(.32f,1.18f,q,z.flex,.20f,1.95f)*(1-.18f*s.speed);break;
            case "ink":
                w*=BigmeFastLayer.flexWidth(.08f,2.28f,q,z.flex,.08f,2.8f);break;
            case "color":
                w*=BigmeFastLayer.flexWidth(.24f,1.32f,q,z.flex,.18f,2.2f);break;
            case "chisel":{
                float stepLen=Math.max(1f,(float)Math.hypot(dx,dy));
                float cSlant=s.count>0&&(dx!=0f||dy!=0f)?(float)Math.abs(.7071f*(dx+dy))/stepLen:.6f;
                w*=(.30f+.92f*cSlant)*BigmeFastLayer.flexWidth(.68f,.56f,q,z.flex,.45f,1.45f);break;
            }
            case "dashed":
                w*=.85f;s.extend=false;break;
            case "high":s.extend=false;break;
        }
        brush.setStrokeWidth(Math.max(1,w));
        float fromX=s.count>0?s.x:x,fromY=s.count>0?s.y:y;
        float r=w+3;
        dirty.union(Math.min(fromX,x)-r,Math.min(fromY,y)-r,Math.max(fromX,x)+r,Math.max(fromY,y)+r);
        if(layer!=null)layer.segment(fromX,fromY,x,y,brush,z.paper);
        else{
            fallbackBuffer();
            if(fallback!=null){
                fallback.save();fallback.clipRect(z.paper);
                if(s.count==0)fallback.drawPoint(x,y,brush);else fallback.drawLine(fromX,fromY,x,y,brush);
                fallback.restore();
                pendingInvalid.union(Math.min(fromX,x)-r,Math.min(fromY,y)-r,Math.max(fromX,x)+r,Math.max(fromY,y)+r);
            }
        }
        if(s.count>0)s.points.append(',');
        s.points.append(Math.round(x)).append(',').append(Math.round(y)).append(',').append(Math.round(4095*p));
        if(s.lead)s.points.append(',').append(Math.round(255*s.speed));
        s.x=x;s.y=y;s.force=p;s.count++;
    }
    private void finish(){finish(0L);}
    private void finish(long endTime){
        Stroke s=current;if(s==null)return;
        current=null;stopTouch=SystemClock.uptimeMillis()+220;
        long serial=revision;
        Zone z=s.zone;
        boolean held=endTime>0L&&s.count>=5&&(endTime-s.holdSince)>=420L;
        // A single message per stroke, never one per sample. No ink data is logged.
        String js="window.commitPen?.("+JSONObject.quote(z.id)+","+JSONObject.quote(s.kind)+","+JSONObject.quote(z.shade)+","+
            z.width+","+z.scale+","+z.ox+","+z.oy+","+z.zoom+",["+s.points+"],"+(s.lead?4:3)+","+
            String.format(java.util.Locale.US,"%.2f",z.flex)+","+held+")";
        web.evaluateJavascript(js,result->{
            if(!"true".equals(result))Log.w(TAG,"Stroke target changed before commit");
            else Log.i(TAG,"Committed "+s.kind+" points="+s.count+" pressure="+Math.round(4095*s.min)+".."+Math.round(4095*s.max));
            if(serial!=revision||!isAttachedToWindow())return;
            web.postVisualStateCallback(serial,new WebView.VisualStateCallback(){
                @Override public void onComplete(long seq){
                    if(seq==revision&&current==null)postOnAnimation(()->{if(seq==revision&&current==null)postOnAnimation(clear);});
                }
            });
        });
        postDelayed(clear,1200);
    }
    private final class FastCallback implements BigmeFastLayer.Callback {
        @Override public boolean isPlatformDrawing(){return current!=null;}
        @Override public void onCommitStroke(long seq,BigmeFastLayer.ZoneSnapshot snap,String kind,String points,int count,boolean lead,float minP,float maxP,float flex,boolean held){
            if(!isAttachedToWindow())return;
            String js="window.commitPen?.("+JSONObject.quote(snap.id)+","+JSONObject.quote(kind)+","+JSONObject.quote(snap.shade)+","+
                snap.width+","+snap.scale+","+snap.ox+","+snap.oy+","+snap.zoom+",["+points+"],"+(lead?4:3)+","+
                String.format(java.util.Locale.US,"%.2f",flex)+","+held+")";
            web.evaluateJavascript(js,result->{
                if(!"true".equals(result))Log.w(TAG,"Fast stroke target changed before commit");
                else Log.i(TAG,"Committed(fast) "+kind+" points="+count+" pressure="+Math.round(4095*minP)+".."+Math.round(4095*maxP));
                if(!isAttachedToWindow()||bigme==null)return;
                web.postVisualStateCallback(seq,new WebView.VisualStateCallback(){
                    @Override public void onComplete(long completeSeq){
                        postOnAnimation(()->{if(bigme!=null)bigme.scheduleRetire(seq);});
                    }
                });
            });
            postDelayed(()->{if(bigme!=null)bigme.scheduleRetire(seq);},1200);
        }
        @Override public void onStrokeState(boolean drawing,long stopUntil){
            fastDrawing=drawing;
            if(!drawing&&stopUntil>0)stopTouch=stopUntil;
        }
        @Override public void onStateChanged(boolean connected){
            if(onFastModeChanged!=null)onFastModeChanged.run();
        }
        @Override public void onFatal(String reason){
            fastMode=false;fastCaptured=false;fastDrawing=false;
            refresh();
            if(onFastModeChanged!=null)onFastModeChanged.run();
            if(onFastError!=null)onFastError.accept(reason);
        }
    }
    boolean handle(MotionEvent e){
        int a=e.getActionMasked(),index=e.getActionIndex(),type=e.getToolType(index);
        // A stroke begun while the vendor layer connects stays on the platform path until UP.
        if(fastMode&&current==null&&bigme!=null&&bigme.isConnected()){
            if(a==MotionEvent.ACTION_CANCEL&&fastCaptured){fastCaptured=false;return true;}
            if(type==MotionEvent.TOOL_TYPE_FINGER){
                if(a==MotionEvent.ACTION_DOWN){captured=false;fastCaptured=false;}
                return fastDrawing||(a==MotionEvent.ACTION_DOWN&&SystemClock.uptimeMillis()<stopTouch&&allowed(e.getX(),e.getY()));
            }
            if(type!=MotionEvent.TOOL_TYPE_STYLUS&&type!=MotionEvent.TOOL_TYPE_ERASER)return false;
            if(a==MotionEvent.ACTION_DOWN||a==MotionEvent.ACTION_POINTER_DOWN){
                fastCaptured=allowed(e.getX(index),e.getY(index));
                return fastCaptured;
            }
            if(!fastCaptured)return false;
            if(a==MotionEvent.ACTION_UP||a==MotionEvent.ACTION_CANCEL||a==MotionEvent.ACTION_POINTER_UP)fastCaptured=false;
            return true;
        }
        if(a==MotionEvent.ACTION_CANCEL&&captured){captured=false;finish();return true;}
        if(type==MotionEvent.TOOL_TYPE_FINGER){
            if(a==MotionEvent.ACTION_DOWN)captured=false;
            return current!=null||(a==MotionEvent.ACTION_DOWN&&SystemClock.uptimeMillis()<stopTouch&&allowed(e.getX(),e.getY()));
        }
        if(type!=MotionEvent.TOOL_TYPE_STYLUS&&type!=MotionEvent.TOOL_TYPE_ERASER)return false;
        if(a==MotionEvent.ACTION_DOWN||a==MotionEvent.ACTION_POINTER_DOWN){
            if(allowed(e.getX(index),e.getY(index)))web.requestUnbufferedDispatch(e);
            captured=begin(type==MotionEvent.TOOL_TYPE_ERASER?TAIL:SYSTEM,e.getX(index),e.getY(index),e.getPressure(index),e.getEventTime());
            return captured;
        }
        if(!captured)return false;
        if(current!=null){
            if(a==MotionEvent.ACTION_MOVE||a==MotionEvent.ACTION_UP){
                for(int h=0;h<e.getHistorySize();h++)point(e.getHistoricalX(index,h),e.getHistoricalY(index,h),e.getHistoricalPressure(index,h),e.getHistoricalEventTime(h),true);
                point(e.getX(index),e.getY(index),e.getPressure(index),e.getEventTime(),a==MotionEvent.ACTION_MOVE);
                if(layer!=null)layer.present(e.getEventTime(),a==MotionEvent.ACTION_MOVE&&current.extend,current.tipX,current.tipY);
                else flushFallbackInvalid();
            }
            if(a==MotionEvent.ACTION_UP||a==MotionEvent.ACTION_CANCEL||a==MotionEvent.ACTION_POINTER_UP)finish(a==MotionEvent.ACTION_CANCEL?0L:e.getEventTime());
        }
        if(a==MotionEvent.ACTION_UP||a==MotionEvent.ACTION_CANCEL||a==MotionEvent.ACTION_POINTER_UP)captured=false;
        return true;
    }
}
