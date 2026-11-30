package com.negresco.finance.sqlcipher.lab

import android.content.Context
import java.io.File
import java.nio.channels.FileChannel
import java.nio.file.Files
import java.nio.file.StandardOpenOption
import java.nio.file.StandardCopyOption
import java.security.MessageDigest
import java.security.SecureRandom
import javax.crypto.Cipher
import javax.crypto.Mac
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec
import net.zetetic.database.sqlcipher.SQLiteDatabase

/** Instrumentation-only fixture. Synthetic root secret supplied by test.
 * Never uses user data, app storage paths, Expo or AndroidKeyStore aliases.
 * A pending or uncertain state is preserved, never automatically repaired.
 * Atomic rename is required; directory fsync/power loss are not certified. */
internal class NativeEncryptedStorageCandidateM211(context:Context) {
  enum class Stop { NONE, AFTER_PENDING, AFTER_ENVELOPE, AFTER_DATABASE }
  enum class Status { EMPTY, PENDING, VERIFIED_FIXTURE_ONLY }
  internal class Hold : IllegalStateException("M211 fixture held")
  private val parent=context.applicationContext.noBackupFilesDir.canonicalFile
  private val root=File(parent,"negresco_m211_disposable_v1")
  private val lock=File(root,"exclusive.lock")
  private val marker=File(root,"state")
  private val pending=File(root,"state.next")
  private val envelope=File(root,"wrapped")
  private val database=File(root,"candidate.db")
  private val random=SecureRandom()
  private fun requireSafe(f:File) {
    if(Files.isSymbolicLink(f.toPath()) || f.canonicalFile.parentFile!=root.canonicalFile) throw Hold()
  }
  private fun checkRoot() {
    if(Files.isSymbolicLink(root.toPath()) || root.canonicalFile.parentFile!=parent || !root.isDirectory) throw Hold()
    for(f in listOf(lock,marker,pending,envelope,database,
      File(root,"candidate.db-wal"),File(root,"candidate.db-shm"),File(root,"candidate.db-journal"))) requireSafe(f)
  }
  private fun <T> locked(block:()->T):T {
    checkRoot()
    if(!lock.isFile) throw Hold()
    FileChannel.open(lock.toPath(),StandardOpenOption.WRITE).use { channel ->
      val held=try { channel.tryLock() } catch(_:java.nio.channels.OverlappingFileLockException) { throw Hold() }
        ?: throw Hold()
      held.use { checkRoot();return block() }
    }
  }
  private fun derive(rootKey:ByteArray,label:String):ByteArray {
    if(rootKey.size!=32 || rootKey.all{it==0.toByte()}) throw Hold()
    return Mac.getInstance("HmacSHA256").run {
      init(SecretKeySpec(rootKey,"HmacSHA256"));doFinal(("negresco.m211."+label).toByteArray(Charsets.US_ASCII))
    }
  }
  private fun tag(rootKey:ByteArray,body:ByteArray):ByteArray {
    val key=derive(rootKey,"marker")
    try { return Mac.getInstance("HmacSHA256").run {
      init(SecretKeySpec(key,"HmacSHA256"));doFinal(body)
    } } finally { key.fill(0) }
  }
  private fun writeNew(f:File,bytes:ByteArray) {
    requireSafe(f)
    FileChannel.open(f.toPath(),StandardOpenOption.CREATE_NEW,StandardOpenOption.WRITE).use { c ->
      val buf=java.nio.ByteBuffer.wrap(bytes)
      while(buf.hasRemaining()) c.write(buf)
      c.force(true)
    }
  }
  private fun readExact(f:File,size:Int):ByteArray {
    requireSafe(f)
    if(!f.isFile || f.length()!=size.toLong()) throw Hold()
    return f.readBytes().also { if(it.size!=size) throw Hold() }
  }
  private fun markerBytes(rootKey:ByteArray,phase:Byte,generation:ByteArray):ByteArray {
    val body=byteArrayOf(1,phase)+generation
    return body+tag(rootKey,body)
  }
  private fun parseMarker(rootKey:ByteArray):Pair<Byte,ByteArray> {
    if(pending.exists()) throw Hold()
    val raw=readExact(marker,50)
    val body=raw.copyOfRange(0,18)
    if(body[0]!=1.toByte() || body[1] !in listOf(1.toByte(),2.toByte()) ||
      !MessageDigest.isEqual(raw.copyOfRange(18,50),tag(rootKey,body))) throw Hold()
    return body[1] to body.copyOfRange(2,18)
  }
  private fun wrap(rootKey:ByteArray,generation:ByteArray,secret:ByteArray):ByteArray {
    val key=derive(rootKey,"envelope")
    try {
      val iv=ByteArray(12).also(random::nextBytes)
      val c=Cipher.getInstance("AES/GCM/NoPadding")
      c.init(Cipher.ENCRYPT_MODE,SecretKeySpec(key,"AES"),GCMParameterSpec(128,iv))
      c.updateAAD(generation)
      return iv+c.doFinal(secret)
    } finally { key.fill(0) }
  }
  private fun unwrap(rootKey:ByteArray,generation:ByteArray):ByteArray {
    val raw=readExact(envelope,60)
    val key=derive(rootKey,"envelope")
    try {
      val c=Cipher.getInstance("AES/GCM/NoPadding")
      c.init(Cipher.DECRYPT_MODE,SecretKeySpec(key,"AES"),GCMParameterSpec(128,raw.copyOfRange(0,12)))
      c.updateAAD(generation)
      return c.doFinal(raw.copyOfRange(12,60))
    } finally { key.fill(0) }
  }
  private fun verify(db:SQLiteDatabase,generation:ByteArray) {
    db.rawQuery("PRAGMA cipher_version",null).use { if(!it.moveToFirst() || it.getString(0).isNullOrBlank()) throw Hold() }
    db.rawQuery("PRAGMA cipher_integrity_check",null).use { if(it.moveToFirst()) throw Hold() }
    db.rawQuery("PRAGMA integrity_check",null).use { if(!it.moveToFirst() || it.getString(0)!="ok" || it.moveToNext()) throw Hold() }
    db.rawQuery("SELECT generation FROM fixture_identity",null).use {
      if(!it.moveToFirst() || !MessageDigest.isEqual(it.getBlob(0),generation) || it.moveToNext()) throw Hold()
    }
  }
  private fun <T> dbScope(secret:ByteArray,generation:ByteArray,create:Boolean,work:(SQLiteDatabase)->T):T {
    if(create) {
      if(!database.createNewFile()) throw Hold()
    } else {
      if(!database.isFile || database.length()<16) throw Hold()
      val header=ByteArray(16)
      java.io.DataInputStream(database.inputStream()).use { it.readFully(header) }
      if(com.negresco.finance.security.SqlCipherLabGuard.inspectExistingHeader(header) !=
        com.negresco.finance.security.SqlCipherLabFileVerdict.REQUIRE_NATIVE_KEYED_OPEN) throw Hold()
    }
    System.loadLibrary("sqlcipher")
    val flags=SQLiteDatabase.OPEN_READWRITE or (if(create) SQLiteDatabase.CREATE_IF_NECESSARY else 0)
    val copy=secret.copyOf()
    try { return SQLiteDatabase.openDatabase(database.absolutePath,copy,null,flags,null).use { db ->
      if(create) {
        db.beginTransaction()
        try {
          db.execSQL("CREATE TABLE fixture_identity(generation BLOB NOT NULL CHECK(length(generation)=16))")
          db.execSQL("INSERT INTO fixture_identity(generation) VALUES(?)",arrayOf<Any>(generation))
          db.setTransactionSuccessful()
        } finally { db.endTransaction() }
      }
      verify(db,generation)
      work(db)
    } } finally { copy.fill(0) }
  }

