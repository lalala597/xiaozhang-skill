package cn.xiaozhang.studio;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.PixelFormat;
import android.graphics.PorterDuff;
import android.graphics.Rect;
import android.graphics.RectF;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.Looper;
import android.os.Process;
import android.os.SystemClock;
import android.util.Log;
import android.view.MotionEvent;
import android.view.SurfaceHolder;
import android.view.SurfaceView;
import android.view.View;
import android.view.ViewGroup;
import android.widget.FrameLayout;

import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Method;
import java.lang.reflect.Proxy;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicLong;

/** Optional Bigme vendor low-latency handwriting overlay. Pure black preview on ION;
 *  cleared to transparent in MODE_HANDWRITE while daemon recommit settles true color. */
final class BigmeFastLayer {
    private static final String TAG = "PaperInk";

    private static final int ACTION_NEAR = 0;
    private static final int ACTION_DOWN = 1;
    private static final int ACTION_MOVE = 2;
    private static final int ACTION_UP = 3;
    private static final int ACTION_LEAVE = 4;

    private static final int TOOL_PEN = 0;
    private static final int TOOL_RUBBER = 1;
    private static final int TOOL_FINGER = 2;

    private static final int MODE_DEFAULT = 178;
    private static final int MODE_HANDWRITE = 1029;
    private static final int RECOMMIT_DELAY_MS = 600;

    private static final long COMMIT_INTERVAL_MS = 16L;
    private static final long RETIRE_DELAY_MS = 180L;
    private static final long PAN_RETIRE_DELAY_MS = 120L;
    private static final long SLOW_INVALIDATE_MS = 1500L;

    interface Callback {
        boolean isPlatformDrawing();
        void onCommitStroke(long seq, ZoneSnapshot snap, String kind, String points,
                            int count, boolean lead, float minP, float maxP, float flex, boolean held);
        void onStrokeState(boolean drawing, long stopTouchUntil);
        void onStateChanged(boolean connected);
        void onFatal(String reason);
    }

    static float toneCurve(float q0, float flex) {
        if (Math.abs(flex - 0.5f) < 0.005f) return q0;
        float clamped = Math.max(0f, Math.min(1f, q0));
        return (float) Math.pow(clamped, 1.45f - 0.9f * flex);
    }

    static float flexWidth(float base, float span, float q, float flex, float minW, float maxW) {
        float s = 0.2f + 1.6f * flex;
        float mid = base + span * 0.42f;
        float v = mid + (base + span * q - mid) * s;
        return Math.max(minW, Math.min(maxW, v));
    }

    static final class ZoneSnapshot {
        final String id, kind, shade;
        final float zoom, scale, width, ox, oy, flex;
        final boolean focused;
        final RectF paper;
        final RectF[] masks;
        final RectF excludeBtn;

        ZoneSnapshot(String id, String kind, String shade,
                     float zoom, float scale, float width, float ox, float oy,
                     boolean focused, RectF paper, RectF[] masks, RectF excludeBtn, float flex) {
            this.id = id;
            this.kind = kind;
            this.shade = shade;
            this.zoom = zoom;
            this.scale = scale;
            this.width = width;
            this.ox = ox;
            this.oy = oy;
            this.focused = focused;
            this.paper = new RectF(paper);
            this.masks = new RectF[masks.length];
            for (int i = 0; i < masks.length; i++) {
                this.masks[i] = new RectF(masks[i]);
            }
            this.excludeBtn = excludeBtn != null ? new RectF(excludeBtn) : null;
            this.flex = Math.max(0f, Math.min(1f, flex));
        }

        boolean allows(float x, float y) {
            if (!focused || !paper.contains(x, y)) return false;
            if (excludeBtn != null && excludeBtn.contains(x, y)) return false;
            for (RectF m : masks) {
                if (m.contains(x, y)) return false;
            }
            return true;
        }
    }

    private static final class ActiveStroke {
        final ZoneSnapshot zone;
        final String kind;
        final boolean lead;
        final StringBuilder points = new StringBuilder(1024);
        float x, y, force, load, vx, vy, speed, holdX, holdY;
        float min = 1f, max = 0f;
        long time, holdSince;
        int count;
        boolean moved;

        ActiveStroke(ZoneSnapshot z, int tool) {
            zone = z;
            kind = tool == TOOL_RUBBER ? "tail" : z.kind;
            lead = isLeadKind(kind);
        }

        private static boolean isLeadKind(String k) {
            return "hard".equals(k) || "pencil".equals(k)
                    || "graphite".equals(k) || "soft".equals(k) || "coal".equals(k);
        }
    }

    static boolean isSupported() {
        try {
            Class.forName("com.xrz.HandwrittenClient");
            return true;
        } catch (Throwable t) {
            return false;
        }
    }

