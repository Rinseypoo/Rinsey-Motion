/**
 * Changes to Skia's Android video reader, made after installing (package.json does).
 * - `seek` jumps to the nearest key frame and then stops there, so scrubbing a paused video
 *   shows the wrong picture. It is rewritten to decode on to the requested time.
 * - `nextImage` is asked on every screen redraw and hands back the same picture each time, which
 *   is then copied and drawn again, without end, even while paused. It now answers only when the
 *   picture has changed, and while playing decodes a frame only once its time has come.
 * - The preview calls both from the thread that draws the screen and takes touches, so all of it
 *   froze for as long as a picture took to decode. That thread now only asks: a second thread
 *   decodes, and carries out just the newest of the seeks it was asked for meanwhile. Export
 *   calls from another thread and still gets its picture before `seek` returns.
 * - The preview copied every picture to the screen at the size of the video, which for a phone
 *   recording is far more than the preview has room for. Large ones are now shrunk first, on the
 *   graphics chip. Export reads videos another way and keeps their full size.
 * Fails loudly if the library source has changed.
 */
import * as fs from 'node:fs';

const LIBRARY = 'node_modules/@shopify/react-native-skia/android';
const file = process.argv[2] ?? `${LIBRARY}/src/main/java/com/reactnative/skia/RNSkVideo.java`;
// The part in C++, which logs a line whenever there is no new picture.
const native = process.argv[3] ?? `${LIBRARY}/cpp/rnskia-android/RNSkAndroidVideo.cpp`;
// The part in TypeScript that takes each picture to the preview.
const hook = process.argv[4] ?? `${LIBRARY}/../src/external/reanimated/useVideo.ts`;
const MARK = '// rinse: decoding off the screen thread';

if (!fs.existsSync(file)) {
  console.log('patch-skia: library not installed yet, nothing to do');
  process.exit(0);
}
// No new picture is now an ordinary answer, so it is no longer logged.
const LOG = 'RNSkLogger::logToConsole("Buffer not found");';
const QUIET = '// rinse: nothing new to show';
const cpp = fs.readFileSync(native, 'utf8');
if (cpp.includes(LOG)) fs.writeFileSync(native, cpp.replace(LOG, QUIET));
else if (!cpp.includes(QUIET)) throw new Error(`patch-skia: ${native} has changed; could not find:\n${LOG}`);

const SMALL = '// rinse: preview-sized pictures';
const IMPORT = 'import { Platform } from "../../Platform";';
const COPY = 'const copy = tex.makeNonTextureImage();';
let script = fs.readFileSync(hook, 'utf8');
if (!script.includes(SMALL)) {
  for (const find of [IMPORT, COPY, 'const copyFrameOnAndroid = ']) {
    if (!script.includes(find)) throw new Error(`patch-skia: ${hook} has changed; could not find:\n${find}`);
  }
  script = script
    .replace(IMPORT, () => `${IMPORT}\nimport { Skia } from "../../skia";`)
    .replace(COPY, () => 'const copy = smallCopy(tex) ?? tex.makeNonTextureImage();')
    .replace(
      'const copyFrameOnAndroid = ',
      () => `${SMALL}
// The longest side of a picture in the preview. A phone recording is well over this.
const LONGEST = 1280;

/** The picture shrunk to preview size, or null to copy it as it is. */
const smallCopy = (tex: SkImage) => {
  "worklet";
  const width = tex.width();
  const height = tex.height();
  const scale = LONGEST / Math.max(width, height);
  if (scale >= 1) {
    return null;
  }
  try {
    const w = Math.round(width * scale);
    const h = Math.round(height * scale);
    const surface = Skia.Surface.MakeOffscreen(w, h);
    if (!surface) {
      return null;
    }
    // Smoothed (1), with no mipmaps (0).
    surface
      .getCanvas()
      .drawImageRectOptions(tex, { x: 0, y: 0, width, height }, { x: 0, y: 0, width: w, height: h }, 1, 0);
    surface.flush();
    const drawn = surface.makeImageSnapshot();
    const copy = drawn.makeNonTextureImage();
    drawn.dispose();
    surface.dispose();
    return copy;
  } catch (e) {
    console.log("Could not shrink a video picture: " + String(e));
    return null;
  }
};

const copyFrameOnAndroid = `,
    );
  fs.writeFileSync(hook, script);
}

let source = fs.readFileSync(file, 'utf8');

if (source.includes(MARK)) process.exit(0);

function replace(find, put) {
  if (!source.includes(find)) throw new Error(`patch-skia: ${file} has changed; could not find:\n${find}`);
  source = source.replace(find, () => put);
}

