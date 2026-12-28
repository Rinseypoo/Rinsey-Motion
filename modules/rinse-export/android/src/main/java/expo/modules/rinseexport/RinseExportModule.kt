package expo.modules.rinseexport

import android.view.WindowManager
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record

class AudioPart : Record {
  @Field var uri: String = ""
  @Field var atSec: Double = 0.0
  @Field var fromSec: Double = 0.0
  @Field var durationSec: Double = 0.0
}

/** JavaScript draws each frame with the preview's own shaders; this turns them into an MP4. */
class RinseExportModule : Module() {
  private var session: ExportSession? = null

  private val context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  private fun keepAwake(on: Boolean) {
    val activity = appContext.currentActivity ?: return
    activity.runOnUiThread {
      if (on) activity.window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
      else activity.window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
    }
  }

  private fun close() {
    session?.release()
    session = null
    keepAwake(false)
  }

  override fun definition() = ModuleDefinition {
    Name("RinseExport")

    AsyncFunction("start") { width: Int, height: Int, fps: Int, bitrate: Int, totalSec: Double, parts: List<AudioPart> ->
      close()
      keepAwake(true)
      try {
        session = ExportSession(context, width, height, fps, bitrate, totalSec, parts)
      } catch (e: Exception) {
        close()
        throw e
      }
      Unit
    }

    AsyncFunction("addFrame") { rgba: ByteArray ->
      val current = session ?: throw IllegalStateException("No export is running")
      current.addFrame(rgba)
    }

    AsyncFunction("finish") { name: String ->
      val current = session ?: throw IllegalStateException("No export is running")
      try {
        current.finish(name)
      } finally {
        close()
      }
    }

    AsyncFunction("hasAudio") { uri: String ->
      AudioMixer(context).hasAudio(uri)
    }

    AsyncFunction("cancel") { ->
      close()
    }

    OnDestroy { close() }
  }
}