  fun provisionExplicitly(rootKey:ByteArray,stop:Stop=Stop.NONE):Status {
    // Fresh fixed namespace only. Any existing path, even incomplete, holds.
    if(rootKey.size!=32 || rootKey.all{it==0.toByte()}) throw Hold()
    if(!root.mkdir()) throw Hold()
    checkRoot()
    if(!lock.createNewFile()) throw Hold()
    return locked {
      if(root.list()?.toSet()!=setOf(lock.name)) throw Hold()
      val generation=ByteArray(16).also(random::nextBytes)
      writeNew(marker,markerBytes(rootKey,1,generation))
      if(stop==Stop.AFTER_PENDING) return@locked Status.PENDING
      val secret=ByteArray(32).also(random::nextBytes)
      try {
        writeNew(envelope,wrap(rootKey,generation,secret))
        if(stop==Stop.AFTER_ENVELOPE) return@locked Status.PENDING
        dbScope(secret,generation,true) { Unit }
        if(stop==Stop.AFTER_DATABASE) return@locked Status.PENDING
        writeNew(pending,markerBytes(rootKey,2,generation))
        Files.move(pending.toPath(),marker.toPath(),StandardCopyOption.ATOMIC_MOVE,StandardCopyOption.REPLACE_EXISTING)
        Status.VERIFIED_FIXTURE_ONLY
      } finally { secret.fill(0) }
    }
  }

  fun inspectExisting(rootKey:ByteArray):Status {
    if(!Files.exists(root.toPath(),java.nio.file.LinkOption.NOFOLLOW_LINKS)) return Status.EMPTY
    return locked {
      val (phase,generation)=parseMarker(rootKey)
      if(phase==1.toByte()) return@locked Status.PENDING
      val secret=unwrap(rootKey,generation)
      try { dbScope(secret,generation,false) { Unit };Status.VERIFIED_FIXTURE_ONLY }
      finally { secret.fill(0) }
    }
  }

  /** Fixed synthetic migration only, no generic DB callback leaves this class. */
  fun migrateFixture(rootKey:ByteArray,source:List<SecureFinancialMigrationM212.Entry>,
    stop:SecureFinancialMigrationM212.Stop=SecureFinancialMigrationM212.Stop.NONE):SecureFinancialMigrationM212.Receipt {
    val owned=SecureFinancialMigrationM212.snapshot(source)
    return locked {
      val (phase,generation)=parseMarker(rootKey)
      if(phase!=2.toByte()) throw Hold()
      val secret=unwrap(rootKey,generation)
      try {
        dbScope(secret,generation,false) { db -> SecureFinancialMigrationM212.copy(db,owned,stop) }
      } finally { secret.fill(0) }
    }
  }

  fun auditMigrationFixture(rootKey:ByteArray):FinancialAuthorityM213.Snapshot = locked {
    val (phase,generation)=parseMarker(rootKey)
    if(phase!=2.toByte()) throw Hold()
    val secret=unwrap(rootKey,generation)
    try {
      dbScope(secret,generation,false) { db ->
        val audit=SecureFinancialMigrationM212.auditExisting(db)
        FinancialAuthorityM213.Snapshot(
          generation.joinToString("") { "%02x".format(it.toInt() and 255) },
          audit.count,audit.balance,audit.digest)
      }
    } finally { secret.fill(0) }
  }

}