/** Replaces from the line declaring a method up to the next anchor. */
function replaceBlock(from, until, put) {
  const a = source.indexOf(from);
  const b = source.indexOf(until, a + from.length);
  if (a < 0 || b < 0) throw new Error(`patch-skia: ${file} has changed; could not find ${from}`);
  source = source.slice(0, a) + put + source.slice(b);
}

replace(
  'import java.nio.ByteBuffer;',
  `import java.nio.ByteBuffer;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.locks.ReentrantLock;

import android.os.Looper;
import android.util.Log;`,
);

// Two pictures are kept open (see keep), so there is room for more than the two it had.
replace('2,\n                        HardwareBuffer.USAGE_GPU_SAMPLED_IMAGE', '4,\n                        HardwareBuffer.USAGE_GPU_SAMPLED_IMAGE');
replace('ImageFormat.PRIVATE, 2);', 'ImageFormat.PRIVATE, 4);');

// More than one thread reads these.
replace('private boolean isPlaying = false;', 'private volatile boolean isPlaying = false;');
replace('private HardwareBuffer lastBuffer = null;', 'private volatile HardwareBuffer lastBuffer = null;');
replace('private double lastFrameTimeMs = 0;', 'private volatile double lastFrameTimeMs = 0;');
replace(
  'private boolean pendingSeek = false;',
  `private volatile boolean pendingSeek = false;
    private volatile long seekStartedNs = 0;
    private long decodedUs = -1;
    private boolean inputEnded = false;
    private boolean exact = false;
    private HardwareBuffer handedOut = null;
    private Image shownImage = null;
    private Image priorImage = null;
    private volatile long playFromNs = 0;
    private volatile double playFromMs = 0;
    // The decoder is worked by one thread at a time: whoever holds this.
    private final ReentrantLock decoding = new ReentrantLock();
    // Decodes for the preview, so that the thread which draws the screen never waits for it.
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    // What the worker has been asked for. These are read and written while holding asked.
    private final Object asked = new Object();
    private double wantedMs = -1;
    private boolean stepWanted = false;
    private boolean working = false;
    private boolean seeking = false;
    private boolean playAfter = false;
    private volatile boolean released = false;`,
);

