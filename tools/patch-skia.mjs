/**
 * Two changes to Skia's Android video reader, made after installing (package.json does).
 * - `seek` jumps to the nearest key frame and then stops there, so scrubbing a paused video
 *   shows the wrong picture. It is rewritten to decode on to the requested time.
 * - `nextImage` is asked on every screen redraw and hands back the same picture each time, which
 *   is then copied and drawn again, without end, even while paused. It now answers only when the
 *   picture has changed, and while playing decodes a frame only once its time has come.
 * Fails loudly if the library source has changed.
 */
import * as fs from 'node:fs';

const LIBRARY = 'node_modules/@shopify/react-native-skia/android';
const file = process.argv[2] ?? `${LIBRARY}/src/main/java/com/reactnative/skia/RNSkVideo.java`;
// The part in C++, which logs a line whenever there is no new picture.
const native = process.argv[3] ?? `${LIBRARY}/cpp/rnskia-android/RNSkAndroidVideo.cpp`;
const MARK = '// rinse: accurate seek';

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
  'private boolean pendingSeek = false;',
  `private boolean pendingSeek = false;
    private long seekStartedNs = 0;
    private long decodedUs = -1;
    private boolean inputEnded = false;
    private boolean exact = false;
    private HardwareBuffer handedOut = null;
    private long playFromNs = 0;
    private double playFromMs = 0;`,
);

// Do not drain past the wanted frame while its image is still on the way.
replace(
  'if (!decoderOutputAvailable()) {',
  `if (pendingSeek && System.nanoTime() - seekStartedNs > 500_000_000L) {
            pendingSeek = false;
        }
        // While playing, the next frame is decoded when its time has come. This is asked once per
        // screen redraw, which is far more often than a video has frames.
        boolean due = !isPlaying || lastBuffer == null
                || lastFrameTimeMs < playFromMs + (System.nanoTime() - playFromNs) / 1e6 - 500.0 / (frameRate > 0 ? frameRate : 30);
        if (due && !pendingSeek && !decoderOutputAvailable()) {`,
);

replaceBlock(
  'public void seek(double timestamp) {',
  '@DoNotStrip\n    public Point getSize',
  `public void seek(double timestamp) {
        ${MARK}
        // Whoever asks next is told what is on show, changed or not.
        handedOut = null;
        if (mediaPlayer != null && isPrepared) {
            mediaPlayer.seekTo((int) timestamp, MediaPlayer.SEEK_CLOSEST); // audio
        }
        if (decoder == null) {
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
        for (int tries = 0; pendingSeek && tries < 1000; tries++) {
            Image image = imageReader.acquireLatestImage();
            if (image != null) {
                lastBuffer = image.getHardwareBuffer();
                image.close();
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
        while (System.nanoTime() < deadline) {
            if (!inputEnded) {
                int in = decoder.dequeueInputBuffer(0);
                if (in >= 0) {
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
            }
            int out = decoder.dequeueOutputBuffer(info, 5000);
            if (out >= 0) {
                boolean ended = (info.flags & MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0;
                boolean show = info.size > 0 && (info.presentationTimeUs >= targetUs || ended);
                if (info.size > 0) {
                    decodedUs = info.presentationTimeUs;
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

// Playing moves on from whatever a seek showed.
replace('public void play() {', 'public void play() {\n        exact = false;');

// The clock that frames are timed against starts when playing does.
replace(
  'if (mediaPlayer == null || isPlaying) {\n            return;\n        }',
  `if (mediaPlayer == null || isPlaying) {
            return;
        }
        playFromNs = System.nanoTime();
        playFromMs = lastFrameTimeMs;`,
);
replace(
  'mp.start();\n                    isPlaying = true;',
  `playFromNs = System.nanoTime();
                    playFromMs = lastFrameTimeMs;
                    mp.start();
                    isPlaying = true;`,
);

// The same picture again is not handed over.
replace(
  'public HardwareBuffer nextImage() {',
  `public HardwareBuffer nextImage() {
        HardwareBuffer next = latestImage();
        // Handing the same picture over would have it copied and drawn again.
        if (next == handedOut) {
            return null;
        }
        handedOut = next;
        return next;
    }

    private HardwareBuffer latestImage() {`,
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

fs.writeFileSync(file, source);
console.log('patch-skia: video reading patched');
