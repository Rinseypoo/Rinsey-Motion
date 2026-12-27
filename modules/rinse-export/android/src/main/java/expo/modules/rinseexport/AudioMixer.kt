package expo.modules.rinseexport

import android.content.Context
import android.media.AudioFormat
import android.media.MediaCodec
import android.media.MediaCodecInfo
import android.media.MediaExtractor
import android.media.MediaFormat
import android.media.MediaMuxer
import android.net.Uri
import java.nio.ByteBuffer
import java.nio.ByteOrder

private const val RATE = 44100
private const val WAIT_US = 10_000L

/** AAC ready to be written into the video file. */
class EncodedAudio(val format: MediaFormat, private val samples: List<Pair<ByteArray, Long>>) {
  fun writeTo(muxer: MediaMuxer, track: Int) {
    val info = MediaCodec.BufferInfo()
    for ((bytes, timeUs) in samples) {
      info.set(0, bytes.size, timeUs, MediaCodec.BUFFER_FLAG_KEY_FRAME)
      muxer.writeSampleData(track, ByteBuffer.wrap(bytes), info)
    }
  }
}

/** Takes 16-bit stereo at 44.1 kHz and produces AAC. */
private class AacWriter {
  private val codec = MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_AUDIO_AAC)
  private val info = MediaCodec.BufferInfo()
  private val samples = ArrayList<Pair<ByteArray, Long>>()
  private var format: MediaFormat? = null
  private val pending = ShortArray(2048)
  private var filled = 0
  var written = 0L
    private set

  init {
    val wanted = MediaFormat.createAudioFormat(MediaFormat.MIMETYPE_AUDIO_AAC, RATE, 2).apply {
      setInteger(MediaFormat.KEY_AAC_PROFILE, MediaCodecInfo.CodecProfileLevel.AACObjectLC)
      setInteger(MediaFormat.KEY_BIT_RATE, 160_000)
      setInteger(MediaFormat.KEY_MAX_INPUT_SIZE, 16384)
    }
    codec.configure(wanted, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE)
    codec.start()
  }

  /** One stereo sample. */
  fun put(left: Short, right: Short) {
    pending[filled++] = left
    pending[filled++] = right
    if (filled == pending.size) flush(false)
  }

  private fun flush(last: Boolean) {
    var index = codec.dequeueInputBuffer(WAIT_US)
    var tries = 0
    while (index < 0) {
      drain(false)
      index = codec.dequeueInputBuffer(WAIT_US)
      check(++tries < 1000) { "The audio encoder stopped responding" }
    }
    val buffer = codec.getInputBuffer(index)!!
    buffer.clear()
    buffer.order(ByteOrder.nativeOrder()).asShortBuffer().put(pending, 0, filled)
    val timeUs = written * 1_000_000L / RATE
    codec.queueInputBuffer(index, 0, filled * 2, timeUs, if (last) MediaCodec.BUFFER_FLAG_END_OF_STREAM else 0)
    written += filled / 2
    filled = 0
    drain(last)
  }

  private fun drain(toEnd: Boolean) {
    var idle = 0
    while (true) {
      val index = codec.dequeueOutputBuffer(info, if (toEnd) WAIT_US else 0L)
      if (index == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
        format = codec.outputFormat
      } else if (index >= 0) {
        if (info.size > 0 && info.flags and MediaCodec.BUFFER_FLAG_CODEC_CONFIG == 0) {
          val bytes = ByteArray(info.size)
          val buffer = codec.getOutputBuffer(index)!!
          buffer.position(info.offset)
          buffer.get(bytes)
          samples.add(bytes to info.presentationTimeUs)
        }
        val ended = info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0
        codec.releaseOutputBuffer(index, false)
        if (ended) return
      } else if (!toEnd) {
        return
      } else {
        check(++idle < 1000) { "The audio encoder did not finish" }
      }
    }
  }

  fun finish(): EncodedAudio {
    flush(true)
    return EncodedAudio(checkNotNull(format) { "No audio was encoded" }, samples)
  }

  fun release() {
    try {
      codec.stop()
    } catch (_: Exception) {
    }
    codec.release()
  }
}

/** Lays each clip's sound on one track, with silence wherever there is none. */
class AudioMixer(private val context: Context) {
  fun mix(parts: List<AudioPart>, totalSec: Double): EncodedAudio? {
    val audible = parts.filter { hasAudio(it.uri) }.sortedBy { it.atSec }
    if (audible.isEmpty()) return null
    val writer = AacWriter()
    try {
      for (part in audible) {
        silenceUntil(writer, Math.round(part.atSec * RATE))
        decode(part, writer, Math.round((part.atSec + part.durationSec) * RATE))
      }
      silenceUntil(writer, Math.round(totalSec * RATE))
      return writer.finish()
    } finally {
      writer.release()
    }
  }

  /** Samples handed to the writer, including any it has not yet encoded. */
  private var position = 0L

  private fun push(writer: AacWriter, left: Short, right: Short) {
    writer.put(left, right)
    position++
  }

