package cn.xiaozhang.studio;

import android.graphics.*;
import android.hardware.HardwareBuffer;
import android.hardware.SyncFence;
import android.os.*;
import android.util.Log;
import android.view.*;
import java.util.Arrays;
import java.util.concurrent.Executor;

/** One asynchronous render at a time. Input arriving during a render is coalesced
 * into its successor. The display thread never waits for the WebView. */
final class InkLayer implements AutoCloseable {
    private static final HandlerThread display=new HandlerThread("Paper display",android.os.Process.THREAD_PRIORITY_DISPLAY);
    static {display.start();}
    private static final Handler gpu=Handler.createAsync(display.getLooper());
    private static final Executor executor=gpu::post;
    private final Handler main=Handler.createAsync(Looper.getMainLooper());
    private final Runnable failed;
    private final Paint pen=new Paint();
    private final Rect region=new Rect(),previous=new Rect();
    private final RectF clip=new RectF();
    private final int w,h;
    private HardwareBuffer image;
    private HardwareBufferRenderer renderer;
    private RenderNode node;
    private SurfaceControl layer;
    // Only real segments live here, including those needed to restore the transient tip.
    private float[] points=new float[5*512];
    private int[] colors=new int[512];
    private Shader warmed,pending;
    private Shader[] grains=new Shader[512];
    private int n,rendered;
    private boolean busy,blank=true,dead,shown,needsClear;
    private volatile long epoch;
    private float tipX,tipY;
    private boolean tip;
    private long firstInput,latestInput;
    private final Runnable expire=()->{tip=false;submit();};
    private final Runnable stall=()->{if(!dead&&busy)fail("draw timeout");};

