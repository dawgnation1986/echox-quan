package expo.modules.echoxnative

import android.Manifest
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.location.Location
import android.location.LocationListener
import android.graphics.PixelFormat
import android.graphics.drawable.GradientDrawable
import android.location.LocationManager
import android.os.PowerManager
import android.os.SystemClock
import android.view.Gravity
import android.view.View
import android.widget.LinearLayout
import android.widget.TextView
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Debug
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.util.Base64
import android.view.WindowManager
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import com.jcraft.jsch.ChannelShell
import com.jcraft.jsch.JSch
import com.jcraft.jsch.Session
import com.jcraft.jsch.UIKeyboardInteractive
import com.jcraft.jsch.UserInfo
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.io.OutputStream
import java.util.Collections
import java.util.Properties
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

/**
 * Echox 原生小工具模块：
 * 1) getLocation：直接用 Android LocationManager（GPS / 网络 / 被动），不依赖 Google Play 服务，
 *    解决国内无 GMS 机型上 expo-location 拿不到实时定位的问题；
 * 2) sshConnect / sshOpenShell / sshWrite / sshDisconnect：基于 JSch 的 SSH 客户端，
 *    输出按 Base64 分块通过 onSshData 事件发给 JS（避免 UTF-8 断字）。
 */
class EchoxNativeModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  @Volatile
  private var sshSession: Session? = null

  @Volatile
  private var sshChannel: ChannelShell? = null

  @Volatile
  private var sshInput: OutputStream? = null

  @Volatile
  private var localProcess: Process? = null

  @Volatile
  private var localInput: OutputStream? = null

  private val mainHandler = Handler(Looper.getMainLooper())

  @Volatile
  private var proximityLock: PowerManager.WakeLock? = null

  @Volatile
  private var callOverlayView: View? = null

  @Volatile
  private var callOverlayHandler: Runnable? = null

  @Volatile
  private var callOverlayStart = 0L

  private val termuxPending = Collections.synchronizedMap(HashMap<String, Promise>())
  @Volatile
  private var termuxReceiverRegistered = false

  private val termuxResultReceiver = object : BroadcastReceiver() {
    override fun onReceive(ctx: Context?, intent: Intent?) {
      val reqId = intent?.getStringExtra("echox_req_id") ?: return
      val promise = termuxPending.remove(reqId) ?: return
      val result = intent.getBundleExtra("result")
      val stdout = result?.getString("stdout") ?: ""
      val stderr = result?.getString("stderr") ?: ""
      val exitCode = result?.getInt("exitCode", -1) ?: -1
      val errmsg = result?.getString("errmsg") ?: ""
      val errCode = result?.getInt("errCode", 0) ?: 0
      if (errCode != 0) {
        promise.reject("E_TERMUX_$errCode", errmsg.ifEmpty { "Termux 返回错误码 $errCode" }, null)
      } else {
        promise.resolve(mapOf("stdout" to stdout, "stderr" to stderr, "exitCode" to exitCode))
      }
    }
  }

  private fun ensureTermuxReceiver(ctx: Context) {
    if (termuxReceiverRegistered) return
    synchronized(this) {
      if (termuxReceiverRegistered) return
      try {
        ContextCompat.registerReceiver(
          ctx.applicationContext,
          termuxResultReceiver,
          IntentFilter("echox.termux.RESULT"),
          ContextCompat.RECEIVER_NOT_EXPORTED
        )
        termuxReceiverRegistered = true
      } catch (_: Exception) {
      }
    }
  }

  override fun definition() = ModuleDefinition {
    Name("EchoxNative")
    Events("onSshData", "onSshClose", "onLocalData", "onLocalClose")

    AsyncFunction("getLocation") { timeoutMs: Int, promise: Promise ->
      val ctx = context
      val fine = ContextCompat.checkSelfPermission(ctx, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
      val coarse = ContextCompat.checkSelfPermission(ctx, Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED
      if (!fine && !coarse) {
        promise.reject("E_LOCATION_PERMISSION", "未获得定位权限", null)
        return@AsyncFunction
      }
      val lm = ctx.getSystemService(Context.LOCATION_SERVICE) as? LocationManager
      if (lm == null) {
        promise.reject("E_LOCATION_SERVICE", "系统定位服务不可用", null)
        return@AsyncFunction
      }
      val timeout = if (timeoutMs in 1000..30000) timeoutMs else 12000
      val providers = listOf(
        LocationManager.GPS_PROVIDER,
        LocationManager.NETWORK_PROVIDER,
        LocationManager.PASSIVE_PROVIDER
      ).filter { p ->
        try { lm.isProviderEnabled(p) } catch (_: Exception) { false }
      }
      if (providers.isEmpty()) {
        promise.reject("E_LOCATION_SERVICE", "手机定位服务未开启", null)
        return@AsyncFunction
      }
      var last: Location? = null
      for (p in providers) {
        try {
          val l = lm.getLastKnownLocation(p)
          if (l != null && (last == null || l.time > last!!.time)) last = l
        } catch (_: SecurityException) {
        } catch (_: Exception) {
        }
      }

      val latch = CountDownLatch(1)
      val lock = Any()
      var fresh: Location? = null
      val listener = object : LocationListener {
        override fun onLocationChanged(location: Location) {
          synchronized(lock) {
            if (fresh == null || location.time > fresh!!.time) fresh = location
          }
          latch.countDown()
        }
      }

      mainHandler.post {
        for (p in providers) {
          try {
            lm.requestLocationUpdates(p, 0L, 0f, listener, Looper.getMainLooper())
          } catch (_: SecurityException) {
          } catch (_: Exception) {
          }
        }
      }

      Thread {
        try {
          latch.await(timeout.toLong(), TimeUnit.MILLISECONDS)
        } catch (_: InterruptedException) {
        }
        mainHandler.post {
          try { lm.removeUpdates(listener) } catch (_: Exception) {
          }
          val result = synchronized(lock) { fresh } ?: last
          if (result == null) {
            promise.reject("E_LOCATION_FAILED", "没能获取到定位，请确认已开启 GPS 或移动网络定位", null)
          } else {
            promise.resolve(
              mapOf(
                "latitude" to result.latitude,
                "longitude" to result.longitude,
                "accuracy" to result.accuracy.toDouble(),
                "provider" to (result.provider ?: providers[0]),
                "time" to result.time
              )
            )
          }
        }
      }.start()
    }

    AsyncFunction("sshConnect") { host: String, port: Int, username: String, password: String, privateKey: String, passphrase: String, timeoutMs: Int, promise: Promise ->
      val h = host.trim()
      if (h.isEmpty()) {
        promise.reject("E_SSH_PARAM", "主机地址不能为空", null)
        return@AsyncFunction
      }
      if (username.trim().isEmpty()) {
        promise.reject("E_SSH_PARAM", "用户名不能为空", null)
        return@AsyncFunction
      }
      val p = if (port in 1..65535) port else 22
      val ctx = context
      Thread {
        var keyFile: File? = null
        try {
          disconnectInternal()
          val jsch = JSch()
          if (privateKey.trim().isNotEmpty()) {
            keyFile = File(ctx.cacheDir, "echox_ssh_key_${System.currentTimeMillis()}")
            keyFile.writeText(privateKey.trim() + "\n")
            if (passphrase.isNotEmpty()) jsch.addIdentity(keyFile.absolutePath, passphrase)
            else jsch.addIdentity(keyFile.absolutePath)
          }
          val session = jsch.getSession(username.trim(), h, p)
          if (password.isNotEmpty()) session.setPassword(password)
          val config = Properties()
          config["StrictHostKeyChecking"] = "no"
          config["PreferredAuthentications"] = "publickey,password,keyboard-interactive"
          session.setConfig(config)
          session.setUserInfo(object : UserInfo, UIKeyboardInteractive {
            override fun getPassphrase(): String? = null
            override fun getPassword(): String? = password
            override fun promptPassword(message: String?): Boolean = password.isNotEmpty()
            override fun promptPassphrase(message: String?): Boolean = false
            override fun promptYesNo(message: String?): Boolean = true
            override fun showMessage(message: String?) {}
            override fun promptKeyboardInteractive(
              destination: String?,
              name: String?,
              instruction: String?,
              prompt: Array<out String>?,
              echo: BooleanArray?
            ): Array<String>? = Array(prompt?.size ?: 0) { password }
          })
          val connectTimeout = if (timeoutMs in 3000..30000) timeoutMs else 12000
          session.setTimeout(connectTimeout)
          session.connect(connectTimeout)
          sshSession = session
          promise.resolve(mapOf("ok" to true, "server" to (session.serverVersion ?: "")))
        } catch (e: Exception) {
          promise.reject("E_SSH_CONNECT", e.message ?: "SSH 连接失败", e)
        } finally {
          try { keyFile?.delete() } catch (_: Exception) {
          }
        }
      }.start()
    }

    AsyncFunction("sshOpenShell") { cols: Int, rows: Int, promise: Promise ->
      val session = sshSession
      if (session == null || !session.isConnected) {
        promise.reject("E_SSH_STATE", "SSH 尚未连接", null)
        return@AsyncFunction
      }
      Thread {
        try {
          val channel = session.openChannel("shell") as ChannelShell
          channel.setPty(true)
          channel.setPtyType(
            "xterm-256color",
            if (cols in 20..400) cols else 80,
            if (rows in 5..200) rows else 30,
            0,
            0
          )
          channel.setEnv("LANG", "zh_CN.UTF-8")
          channel.connect(15000)
          sshChannel = channel
          sshInput = channel.outputStream
          promise.resolve(mapOf("ok" to true))
          val input = channel.inputStream
          val buf = ByteArray(8192)
          try {
            while (channel.isConnected) {
              val n = input.read(buf)
              if (n < 0) break
              if (n > 0) {
                val b64 = Base64.encodeToString(buf, 0, n, Base64.NO_WRAP)
                mainHandler.post { sendEvent("onSshData", mapOf("data" to b64)) }
              }
            }
          } catch (_: Exception) {
          }
          mainHandler.post { sendEvent("onSshClose", mapOf("reason" to "连接已断开")) }
        } catch (e: Exception) {
          promise.reject("E_SSH_SHELL", e.message ?: "打开终端失败", e)
        }
      }.start()
    }

    AsyncFunction("sshWrite") { data: String, promise: Promise ->
      Thread {
        try {
          val out = sshInput
          if (out == null) {
            promise.reject("E_SSH_STATE", "终端尚未打开", null)
          } else {
            out.write(data.toByteArray(Charsets.UTF_8))
            out.flush()
            promise.resolve(true)
          }
        } catch (e: Exception) {
          promise.reject("E_SSH_WRITE", e.message ?: "发送失败", e)
        }
      }.start()
    }

    AsyncFunction("sshDisconnect") { promise: Promise ->
      Thread {
        disconnectInternal()
        promise.resolve(true)
      }.start()
    }

    AsyncFunction("localShellOpen") { cwd: String, promise: Promise ->
      Thread {
        try {
          closeLocalShell()
          val pb = ProcessBuilder("/system/bin/sh")
          pb.redirectErrorStream(true)
          val env = pb.environment()
          env["HOME"] = context.filesDir.absolutePath
          env["TMPDIR"] = context.cacheDir.absolutePath
          env["TERM"] = "xterm-256color"
          env["LANG"] = "zh_CN.UTF-8"
          env["PATH"] = "/product/bin:/apex/com.android.runtime/bin:/apex/com.android.art/bin:/system_ext/bin:/system/bin:/system/xbin:/odm/bin:/vendor/bin:/vendor/xbin"
          val process = pb.start()
          localProcess = process
          val shellInput = process.outputStream
          localInput = shellInput
          val path = cwd.trim()
          if (path.isNotEmpty()) {
            try {
              val quoted = path.replace("'", "'\\''")
              shellInput.write("cd '$quoted' 2>/dev/null\n".toByteArray(Charsets.UTF_8))
              shellInput.flush()
            } catch (_: Exception) {
            }
          }
          promise.resolve(mapOf("ok" to true))
          val input = process.inputStream
          val buf = ByteArray(8192)
          try {
            while (true) {
              val n = input.read(buf)
              if (n < 0) break
              if (n > 0) {
                val b64 = Base64.encodeToString(buf, 0, n, Base64.NO_WRAP)
                mainHandler.post { sendEvent("onLocalData", mapOf("data" to b64)) }
              }
            }
          } catch (_: Exception) {
          }
          mainHandler.post { sendEvent("onLocalClose", mapOf("reason" to "终端已退出")) }
        } catch (e: Exception) {
          promise.reject("E_LOCAL_SHELL", e.message ?: "启动本地终端失败", e)
        }
      }.start()
    }

    AsyncFunction("localShellWrite") { data: String, promise: Promise ->
      Thread {
        try {
          val out = localInput
          if (out == null) {
            promise.reject("E_LOCAL_STATE", "本地终端未启动", null)
          } else {
            out.write(data.toByteArray(Charsets.UTF_8))
            out.flush()
            promise.resolve(true)
          }
        } catch (e: Exception) {
          promise.reject("E_LOCAL_WRITE", e.message ?: "发送失败", e)
        }
      }.start()
    }

    AsyncFunction("localShellClose") { promise: Promise ->
      Thread {
        closeLocalShell()
        promise.resolve(true)
      }.start()
    }

    Function("isTermuxInstalled") {
      try {
        context.packageManager.getPackageInfo("com.termux", 0)
        true
      } catch (_: Exception) {
        false
      }
    }

    AsyncFunction("openTermux") { promise: Promise ->
      try {
        val ctx = context
        val launch = ctx.packageManager.getLaunchIntentForPackage("com.termux")
        if (launch == null) {
          promise.reject("E_TERMUX_NOT_FOUND", "未安装 Termux（com.termux）", null)
          return@AsyncFunction
        }
        launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        ctx.startActivity(launch)
        promise.resolve(true)
      } catch (e: Exception) {
        promise.reject("E_TERMUX_OPEN", e.message ?: "无法打开 Termux", e)
      }
    }

    AsyncFunction("runTermuxCommand") { command: String, timeoutMs: Int, promise: Promise ->
      Thread {
        runTermuxOnThread(command, timeoutMs, promise)
      }.start()
    }

    AsyncFunction("runBuiltinCommand") { command: String, cwd: String, timeoutMs: Int, promise: Promise ->
      Thread {
        try {
          val pb = ProcessBuilder("/system/bin/sh", "-c", command)
          val env = pb.environment()
          env["HOME"] = context.filesDir.absolutePath
          env["TMPDIR"] = context.cacheDir.absolutePath
          env["TERM"] = "xterm-256color"
          env["LANG"] = "zh_CN.UTF-8"
          env["PATH"] = "/product/bin:/apex/com.android.runtime/bin:/apex/com.android.art/bin:/system_ext/bin:/system/bin:/system/xbin:/odm/bin:/vendor/bin:/vendor/xbin"
          val workdir = cwd.trim()
          if (workdir.isNotEmpty()) {
            val dir = File(workdir)
            if (dir.isDirectory) pb.directory(dir)
          }
          pb.redirectErrorStream(true)
          val process = pb.start()
          val out = StringBuilder()
          val reader = Thread {
            try {
              process.inputStream.bufferedReader().use { r ->
                val buf = CharArray(4096)
                while (true) {
                  val n = r.read(buf)
                  if (n < 0) break
                  if (n > 0) {
                    synchronized(out) {
                      out.append(buf, 0, n)
                      if (out.length > 48000) out.delete(0, out.length - 24000)
                    }
                  }
                }
              }
            } catch (_: Exception) {
            }
          }
          reader.start()
          val timeout = if (timeoutMs in 1000..120000) timeoutMs else 30000
          val deadline = System.currentTimeMillis() + timeout
          var exitCode = -1
          var finished = false
          while (System.currentTimeMillis() < deadline) {
            try {
              exitCode = process.exitValue()
              finished = true
              break
            } catch (_: IllegalThreadStateException) {
            }
            try { Thread.sleep(40) } catch (_: InterruptedException) { break }
          }
          var timedOut = false
          if (!finished) {
            timedOut = true
            try { process.destroy() } catch (_: Exception) {
            }
            try { exitCode = process.exitValue(); timedOut = false } catch (_: Exception) {
            }
          }
          try { reader.join(500) } catch (_: InterruptedException) {
          }
          val text = synchronized(out) { out.toString() }
          if (exitCode == -1 && !timedOut) {
            try { exitCode = process.exitValue() } catch (_: Exception) {
            }
          }
          promise.resolve(
            mapOf(
              "stdout" to (if (timedOut) "$text\n[超时已终止，${timeout / 1000}s]" else text),
              "exitCode" to exitCode,
              "timedOut" to timedOut
            )
          )
        } catch (e: Exception) {
          promise.reject("E_BUILTIN_SH", e.message ?: "命令执行失败", e)
        }
      }.start()
    }

    Function("setKeepAwake") { on: Boolean ->
      val activity = appContext.currentActivity
      if (activity != null) {
        activity.runOnUiThread {
          if (on) {
            activity.window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
          } else {
            activity.window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
          }
        }
      }
    }

    Function("setProximityWake") { on: Boolean ->
      try {
        if (on) {
          if (proximityLock == null) {
            val pm = context.getSystemService(Context.POWER_SERVICE) as PowerManager
            @Suppress("DEPRECATION")
            val lock = pm.newWakeLock(PowerManager.PROXIMITY_SCREEN_OFF_WAKE_LOCK, "echox:proximity")
            lock.setReferenceCounted(false)
            proximityLock = lock
          }
          proximityLock?.acquire(60 * 60 * 1000L)
        } else {
          proximityLock?.let { if (it.isHeld) it.release() }
        }
      } catch (_: Exception) {
      }
    }

    Function("hasOverlayPermission") {
      try {
        Build.VERSION.SDK_INT < Build.VERSION_CODES.M || Settings.canDrawOverlays(context)
      } catch (_: Exception) {
        false
      }
    }

    Function("requestOverlayPermission") {
      try {
        val activity = appContext.currentActivity
        if (activity != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && !Settings.canDrawOverlays(context)) {
          val intent = Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:" + context.packageName))
          intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
          activity.startActivity(intent)
        }
      } catch (_: Exception) {
      }
    }

    Function("minimizeApp") {
      try {
        appContext.currentActivity?.moveTaskToBack(true)
      } catch (_: Exception) {
      }
    }

    Function("showCallOverlay") { name: String, video: Boolean, elapsedSec: Int ->
      showCallOverlayInternal(name, video, elapsedSec)
    }

    Function("hideCallOverlay") {
      hideCallOverlayInternal()
    }

    Function("hasTermuxPermission") {
      try {
        Build.VERSION.SDK_INT < Build.VERSION_CODES.M ||
          ContextCompat.checkSelfPermission(context, TERMUX_PERMISSION) == PackageManager.PERMISSION_GRANTED
      } catch (_: Exception) {
        false
      }
    }

    AsyncFunction("requestTermuxPermission") { promise: Promise ->
      try {
        val ctx = context
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M || termuxPermissionGranted(ctx)) {
          promise.resolve(true)
          return@AsyncFunction
        }
        val activity = appContext.currentActivity
        if (activity == null) {
          promise.reject("E_TERMUX_PERM_ACTIVITY", "当前没有可用界面，无法弹出 Termux 权限申请", null)
          return@AsyncFunction
        }
        mainHandler.post {
          try {
            ActivityCompat.requestPermissions(activity, arrayOf(TERMUX_PERMISSION), 4202)
          } catch (_: Exception) {
          }
        }
        Thread {
          val deadline = System.currentTimeMillis() + 30000
          var waited = 0L
          while (System.currentTimeMillis() < deadline) {
            if (termuxPermissionGranted(ctx)) {
              promise.resolve(true)
              return@Thread
            }
            if (waited > 900) {
              try {
                if (ActivityCompat.shouldShowRequestPermissionRationale(activity, TERMUX_PERMISSION)) {
                  promise.resolve(false)
                  return@Thread
                }
              } catch (_: Exception) {
              }
            }
            try { Thread.sleep(300); waited += 300 } catch (_: InterruptedException) { break }
          }
          promise.resolve(false)
        }.start()
      } catch (e: Exception) {
        promise.reject("E_TERMUX_PERM", e.message ?: "申请 Termux 权限失败", e)
      }
    }

    Function("hasPublicStorageAccess") {
      try {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
          Environment.isExternalStorageManager()
        } else {
          ContextCompat.checkSelfPermission(
            context,
            Manifest.permission.WRITE_EXTERNAL_STORAGE
          ) == PackageManager.PERMISSION_GRANTED
        }
      } catch (_: Exception) {
        false
      }
    }

    AsyncFunction("requestPublicStorageAccess") { promise: Promise ->
      try {
        val ctx = context
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
          val intent = Intent(Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION).apply {
            data = Uri.parse("package:${ctx.packageName}")
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
          }
          try {
            ctx.startActivity(intent)
          } catch (_: Exception) {
            ctx.startActivity(
              Intent(Settings.ACTION_MANAGE_ALL_FILES_ACCESS_PERMISSION)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            )
          }
          promise.resolve(false)
        } else {
          val activity = appContext.currentActivity
          if (activity != null) {
            ActivityCompat.requestPermissions(
              activity,
              arrayOf(
                Manifest.permission.READ_EXTERNAL_STORAGE,
                Manifest.permission.WRITE_EXTERNAL_STORAGE
              ),
              4201
            )
          }
          promise.resolve(false)
        }
      } catch (e: Exception) {
        promise.reject("E_STORAGE_PERM", e.message ?: "无法打开存储授权页面", e)
      }
    }

    Function("fsList") { rel: String ->
      try {
        val f = publicFile(rel)
        if (f == null || !f.isDirectory) return@Function "[]"
        val arr = org.json.JSONArray()
        f.listFiles()?.sortedBy { it.name }?.forEach { item ->
          arr.put(
            org.json.JSONObject()
              .put("name", item.name)
              .put("isDir", item.isDirectory)
              .put("size", if (item.isFile) item.length() else 0L)
          )
        }
        arr.toString()
      } catch (_: Exception) {
        "[]"
      }
    }

    Function("fsReadText") { rel: String, maxChars: Int ->
      try {
        val f = publicFile(rel)
        if (f == null || !f.isFile) {
          "{\"ok\":false,\"text\":\"\",\"size\":0}"
        } else {
          val text = f.readText(Charsets.UTF_8).take(maxChars.coerceAtLeast(1))
          org.json.JSONObject().put("ok", true).put("text", text).put("size", f.length()).toString()
        }
      } catch (e: Exception) {
        org.json.JSONObject().put("ok", false).put("text", e.message ?: "读取失败").put("size", 0).toString()
      }
    }

    Function("fsReadBase64") { rel: String ->
      try {
        val f = publicFile(rel)
        if (f == null || !f.isFile) "" else Base64.encodeToString(f.readBytes(), Base64.NO_WRAP)
      } catch (_: Exception) {
        ""
      }
    }

    Function("fsWriteText") { rel: String, content: String ->
      try {
        val f = publicFile(rel) ?: return@Function false
        f.parentFile?.mkdirs()
        f.writeText(content, Charsets.UTF_8)
        true
      } catch (_: Exception) {
        false
      }
    }

    Function("fsMkdir") { rel: String ->
      try {
        val f = publicFile(rel) ?: return@Function false
        f.isDirectory || f.mkdirs()
      } catch (_: Exception) {
        false
      }
    }

    Function("fsDelete") { rel: String ->
      try {
        val base = File(Environment.getExternalStorageDirectory().absolutePath, "Download/EchoxDownload").canonicalFile
        val f = publicFile(rel) ?: return@Function false
        if (f.path == base.path) return@Function false
        if (!f.exists()) true else if (f.isDirectory) f.deleteRecursively() else f.delete()
      } catch (_: Exception) {
        false
      }
    }

    AsyncFunction("fsImport") { sourceUri: String, relPath: String, promise: Promise ->
      try {
        val dest = publicFile(relPath)
        if (dest == null) {
          promise.reject("E_FS_PATH", "非法目标路径", null)
          return@AsyncFunction
        }
        dest.parentFile?.mkdirs()
        val uri = Uri.parse(sourceUri)
        val input = context.contentResolver.openInputStream(uri)
        if (input == null) {
          promise.reject("E_FS_OPEN", "无法读取所选文件", null)
          return@AsyncFunction
        }
        input.use { src ->
          dest.outputStream().use { out -> src.copyTo(out) }
        }
        promise.resolve(dest.length())
      } catch (e: Exception) {
        promise.reject("E_FS_IMPORT", e.message ?: "导入文件失败", e)
      }
    }

    AsyncFunction("writePublicText") { relPath: String, content: String, promise: Promise ->
      try {
        val root = File(Environment.getExternalStorageDirectory().absolutePath, "Download/EchoxDownload")
        val target = File(root, relPath)
        val rootPath = root.canonicalPath
        val targetPath = target.canonicalPath
        if (!targetPath.startsWith(rootPath + File.separator)) {
          promise.reject("E_PUBLIC_PATH", "rejected path", null)
          return@AsyncFunction
        }
        target.parentFile?.mkdirs()
        target.writeText(content, Charsets.UTF_8)
        promise.resolve(target.isFile && target.length() >= 0)
      } catch (e: Exception) {
        promise.reject("E_PUBLIC_WRITE", e.message ?: "写入公共目录失败", e)
      }
    }

    AsyncFunction("ensurePublicDirs") { promise: Promise ->
      try {
        val base = Environment.getExternalStorageDirectory().absolutePath
        val root = File(base, "Download/EchoxDownload")
        val dirs = listOf(
          "Source Code",
          "Plugins",
          "Update",
          "Agent",
          "Agent/user",
          "Agent/user/default",
          "Agent/tools",
          "Agent/skills",
          "Agent/config"
        )
        if (!root.exists()) root.mkdirs()
        for (dir in dirs) {
          val target = File(root, dir)
          if (!target.exists()) target.mkdirs()
        }
        promise.resolve(
          mapOf(
            "ok" to root.isDirectory,
            "root" to root.absolutePath,
            "readable" to root.canRead(),
            "writable" to root.canWrite()
          )
        )
      } catch (e: Exception) {
        promise.reject("E_PUBLIC_DIRS", e.message ?: "创建公共目录失败", e)
      }
    }

    Function("securityScan") {
      try {
        scanSecurityInternal()
      } catch (_: Exception) {
        "{\"status\":\"unknown\",\"signals\":[\"scan_failed\"]}"
      }
    }

    AsyncFunction("pluginDevicePubKey") { promise: Promise ->
      try {
        val ks = ensurePluginKeystore()
        val pub = ks.getCertificate(PLUGIN_KEY_ALIAS)?.publicKey
        if (pub == null) {
          promise.resolve(org.json.JSONObject().put("ok", false).put("error", "设备密钥不可用").toString())
        } else {
          promise.resolve(
            org.json.JSONObject()
              .put("ok", true)
              .put("pub", android.util.Base64.encodeToString(pub.encoded, android.util.Base64.NO_WRAP))
              .toString()
          )
        }
      } catch (e: Exception) {
        promise.resolve(org.json.JSONObject().put("ok", false).put("error", "读取设备公钥失败：" + (e.message ?: "未知错误")).toString())
      }
    }

    AsyncFunction("pluginUnwrapKey") { wrapped: String, promise: Promise ->
      try {
        val data = android.util.Base64.decode(wrapped.trim(), android.util.Base64.DEFAULT)
        val ks = ensurePluginKeystore()
        val key = ks.getKey(PLUGIN_KEY_ALIAS, null) as? java.security.PrivateKey
          ?: throw IllegalStateException("设备密钥不存在")
        val cipher = javax.crypto.Cipher.getInstance("RSA/ECB/OAEPPadding")
        val spec = javax.crypto.spec.OAEPParameterSpec(
          "SHA-1",
          "MGF1",
          java.security.spec.MGF1ParameterSpec.SHA1,
          javax.crypto.spec.PSource.PSpecified.DEFAULT
        )
        cipher.init(javax.crypto.Cipher.DECRYPT_MODE, key, spec)
        val plain = cipher.doFinal(data)
        val hex = StringBuilder()
        for (b in plain) {
          val v = b.toInt() and 0xff
          hex.append("0123456789abcdef"[v ushr 4]).append("0123456789abcdef"[v and 0x0f])
        }
        promise.resolve(org.json.JSONObject().put("ok", true).put("key", hex.toString()).toString())
      } catch (e: Exception) {
        promise.resolve(org.json.JSONObject().put("ok", false).put("error", "解包设备密钥失败：" + (e.message ?: "密钥已失效")).toString())
      }
    }

    AsyncFunction("decryptPluginHtmlWithKey") { html: String, keyHex: String, promise: Promise ->
      try {
        promise.resolve(decryptPluginHtmlWithKeyInternal(html, keyHex))
      } catch (e: Exception) {
        promise.resolve(org.json.JSONObject().put("ok", false).put("error", "解密失败：" + (e.message ?: "数据损坏")).toString())
      }
    }

    AsyncFunction("storageReport") { promise: Promise ->
      try {
        promise.resolve(storageReportInternal())
      } catch (e: Exception) {
        promise.resolve(org.json.JSONObject().put("ok", false).put("error", e.message ?: "统计失败").toString())
      }
    }

    AsyncFunction("clearStorageCache") { promise: Promise ->
      try {
        promise.resolve(clearStorageCacheInternal())
      } catch (e: Exception) {
        promise.resolve(org.json.JSONObject().put("ok", false).put("error", e.message ?: "清理失败").toString())
      }
    }

    Function("installApkFromPath") { path: String ->
      try {
        installApkFromPathInternal(path)
      } catch (e: Exception) {
        org.json.JSONObject().put("ok", false).put("error", e.message ?: "无法调起安装").toString()
      }
    }

    AsyncFunction("deleteAppDataItem") { name: String, promise: Promise ->
      try {
        val ctx = context
        val clean = name.trim()
        if (clean.isEmpty() || clean == "." || clean == ".." || clean.contains("/") || clean.contains("\\")) {
          promise.resolve(org.json.JSONObject().put("ok", false).put("error", "路径不合法").toString())
          return@AsyncFunction
        }
        if (Regex("^(RKStorage|.*\\.db|.*\\.sqlite3?|databases?|shared_prefs)$", RegexOption.IGNORE_CASE).matches(clean)) {
          promise.resolve(org.json.JSONObject().put("ok", false).put("error", "该数据受保护，不能删除").toString())
          return@AsyncFunction
        }
        val target = File(ctx.filesDir, clean)
        if (!target.exists()) {
          promise.resolve(org.json.JSONObject().put("ok", true).put("freed", 0L).put("removed", false).toString())
          return@AsyncFunction
        }
        val filesCanonical = ctx.filesDir.canonicalFile
        val targetCanonical = target.canonicalFile
        if (targetCanonical.path == filesCanonical.path || !targetCanonical.path.startsWith(filesCanonical.path + File.separator)) {
          promise.resolve(org.json.JSONObject().put("ok", false).put("error", "路径不合法").toString())
          return@AsyncFunction
        }
        val freed = dirBytes(target)
        deleteRecursiveQuiet(target)
        promise.resolve(org.json.JSONObject().put("ok", true).put("freed", freed).put("removed", !target.exists()).toString())
      } catch (e: Exception) {
        promise.resolve(org.json.JSONObject().put("ok", false).put("error", e.message ?: "删除失败").toString())
      }
    }

    OnDestroy {
      closeLocalShell()
      disconnectInternal()
    }
  }

  /** 取 / 建 Android Keystore 里的 RSA-2048 设备密钥：只用于解包服务端下发的插件内容密钥 */
  @Synchronized
  private fun ensurePluginKeystore(): java.security.KeyStore {
    val ks = java.security.KeyStore.getInstance("AndroidKeyStore")
    ks.load(null)
    if (!ks.containsAlias(PLUGIN_KEY_ALIAS)) {
      val gen = java.security.KeyPairGenerator.getInstance(android.security.keystore.KeyProperties.KEY_ALGORITHM_RSA, "AndroidKeyStore")
      val spec = android.security.keystore.KeyGenParameterSpec.Builder(
        PLUGIN_KEY_ALIAS,
        android.security.keystore.KeyProperties.PURPOSE_ENCRYPT or android.security.keystore.KeyProperties.PURPOSE_DECRYPT
      )
        .setKeySize(2048)
        .setDigests(android.security.keystore.KeyProperties.DIGEST_SHA1, android.security.keystore.KeyProperties.DIGEST_SHA256)
        .setEncryptionPaddings(android.security.keystore.KeyProperties.ENCRYPTION_PADDING_RSA_OAEP)
        .setUserAuthenticationRequired(false)
        .build()
      gen.initialize(spec)
      gen.generateKeyPair()
    }
    return ks
  }

  /** 加密导出 v3 解密：内容密钥由调用方传入（服务端经设备公钥包裹下发、Keystore 解包），AAD 绑定插件 key + 版本号 */
  private fun decryptPluginHtmlWithKeyInternal(html: String, keyHex: String): String {
    val m = Regex("<script[^>]*id=\"echox-enc-payload\"[^>]*>([\\s\\S]*?)</script>", RegexOption.IGNORE_CASE).find(html)
      ?: return org.json.JSONObject().put("ok", false).put("error", "加密数据缺失，请重新导出").toString()
    val payload = org.json.JSONObject(m.groupValues[1].trim())
    val version = payload.optInt("v", 0)
    if (version != 3) {
      return org.json.JSONObject().put("ok", false).put("error", "不支持的加密版本，请重新导出").toString()
    }
    val keyId = payload.optString("k", "").trim().lowercase()
    val pluginVer = payload.optString("ver", "")
    if (keyId.isEmpty()) {
      return org.json.JSONObject().put("ok", false).put("error", "缺少插件标识").toString()
    }
    val keyBytes = hexToBytes(keyHex)
    if (keyBytes.size != 32) {
      return org.json.JSONObject().put("ok", false).put("error", "内容密钥无效").toString()
    }
    val iv = android.util.Base64.decode(payload.getString("iv"), android.util.Base64.DEFAULT)
    val data = android.util.Base64.decode(payload.getString("data"), android.util.Base64.DEFAULT)
    val cipher = javax.crypto.Cipher.getInstance("AES/GCM/NoPadding")
    cipher.init(
      javax.crypto.Cipher.DECRYPT_MODE,
      javax.crypto.spec.SecretKeySpec(keyBytes, "AES"),
      javax.crypto.spec.GCMParameterSpec(128, iv)
    )
    cipher.updateAAD(("echox-enc-v3:" + keyId + ":" + pluginVer).toByteArray(Charsets.UTF_8))
    val plain = cipher.doFinal(data)
    return org.json.JSONObject().put("ok", true).put("html", String(plain, Charsets.UTF_8)).toString()
  }

  private fun hexToBytes(hex: String): ByteArray {
    val clean = hex.trim().lowercase()
    if (clean.isEmpty() || clean.length % 2 != 0) return ByteArray(0)
    val out = ByteArray(clean.length / 2)
    for (i in out.indices) {
      val hi = "0123456789abcdef".indexOf(clean[i * 2])
      val lo = "0123456789abcdef".indexOf(clean[i * 2 + 1])
      if (hi < 0 || lo < 0) return ByteArray(0)
      out[i] = ((hi shl 4) or lo).toByte()
    }
    return out
  }

  /** 目录占用字节数（迭代遍历，异常一律当 0） */
  private fun dirBytes(file: File?): Long {
    if (file == null || !file.exists()) return 0L
    var total = 0L
    val stack = java.util.ArrayDeque<File>()
    stack.push(file)
    var guard = 0
    while (stack.isNotEmpty() && guard < 300000) {
      guard++
      val f = stack.pop()
      try {
        if (f.isFile) {
          total += f.length()
        } else {
          f.listFiles()?.forEach { stack.push(it) }
        }
      } catch (_: Exception) {
      }
    }
    return total
  }

  /** 目录占用与文件数：[字节数, 文件数] */
  private fun dirInfo(file: File?): LongArray {
    val out = longArrayOf(0L, 0L)
    if (file == null || !file.exists()) return out
    val stack = java.util.ArrayDeque<File>()
    stack.push(file)
    var guard = 0
    while (stack.isNotEmpty() && guard < 300000) {
      guard++
      val f = stack.pop()
      try {
        if (f.isFile) {
          out[0] += f.length()
          out[1] += 1L
        } else {
          f.listFiles()?.forEach { stack.push(it) }
        }
      } catch (_: Exception) {
      }
    }
    return out
  }

  private fun jsonDirInfo(file: File?): org.json.JSONObject {
    val info = dirInfo(file)
    return org.json.JSONObject().put("bytes", info[0]).put("count", info[1])
  }

  /** 列目录下第一层子项（文件 / 目录）及占用、文件数，按大小倒序 */
  private fun jsonDirChildren(dir: File?): org.json.JSONArray {
    val arr = org.json.JSONArray()
    if (dir == null || !dir.isDirectory) return arr
    val items = mutableListOf<org.json.JSONObject>()
    try {
      val kids = dir.listFiles() ?: return arr
      for (k in kids) {
        val info = dirInfo(k)
        items.add(
          org.json.JSONObject()
            .put("name", k.name)
            .put("bytes", info[0])
            .put("count", info[1])
            .put("dir", k.isDirectory)
        )
      }
    } catch (_: Exception) {
    }
    items.sortByDescending { it.optLong("bytes", 0L) }
    for (it in items) arr.put(it)
    return arr
  }

  /** 列目录下第一层文件大小（数据库 / 偏好设置这类平面目录） */
  private fun jsonFileSizes(dir: File?): org.json.JSONArray {
    val arr = org.json.JSONArray()
    if (dir == null || !dir.isDirectory) return arr
    try {
      val kids = dir.listFiles() ?: return arr
      val items = mutableListOf<org.json.JSONObject>()
      for (k in kids) {
        val bytes = if (k.isFile) k.length() else dirBytes(k)
        items.add(org.json.JSONObject().put("name", k.name).put("bytes", bytes).put("dir", k.isDirectory))
      }
      items.sortByDescending { it.optLong("bytes", 0L) }
      for (it in items) arr.put(it)
    } catch (_: Exception) {
    }
    return arr
  }

  /** 存储空间统计：私有缓存 / WebView 缓存 / 数据库 / 公共目录 EchoxDownload 各子目录 / 安装包 / 整机剩余 */
  private fun storageReportInternal(): String {
    val ctx = context
    val dataDir = try { File(ctx.applicationInfo.dataDir) } catch (_: Exception) { null }
    val webviewDir = if (dataDir != null) File(dataDir, "app_webview") else null
    val webviewCacheDirs = listOf(
      if (webviewDir != null) File(webviewDir, "Default/Cache") else null,
      if (webviewDir != null) File(webviewDir, "Default/Code Cache") else null,
      if (webviewDir != null) File(webviewDir, "Default/HTTP Cache") else null,
      if (webviewDir != null) File(webviewDir, "Default/GPUCache") else null,
      if (webviewDir != null) File(webviewDir, "Default/Service Worker/CacheStorage") else null,
      if (webviewDir != null) File(webviewDir, "Default/Service Worker/ScriptCache") else null,
      if (webviewDir != null) File(webviewDir, "GrShaderCache") else null,
      if (webviewDir != null) File(webviewDir, "ShaderCache") else null,
      if (webviewDir != null) File(webviewDir, "Default/DawnGraphiteCache") else null,
      if (webviewDir != null) File(webviewDir, "Default/DawnWebGPUCache") else null
    )
    var webviewCacheBytes = 0L
    for (d in webviewCacheDirs) {
      webviewCacheBytes += dirBytes(d)
    }
    var apkBytes = 0L
    try {
      apkBytes = File(ctx.applicationInfo.sourceDir ?: "").length()
    } catch (_: Exception) {
    }
    val cacheDirBytes = dirBytes(ctx.cacheDir)
    val externalCacheBytes = try { dirBytes(ctx.externalCacheDir) } catch (_: Exception) { 0L }
    val codeCacheBytes = try { dirBytes(ctx.codeCacheDir) } catch (_: Exception) { 0L }
    val filesBytes = dirBytes(ctx.filesDir)
    val dbDir = try { ctx.getDatabasePath("echox_probe").parentFile } catch (_: Exception) { null }
    val prefsDir = if (dataDir != null) File(dataDir, "shared_prefs") else null
    val dbBytes = dirBytes(dbDir)
    val prefsBytes = dirBytes(prefsDir)
    val webviewTotal = dirBytes(webviewDir)

    val root = File(Environment.getExternalStorageDirectory().absolutePath, "Download/EchoxDownload")
    val sourceInfo = jsonDirInfo(File(root, "Source Code"))
    val pluginsInfo = jsonDirInfo(File(root, "Plugins"))
    val agentDir = File(root, "Agent")
    val agentInfo = jsonDirInfo(agentDir)
    val agentUserInfo = jsonDirInfo(File(agentDir, "user"))

    var totalBytes = 0L
    var freeBytes = 0L
    try {
      val stat = android.os.StatFs(Environment.getExternalStorageDirectory().absolutePath)
      totalBytes = stat.totalBytes
      freeBytes = stat.availableBytes
    } catch (_: Exception) {
    }

    val app = org.json.JSONObject()
      .put("apk", apkBytes)
      .put("cache", cacheDirBytes + externalCacheBytes)
      .put("externalCache", externalCacheBytes)
      .put("codeCache", codeCacheBytes)
      .put("webviewCache", webviewCacheBytes)
      .put("webviewData", webviewTotal)
      .put("files", filesBytes)
      .put("databases", dbBytes)
      .put("prefs", prefsBytes)
      .put("filesItems", jsonDirChildren(ctx.filesDir))
      .put("dbFiles", jsonFileSizes(dbDir))
      .put("prefsFiles", jsonFileSizes(prefsDir))

    val echox = org.json.JSONObject()
      .put("accessible", root.canRead())
      .put("root", root.absolutePath)
      .put("total", dirBytes(root))
      .put("source", sourceInfo)
      .put("plugins", pluginsInfo)
      .put("update", jsonDirInfo(File(root, "Update")))
      .put("agent", agentInfo)
      .put("agentUser", agentUserInfo)

    return org.json.JSONObject()
      .put("ok", true)
      .put("total", totalBytes)
      .put("free", freeBytes)
      .put("app", app)
      .put("echox", echox)
      .toString()
  }

  private fun deleteRecursiveQuiet(f: File) {
    try {
      if (f.isDirectory) {
        f.listFiles()?.forEach { deleteRecursiveQuiet(it) }
      }
      f.delete()
    } catch (_: Exception) {
    }
  }

  /** 清理可安全删除的缓存：cache / code_cache / 外置缓存 + WebView 的 HTTP / 代码 / GPU / Service Worker 缓存（保留登录态与插件本地记录） */
  private fun clearStorageCacheInternal(): String {
    val ctx = context
    val targets = mutableListOf<File?>()
    targets.add(ctx.cacheDir)
    targets.add(ctx.codeCacheDir)
    targets.add(try { ctx.externalCacheDir } catch (_: Exception) { null })
    val dataDir = try { File(ctx.applicationInfo.dataDir) } catch (_: Exception) { null }
    if (dataDir != null) {
      val wv = File(dataDir, "app_webview")
      targets.add(File(wv, "Default/Cache"))
      targets.add(File(wv, "Default/Code Cache"))
      targets.add(File(wv, "Default/HTTP Cache"))
      targets.add(File(wv, "Default/GPUCache"))
      targets.add(File(wv, "Default/Service Worker/CacheStorage"))
      targets.add(File(wv, "Default/Service Worker/ScriptCache"))
      targets.add(File(wv, "GrShaderCache"))
      targets.add(File(wv, "ShaderCache"))
      targets.add(File(wv, "Default/DawnGraphiteCache"))
      targets.add(File(wv, "Default/DawnWebGPUCache"))
    }
    var freed = 0L
    for (t in targets) {
      if (t == null || !t.exists()) continue
      try {
        val kids = t.listFiles() ?: continue
        for (k in kids) {
          freed += dirBytes(k)
          deleteRecursiveQuiet(k)
        }
      } catch (_: Exception) {
      }
    }
    return org.json.JSONObject().put("ok", true).put("freed", freed).toString()
  }

  /** 调起系统安装器安装本地 APK（公共目录 EchoxDownload 或应用私有目录内的文件），通过自带 FileProvider 授权读权限 */
  private fun installApkFromPathInternal(path: String): String {
    val ctx = context
    val clean = path.trim()
    if (!clean.endsWith(".apk", ignoreCase = true)) {
      return org.json.JSONObject().put("ok", false).put("error", "不是 APK 文件").toString()
    }
    val file = File(clean).canonicalFile
    val allowedRoots = listOf(
      File(Environment.getExternalStorageDirectory().absolutePath, "Download/EchoxDownload").canonicalFile,
      ctx.filesDir.canonicalFile,
      ctx.cacheDir.canonicalFile
    )
    val allowed = allowedRoots.any { root ->
      try {
        file.path.startsWith(root.path + File.separator)
      } catch (_: Exception) {
        false
      }
    }
    if (!allowed) {
      return org.json.JSONObject().put("ok", false).put("error", "安装包路径不在允许范围内").toString()
    }
    if (!file.isFile) {
      return org.json.JSONObject().put("ok", false).put("error", "安装包不存在").toString()
    }
    val uri = androidx.core.content.FileProvider.getUriForFile(ctx, ctx.packageName + ".echox.fileprovider", file)
    val intent = Intent(Intent.ACTION_VIEW).apply {
      setDataAndType(uri, "application/vnd.android.package-archive")
      addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
    }
    ctx.startActivity(intent)
    return org.json.JSONObject().put("ok", true).toString()
  }

  /** 本地支付环境体检（root / 越狱 / 模拟器 / Frida / Xposed / 调试器）：只做本地信号，异常一律 unknown，不当成 clean */
  private fun scanSecurityInternal(): String {
    val signals = LinkedHashSet<String>()
    val ctx = context
    // 调试器
    try {
      if (Debug.isDebuggerConnected() || Debug.waitingForDebugger()) signals.add("debugger")
    } catch (_: Exception) {
    }
    // root 文件与 build 指纹
    val suPaths = listOf(
      "/system/app/Superuser.apk", "/sbin/su", "/system/bin/su", "/system/xbin/su",
      "/data/local/xbin/su", "/data/local/bin/su", "/system/sd/xbin/su",
      "/system/bin/failsafe/su", "/data/local/su", "/su/bin/su", "/system/xbin/daemonsu"
    )
    for (p in suPaths) {
      try {
        if (File(p).exists()) {
          signals.add("root")
          break
        }
      } catch (_: Exception) {
      }
    }
    try {
      val tags = Build.TAGS
      if (tags != null && tags.contains("test-keys")) signals.add("root")
    } catch (_: Exception) {
    }
    // root 管理类应用
    val pm = ctx.packageManager
    val rootPkgs = listOf(
      "com.topjohnwu.magisk", "eu.chainfire.supersu", "com.noshufou.android.su",
      "com.koushikdutta.superuser", "me.weishu.kernelsu", "io.github.vvb2060.magisk",
      "com.kingroot.kinguser", "com.qihoo.root"
    )
    for (pkg in rootPkgs) {
      try {
        pm.getPackageInfo(pkg, 0)
        signals.add("root_management_apps")
        break
      } catch (_: Exception) {
      }
    }
    // Magisk / KernelSU / APatch 挂载痕迹
    try {
      val mounts = File("/proc/mounts").readText()
      if (mounts.contains("magisk", true) || mounts.contains("KernelSU", true) || mounts.contains("APatch", true)) {
        signals.add("root")
      }
    } catch (_: Exception) {
    }
    // Frida / Xposed 注入
    try {
      val maps = File("/proc/self/maps").readText()
      if (maps.contains("frida", true) || maps.contains("gum-js-loop", true) || maps.contains("gmain", true) || maps.contains("linjector", true)) {
        signals.add("frida")
      }
    } catch (_: Exception) {
    }
    try {
      val sock = java.net.Socket()
      sock.connect(java.net.InetSocketAddress("127.0.0.1", 27042), 120)
      sock.close()
      signals.add("frida")
    } catch (_: Exception) {
    }
    for (cls in listOf("de.robv.android.xposed.XposedBridge", "de.robv.android.xposed.XC_MethodHook", "de.robv.android.xposed.XposedHelpers")) {
      try {
        Class.forName(cls)
        signals.add("xposed")
        break
      } catch (_: Exception) {
      }
    }
    // 模拟器
    try {
      val fp = Build.FINGERPRINT ?: ""
      val model = Build.MODEL ?: ""
      val hw = Build.HARDWARE ?: ""
      val product = Build.PRODUCT ?: ""
      if (fp.startsWith("generic") || fp.contains("emulator", true) || fp.contains("vbox", true) ||
        model.contains("sdk", true) || model.contains("Emulator", true) ||
        hw.contains("goldfish", true) || hw.contains("ranchu", true) || product.contains("sdk", true)
      ) {
        signals.add("emulator")
      }
    } catch (_: Exception) {
    }
    // 模拟定位
    try {
      if (Settings.Secure.getInt(ctx.contentResolver, Settings.Secure.ALLOW_MOCK_LOCATION, 0) == 1) {
        signals.add("mock_location")
      }
    } catch (_: Exception) {
    }
    // 开发者选项 / USB 调试（仅记录，不算风险）
    try {
      if (Settings.Global.getInt(ctx.contentResolver, Settings.Global.DEVELOPMENT_SETTINGS_ENABLED, 0) == 1) {
        signals.add("developer_options")
      }
    } catch (_: Exception) {
    }
    try {
      if (Settings.Global.getInt(ctx.contentResolver, Settings.Global.ADB_ENABLED, 0) == 1) {
        signals.add("adb_enabled")
      }
    } catch (_: Exception) {
    }
    val risky = listOf("root", "root_management_apps", "frida", "xposed", "debugger", "emulator", "mock_location")
    val status = if (signals.any { risky.contains(it) }) "compromised" else "clean"
    val arr = signals.joinToString(",") { "\"" + it + "\"" }
    return "{\"status\":\"$status\",\"signals\":[$arr]}"
  }

  private fun closeLocalShell() {
    try { localInput?.close() } catch (_: Exception) {
    }
    localInput = null
    try { localProcess?.destroy() } catch (_: Exception) {
    }
    localProcess = null
  }

  private fun disconnectInternal() {
    try { sshInput?.close() } catch (_: Exception) {
    }
    sshInput = null
    try { sshChannel?.disconnect() } catch (_: Exception) {
    }
    sshChannel = null
    try { sshSession?.disconnect() } catch (_: Exception) {
    }
    sshSession = null
  }
  private fun runTermuxOnThread(command: String, timeoutMs: Int, promise: Promise) {
    try {
      val ctx = context
      val installed = try {
        ctx.packageManager.getPackageInfo("com.termux", 0)
        true
      } catch (_: Exception) {
        false
      }
      if (!installed) {
        promise.reject("E_TERMUX_NOT_FOUND", "未安装 Termux（com.termux）", null)
        return
      }
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && !termuxPermissionGranted(ctx)) {
        promise.reject("E_TERMUX_PERMISSION", "未授予 Termux 运行命令权限（com.termux.permission.RUN_COMMAND）", null)
        return
      }
      ensureTermuxReceiver(ctx)
      val reqId = "t${System.currentTimeMillis()}${(0..999).random()}"
      val timeout = if (timeoutMs in 1000..120000) timeoutMs else 30000
      val resultIntent = Intent("echox.termux.RESULT")
        .setPackage(ctx.packageName)
        .putExtra("echox_req_id", reqId)
      val pendingIntent = PendingIntent.getBroadcast(
        ctx,
        reqId.hashCode(),
        resultIntent,
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_MUTABLE
      )
      termuxPending[reqId] = promise
      mainHandler.postDelayed({
        val pending = termuxPending.remove(reqId)
        if (pending != null) {
          pending.reject("E_TERMUX_TIMEOUT", "Termux 执行超时（检查 Termux 是否已开启 allow-external-apps，或命令是否卡在等待输入）", null)
        }
      }, timeout.toLong())
      val intent = Intent().apply {
        setClassName("com.termux", "com.termux.app.RunCommandService")
        action = "com.termux.RUN_COMMAND"
        putExtra("com.termux.RUN_COMMAND_PATH", "/data/data/com.termux/files/usr/bin/bash")
        putExtra("com.termux.RUN_COMMAND_ARGUMENTS", arrayOf("-lc", command))
        putExtra("com.termux.RUN_COMMAND_WORKDIR", "/data/data/com.termux/files/home")
        putExtra("com.termux.RUN_COMMAND_BACKGROUND", false)
        putExtra("com.termux.RUN_COMMAND_SESSION_ACTION", "0")
        putExtra("com.termux.RUN_COMMAND_PENDING_INTENT", pendingIntent)
        putExtra("com.termux.RUN_COMMAND_COMMAND_LABEL", "Echox")
      }
      try {
        ctx.startService(intent)
      } catch (e: Exception) {
        termuxPending.remove(reqId)
        val msg = e.message ?: ""
        if (e is SecurityException || msg.contains("permission", ignoreCase = true) && msg.contains("RUN_COMMAND", ignoreCase = true)) {
          promise.reject("E_TERMUX_PERMISSION", "未授予 Termux 运行命令权限（请在系统弹窗点允许）", e)
        } else {
          promise.reject("E_TERMUX_START", "无法调用 Termux：$msg", e)
        }
      }
    } catch (e: Exception) {
      promise.reject("E_TERMUX_RUN", e.message ?: "调用 Termux 失败", e)
    }
  }


  private fun publicFile(rel: String): File? {
    val root = File(Environment.getExternalStorageDirectory().absolutePath, "Download/EchoxDownload").canonicalFile
    val target = File(root, rel).canonicalFile
    return if (target.path == root.path || target.path.startsWith(root.path + File.separator)) target else null
  }

  private fun termuxPermissionGranted(ctx: Context): Boolean {
    return Build.VERSION.SDK_INT < Build.VERSION_CODES.M ||
      ContextCompat.checkSelfPermission(ctx, TERMUX_PERMISSION) == PackageManager.PERMISSION_GRANTED
  }

  companion object {
    private const val TERMUX_PERMISSION = "com.termux.permission.RUN_COMMAND"

    /** 插件设备密钥别名（Android Keystore，私钥不可导出） */
    private const val PLUGIN_KEY_ALIAS = "echox_plugin_device_key_v1"
  }

  /** 系统级通话悬浮小窗（需要悬浮窗权限）：显示「语音/视频通话 · 姓名 00:12」，点按回到 APP */
  @Suppress("DEPRECATION")
  private fun showCallOverlayInternal(name: String, video: Boolean, elapsedSec: Int): Boolean {
    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && !Settings.canDrawOverlays(context)) {
        return false
      }
      if (callOverlayView != null) {
        return true
      }
      val activity = appContext.currentActivity
      if (activity == null) {
        return false
      }
      activity.runOnUiThread {
        try {
          if (callOverlayView != null) {
            return@runOnUiThread
          }
          val wm = context.getSystemService(Context.WINDOW_SERVICE) as WindowManager
          val density = context.resources.displayMetrics.density
          val root = LinearLayout(context)
          root.orientation = LinearLayout.HORIZONTAL
          root.gravity = Gravity.CENTER_VERTICAL
          root.setPadding((14 * density).toInt(), (10 * density).toInt(), (14 * density).toInt(), (10 * density).toInt())
          val bg = GradientDrawable()
          bg.setColor(0xEE0F172A.toInt())
          bg.cornerRadius = 26 * density
          bg.setStroke((1 * density).toInt(), 0x33FFFFFF)
          root.background = bg
          val title = TextView(context)
          title.setTextColor(0xFFFFFFFF.toInt())
          title.textSize = 13f
          title.text = (if (video) "视频通话 · " else "语音通话 · ") + name
          title.maxWidth = (150 * density).toInt()
          title.maxLines = 1
          title.ellipsize = android.text.TextUtils.TruncateAt.END
          root.addView(title)
          val timer = TextView(context)
          timer.setTextColor(0xCCFFFFFF.toInt())
          timer.textSize = 13f
          timer.setPadding((8 * density).toInt(), 0, 0, 0)
          root.addView(timer)
          val startAt = SystemClock.elapsedRealtime() - Math.max(0, elapsedSec) * 1000L
          callOverlayStart = startAt
          root.setOnClickListener {
            try {
              val launch = context.packageManager.getLaunchIntentForPackage(context.packageName)
              if (launch != null) {
                launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_REORDER_TO_FRONT)
                context.startActivity(launch)
              }
            } catch (_: Exception) {
            }
            hideCallOverlayInternal()
          }
          val winType = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
          } else {
            WindowManager.LayoutParams.TYPE_PHONE
          }
          val params = WindowManager.LayoutParams(
            WindowManager.LayoutParams.WRAP_CONTENT,
            WindowManager.LayoutParams.WRAP_CONTENT,
            winType,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
            PixelFormat.TRANSLUCENT
          )
          params.gravity = Gravity.TOP or Gravity.END
          params.x = (12 * density).toInt()
          params.y = (110 * density).toInt()
          wm.addView(root, params)
          callOverlayView = root
          val tick = object : Runnable {
            override fun run() {
              if (callOverlayView !== root) return
              val sec = ((SystemClock.elapsedRealtime() - startAt) / 1000L).toInt().coerceAtLeast(0)
              timer.text = String.format(" %02d:%02d", sec / 60, sec % 60)
              mainHandler.postDelayed(this, 1000)
            }
          }
          callOverlayHandler = tick
          mainHandler.post(tick)
        } catch (_: Exception) {
        }
      }
      return true
    } catch (_: Exception) {
      return false
    }
  }

  private fun hideCallOverlayInternal() {
    try {
      callOverlayHandler?.let { mainHandler.removeCallbacks(it) }
    } catch (_: Exception) {
    }
    callOverlayHandler = null
    val view = callOverlayView
    callOverlayView = null
    if (view != null) {
      try {
        val wm = context.getSystemService(Context.WINDOW_SERVICE) as WindowManager
        wm.removeView(view)
      } catch (_: Exception) {
      }
    }
  }

}
