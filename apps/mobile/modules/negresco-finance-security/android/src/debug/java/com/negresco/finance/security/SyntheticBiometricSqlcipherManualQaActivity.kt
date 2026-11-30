package com.negresco.finance.security

import android.os.Bundle
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.view.ViewGroup
import android.widget.Button
import android.widget.CheckBox
import android.widget.LinearLayout
import android.widget.TextView
import androidx.biometric.BiometricManager
import androidx.biometric.BiometricPrompt
import androidx.fragment.app.FragmentActivity
import net.zetetic.database.sqlcipher.SQLiteDatabase
import java.io.File
import java.security.KeyStore
import java.util.UUID
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/**
 * DEBUG ONLY, non-exported, human-operated native integration rehearsal.
 * Two real CryptoObject prompts seal and unseal a disposable SQLCipher key.
 * No user funds, persistent database, JS authorization or Release code.
 */
class SyntheticBiometricSqlcipherManualQaActivity : FragmentActivity() {
  private var epoch = 0
  private var active = false
  private var consumed = true
  private var key: SecretKey? = null
  private var alias: String? = null
  private var root: File? = null
  private var encrypted: ByteArray? = null
  private var nonce: ByteArray? = null
  private var prompt: BiometricPrompt? = null
  private var observer: ((String) -> Unit)? = null
  private lateinit var label: TextView
  private lateinit var button: Button
  private val choices = linkedMapOf<SyntheticDebugFinancialLedger.Preset, CheckBox>()
  private var pendingPresets: Set<SyntheticDebugFinancialLedger.Preset> = emptySet()

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    val layout = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      setPadding(32, 48, 32, 32)
    }
    label = TextView(this).apply {
      text = "DEBUG QA: demonstração financeira, duas biometrias, somente banco fictício"
      textSize = 18f
    }
    button = Button(this).apply {
      text = "Abrir demonstração financeira protegida"
      setOnClickListener { startManualQa(null) }
    }
    layout.addView(label, LinearLayout.LayoutParams(
      ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT))
    layout.addView(button, LinearLayout.LayoutParams(
      ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT))
    for (preset in SyntheticDebugFinancialLedger.Preset.entries) {
      val choice = CheckBox(this).apply {
        text = preset.label
        isChecked = false
        isSaveEnabled = false
      }
      choices[preset] = choice
      layout.addView(choice)
    }
    layout.addView(Button(this).apply {
      text = "Demonstração salva entre sessões"
      setOnClickListener {
        if (!active) startActivity(android.content.Intent(
          this@SyntheticBiometricSqlcipherManualQaActivity,
          SyntheticDebugPersistentFinanceActivity::class.java))
      }
    })
    setContentView(layout)
  }

  private fun store() = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
  private fun aad() = ("DEBUG_SQLCIPHER|" + (alias ?: "invalid"))
    .toByteArray(Charsets.UTF_8)

  fun startManualQa(done: ((String) -> Unit)?) {
    if (active) return
    observer = done
    try {
      // Inspect residues BEFORE checking for a biometric sensor, so a
      // device lacking biometrics cannot conceal a crash residue from QA.
      // Never create a new test key/database while previous cleanup failed.
      if (!cleanup()) {
        finishQa("HOLD_PREVIOUS_CLEANUP_FAILED")
        return
      }
      // Process death can leave old QA aliases/files after in-memory handles vanish.
      // Block until a human resolves such residues in an isolated QA environment.
      when (SyntheticDebugQaOrphanInspection.inspect(
        readAliases = { store().aliases().toList() },
        readCache = { cacheDir.listFiles()?.map { it.name } }
      )) {
        SyntheticDebugQaOrphanInspection.Decision.QA_FIXTURES_CLEAR -> Unit
        SyntheticDebugQaOrphanInspection.Decision.HOLD_ORPHANED_DEBUG_QA_RESIDUE -> {
          finishQa("HOLD_ORPHANED_DEBUG_QA_RESIDUE")
          return
        }
        SyntheticDebugQaOrphanInspection.Decision.HOLD_INSPECTION_UNAVAILABLE -> {
          finishQa("HOLD_DEBUG_INSPECTION_UNAVAILABLE")
          return
        }
      }
      if (BiometricManager.from(this).canAuthenticate(
          BiometricManager.Authenticators.BIOMETRIC_STRONG) !=
          BiometricManager.BIOMETRIC_SUCCESS) {
        finishQa("HOLD_NO_STRONG_BIOMETRIC")
        return
      }
      // Bind the chosen fixed entries before either biometric callback.
      pendingPresets = choices.filterValues { it.isChecked }.keys.toSet()
      choices.values.forEach { it.isEnabled = false }
      label.text = "DEBUG QA: confirme as duas biometrias para gravar e conferir os lançamentos fictícios."
      System.loadLibrary("sqlcipher")
      val temp = File(cacheDir, "negresco_qa_sqlcipher_" + UUID.randomUUID())
      check(temp.mkdirs()) { "isolated QA folder unavailable" }
      root = temp
      val name = "negresco_debug_sqlcipher_" + UUID.randomUUID()
      alias = name
      val generator = KeyGenerator.getInstance(
        KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
      generator.init(KeyGenParameterSpec.Builder(
        name, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
        .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
        .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
        .setKeySize(256)
        .setUserAuthenticationRequired(true)
        .setUserAuthenticationParameters(0, KeyProperties.AUTH_BIOMETRIC_STRONG)
        .setInvalidatedByBiometricEnrollment(true).build())
      key = generator.generateKey()
      val cipher = Cipher.getInstance("AES/GCM/NoPadding")
      cipher.init(Cipher.ENCRYPT_MODE, requireNotNull(key))
      active = true
      button.isEnabled = false
      request(cipher, 1)
    } catch (_: Exception) { finishQa("HOLD_SETUP_ERROR") }
      catch (_: UnsatisfiedLinkError) { finishQa("HOLD_SQLCIPHER_LIBRARY_UNAVAILABLE") }
  }

  private fun request(cipher: Cipher, stage: Int) {
    val requestEpoch = ++epoch
    consumed = false
    val info = BiometricPrompt.PromptInfo.Builder()
      .setTitle(if (stage == 1) "DEBUG: proteger chave fictícia"
        else "DEBUG: abrir banco fictício")
      .setSubtitle("Exige uma confirmação biométrica real por operação")
      .setAllowedAuthenticators(BiometricManager.Authenticators.BIOMETRIC_STRONG)
      .setNegativeButtonText("Cancelar")
      .build()
    val callback = object : BiometricPrompt.AuthenticationCallback() {
      override fun onAuthenticationError(code: Int, errString: CharSequence) {
        if (active && epoch == requestEpoch && !consumed) {
          consumed = true
          finishQa("HOLD_CANCELLED")
        }
      }
      override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) {
        if (!active || epoch != requestEpoch || consumed) return
        consumed = true
        if (result.cryptoObject?.cipher !== cipher) {
          finishQa("DENY_CRYPTOOBJECT_MISMATCH")
          return
        }
        try {
          // Bind unchanged AAD only after the exact CryptoObject is authenticated.
          cipher.updateAAD(aad())
          if (stage == 1) firstApproved(cipher) else secondApproved(cipher)
        } catch (_: Exception) { finishQa("HOLD_CRYPTO_OR_DATABASE_ERROR") }
      }
    }
    prompt = BiometricPrompt(this, mainExecutor, callback)
    prompt?.authenticate(info, BiometricPrompt.CryptoObject(cipher))
  }

  private fun firstApproved(cipher: Cipher) {
    val password = ByteArray(32).also { java.security.SecureRandom().nextBytes(it) }
    try {
      // A callback alone is not permission: AndroidKeyStore must doFinal.
      val ciphertext = cipher.doFinal(password)
      val iv = cipher.iv.copyOf()
      val file = File(requireNotNull(root), "synthetic.db")
      check(file.createNewFile())
      val database = SQLiteDatabase.openDatabase(file.absolutePath, password, null,
        SQLiteDatabase.OPEN_READWRITE or SQLiteDatabase.CREATE_IF_NECESSARY, null)
      try {
        database.execSQL("CREATE TABLE fixture(text TEXT NOT NULL)")
        database.execSQL("INSERT INTO fixture(text) VALUES (?)",
          arrayOf("test-not-money"))
        SyntheticDebugFinancialLedger.createDemo(database)
        if (pendingPresets.isNotEmpty()) SyntheticDebugFinancialLedger.appendPresets(database, pendingPresets)
      } finally { database.close() }
      encrypted = ciphertext
      nonce = iv
    } finally {
      password.fill(0) // Provider-owned native buffers are outside this wipe guarantee.
    }
    button.post {
      if (!active) return@post
      try {
        val cipherTwo = Cipher.getInstance("AES/GCM/NoPadding")
        cipherTwo.init(Cipher.DECRYPT_MODE, requireNotNull(key),
          GCMParameterSpec(128, requireNotNull(nonce)))
        request(cipherTwo, 2)
      } catch (_: Exception) { finishQa("HOLD_SECOND_PROMPT_ERROR") }
    }
  }

  private fun secondApproved(cipher: Cipher) {
    val secret = cipher.doFinal(requireNotNull(encrypted))
    try {
      val file = File(requireNotNull(root), "synthetic.db")
      if (!file.isFile) {
        finishQa("HOLD_MISSING_DATABASE")
        return
      }
      // Never openOrCreate here: missing/wrong-key databases remain blocked.
      val db = SQLiteDatabase.openDatabase(file.absolutePath,
        secret, null, SQLiteDatabase.OPEN_READONLY, null)
      val summary = try {
        val valid = db.rawQuery("SELECT text FROM fixture", null).use { cursor ->
          cursor.moveToFirst() && cursor.getString(0) == "test-not-money" && !cursor.moveToNext()
        }
        if (valid) SyntheticDebugFinancialLedger.summary(SyntheticDebugFinancialLedger.readDemo(db, pendingPresets), pendingPresets) else null
      } finally { db.close() }
      finishQa(if (summary != null) "PASS_DEBUG_BIOMETRIC_SQLCIPHER_ONLY"
        else "DENY_SYNTHETIC_MISMATCH")
      if (summary != null && label.text == "DEBUG QA: PASS_DEBUG_BIOMETRIC_SQLCIPHER_ONLY") {
        label.append("\n\n" + summary)
      }
    } finally { secret.fill(0) }
  }

  private fun cleanup(): Boolean {
    ++epoch
    active = false
    consumed = true
    pendingPresets = emptySet()
    choices.values.forEach { it.isEnabled = true }
    prompt?.cancelAuthentication()
    prompt = null
    encrypted?.fill(0)
    nonce?.fill(0)
    encrypted = null
    nonce = null
    key = null
    val residue = SyntheticDebugQaCleanupLedger.cleanup(
      alias = alias,
      directory = root,
      deleteAlias = { name ->
        store().deleteEntry(name)
        !store().containsAlias(name)
      },
      deleteDirectory = { dir ->
        var removed = true
        try { SQLiteDatabase.deleteDatabase(File(dir, "synthetic.db")) }
        catch (_: Exception) { removed = false }
        try {
          if (!dir.deleteRecursively() || dir.exists()) removed = false
        } catch (_: Exception) { removed = false }
        removed
      }
    )
    alias = residue.alias
    root = residue.directory
    if (::button.isInitialized) button.isEnabled = true
    return residue.complete
  }

  private fun finishQa(outcome: String) {
    val complete = cleanup()
    // Cleanup failure overrides *every* outcome, not just apparent success.
    val finalStatus = if (!complete) "HOLD_CLEANUP_FAILED" else outcome
    if (::label.isInitialized) label.text = "DEBUG QA: " + finalStatus
    val callback = observer
    observer = null
    callback?.invoke(finalStatus)
  }

  override fun onStop() {
    if (active) finishQa("DENY_BACKGROUND")
    else if (::label.isInitialized) label.text = "DEBUG QA: demonstração financeira, somente banco fictício"
    super.onStop()
  }

  override fun onDestroy() {
    cleanup()
    observer = null
    super.onDestroy()
  }
}