    InkLayer(View view,Runnable fallback){
        failed=fallback;w=view.getWidth();h=view.getHeight();
        try{
            long usage=HardwareBuffer.USAGE_GPU_COLOR_OUTPUT|HardwareBuffer.USAGE_GPU_SAMPLED_IMAGE|HardwareBuffer.USAGE_COMPOSER_OVERLAY;
            if(!HardwareBuffer.isSupported(w,h,HardwareBuffer.RGBA_8888,1,usage|HardwareBuffer.USAGE_FRONT_BUFFER))
                throw new UnsupportedOperationException("no front buffer");
            usage|=HardwareBuffer.USAGE_FRONT_BUFFER;
            image=HardwareBuffer.create(w,h,HardwareBuffer.RGBA_8888,1,usage);
            renderer=new HardwareBufferRenderer(image);
            node=new RenderNode("Pen strokes");node.setPosition(0,0,w,h);renderer.setContentRoot(node);
            pen.setStrokeCap(Paint.Cap.ROUND);pen.setStrokeJoin(Paint.Join.ROUND);
            layer=new SurfaceControl.Builder().setName("Paper pen").setBufferSize(w,h).setOpaque(false).setHidden(true).build();
            int[] offset=new int[2];view.getLocationInWindow(offset);
            try(SurfaceControl.Transaction t=view.getRootSurfaceControl().buildReparentTransaction(layer)){
                t.setLayer(layer,2).setPosition(layer,offset[0],offset[1]).setCrop(layer,new Rect(0,0,w,h)).apply();
            }
            RecordingCanvas c=node.beginRecording();
            c.drawColor(Color.TRANSPARENT,PorterDuff.Mode.CLEAR);
            pen.setStrokeWidth(3);pen.setColor(Color.BLACK);c.drawPoint(4,4,pen);
            c.clipRect(0,0,10,10);c.drawColor(Color.TRANSPARENT,PorterDuff.Mode.CLEAR);
            node.endRecording();
            dispatch(null,false);
            Log.i("PaperInk","Layer ready "+w+"x"+h+" usage="+usage);
        }catch(RuntimeException|LinkageError e){close();throw e;}
    }
    // Prime the shader and GPU pipeline while the layer is still hidden.
    void prepare(Shader shader){
        if(dead||shader==null||shader==warmed)return;
        pending=shader;
        if(busy||!blank||n>0)return;
        try{
            RecordingCanvas c=node.beginRecording();
            pen.setShader(shader);pen.setColor(0xaa252729);pen.setStrokeWidth(7);
            c.drawPoint(18,18,pen);c.drawLine(1,2,26,22,pen);
            c.clipRect(0,0,42,42);c.drawColor(Color.TRANSPARENT,PorterDuff.Mode.CLEAR);
            pen.setShader(null);node.endRecording();
            warmed=shader;pending=null;
            dispatch(null,false);
        }catch(RuntimeException|LinkageError e){busy=false;fail("warmup");}
    }
    void segment(float a,float b,float x,float y,Paint brush,RectF limit){
        if(dead)return;
        if(n==colors.length){
            colors=Arrays.copyOf(colors,n*2);points=Arrays.copyOf(points,n*10);
            grains=Arrays.copyOf(grains,n*2);
        }
        int i=n*5;float size=brush.getStrokeWidth();
        points[i]=a;points[i+1]=b;points[i+2]=x;points[i+3]=y;points[i+4]=size;
        grains[n]=brush.getShader();colors[n++]=brush.getColor();
        int r=(int)(size*.5f)+4;
        region.union((int)Math.min(x,a)-r,(int)Math.min(y,b)-r,(int)Math.max(a,x)+r,(int)Math.max(b,y)+r);
        clip.set(limit);
    }
    void present(long eventTime,boolean extend,float x,float y){
        if(dead||n==0)return;
        if(firstInput==0)firstInput=eventTime;
        latestInput=eventTime;
        main.removeCallbacks(expire);
        tip=extend;tipX=x;tipY=y;
        if(extend)main.postDelayed(expire,23);
        submit();
    }
    private void draw(Canvas c,int j,Rect area){
        int i=j*5;
        float a=points[i],b=points[i+1],x=points[i+2],y=points[i+3],s=points[i+4],r=s*.5f+2;
        if(area!=null&&(Math.min(a,x)-r>=area.right||Math.max(a,x)+r<=area.left||Math.min(b,y)-r>=area.bottom||Math.max(b,y)+r<=area.top))return;
        pen.setShader(grains[j]);pen.setColor(colors[j]);pen.setStrokeWidth(s);
        if(a==x&&b==y)c.drawPoint(x,y,pen);else c.drawLine(a,b,x,y,pen);
    }
    void replay(Canvas c){
        c.save();c.clipRect(clip);
        for(int i=0;i<n;i++)draw(c,i,null);
        c.restore();
    }
    private void submit(){
        if(dead||busy||n==0||(n==rendered&&(previous.isEmpty()||tip)))return;
        try{
            RecordingCanvas c=node.beginRecording();
            if(needsClear){c.drawColor(Color.TRANSPARENT,PorterDuff.Mode.CLEAR);needsClear=false;}
            c.clipRect(clip);
            if(!previous.isEmpty()){
                // Restore exactly what was under the old preview, even at crossings.
                c.save();c.clipRect(previous);c.drawColor(Color.TRANSPARENT,PorterDuff.Mode.CLEAR);
                for(int j=0;j<rendered;j++)draw(c,j,previous);
                c.restore();region.union(previous);previous.setEmpty();
            }
            for(int j=rendered;j<n;j++)draw(c,j,null);
            if(tip&&n>rendered&&SystemClock.uptimeMillis()-latestInput<20){
                int i=(n-1)*5;
                float x=points[i+2],y=points[i+3],s=points[i+4];
                pen.setStrokeWidth(Math.max(1,s*.85f));pen.setAlpha(pen.getAlpha()*4/5);
                c.drawLine(x,y,tipX,tipY,pen);
                int r=(int)(s*.5f)+3;
                previous.set((int)Math.min(x,tipX)-r,(int)Math.min(y,tipY)-r,(int)Math.max(x,tipX)+r,(int)Math.max(y,tipY)+r);
                region.union(previous);
            }
            node.endRecording();
            rendered=n;
            Rect a=new Rect(region);region.setEmpty();
            if(!a.intersect(0,0,w,h))a.setEmpty();
            boolean first=blank;blank=false;
            dispatch(a,first);
        }catch(RuntimeException|LinkageError e){busy=false;fail(e.getClass().getSimpleName());}
    }
    // GPU completion and SurfaceControl run together; an occupied UI thread
    // cannot delay a finished frame. Only one render request owns the buffer.
    private void dispatch(Rect damage,boolean first){
        final long token=epoch,start=SystemClock.elapsedRealtimeNanos(),down=firstInput;
        busy=true;main.postDelayed(stall,damage==null?480:180);
        try{
            renderer.obtainRenderRequest().draw(executor,r->{
                boolean ok=r.getStatus()==HardwareBufferRenderer.RenderResult.SUCCESS;
                try(SyncFence fence=r.getFence()){
                    if(ok&&damage!=null&&!damage.isEmpty()&&token==epoch){
                        synchronized(this){
                            if(token==epoch&&layer!=null&&layer.isValid()){
                                try(SurfaceControl.Transaction t=new SurfaceControl.Transaction()){
                                    t.setBuffer(layer,image,fence).setVisibility(layer,true).setDamageRegion(layer,new Region(damage)).apply();
                                    shown=true;
                                }
                                if(first)Log.i("PaperInk","Submit us="+((SystemClock.elapsedRealtimeNanos()-start)/1000)+" input-to-submit ms="+(SystemClock.uptimeMillis()-down));
                            }
                        }
                    }
                }catch(RuntimeException|LinkageError e){ok=false;}
                final boolean success=ok;
                main.post(()->{
                    main.removeCallbacks(stall);busy=false;
                    if(dead){dispose();return;}
                    if(!success){fail("renderer");return;}
                    if(n>0)submit();else idle();
                });
            });
        }catch(RuntimeException|LinkageError e){busy=false;throw e;}
    }
    private void idle(){
        if(dead||busy||n!=0)return;
        if(!needsClear){prepare(pending);return;}
        try{
            // Clear the hidden buffer between strokes, outside the down event.
            RecordingCanvas c=node.beginRecording();
            c.drawColor(Color.TRANSPARENT,PorterDuff.Mode.CLEAR);
            node.endRecording();needsClear=false;dispatch(null,false);
        }catch(RuntimeException|LinkageError e){busy=false;fail("pre-clear");}
    }
    private void fail(String why){
        Log.w("PaperInk","Android fallback "+why);failed.run();close();
    }
    synchronized void clear(){
        epoch++;if(rendered>0)needsClear=true;rendered=0;firstInput=0;tip=false;previous.setEmpty();
        pen.setShader(null);Arrays.fill(grains,0,n,null);n=0;blank=true;region.setEmpty();
        main.removeCallbacks(expire);
        if(shown&&layer!=null&&layer.isValid()){
            try(SurfaceControl.Transaction t=new SurfaceControl.Transaction()){t.setVisibility(layer,false).apply();}
            catch(RuntimeException ignored){}
        }
        shown=false;
        if(needsClear&&!dead)idle();
    }
    private void dispose(){
        if(renderer!=null){renderer.close();renderer=null;}
        if(image!=null){image.close();image=null;}
    }
    @Override public void close(){
        if(dead)return;
        dead=true;clear();main.removeCallbacks(stall);
        if(layer!=null&&layer.isValid()){
            try(SurfaceControl.Transaction t=new SurfaceControl.Transaction()){t.reparent(layer,null).apply();}
            catch(RuntimeException ignored){}
            layer.release();
        }
        if(!busy)dispose();
    }
}