    private final FrameLayout host;
    private final View anchorBeforeBtn;
    private final Callback callback;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final HandlerThread inkThread;
    private final Handler inkHandler;

    private Class<?> apiClass;
    private Class<?> listenerClass;
    private Method mBindView;
    private Method mRegisterListener;
    private Method mUnregisterListener;
    private Method mConnect;
    private Method mUpdateRotation;
    private Method mUpdateLayout;
    private Method mGetCanvas;
    private Method mInValidate;
    private Method mSetInputEnabled;
    private Method mSetOverlayEnabled;
    private Method mSetBlendEnabled;
    private Method mSetNormalCommitEnable;
    private Method mSetPredictEnabled;
    private Method mSetRecommitEnabled;
    private Method mSetAutoCleanControlEnabled;
    private Method mDisconnect;
    private Method mUnBindView;
    private Method mGetPhyRotation;
    private Method mGetViewLayout;

    private final Object clientLock = new Object();
    private FastSurfaceView surface;
    private volatile int viewW = 0;
    private volatile int viewH = 0;
    private boolean surfaceReady = false;
    private boolean wantOpen = false;
    private boolean attaching = false;
    private boolean connected = false;
    private boolean suspended = false;
    private volatile boolean fallbackConnectOnMain = false;
    private Object client;
    private Object listenerProxy;
    private volatile ZoneSnapshot snapshot;

    private final Paint blackPaint = new Paint();
    private final Rect accumDirty = new Rect();
    private final Rect usedBbox = new Rect();
    private ActiveStroke activeStroke;
    private boolean firstMove = false;
    private long lastCommitMs = 0L;
    private final AtomicLong commitSeq = new AtomicLong(0);
    private volatile int loggedStrokes = 0;
    private int consecutiveErrors = 0;

    private final Runnable retireRunnable = this::doRetireOnInkThread;

    BigmeFastLayer(FrameLayout host, View anchorBeforeBtn, Callback callback) {
        this.host = host;
        this.anchorBeforeBtn = anchorBeforeBtn;
        this.callback = callback;
        this.inkThread = new HandlerThread("PaperBigmeInk", Process.THREAD_PRIORITY_DISPLAY);
        this.inkThread.start();
        this.inkHandler = new Handler(this.inkThread.getLooper());

        blackPaint.setAntiAlias(false);
        blackPaint.setDither(false);
        blackPaint.setShader(null);
        blackPaint.setColor(Color.BLACK);
        blackPaint.setStyle(Paint.Style.STROKE);
        blackPaint.setStrokeCap(Paint.Cap.ROUND);
        blackPaint.setStrokeJoin(Paint.Join.ROUND);
    }

    boolean isConnected() {
        synchronized (clientLock) {
            return connected;
        }
    }

    boolean isAttaching() {
        synchronized (clientLock) {
            return attaching;
        }
    }

    void setSuspended(boolean value) {
        final Object c;
        final boolean isConn;
        synchronized (clientLock) {
            if (suspended == value) return;
            suspended = value;
            c = client;
            isConn = connected;
        }
        if (c == null || !isConn) return;
        inkHandler.post(() -> {
            synchronized (clientLock) {
                if (client != c || !connected) return;
            }
            if (value) {
                inkHandler.removeCallbacks(retireRunnable);
                if (activeStroke != null) {
                    finalizeStrokeOnInkThread(SystemClock.uptimeMillis());
                }
            }
            try {
                mSetInputEnabled.invoke(c, !value);
                mSetOverlayEnabled.invoke(c, !value);
            } catch (Throwable t) {
                Log.w(TAG, "Bigme setSuspended(" + value + ") error: " + unwrap(t));
            }
        });
    }

    void updateZone(ZoneSnapshot next) {
        ZoneSnapshot prev = this.snapshot;
        this.snapshot = next;
        final boolean isConn;
        synchronized (clientLock) {
            isConn = connected;
        }
        if (isConn && prev != null && next != null && (
                !prev.id.equals(next.id)
                        || prev.ox != next.ox
                        || prev.oy != next.oy
                        || prev.zoom != next.zoom)) {
            inkHandler.removeCallbacks(retireRunnable);
            inkHandler.postDelayed(retireRunnable, PAN_RETIRE_DELAY_MS);
        }
    }

