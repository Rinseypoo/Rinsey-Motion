package expo.modules.rinseexport

import android.content.ContentValues
import android.content.Context
import android.media.MediaCodec
import android.media.MediaCodecInfo
import android.media.MediaFormat
import android.media.MediaMuxer
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import java.io.File

private const val WAIT_US = 10_000L
private const val GIVE_UP_NS = 20_000_000_000L

/** One export: an H.264 encoder fed with RGBA frames, plus the sound mixed beforehand. */
class ExportSession(
  private val context: Context,
  private val width: Int,
  private val height: Int,
  private val fps: Int,
  bitrate: Int,
  totalSec: Double,
  parts: List<AudioPart>,
) {
  private val temp = File(context.cacheDir, "export-${System.nanoTime()}.mp4")
  private var encoder: MediaCodec? = null
  private var muxer: MediaMuxer? = null
  private var sound: EncodedAudio? = null
  private var videoTrack = -1
  private var audioTrack = -1
  private var frames = 0L
  private val info = MediaCodec.BufferInfo()
  private val rows = ByteArray(width)

  init {
    try {
      // Done first: the file needs to know about both tracks before anything is written.
      sound = AudioMixer(context).mix(parts, totalSec)
      val format = MediaFormat.createVideoFormat(MediaFormat.MIMETYPE_VIDEO_AVC, width, height).apply {
        setInteger(MediaFormat.KEY_COLOR_FORMAT, MediaCodecInfo.CodecCapabilities.COLOR_FormatYUV420Flexible)
        setInteger(MediaFormat.KEY_BIT_RATE, bitrate)
        setInteger(MediaFormat.KEY_FRAME_RATE, fps)
        setInteger(MediaFormat.KEY_I_FRAME_INTERVAL, 1)
        setInteger(MediaFormat.KEY_COLOR_STANDARD, MediaFormat.COLOR_STANDARD_BT709)
        setInteger(MediaFormat.KEY_COLOR_RANGE, MediaFormat.COLOR_RANGE_LIMITED)
        setInteger(MediaFormat.KEY_COLOR_TRANSFER, MediaFormat.COLOR_TRANSFER_SDR_VIDEO)
      }
      val codec = MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_VIDEO_AVC)
      encoder = codec
      try {
        codec.configure(format, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE)
      } catch (e: Exception) {
        throw IllegalStateException("This phone cannot encode ${width}x$height at $fps fps. Try a smaller size.", e)
      }
      codec.start()
      muxer = MediaMuxer(temp.absolutePath, MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4)
    } catch (e: Exception) {
      release()
      throw e
    }
  }

  fun addFrame(rgba: ByteArray) {
    val codec = encoder ?: throw IllegalStateException("No export is running")
    require(rgba.size == width * height * 4) { "Frame has the wrong size" }
    val index = waitForInput(codec)
    val image = codec.getInputImage(index) ?: throw IllegalStateException("The video encoder gave no frame buffer")
    fill(image, rgba)
    codec.queueInputBuffer(index, 0, width * height * 3 / 2, frames * 1_000_000L / fps, 0)
    frames++
    drain(false)
  }

  private fun waitForInput(codec: MediaCodec): Int {
    val deadline = System.nanoTime() + GIVE_UP_NS
    while (System.nanoTime() < deadline) {
      val index = codec.dequeueInputBuffer(WAIT_US)
      if (index >= 0) return index
      drain(false)
    }
    throw IllegalStateException("The video encoder stopped responding")
  }

  /** BT.709 limited range. Chroma is the average of each block of four pixels. */
  private fun fill(image: android.media.Image, rgba: ByteArray) {
    val (yPlane, uPlane, vPlane) = image.planes
    val yBuffer = yPlane.buffer
    for (y in 0 until height) {
      var i = y * width * 4
      for (x in 0 until width) {
        val r = rgba[i].toInt() and 255
        val g = rgba[i + 1].toInt() and 255
        val b = rgba[i + 2].toInt() and 255
        rows[x] = (((47 * r + 157 * g + 16 * b + 128) shr 8) + 16).toByte()
        i += 4
      }
      yBuffer.position(y * yPlane.rowStride)
      yBuffer.put(rows, 0, width)
    }
    val uBuffer = uPlane.buffer
    val vBuffer = vPlane.buffer
    val line = width * 4
    for (y in 0 until height / 2) {
      var i = y * 2 * line
      for (x in 0 until width / 2) {
        val r = ((rgba[i].toInt() and 255) + (rgba[i + 4].toInt() and 255) + (rgba[i + line].toInt() and 255) + (rgba[i + line + 4].toInt() and 255)) shr 2
        val g = ((rgba[i + 1].toInt() and 255) + (rgba[i + 5].toInt() and 255) + (rgba[i + line + 1].toInt() and 255) + (rgba[i + line + 5].toInt() and 255)) shr 2
        val b = ((rgba[i + 2].toInt() and 255) + (rgba[i + 6].toInt() and 255) + (rgba[i + line + 2].toInt() and 255) + (rgba[i + line + 6].toInt() and 255)) shr 2
        uBuffer.put(y * uPlane.rowStride + x * uPlane.pixelStride, (((-26 * r - 87 * g + 112 * b + 128) shr 8) + 128).toByte())
        vBuffer.put(y * vPlane.rowStride + x * vPlane.pixelStride, (((112 * r - 102 * g - 10 * b + 128) shr 8) + 128).toByte())
        i += 8
      }
    }
  }

  /** Moves encoded video into the file. With `toEnd`, waits for the encoder's last frame. */
  private fun drain(toEnd: Boolean) {
    val codec = encoder ?: return
    val out = muxer ?: return
    val deadline = System.nanoTime() + GIVE_UP_NS
    while (true) {
      val index = codec.dequeueOutputBuffer(info, if (toEnd) WAIT_US else 0L)
      if (index == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
        videoTrack = out.addTrack(codec.outputFormat)
        sound?.let { audioTrack = out.addTrack(it.format) }
        out.start()
      } else if (index >= 0) {
        val isConfig = info.flags and MediaCodec.BUFFER_FLAG_CODEC_CONFIG != 0
        if (!isConfig && info.size > 0 && videoTrack >= 0) {
          out.writeSampleData(videoTrack, codec.getOutputBuffer(index)!!, info)
        }
        val ended = info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0
        codec.releaseOutputBuffer(index, false)
        if (ended) return
      } else if (!toEnd) {
        return
      } else if (System.nanoTime() > deadline) {
        throw IllegalStateException("The video encoder did not finish")
      }
    }
  }

  /** Completes the file and puts it where the gallery can see it. Returns where that is. */
  fun finish(name: String): String {
    val codec = encoder ?: throw IllegalStateException("No export is running")
    check(frames > 0) { "There is nothing to export" }
    val index = waitForInput(codec)
    codec.queueInputBuffer(index, 0, 0, frames * 1_000_000L / fps, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
    drain(true)
    val out = muxer ?: throw IllegalStateException("No export is running")
    sound?.writeTo(out, audioTrack)
    out.stop()
    out.release()
    muxer = null
    return publish(name)
  }

  private fun publish(name: String): String {
    val file = "$name.mp4"
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
      // Before Android 10 the shared gallery needs a storage permission the app does not ask for.
      val folder = context.getExternalFilesDir(Environment.DIRECTORY_MOVIES) ?: context.filesDir
      val target = File(folder, file)
      temp.copyTo(target, overwrite = true)
      return target.absolutePath
    }
    val resolver = context.contentResolver
    val values = ContentValues().apply {
      put(MediaStore.Video.Media.DISPLAY_NAME, file)
      put(MediaStore.Video.Media.MIME_TYPE, "video/mp4")
      put(MediaStore.Video.Media.RELATIVE_PATH, "${Environment.DIRECTORY_MOVIES}/Rinse Motion")
      put(MediaStore.Video.Media.IS_PENDING, 1)
    }
    val uri = resolver.insert(MediaStore.Video.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY), values)
      ?: throw IllegalStateException("The gallery would not accept the video")
    try {
      resolver.openOutputStream(uri).use { stream ->
        checkNotNull(stream) { "The gallery would not accept the video" }
        temp.inputStream().use { it.copyTo(stream) }
      }
      resolver.update(uri, ContentValues().apply { put(MediaStore.Video.Media.IS_PENDING, 0) }, null, null)
    } catch (e: Exception) {
      resolver.delete(uri, null, null)
      throw e
    }
    return "Movies/Rinse Motion/$file"
  }

  /** Safe to call at any point, including after a failure. */
  fun release() {
    try {
      encoder?.stop()
    } catch (_: Exception) {
    }
    encoder?.release()
    encoder = null
    try {
      muxer?.release()
    } catch (_: Exception) {
    }
    muxer = null
    temp.delete()
  }
}
