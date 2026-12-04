package com.glowup.ocr;

import android.app.Activity;
import android.content.Context;
import android.hardware.camera2.CameraCaptureSession;
import android.hardware.camera2.CameraCharacteristics;
import android.hardware.camera2.CameraManager;
import android.hardware.camera2.CaptureRequest;
import android.hardware.camera2.params.MeteringRectangle;
import android.graphics.Rect;
import android.os.Handler;

import java.lang.reflect.Field;

/**
 * The flashlight WHILE THE CAMERA IS ON.
 *
 * Android does not let an app switch the flashlight on through the phone's flashlight service while that app's own
 * camera is open: the light belongs to the camera then. The right way is to ask the open camera itself to keep its
 * light on ("torch"). Unity opens the camera for the app and does not offer that, so this class reaches the camera
 * session Unity opened and adds the torch to the request that is already running. No extra permission is needed:
 * the camera permission the app has covers its light.
 *
 * It looks the session up by the TYPE of Unity's fields, not by their names (the names are scrambled and change
 * between Unity versions). If Unity ever keeps its camera differently, set() answers with the reason and the app
 * tells the user, exactly as before this class existed.
 *
 * Used by Assets/_Project/Scripts/Common/Flashlight.cs, and (exposure) by Assets/_Project/Scripts/Scan/CameraExposureControl.cs.
 */
public final class GlowUpTorch {

    private GlowUpTorch() { }

    /** True when the phone has a flashlight next to a back camera. */
    public static boolean hasFlash(Context context) {
        try {
            CameraManager manager = (CameraManager) context.getSystemService(Context.CAMERA_SERVICE);
            for (String id : manager.getCameraIdList()) {
                CameraCharacteristics about = manager.getCameraCharacteristics(id);
                Boolean flash = about.get(CameraCharacteristics.FLASH_INFO_AVAILABLE);
                Integer facing = about.get(CameraCharacteristics.LENS_FACING);
                if (flash != null && flash && (facing == null || facing == CameraCharacteristics.LENS_FACING_BACK)) return true;
            }
        } catch (Throwable ignored) { }
        return false;
    }

    /** True when Unity has a camera open right now (then the light must be switched through that camera). */
    public static boolean cameraIsOpen(Activity activity) {
        try {
            Object holder = sessionHolder(activity);
            return holder != null && valueOfType(holder, CameraCaptureSession.class) != null;
        } catch (Throwable t) {
            return false;
        }
    }

    /**
     * Switches the light of the open camera on or off. Returns "" when the camera took the change, otherwise the
     * reason it could not be done.
     */
    public static String set(Activity activity, final boolean on) {
        return change(activity, new Change() {
            @Override
            public String check(CameraCharacteristics about) {
                // does THIS camera have a light? (the selfie camera usually has none)
                Boolean flash = about.get(CameraCharacteristics.FLASH_INFO_AVAILABLE);
                return flash != null && !flash ? "This camera has no flashlight." : "";
            }
            @Override
            public void apply(CaptureRequest.Builder builder, CameraCharacteristics about) {
                builder.set(CaptureRequest.FLASH_MODE, on ? CaptureRequest.FLASH_MODE_TORCH : CaptureRequest.FLASH_MODE_OFF);
            }
        });
    }

    // ---------------------------------------------------------------------------------------------
    // Exposure ("auto brightness" of the camera picture), 4 Dec 2026, Send for Review camera.
    // Unity keeps the camera's automatic exposure on and offers no way to hold it or to say where to measure the light.
    // The same open request is changed here: AE lock holds the brightness the camera has now; AE regions make the
    // camera measure the light on the spot the user tapped. Used by Assets/_Project/Scripts/Scan/CameraExposureControl.cs.
    // ---------------------------------------------------------------------------------------------

    /** "" when the open camera can hold its exposure (auto brightness off); otherwise the reason it cannot. */
    public static String exposureSupport(Activity activity) {
        return change(activity, new Change() {
            @Override
            public String check(CameraCharacteristics about) {
                Boolean lockable = about.get(CameraCharacteristics.CONTROL_AE_LOCK_AVAILABLE);
                return lockable != null && lockable ? "" : "This camera cannot hold its brightness.";
            }
            @Override
            public void apply(CaptureRequest.Builder builder, CameraCharacteristics about) { }
        }, false);
    }