replaceBlock(
  'public HardwareBuffer nextImage() {',
  '@DoNotStrip\n    public Point getSize',
  `public HardwareBuffer nextImage() {
        if (!onScreenThread()) {
            // Export and the timeline's little pictures, which want the answer now.
            decoding.lock();
            try {
                step();
                return handOut();
            } finally {
                decoding.unlock();
            }
        }
        // The screen's own thread never decodes and never waits. It asks for the work, and takes
        // whatever has been finished.
        // Taken first: once asked, the other thread holds the decoder.
        HardwareBuffer picture = handOut();
        if (wantsStep()) {
            ask(-1);
        }
        return picture;
    }

    @DoNotStrip
    public void seek(double timestamp) {
        ${MARK}
        if (!onScreenThread()) {
            synchronized (asked) {
                seekSound(timestamp);
            }
            decoding.lock();
            try {
                // Whoever asks next is told what is on show, changed or not.
                handedOut = null;
                decodeTo(timestamp);
            } finally {
                decoding.unlock();
            }
            return;
        }
        synchronized (asked) {
            if (released) {
                return;
            }
            // Sound waits for the picture rather than running ahead of it.
            if (isPlaying && mediaPlayer != null) {
                mediaPlayer.pause();
                isPlaying = false;
                playAfter = true;
            }
            seekSound(timestamp);
            // Reported at once, so that nothing follows the old position while this is decoded.
            lastFrameTimeMs = timestamp;
            ask(timestamp);
        }
    }

    private static boolean onScreenThread() {
        return Looper.myLooper() == Looper.getMainLooper();
    }

    private void seekSound(double timestamp) {
        if (mediaPlayer != null && isPrepared) {
            mediaPlayer.seekTo((int) timestamp, MediaPlayer.SEEK_CLOSEST);
        }
    }

    /** Sets the worker to a seek, or with a negative time to the next frame of playback. */
    private void ask(double timestamp) {
        synchronized (asked) {
            if (released) {
                return;
            }
            if (timestamp >= 0) {
                wantedMs = timestamp;
            } else {
                stepWanted = true;
            }
            if (!working) {
                working = true;
                worker.execute(this::work);
            }
        }
    }

    /** Runs on the worker until nothing is left to do. A seek replaced by a newer one is skipped. */
    private void work() {
        while (true) {
            double seekTo;
            synchronized (asked) {
                seekTo = wantedMs;
                wantedMs = -1;
                if (released || (seekTo < 0 && !stepWanted)) {
                    working = false;
                    break;
                }
                stepWanted = false;
                seeking = seekTo >= 0;
            }
            decoding.lock();
            try {
                if (seekTo >= 0) {
                    decodeTo(seekTo);
                } else {
                    step();
                }
            } catch (RuntimeException e) {
                Log.w("RNSkVideo", "Could not decode " + uri, e);
            } finally {
                decoding.unlock();
            }
            synchronized (asked) {
                seeking = false;
                if (playAfter && wantedMs < 0 && !released) {
                    playAfter = false;
                    start();
                }
            }
        }
        if (released) {
            decoding.lock();
            try {
                releaseDecoder();
            } finally {
                decoding.unlock();
            }
        }
    }

    /** Whether there is a frame to decode: the first one, or the next one once its time has come. */
    private boolean wantsStep() {
        if (pendingSeek && System.nanoTime() - seekStartedNs > 500_000_000L) {
            pendingSeek = false;
        }
        if (released || pendingSeek) {
            return false;
        }
        if (lastBuffer == null) {
            return true;
        }
        return isPlaying && lastFrameTimeMs
                < playFromMs + (System.nanoTime() - playFromNs) / 1e6 - 500.0 / (frameRate > 0 ? frameRate : 30);
    }

    private void step() {
        if (decoder == null || !wantsStep()) {
            return;
        }
        if (!decoderOutputAvailable() && !inputEnded) {
            decodeFrame();
        }
    }

    /**
     * The newest picture, or nothing if it has been handed over already. It does not wait for the
     * decoder: while a finger is dragging, that is almost always busy with the next picture, and
     * the one it finished last still has to be shown.
     */
    private HardwareBuffer handOut() {
        if (released) {
            return null;
        }
        if (decoding.tryLock()) {
            try {
                Image image = imageReader.acquireLatestImage();
                if (image != null) {
                    keep(image);
                    pendingSeek = false;
                }
            } finally {
                decoding.unlock();
            }
        }
        // The same picture again would only be copied and drawn again.
        HardwareBuffer newest = lastBuffer;
        if (newest == handedOut) {
            return null;
        }
        handedOut = newest;
        return newest;
    }

    /**
     * A picture's buffer goes back to the decoder when the picture is closed, and the decoder may
     * at once write a later frame into it. So the newest is kept open, and the one before it too,
     * which may still be being copied for the screen. Called while holding decoding.
     */
    private void keep(Image image) {
        if (priorImage != null) {
            priorImage.close();
        }
        priorImage = shownImage;
        shownImage = image;
        lastBuffer = image.getHardwareBuffer();
    }

    private void decodeTo(double timestamp) {
        if (released || decoder == null) {
            return;
        }
        long frameUs = frameRate > 0 ? (long) (1000000 / frameRate) : 33333;
        long targetUs = (long) (timestamp * 1000);
        if (durationMs > 0) {
            targetUs = Math.min(targetUs, (long) (durationMs * 1000) - frameUs);
        }
        targetUs = Math.max(0, targetUs);

        // The wanted frame is already the one on show.
        if (exact && !isPlaying && lastBuffer != null && Math.abs(targetUs - decodedUs) <= frameUs / 2) {
            return;
        }
        exact = false;

        // A short step forward can carry on decoding; anything else restarts at a key frame.
        boolean carryOn = !inputEnded && decodedUs >= 0 && targetUs > decodedUs && targetUs - decodedUs < 1000000;
        if (!carryOn) {
            extractor.seekTo(targetUs, MediaExtractor.SEEK_TO_PREVIOUS_SYNC);
            decoder.flush();
            inputEnded = false;
            decodedUs = -1;
        }
        Image stale = imageReader.acquireLatestImage();
        if (stale != null) {
            stale.close();
        }
        pendingSeek = decodeUntil(targetUs - frameUs / 2);
        seekStartedNs = System.nanoTime();
        // Wait for the picture to arrive, so that nextImage() right after a seek returns it.
        // Export depends on this.
        for (int tries = 0; pendingSeek && !released && tries < 1000; tries++) {
            Image image = imageReader.acquireLatestImage();
            if (image != null) {
                keep(image);
                pendingSeek = false;
                exact = true;
            } else {
                try {
                    Thread.sleep(2);
                } catch (InterruptedException e) {
                    break;
                }
            }
        }
        playFromNs = System.nanoTime();
        playFromMs = lastFrameTimeMs;
    }

    /** Decodes without showing anything until the first frame at or after the given time. */
    private boolean decodeUntil(long targetUs) {
        MediaCodec.BufferInfo info = new MediaCodec.BufferInfo();
        long deadline = System.nanoTime() + 4_000_000_000L;
        while (!released && System.nanoTime() < deadline) {
            // The decoder is given all it has room for, so that it is never left waiting.
            while (!inputEnded) {
                int in = decoder.dequeueInputBuffer(0);
                if (in < 0) {
                    break;
                }
                ByteBuffer buffer = decoder.getInputBuffer(in);
                int size = extractor.readSampleData(buffer, 0);
                if (size < 0) {
                    decoder.queueInputBuffer(in, 0, 0, 0L, MediaCodec.BUFFER_FLAG_END_OF_STREAM);
                    inputEnded = true;
                } else {
                    decoder.queueInputBuffer(in, 0, size, extractor.getSampleTime(), 0);
                    extractor.advance();
                }
            }
            int out = decoder.dequeueOutputBuffer(info, 2000);
            if (out >= 0) {
                boolean ended = (info.flags & MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0;
                boolean show = info.size > 0 && (info.presentationTimeUs >= targetUs || ended);
                if (info.size > 0) {
                    decodedUs = info.presentationTimeUs;
                }
                // Only a frame that is shown counts as where the video has got to.
                if ((show || ended) && decodedUs >= 0) {
                    lastFrameTimeMs = decodedUs / 1000.0;
                }
                decoder.releaseOutputBuffer(out, show);
                if (show) {
                    return true;
                }
                if (ended) {
                    return false;
                }
            }
        }
        return false;
    }

    `,
);