    void open() {
        final boolean ready;
        final boolean needView;
        synchronized (clientLock) {
            wantOpen = true;
            suspended = false;
            if (connected || attaching) return;
            needView = (surface == null);
            ready = surfaceReady;
            if (needView) {
                surfaceReady = false;
            }
        }
        if (needView) {
            FastSurfaceView s = new FastSurfaceView(host.getContext());
            s.setZOrderOnTop(true);
            s.getHolder().setFormat(PixelFormat.RGBA_8888);
            synchronized (clientLock) {
                if (!wantOpen) return;
                surface = s;
            }
            int idx = anchorBeforeBtn != null ? host.indexOfChild(anchorBeforeBtn) : -1;
            FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT);
            if (idx >= 0) host.addView(s, idx, lp);
            else host.addView(s, lp);
            return;
        }
        if (ready) {
            attachOnSurfaceReady();
        }
    }

    void scheduleRetire(long seq) {
        if (!isConnected() || seq != commitSeq.get()) return;
        inkHandler.removeCallbacks(retireRunnable);
        inkHandler.postDelayed(retireRunnable, RETIRE_DELAY_MS);
    }

    void retireNow() {
        if (!isConnected()) return;
        inkHandler.removeCallbacks(retireRunnable);
        inkHandler.post(retireRunnable);
    }

    void close() {
        final FastSurfaceView old;
        synchronized (clientLock) {
            wantOpen = false;
            suspended = false;
            old = surface;
            surface = null;
            surfaceReady = false;
            viewW = 0;
            viewH = 0;
        }
        disconnectClientOnly();
        if (old != null) {
            // InkInput.onSizeChanged can close us during FrameLayout.layoutChildren.
            // Removing a sibling before layout finishes invalidates its saved child count.
            if (Looper.myLooper() == Looper.getMainLooper() && !host.isInLayout()) {
                host.removeView(old);
            } else {
                mainHandler.post(() -> host.removeView(old));
            }
        }
    }

    void destroy() {
        close();
        inkThread.quitSafely();
    }

    private void disconnectClientOnly() {
        inkHandler.removeCallbacks(retireRunnable);

        final Object c;
        final Object l;
        final boolean wasConnected;
        synchronized (clientLock) {
            attaching = false;
            c = client;
            l = listenerProxy;
            wasConnected = connected;
            client = null;
            listenerProxy = null;
            connected = false;
        }

        if (c != null) {
            Runnable cleanup = () -> {
                // The old surface may no longer be drawable. Preserve collected points
                // without rendering a final frame or inferring a hold from the interruption.
                ActiveStroke interrupted = activeStroke;
                activeStroke = null;
                if (interrupted != null && interrupted.count > 0) {
                    commitStroke(interrupted, SystemClock.uptimeMillis(), false);
                }
                accumDirty.setEmpty();
                usedBbox.setEmpty();
                consecutiveErrors = 0;
                try {
                    if (wasConnected) {
                        try { mSetInputEnabled.invoke(c, false); } catch (Throwable t) { Log.w(TAG, "setInputEnabled(false): " + unwrap(t)); }
                        if (mSetRecommitEnabled != null) {
                            try { mSetRecommitEnabled.invoke(c, false, -1, 0); } catch (Throwable t) { Log.w(TAG, "setRecommitEnabled(false): " + unwrap(t)); }
                        }
                        try { mSetOverlayEnabled.invoke(c, false); } catch (Throwable t) { Log.w(TAG, "setOverlayEnabled(false): " + unwrap(t)); }
                    }
                    if (l != null) {
                        try { mUnregisterListener.invoke(c, l); } catch (Throwable t) { Log.w(TAG, "unRegisterInputListener: " + unwrap(t)); }
                    }
                    try { mDisconnect.invoke(c); Log.i(TAG, "Bigme disconnect done"); } catch (Throwable t) { Log.w(TAG, "disconnect: " + unwrap(t)); }
                } catch (Throwable t) {
                    Log.w(TAG, "Bigme close bg error: " + unwrap(t));
                } finally {
                    mainHandler.post(() -> {
                        try {
                            mUnBindView.invoke(c);
                        } catch (Throwable t) {
                            Log.w(TAG, "Bigme unBindView error: " + unwrap(t));
                        }
                    });
                }
            };
            if (Looper.myLooper() == inkThread.getLooper()) {
                cleanup.run();
            } else {
                CountDownLatch latch = new CountDownLatch(1);
                boolean posted = inkHandler.post(() -> {
                    try {
                        cleanup.run();
                    } finally {
                        latch.countDown();
                    }
                });
                if (posted) {
                    try {
                        if (!latch.await(500, TimeUnit.MILLISECONDS)) {
                            Log.w(TAG, "Bigme close timeout (500ms); cleanup continuing on ink thread");
                        }
                    } catch (InterruptedException ie) {
                        Thread.currentThread().interrupt();
                    }
                }
            }
        }
        notifyState(false);
    }

    private static Method getOptionalMethod(Class<?> cls, String name, Class<?>... params) {
        try {
            return cls.getMethod(name, params);
        } catch (NoSuchMethodException ignored) {
            return null;
        }
    }

    private void ensureReflectionLoaded() throws Exception {
        if (apiClass != null) return;
        apiClass = Class.forName("com.xrz.HandwrittenClient");
        listenerClass = Class.forName("com.xrz.HandwrittenClient$InputListener");
        mBindView = apiClass.getMethod("bindView", View.class);
        mRegisterListener = apiClass.getMethod("registerInputListener", listenerClass);
        mUnregisterListener = apiClass.getMethod("unRegisterInputListener", listenerClass);
        mConnect = apiClass.getMethod("connect", int.class, int.class);
        mUpdateRotation = apiClass.getMethod("updateRotation");
        mUpdateLayout = apiClass.getMethod("updateLayout");
        mGetCanvas = apiClass.getMethod("getCanvas");
        mInValidate = apiClass.getMethod("inValidate", Rect.class, int.class);
        mSetInputEnabled = apiClass.getMethod("setInputEnabled", boolean.class);
        mSetOverlayEnabled = apiClass.getMethod("setOverlayEnabled", boolean.class);
        mSetBlendEnabled = apiClass.getMethod("setBlendEnabled", boolean.class);
        mSetNormalCommitEnable = apiClass.getMethod("setNormalCommitEnable", boolean.class);
        mSetPredictEnabled = getOptionalMethod(apiClass, "setPredictEnabled", boolean.class);
        mSetRecommitEnabled = getOptionalMethod(apiClass, "setRecommitEnabled", boolean.class, int.class, int.class);
        mSetAutoCleanControlEnabled = getOptionalMethod(apiClass, "setAutoCleanControlEnabled", boolean.class);
        mDisconnect = apiClass.getMethod("disconnect");
        mUnBindView = apiClass.getMethod("unBindView");
        mGetPhyRotation = apiClass.getMethod("getPhyRotation");
        mGetViewLayout = apiClass.getMethod("getViewLayout");
    }

    private void attachOnSurfaceReady() {
        final FastSurfaceView view;
        final int w;
        final int h;
        synchronized (clientLock) {
            if (!wantOpen || !surfaceReady || surface == null || connected || attaching) return;
            view = surface;
            w = view.getWidth();
            h = view.getHeight();
            if (w <= 0 || h <= 0) return;
            viewW = w;
            viewH = h;
            attaching = true;
        }

        Object createdClient = null;
        try {
            ensureReflectionLoaded();
            final Object c = apiClass.getConstructor(Context.class).newInstance(host.getContext());
            int bindRes = (Integer) mBindView.invoke(c, view);
            if (bindRes != 0) {
                throw new IllegalStateException("bindView returned " + bindRes);
            }
            mSetNormalCommitEnable.invoke(c, false);

            final Object proxy = Proxy.newProxyInstance(
                    listenerClass.getClassLoader(),
                    new Class<?>[]{listenerClass},
                    (p, method, args) -> {
                        String name = method.getName();
                        if ("onInputTouch".equals(name) && args != null && args.length >= 5) {
                            handleVendorTouch(c, args);
                            return 0;
                        }
                        if ("toString".equals(name)) return "PaperBigmeInputListener";
                        if ("hashCode".equals(name)) return System.identityHashCode(p);
                        if ("equals".equals(name)) return args != null && args.length > 0 && args[0] == p;
                        return null;
                    });
            mRegisterListener.invoke(c, proxy);

            synchronized (clientLock) {
                if (!wantOpen || !surfaceReady || surface != view) {
                    attaching = false;
                    try { mUnregisterListener.invoke(c, proxy); } catch (Throwable ignored) {}
                    try { mUnBindView.invoke(c); } catch (Throwable ignored) {}
                    return;
                }
                client = c;
                listenerProxy = proxy;
                connected = false;
                createdClient = c;
            }
            consecutiveErrors = 0;

            if (fallbackConnectOnMain) {
                finishConnectOnMain(c, w, h);
            } else {
                inkHandler.post(() -> {
                    synchronized (clientLock) {
                        if (client != c || !wantOpen || !surfaceReady) {
                            if (client == c) attaching = false;
                            return;
                        }
                    }
                    boolean ok = false;
                    Throwable bgErr = null;
                    try {
                        ok = Boolean.TRUE.equals(mConnect.invoke(c, w, h));
                        Log.i(TAG, "Bigme bg connect=" + ok);
                    } catch (Throwable t) {
                        bgErr = unwrap(t);
                    }
                    if (!ok) {
                        Log.w(TAG, "Bigme bg connect failed (" + bgErr + "), retrying on main thread");
                        mainHandler.post(() -> {
                            synchronized (clientLock) {
                                if (client != c || !wantOpen || !surfaceReady) {
                                    if (client == c) attaching = false;
                                    return;
                                }
                            }
                            fallbackConnectOnMain = true;
                            finishConnectOnMain(c, w, h);
                        });
                        return;
                    }
                    mainHandler.post(() -> completePostConnectOnMain(c));
                });
            }
        } catch (Throwable t) {
            failAttach(createdClient, unwrap(t));
        }
    }

    private void finishConnectOnMain(Object c, int w, int h) {
        try {
            synchronized (clientLock) {
                if (client != c || !wantOpen || !surfaceReady) {
                    if (client == c) attaching = false;
                    return;
                }
            }
            boolean ok = Boolean.TRUE.equals(mConnect.invoke(c, w, h));
            if (!ok) {
                throw new IllegalStateException("connect(" + w + "," + h + ") returned false");
            }
            completePostConnectOnMain(c);
        } catch (Throwable t) {
            failAttach(c, unwrap(t));
        }
    }

    private void completePostConnectOnMain(Object c) {
        synchronized (clientLock) {
            if (client != c || !wantOpen || !surfaceReady) {
                if (client == c) attaching = false;
                return;
            }
        }
        try {
            mUpdateRotation.invoke(c);
            mUpdateLayout.invoke(c);
            final Object phyRot = mGetPhyRotation.invoke(c);
            final Object vLayout = mGetViewLayout.invoke(c);

            inkHandler.post(() -> {
                synchronized (clientLock) {
                    if (client != c || !wantOpen || !surfaceReady) {
                        if (client == c) attaching = false;
                        return;
                    }
                }
                try {
                    Canvas canvas = (Canvas) mGetCanvas.invoke(c);
                    if (canvas == null) {
                        throw new IllegalStateException("getCanvas() returned null");
                    }
                    canvas.drawColor(Color.TRANSPARENT, PorterDuff.Mode.SRC);
                    mSetNormalCommitEnable.invoke(c, false);
                    if (mSetPredictEnabled != null) {
                        mSetPredictEnabled.invoke(c, false);
                    }
                    if (mSetAutoCleanControlEnabled != null) {
                        mSetAutoCleanControlEnabled.invoke(c, true);
                    }
                    mSetBlendEnabled.invoke(c, true);
                    if (mSetRecommitEnabled != null) {
                        mSetRecommitEnabled.invoke(c, true, RECOMMIT_DELAY_MS, MODE_DEFAULT);
                    }
                    final boolean isSuspended;
                    synchronized (clientLock) {
                        if (client != c || !wantOpen || !surfaceReady) {
                            if (client == c) attaching = false;
                            return;
                        }
                        isSuspended = suspended;
                    }
                    mSetOverlayEnabled.invoke(c, !isSuspended);
                    mSetInputEnabled.invoke(c, !isSuspended);
                    synchronized (clientLock) {
                        if (client != c || !wantOpen || !surfaceReady) {
                            if (client == c) attaching = false;
                            return;
                        }
                        connected = true;
                        attaching = false;
                    }
                    consecutiveErrors = 0;
                    Log.i(TAG, "Bigme fast ready phyRot=" + phyRot
                            + " viewLayout=" + vLayout
                            + " canvas=" + canvas.getWidth() + "x" + canvas.getHeight()
                            + " connectMode=" + (fallbackConnectOnMain ? "main" : "bg")
                            + " suspended=" + isSuspended);
                    notifyState(true);
                } catch (Throwable t) {
                    final Throwable cause = unwrap(t);
                    mainHandler.post(() -> failAttach(c, cause));
                }
            });
        } catch (Throwable t) {
            failAttach(c, unwrap(t));
        }
    }

    private void failAttach(Object expectedClient, Throwable cause) {
        synchronized (clientLock) {
            if (expectedClient != null && client != null && client != expectedClient) {
                return;
            }
            attaching = false;
        }
        Log.w(TAG, "Bigme fast attach failed: " + cause);
        close();
        callback.onFatal(cause.getClass().getSimpleName() + ": " + cause.getMessage());
    }

    private long safeInvalidate(Object c, Rect raw) throws Exception {
        int w = viewW;
        int h = viewH;
        if (c == null || raw == null || raw.isEmpty() || w <= 0 || h <= 0) return -1L;
        Rect copy = new Rect(raw);
        if (!copy.intersect(0, 0, w, h) || copy.isEmpty()) return -1L;
        long t0 = System.nanoTime();
        mInValidate.invoke(c, copy, MODE_HANDWRITE);
        long us = (System.nanoTime() - t0) / 1000L;
        consecutiveErrors = 0;
        if (us >= SLOW_INVALIDATE_MS * 1000L) {
            throw new IllegalStateException("inValidate stalled " + (us / 1000L) + "ms");
        }
        return us;
    }

    private void handleInkError(Object expectedClient, String where, Throwable t) {
        Throwable cause = unwrap(t);
        Log.w(TAG, where + ": " + cause);
        consecutiveErrors++;
        if (cause instanceof IllegalStateException || consecutiveErrors >= 2) {
            consecutiveErrors = 0;
            // disconnectClientOnly will commit any remaining points on this thread.
            accumDirty.setEmpty();
            usedBbox.setEmpty();
            mainHandler.post(() -> failAttach(expectedClient, cause));
        }
    }

    private void handleVendorTouch(Object source, Object[] args) {
        final int action = ((Number) args[0]).intValue();
        final int x = ((Number) args[1]).intValue();
        final int y = ((Number) args[2]).intValue();
        final int pressure = ((Number) args[3]).intValue();
        final int tool = ((Number) args[4]).intValue();

        if (Looper.myLooper() == inkThread.getLooper()) {
            processTouchOnInkThread(source, action, x, y, pressure, tool);
        } else {
            inkHandler.post(() -> processTouchOnInkThread(source, action, x, y, pressure, tool));
        }
    }

    private void processTouchOnInkThread(Object source, int action, int x, int y, int pressure, int tool) {
        final Object c;
        final boolean ready;
        synchronized (clientLock) {
            c = client;
            ready = c == source && connected && wantOpen && !suspended;
        }
        if (c == null || !ready) return;
        if (action == ACTION_NEAR || tool == TOOL_FINGER) return;
        if (tool != TOOL_PEN && tool != TOOL_RUBBER) return;

        long nowMs = SystemClock.uptimeMillis();
        if (action == ACTION_DOWN) {
            if (callback.isPlatformDrawing()) return;
            ZoneSnapshot z = snapshot;
            if (z == null || !z.allows((float) x, (float) y)) return;
            if (activeStroke != null) {
                finalizeStrokeOnInkThread(nowMs);
            }
            inkHandler.removeCallbacks(retireRunnable);
            activeStroke = new ActiveStroke(z, tool);
            accumDirty.setEmpty();
            firstMove = true;
            lastCommitMs = nowMs;
            callback.onStrokeState(true, 0L);
            appendPointAndDraw(c, activeStroke, (float) x, (float) y, pressure / 4095f, nowMs, false);
            return;
        }

        ActiveStroke s = activeStroke;
        if (s == null) return;

        if (action == ACTION_MOVE) {
            appendPointAndDraw(c, s, (float) x, (float) y, pressure / 4095f, nowMs, true);
        } else if (action == ACTION_UP || action == ACTION_LEAVE) {
            appendPointAndDraw(c, s, (float) x, (float) y, pressure / 4095f, nowMs, false);
            finalizeStrokeOnInkThread(nowMs);
        }
    }

    private void appendPointAndDraw(Object c, ActiveStroke s, float x, float y,
                                    float p, long time, boolean isMove) {
        ZoneSnapshot z = s.zone;
        if (s.count == 0) {
            s.holdX = x;
            s.holdY = y;
            s.holdSince = time;
        } else if (isMove && Math.hypot(x - s.holdX, y - s.holdY) > 5.5f * z.scale) {
            s.holdX = x;
            s.holdY = y;
            s.holdSince = time;
        }
        if (s.count > 0 && Math.abs(s.x - x) < 0.4f && Math.abs(s.y - y) < 0.4f) {
            return;
        }

        float dx = x - s.x;
        float dy = y - s.y;
        long dt = time - s.time;
        if (s.count > 0 && dt > 0 && dt <= 16) {
            float vx = dx / dt;
            float vy = dy / dt;
            float now = vx * vx + vy * vy;
            float speed = (float) Math.sqrt(now);
            s.speed = 0.65f * s.speed + 0.35f * Math.min(1f, speed / (1.85f * z.scale));
            s.vx = 0.3f * s.vx + 0.7f * vx;
            s.vy = 0.3f * s.vy + 0.7f * vy;
        } else if (dt > 16) {
            s.vx = 0f;
            s.vy = 0f;
            s.speed = 0f;
        }
        s.time = time;

        p = p > 0 ? Math.min(1f, p) : (s.count == 0 ? 0.03f : s.force);
        s.min = Math.min(s.min, p);
        s.max = Math.max(s.max, p);

        float pp = p * p * p;
        float q = toneCurve(0.18f * p + 0.82f * pp * pp, z.flex);
        float w = z.width * z.zoom * z.scale;
        if (s.lead) {
            s.load = s.count == 0 ? p : 0.58f * s.load + 0.42f * p;
            float load = s.load;
            q = toneCurve((0.28f * load + 0.72f * load * load * load) * (1f - 0.19f * s.speed), z.flex);
            float slant = (float) Math.abs(0.84f * dx + 0.54f * dy)
                    / Math.max(1f, (float) Math.hypot(dx, dy));
            float angle = 1f + (slant - 0.6f) * 0.26f;
            switch (s.kind) {
                case "hard": w *= 0.32f + 0.64f * q; break;
                case "coal": w *= (0.2f + 0.85f * q) * angle; break;
                case "soft": w *= (0.19f + 0.94f * q) * angle; break;
                case "graphite": w *= (0.24f + 0.9f * q) * angle; break;
                default: w *= 0.27f + 0.85f * q;
            }
        } else {
            switch (s.kind) {
                case "eraser":
                case "tail":
                case "lasso":
                    w = z.scale * 1.6f;
                    break;
                case "mono":
                    w *= flexWidth(0.72f, 0.48f, q, z.flex, 0.55f, 1.45f);
                    break;
                case "steel":
                    w *= flexWidth(0.32f, 1.18f, q, z.flex, 0.20f, 1.95f) * (1f - 0.18f * s.speed);
                    break;
                case "ink":
                    w *= flexWidth(0.08f, 2.28f, q, z.flex, 0.08f, 2.8f);
                    break;
                case "color":
                    w *= flexWidth(0.24f, 1.32f, q, z.flex, 0.18f, 2.2f);
                    break;
                case "chisel": {
                    float stepLen = Math.max(1f, (float) Math.hypot(dx, dy));
                    float cSlant = s.count > 0 && (dx != 0f || dy != 0f)
                            ? (float) Math.abs(0.7071f * (dx + dy)) / stepLen : 0.6f;
                    w *= (0.30f + 0.92f * cSlant) * flexWidth(0.68f, 0.56f, q, z.flex, 0.45f, 1.45f);
                    break;
                }
                case "dashed":
                    w *= 0.85f;
                    break;
                case "high":
                    w = Math.min(w, 12f * z.scale);
                    break;
            }
        }
        w = Math.max(1.5f, w);

        if (s.count > 0) {
            float fromX = s.x;
            float fromY = s.y;
            try {
                Canvas canvas = (Canvas) mGetCanvas.invoke(c);
                if (canvas != null) {
                    blackPaint.setStrokeWidth(w);
                    int save = canvas.save();
                    canvas.clipRect(z.paper);
                    for (RectF mask : z.masks) {
                        canvas.clipOutRect(mask);
                    }
                    if (z.excludeBtn != null) {
                        canvas.clipOutRect(z.excludeBtn);
                    }
                    canvas.drawLine(fromX, fromY, x, y, blackPaint);
                    canvas.restoreToCount(save);
                    s.moved = true;

                    int pad = (int) Math.ceil(w * 0.5f) + 4;
                    int l = (int) Math.min(fromX, x) - pad;
                    int t = (int) Math.min(fromY, y) - pad;
                    int r = (int) Math.max(fromX, x) + pad;
                    int b = (int) Math.max(fromY, y) + pad;
                    if (accumDirty.isEmpty()) accumDirty.set(l, t, r, b);
                    else accumDirty.union(l, t, r, b);
                    if (usedBbox.isEmpty()) usedBbox.set(l, t, r, b);
                    else usedBbox.union(l, t, r, b);

                    if (isMove && (firstMove || time - lastCommitMs >= COMMIT_INTERVAL_MS)) {
                        boolean wasFirst = firstMove;
                        firstMove = false;
                        Rect rectCopy = new Rect(accumDirty);
                        accumDirty.setEmpty();
                        lastCommitMs = time;
                        long invUs = safeInvalidate(c, rectCopy);
                        if (wasFirst && invUs >= 0L && loggedStrokes < 6) {
                            loggedStrokes++;
                            Log.i(TAG, "Bigme fast FIRST_STROKE #" + loggedStrokes
                                    + " invUs=" + invUs + " kind=" + s.kind);
                        }
                    }
                }
            } catch (Throwable t) {
                handleInkError(c, "Bigme draw error", t);
            }
        }

        if (s.count > 0) s.points.append(',');
        s.points.append(Math.round(x)).append(',').append(Math.round(y))
                .append(',').append(Math.round(4095f * p));
        if (s.lead) s.points.append(',').append(Math.round(255f * s.speed));
        s.x = x;
        s.y = y;
        s.force = p;
        s.count++;
    }

    private void finalizeStrokeOnInkThread(long nowMs) {
        ActiveStroke s = activeStroke;
        activeStroke = null;
        if (s == null) return;

        final Object c;
        final boolean isConn;
        synchronized (clientLock) {
            c = client;
            isConn = connected;
        }
        if (c != null && isConn) {
            try {
                if (!s.moved && s.count > 0) {
                    Canvas canvas = (Canvas) mGetCanvas.invoke(c);
                    if (canvas != null) {
                        float w = Math.max(2f, s.zone.width * s.zone.zoom * s.zone.scale);
                        blackPaint.setStrokeWidth(w);
                        int save = canvas.save();
                        canvas.clipRect(s.zone.paper);
                        for (RectF mask : s.zone.masks) canvas.clipOutRect(mask);
                        if (s.zone.excludeBtn != null) canvas.clipOutRect(s.zone.excludeBtn);
                        canvas.drawPoint(s.x, s.y, blackPaint);
                        canvas.restoreToCount(save);
                        int pad = (int) Math.ceil(w * 0.5f) + 4;
                        int l = Math.round(s.x) - pad;
                        int t = Math.round(s.y) - pad;
                        int r = Math.round(s.x) + pad;
                        int b = Math.round(s.y) + pad;
                        if (accumDirty.isEmpty()) accumDirty.set(l, t, r, b);
                        else accumDirty.union(l, t, r, b);
                        if (usedBbox.isEmpty()) usedBbox.set(l, t, r, b);
                        else usedBbox.union(l, t, r, b);
                    }
                }
                if (!accumDirty.isEmpty()) {
                    Rect rectCopy = new Rect(accumDirty);
                    accumDirty.setEmpty();
                    safeInvalidate(c, rectCopy);
                }
            } catch (Throwable t) {
                handleInkError(c, "Bigme finish flush error", t);
            }
        }

        commitStroke(s, nowMs, s.count >= 5 && (nowMs - s.holdSince) >= 420L);
    }

    private void commitStroke(ActiveStroke s, long nowMs, boolean held) {
        long stopUntil = nowMs + 220L;
        callback.onStrokeState(false, stopUntil);
        final long seq = commitSeq.incrementAndGet();
        final String points = s.points.toString();
        mainHandler.post(() -> callback.onCommitStroke(
                seq, s.zone, s.kind, points, s.count, s.lead, s.min, s.max, s.zone.flex, held));
    }

    private void doRetireOnInkThread() {
        final Object c;
        final boolean isConn;
        synchronized (clientLock) {
            c = client;
            isConn = connected;
        }
        if (c == null || !isConn || activeStroke != null || usedBbox.isEmpty()) return;
        int w = viewW;
        int h = viewH;
        if (w <= 0 || h <= 0) return;

        Rect r = new Rect(usedBbox);
        r.inset(-10, -10);
        if (!r.intersect(0, 0, w, h) || r.isEmpty()) {
            usedBbox.setEmpty();
            return;
        }
        usedBbox.setEmpty();

        try {
            Canvas canvas = (Canvas) mGetCanvas.invoke(c);
            if (canvas == null) return;
            int save = canvas.save();
            canvas.clipRect(r);
            canvas.drawColor(Color.TRANSPARENT, PorterDuff.Mode.SRC);
            canvas.restoreToCount(save);
            safeInvalidate(c, r);
        } catch (Throwable t) {
            handleInkError(c, "Bigme retire error", t);
        }
    }

    private void notifyState(boolean isConn) {
        if (Looper.myLooper() == Looper.getMainLooper()) {
            callback.onStateChanged(isConn);
        } else {
            mainHandler.post(() -> callback.onStateChanged(isConn));
        }
    }

    private static Throwable unwrap(Throwable t) {
        Throwable cur = t;
        while (cur instanceof InvocationTargetException && cur.getCause() != null) {
            cur = cur.getCause();
        }
        return cur;
    }

    private final class FastSurfaceView extends SurfaceView implements SurfaceHolder.Callback {
        FastSurfaceView(Context ctx) {
            super(ctx);
            setWillNotDraw(true);
            setClickable(false);
            setFocusable(false);
            setFocusableInTouchMode(false);
            getHolder().addCallback(this);
        }

        @Override
        public void surfaceCreated(SurfaceHolder holder) {
            boolean shouldAttach;
            synchronized (clientLock) {
                if (surface != this) return;
                surfaceReady = true;
                shouldAttach = wantOpen && !connected && !attaching;
            }
            clearHolderTransparent(holder);
            if (shouldAttach) {
                attachOnSurfaceReady();
            }
        }

        @Override
        public void surfaceChanged(SurfaceHolder holder, int format, int width, int height) {
            boolean shouldClear;
            boolean shouldAttach;
            synchronized (clientLock) {
                if (surface != this) return;
                surfaceReady = true;
                viewW = width;
                viewH = height;
                shouldClear = !connected && !attaching;
                shouldAttach = wantOpen && !connected && !attaching;
            }
            if (shouldClear) {
                clearHolderTransparent(holder);
            }
            if (shouldAttach) {
                attachOnSurfaceReady();
            }
        }

        @Override
        public void surfaceDestroyed(SurfaceHolder holder) {
            synchronized (clientLock) {
                if (surface != this) return;
                surfaceReady = false;
            }
            disconnectClientOnly();
        }

        @Override
        public boolean onTouchEvent(MotionEvent event) {
            return false;
        }

        private void clearHolderTransparent(SurfaceHolder holder) {
            Canvas c = null;
            try {
                c = holder.lockCanvas();
                if (c != null) {
                    c.drawColor(Color.TRANSPARENT, PorterDuff.Mode.CLEAR);
                }
            } catch (Throwable ignored) {
            } finally {
                if (c != null) {
                    try { holder.unlockCanvasAndPost(c); } catch (Throwable ignored) {}
                }
            }
        }
    }
}