    /** auto = the camera sets the brightness by itself (the usual); false = it holds the brightness it has now. */
    public static String setAutoExposure(Activity activity, final boolean auto) {
        return change(activity, new Change() {
            @Override
            public String check(CameraCharacteristics about) {
                Boolean lockable = about.get(CameraCharacteristics.CONTROL_AE_LOCK_AVAILABLE);
                return auto || (lockable != null && lockable) ? "" : "This camera cannot hold its brightness.";
            }
            @Override
            public void apply(CaptureRequest.Builder builder, CameraCharacteristics about) {
                builder.set(CaptureRequest.CONTROL_AE_MODE, CaptureRequest.CONTROL_AE_MODE_ON);
                builder.set(CaptureRequest.CONTROL_AE_LOCK, !auto);
            }
        });
    }

    /**
     * Measures the light on one spot: x across, y UP, both 0 to 1, in the camera's own picture (the point Unity's
     * WebCamTexture.autoFocusPoint takes). The camera's sensor counts from the top left, so y is turned round.
     */
    public static String meterAt(Activity activity, final float x, final float y) {
        return change(activity, new Change() {
            @Override
            public String check(CameraCharacteristics about) {
                Integer regions = about.get(CameraCharacteristics.CONTROL_MAX_REGIONS_AE);
                return regions != null && regions > 0 ? "" : "This camera measures the light on the whole picture only.";
            }
            @Override
            public void apply(CaptureRequest.Builder builder, CameraCharacteristics about) {
                Rect sensor = about != null ? about.get(CameraCharacteristics.SENSOR_INFO_ACTIVE_ARRAY_SIZE) : null;
                if (sensor == null) return;
                int w = sensor.width(), h = sensor.height();
                int half = Math.max(16, Math.min(w, h) / 10);
                int cx = sensor.left + Math.round(clamp01(x) * w), cy = sensor.top + Math.round((1f - clamp01(y)) * h);
                int left = Math.max(sensor.left, cx - half), top = Math.max(sensor.top, cy - half);
                int right = Math.min(sensor.right - 1, cx + half), bottom = Math.min(sensor.bottom - 1, cy + half);
                builder.set(CaptureRequest.CONTROL_AE_REGIONS, new MeteringRectangle[] {
                    new MeteringRectangle(left, top, Math.max(1, right - left), Math.max(1, bottom - top), MeteringRectangle.METERING_WEIGHT_MAX - 1)
                });
            }
        });
    }

    private static float clamp01(float v) { return v < 0f ? 0f : (v > 1f ? 1f : v); }

    // ---------------------------------------------------------------------------------------------
    // One change of the running camera request
    // ---------------------------------------------------------------------------------------------
    private interface Change {
        /** "" when this camera can take the change, otherwise why not (then nothing is changed). */
        String check(CameraCharacteristics about);
        /** `about` is null when the phone did not describe the camera. */
        void apply(CaptureRequest.Builder builder, CameraCharacteristics about);
    }

    private static String change(Activity activity, final Change what) { return change(activity, what, true); }