replaceBlock(
  'public void play() {',
  '@DoNotStrip\n    public void setVolume',
  `public void play() {
        synchronized (asked) {
            // A seek still being decoded finishes first, so that picture and sound start together.
            if (seeking || wantedMs >= 0) {
                playAfter = true;
                return;
            }
            start();
        }
    }

    private void start() {
        // Playing moves on from whatever a seek showed.
        exact = false;
        if (mediaPlayer == null || isPlaying) {
            return;
        }
        // The clock that frames are timed against starts when playing does.
        playFromNs = System.nanoTime();
        playFromMs = lastFrameTimeMs;
        if (isPrepared) {
            mediaPlayer.start();
            isPlaying = true;
        } else {
            // Queue the play request for when preparation completes
            playWhenReady = true;
        }
    }

    @DoNotStrip
    public void pause() {
        synchronized (asked) {
            playAfter = false;
            playWhenReady = false;
            if (mediaPlayer != null && isPlaying) {
                mediaPlayer.pause();
                isPlaying = false;
            }
        }
    }

    `,
);

// The same clock, for a video that was told to play before it was ready.
replace(
  'mp.start();\n                    isPlaying = true;',
  `playFromNs = System.nanoTime();
                    playFromMs = lastFrameTimeMs;
                    mp.start();
                    isPlaying = true;`,
);

// Keep the position honest during playback too.
replace(
  'decoder.releaseOutputBuffer(outputBufferId, true);\n            return true;',
  `if (info.size > 0) {
                decodedUs = info.presentationTimeUs;
                lastFrameTimeMs = decodedUs / 1000.0;
            }
            decoder.releaseOutputBuffer(outputBufferId, true);
            return true;`,
);
replace('lastFrameTimeMs = info.presentationTimeUs / 1000.0;\n            // If', 'lastFrameTimeMs = info.presentationTimeUs / 1000.0;\n            decodedUs = info.presentationTimeUs;\n            // If');
replace('isEOS = true;\n            } else {', 'isEOS = true;\n                inputEnded = true;\n            } else {');

// Letting go has to wait for the worker if it is in the middle of a picture.
replaceBlock(
  'public void release() {',
  '\n}',
  `public void release() {
        synchronized (asked) {
            released = true;
            playAfter = false;
            playWhenReady = false;
            if (mediaPlayer != null) {
                mediaPlayer.release();
                mediaPlayer = null;
            }
            worker.shutdown();
        }
        // If the decoder is at work, that thread lets go of it when it is done.
        if (decoding.tryLock()) {
            try {
                releaseDecoder();
            } finally {
                decoding.unlock();
            }
        }
    }

    private void releaseDecoder() {
        lastBuffer = null;
        if (priorImage != null) {
            priorImage.close();
            priorImage = null;
        }
        if (shownImage != null) {
            shownImage.close();
            shownImage = null;
        }
        if (decoder != null) {
            decoder.stop();
            decoder.release();
            decoder = null;
        }
        if (extractor != null) {
            extractor.release();
            extractor = null;
        }
    }`,
);

fs.writeFileSync(file, source);
console.log('patch-skia: video reading patched');