  private fun silenceUntil(writer: AacWriter, end: Long) {
    while (position < end) push(writer, 0, 0)
  }

  private fun open(uri: String): MediaExtractor = MediaExtractor().apply { setDataSource(context, Uri.parse(uri), null) }

  private fun audioTrack(extractor: MediaExtractor): Int =
    (0 until extractor.trackCount).firstOrNull {
      extractor.getTrackFormat(it).getString(MediaFormat.KEY_MIME)?.startsWith("audio/") == true
    } ?: -1

  private fun hasAudio(uri: String): Boolean {
    val extractor = open(uri)
    try {
      return audioTrack(extractor) >= 0
    } finally {
      extractor.release()
    }
  }

  /** Decodes one stretch of a file, resampled to stereo 44.1 kHz, up to sample `end`. */
  private fun decode(part: AudioPart, writer: AacWriter, end: Long) {
    val extractor = open(part.uri)
    var codec: MediaCodec? = null
    try {
      val track = audioTrack(extractor)
      val input = extractor.getTrackFormat(track)
      extractor.selectTrack(track)
      val fromUs = (part.fromSec * 1_000_000).toLong()
      extractor.seekTo(fromUs, MediaExtractor.SEEK_TO_PREVIOUS_SYNC)
      val decoder = MediaCodec.createDecoderByType(input.getString(MediaFormat.KEY_MIME)!!)
      codec = decoder
      decoder.configure(input, null, null, 0)
      decoder.start()

      var channels = input.getInteger(MediaFormat.KEY_CHANNEL_COUNT)
      var rate = input.getInteger(MediaFormat.KEY_SAMPLE_RATE)
      var isFloat = false
      val info = MediaCodec.BufferInfo()
      var inputDone = false
      // Position of the next output sample, in source samples from the wanted start.
      var want = 0.0
      // Source samples seen so far, counted from the wanted start.
      var seen = 0.0
      var started = false
      var lastLeft: Short = 0
      var lastRight: Short = 0
      var idle = 0

      while (position < end) {
        if (!inputDone) {
          val index = decoder.dequeueInputBuffer(WAIT_US)
          if (index >= 0) {
            val size = extractor.readSampleData(decoder.getInputBuffer(index)!!, 0)
            if (size < 0) {
              decoder.queueInputBuffer(index, 0, 0, 0, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
              inputDone = true
            } else {
              decoder.queueInputBuffer(index, 0, size, extractor.sampleTime, 0)
              extractor.advance()
            }
          }
        }
        val out = decoder.dequeueOutputBuffer(info, WAIT_US)
        if (out == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
          val format = decoder.outputFormat
          channels = format.getInteger(MediaFormat.KEY_CHANNEL_COUNT)
          rate = format.getInteger(MediaFormat.KEY_SAMPLE_RATE)
          isFloat = format.containsKey(MediaFormat.KEY_PCM_ENCODING) &&
            format.getInteger(MediaFormat.KEY_PCM_ENCODING) == AudioFormat.ENCODING_PCM_FLOAT
          continue
        }
        if (out < 0) {
          if (inputDone && ++idle > 200) break
          continue
        }
        idle = 0
        val buffer = decoder.getOutputBuffer(out)!!.order(ByteOrder.nativeOrder())
        buffer.position(info.offset)
        buffer.limit(info.offset + info.size)
        val width = if (isFloat) 4 else 2
        val count = info.size / (width * channels)
        if (!started && count > 0) {
          seen = (info.presentationTimeUs - fromUs) * rate / 1_000_000.0
          started = true
        }
        val floats = if (isFloat) buffer.asFloatBuffer() else null
        val shorts = if (isFloat) null else buffer.asShortBuffer()
        fun sample(frame: Int, channel: Int): Short {
          val i = frame * channels + minOf(channel, channels - 1)
          return floats?.let { (it.get(i).coerceIn(-1f, 1f) * 32767f).toInt().toShort() } ?: shorts!!.get(i)
        }
        val step = rate.toDouble() / RATE
        // Each output sample sits between two source samples; blend them.
        while (position < end && want < seen + count - 1) {
          val at = want - seen
          if (at < -1) {
            push(writer, 0, 0)
          } else {
            val i = Math.floor(at).toInt()
            val t = at - i
            fun blend(channel: Int, before: Short): Short {
              val a = if (i < 0) before else sample(i, channel)
              val b = sample(i + 1, channel)
              return (a + (b - a) * t).toInt().toShort()
            }
            push(writer, blend(0, lastLeft), blend(1, lastRight))
          }
          want += step
        }
        if (count > 0) {
          lastLeft = sample(count - 1, 0)
          lastRight = sample(count - 1, 1)
        }
        seen += count
        val ended = info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0
        decoder.releaseOutputBuffer(out, false)
        if (ended) break
      }
    } finally {
      try {
        codec?.stop()
      } catch (_: Exception) {
      }
      codec?.release()
      extractor.release()
    }
    // A source can run a little short of its stated length.
    silenceUntil(writer, end)
  }
}