    /** Adds `what` to the request Unity's open camera repeats. Returns "" when the camera took it, otherwise why not. */
    private static String change(Activity activity, final Change what, boolean send) {
        try {
            Object holder = sessionHolder(activity);
            if (holder == null) return "The camera is not running.";
            final CaptureRequest.Builder builder = (CaptureRequest.Builder) valueOfType(holder, CaptureRequest.Builder.class);
            final CameraCaptureSession session = (CameraCaptureSession) valueOfType(holder, CameraCaptureSession.class);
            final CameraCaptureSession.CaptureCallback callback = (CameraCaptureSession.CaptureCallback) valueOfType(holder, CameraCaptureSession.CaptureCallback.class);
            final Handler handler = (Handler) valueOfType(holder, Handler.class);
            if (builder == null || session == null) return "The camera is not running.";

            CameraCharacteristics found = null;
            try {
                CameraManager manager = (CameraManager) activity.getSystemService(Context.CAMERA_SERVICE);
                found = manager.getCameraCharacteristics(session.getDevice().getId());
            } catch (Throwable ignored) { }
            final CameraCharacteristics about = found;
            if (about != null) {
                String refused = what.check(about);
                if (refused != null && refused.length() > 0) return refused;
            }
            if (!send) return about != null ? "" : "The camera did not say what it can do.";

            final String[] problem = { "" };
            final Runnable run = new Runnable() {
                @Override
                public void run() {
                    try {
                        what.apply(builder, about);
                        session.setRepeatingRequest(builder.build(), callback, handler);
                    } catch (Throwable t) {
                        problem[0] = String.valueOf(t.getMessage() != null ? t.getMessage() : t);
                    }
                }
            };
            // on the camera's own thread, in line with what Unity itself asks of the camera
            if (handler != null && handler.getLooper() != null && handler.getLooper().getThread() != Thread.currentThread()) {
                final Object done = new Object();
                final boolean[] finished = { false };
                synchronized (done) {
                    handler.post(new Runnable() {
                        @Override
                        public void run() {
                            run.run();
                            synchronized (done) { finished[0] = true; done.notifyAll(); }
                        }
                    });
                    long until = System.currentTimeMillis() + 1500;
                    while (!finished[0] && System.currentTimeMillis() < until) done.wait(100);
                }
                if (!finished[0]) return "The camera did not answer.";
            } else {
                run.run();
            }
            return problem[0];
        } catch (Throwable t) {
            return String.valueOf(t.getMessage() != null ? t.getMessage() : t);
        }
    }

    // ---------------------------------------------------------------------------------------------
    // Finding the camera session Unity opened
    // ---------------------------------------------------------------------------------------------
    /** The object of Unity that holds the open camera's request and session, or null when no camera is open. */
    private static Object sessionHolder(Activity activity) throws Exception {
        Object player = valueOfTypeNamed(activity, "com.unity3d.player.UnityPlayer");
        if (player == null) return null;
        Object wrapper = valueOfTypeNamed(player, "com.unity3d.player.Camera2Wrapper");
        if (wrapper == null) return null;
        // the wrapper's field whose object has both a request builder and a session
        for (Class<?> c = wrapper.getClass(); c != null && c != Object.class; c = c.getSuperclass()) {
            for (Field field : c.getDeclaredFields()) {
                if (field.getType().isPrimitive() || field.getType().getName().startsWith("android.") || field.getType().getName().startsWith("java.")) continue;
                field.setAccessible(true);
                Object value = field.get(wrapper);
                if (value != null && hasFieldOfType(value, CaptureRequest.Builder.class) && hasFieldOfType(value, CameraCaptureSession.class)) return value;
            }
        }
        return null;
    }

    private static boolean hasFieldOfType(Object owner, Class<?> type) {
        for (Class<?> c = owner.getClass(); c != null && c != Object.class; c = c.getSuperclass())
            for (Field field : c.getDeclaredFields())
                if (type.isAssignableFrom(field.getType())) return true;
        return false;
    }

    /** The value of the first field of `owner` whose type is `type` (or a subclass of it). */
    private static Object valueOfType(Object owner, Class<?> type) throws Exception {
        for (Class<?> c = owner.getClass(); c != null && c != Object.class; c = c.getSuperclass())
            for (Field field : c.getDeclaredFields()) {
                if (!type.isAssignableFrom(field.getType())) continue;
                field.setAccessible(true);
                Object value = field.get(java.lang.reflect.Modifier.isStatic(field.getModifiers()) ? null : owner);
                if (value != null) return value;
            }
        return null;
    }

    /** The value of the first field of `owner` whose type has this name (the class may not be on the compile path). */
    private static Object valueOfTypeNamed(Object owner, String typeName) throws Exception {
        for (Class<?> c = owner.getClass(); c != null && c != Object.class; c = c.getSuperclass())
            for (Field field : c.getDeclaredFields()) {
                if (!typeNamed(field.getType(), typeName)) continue;
                field.setAccessible(true);
                Object value = field.get(java.lang.reflect.Modifier.isStatic(field.getModifiers()) ? null : owner);
                if (value != null) return value;
            }
        return null;
    }

    private static boolean typeNamed(Class<?> type, String name) {
        for (Class<?> c = type; c != null; c = c.getSuperclass()) if (c.getName().equals(name)) return true;
        return false;
    }
}
