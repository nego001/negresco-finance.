/**
 * Negresco Finance — Platform Native Key Custody Providers V1 (R01.1)
 *
 * Implements strict fail-closed native key custody boundaries for:
 * - Linux: Freedesktop Secret Service via /usr/bin/secret-tool (libsecret, secret via stdin only)
 * - Windows: DPAPI (ProtectedData CurrentUser) + Windows Credential Manager (Advapi32 CredWriteW/CredReadW/CredDeleteW via stdin)
 * - macOS: Keychain Services (/usr/bin/security -i stdin batch mode, never exposing secrets in argv/ps)
 * - Android: Explicit native-only boundary descriptor (Android Keystore + BiometricPrompt.CryptoObject in Kotlin module)
 *
 * Security invariants:
 * - NEVER stores plaintext keys on disk.
 * - NEVER passes key material in command-line arguments (argv).
 * - ALWAYS fails closed when native OS custody is unavailable.
 */
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import {
  VaultErrorCode,
  VaultKeyCustodyBackend,
  VaultPlatform,
  VaultStorageError,
  assertValidAccountId,
} from '../native-vault-storage-contract-v1.mjs';

const KEY_BYTES = 32;
const HEX_64_RE = /^[0-9a-f]{64}$/;
const SERVICE_PREFIX = 'com.negresco.finance.vault';

function assertKeyHex(hex) {
  if (typeof hex !== 'string' || !HEX_64_RE.test(hex)) {
    throw new VaultStorageError(
      VaultErrorCode.KEY_CUSTODY_UNAVAILABLE,
      'Key material must be a strict 64-char lowercase hex 256-bit key'
    );
  }
}

export function generateVaultKeyMaterial() {
  return randomBytes(KEY_BYTES);
}

/**
 * Linux native key custody using Freedesktop Secret Service (libsecret / secret-tool).
 * Fails closed when /usr/bin/secret-tool or D-Bus session is unavailable.
 */
export class LinuxSecretServiceKeyProvider {
  constructor({
    binaryPath = '/usr/bin/secret-tool',
    platform = process.platform,
    env = process.env,
    runner = spawnSync,
  } = {}) {
    this.platform = platform;
    this.binaryPath = binaryPath;
    this.env = env;
    this.runner = runner;
    this.backend = VaultKeyCustodyBackend.LINUX_SECRET_SERVICE;
    this.plaintextFallbackAllowed = false;
  }

  #assertAvailable() {
    if (this.platform !== 'linux') {
      throw new VaultStorageError(
        VaultErrorCode.UNSUPPORTED_PLATFORM,
        'LinuxSecretServiceKeyProvider requires linux platform'
      );
    }
    if (!existsSync(this.binaryPath)) {
      throw new VaultStorageError(
        VaultErrorCode.KEY_CUSTODY_UNAVAILABLE,
        `secret-tool binary unavailable at ${this.binaryPath}; plaintext fallback forbidden`
      );
    }
    if (!this.env?.DBUS_SESSION_BUS_ADDRESS) {
      throw new VaultStorageError(
        VaultErrorCode.KEY_CUSTODY_UNAVAILABLE,
        'Linux Secret Service D-Bus session (DBUS_SESSION_BUS_ADDRESS) unavailable; plaintext fallback forbidden'
      );
    }
  }

  storeKey(accountId, keyBuffer) {
    assertValidAccountId(accountId);
    this.#assertAvailable();
    if (!Buffer.isBuffer(keyBuffer) || keyBuffer.length !== KEY_BYTES) {
      throw new VaultStorageError(VaultErrorCode.KEY_CUSTODY_UNAVAILABLE, '256-bit Buffer required');
    }
    const hex = keyBuffer.toString('hex');
    const res = this.runner(
      this.binaryPath,
      [
        'store',
        `--label=Negresco Finance Vault (${accountId})`,
        'service', SERVICE_PREFIX,
        'account', accountId,
        'purpose', 'sqlcipher-page',
      ],
      { input: `${hex}\n`, encoding: 'utf8', timeout: 10000, env: this.env }
    );
    if (res.status !== 0) {
      throw new VaultStorageError(
        VaultErrorCode.KEY_CUSTODY_UNAVAILABLE,
        `Linux Secret Service store failed (exit=${res.status}); plaintext fallback forbidden`
      );
    }
    return Object.freeze({ stored: true, backend: this.backend, accountId });
  }

  retrieveKey(accountId) {
    assertValidAccountId(accountId);
    this.#assertAvailable();
    const res = this.runner(
      this.binaryPath,
      ['lookup', 'service', SERVICE_PREFIX, 'account', accountId, 'purpose', 'sqlcipher-page'],
      { encoding: 'utf8', timeout: 10000, env: this.env }
    );
    if (res.status !== 0) {
      throw new VaultStorageError(
        VaultErrorCode.KEY_CUSTODY_UNAVAILABLE,
        `Linux Secret Service lookup failed (exit=${res.status})`
      );
    }
    const hex = (res.stdout || '').trim().toLowerCase();
    assertKeyHex(hex);
    return Buffer.from(hex, 'hex');
  }

  deleteKey(accountId) {
    assertValidAccountId(accountId);
    this.#assertAvailable();
    const res = this.runner(
      this.binaryPath,
      ['clear', 'service', SERVICE_PREFIX, 'account', accountId, 'purpose', 'sqlcipher-page'],
      { encoding: 'utf8', timeout: 10000, env: this.env }
    );
    if (res.status !== 0) {
      throw new VaultStorageError(
        VaultErrorCode.KEY_CUSTODY_UNAVAILABLE,
        `Linux Secret Service clear failed (exit=${res.status})`
      );
    }
    return Object.freeze({ deleted: true, backend: this.backend, accountId });
  }
}

/**
 * Windows native key custody using DPAPI (ProtectedData CurrentUser + account entropy)
 * persisted in Windows Credential Manager (Advapi32 CredWriteW / CredReadW / CredDeleteW).
 * Receives secret exclusively through stdin (never argv). Fails closed outside win32.
 */
export class WindowsDpapiCredentialProvider {
  constructor({
    powershellPath = 'powershell.exe',
    platform = process.platform,
    env = process.env,
    runner = spawnSync,
  } = {}) {
    this.platform = platform;
    this.powershellPath = powershellPath;
    this.env = env;
    this.runner = runner;
    this.backend = VaultKeyCustodyBackend.WINDOWS_DPAPI_CREDENTIAL_MANAGER;
    this.plaintextFallbackAllowed = false;
  }

  #assertWindows() {
    if (this.platform !== 'win32') {
      throw new VaultStorageError(
        VaultErrorCode.UNSUPPORTED_PLATFORM,
        'WindowsDpapiCredentialProvider requires win32 platform; plaintext fallback forbidden'
      );
    }
  }

  #targetName(accountId) {
    return `${SERVICE_PREFIX}:${accountId}:sqlcipher-page`;
  }

  buildDpapiCredentialScript(action, accountId) {
    assertValidAccountId(accountId);
    const target = this.#targetName(accountId);
    // Strict PowerShell 5.1+ script using DPAPI CurrentUser + Advapi32 Credential Manager P/Invoke.
    // Secret material is read from stdin only; never passed in argv or written to disk plaintext.
    return [
      "$ErrorActionPreference = 'Stop'",
      "Add-Type -AssemblyName System.Security",
      "Add-Type -TypeDefinition @'",
      "using System;",
      "using System.Runtime.InteropServices;",
      "public static class NegrescoCredMan {",
      "  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]",
      "  public struct CREDENTIAL {",
      "    public uint Flags; public uint Type; public string TargetName; public string Comment;",
      "    public System.Runtime.InteropServices.ComTypes.FILETIME LastWritten;",
      "    public uint CredentialBlobSize; public IntPtr CredentialBlob; public uint Persist;",
      "    public uint AttributeCount; public IntPtr Attributes; public string TargetAlias; public string UserName;",
      "  }",
      "  [DllImport(\"Advapi32.dll\", SetLastError = true, EntryPoint = \"CredWriteW\", CharSet = CharSet.Unicode)]",
      "  public static extern bool CredWrite([In] ref CREDENTIAL cred, [In] uint flags);",
      "  [DllImport(\"Advapi32.dll\", SetLastError = true, EntryPoint = \"CredReadW\", CharSet = CharSet.Unicode)]",
      "  public static extern bool CredRead(string target, uint type, uint flags, out IntPtr credPtr);",
      "  [DllImport(\"Advapi32.dll\", SetLastError = true, EntryPoint = \"CredDeleteW\", CharSet = CharSet.Unicode)]",
      "  public static extern bool CredDelete(string target, uint type, uint flags);",
      "  [DllImport(\"Advapi32.dll\", SetLastError = true)]",
      "  public static extern void CredFree([In] IntPtr buffer);",
      "}",
      "'@",
      `$target = '${target}'`,
      `$entropy = [Text.Encoding]::UTF8.GetBytes('${target}')`,
      action === 'store'
        ? [
            "$hex = [Console]::In.ReadToEnd().Trim()",
            "if ($hex -notmatch '^[0-9a-f]{64}$') { throw 'INVALID_KEY_HEX' }",
            "$raw = [Text.Encoding]::ASCII.GetBytes($hex)",
            "$protected = [Security.Cryptography.ProtectedData]::Protect($raw, $entropy, [Security.Cryptography.DataProtectionScope]::CurrentUser)",
            "$ptr = [Runtime.InteropServices.Marshal]::AllocHGlobal($protected.Length)",
            "try {",
            "  [Runtime.InteropServices.Marshal]::Copy($protected, 0, $ptr, $protected.Length)",
            "  $c = New-Object NegrescoCredMan+CREDENTIAL",
            "  $c.Type = 1; $c.TargetName = $target; $c.UserName = 'negresco-vault'",
            "  $c.CredentialBlobSize = [uint32]$protected.Length; $c.CredentialBlob = $ptr; $c.Persist = 2",
            "  if (-not [NegrescoCredMan]::CredWrite([ref]$c, 0)) { throw 'CRED_WRITE_FAILED' }",
            "} finally { [Array]::Clear($raw, 0, $raw.Length); [Runtime.InteropServices.Marshal]::FreeHGlobal($ptr) }",
          ].join('\n')
        : action === 'retrieve'
        ? [
            "$ptr = [IntPtr]::Zero",
            "if (-not [NegrescoCredMan]::CredRead($target, 1, 0, [ref]$ptr)) { throw 'CRED_NOT_FOUND' }",
            "try {",
            "  $c = [Runtime.InteropServices.Marshal]::PtrToStructure($ptr, [Type][NegrescoCredMan+CREDENTIAL])",
            "  $protected = New-Object byte[] $c.CredentialBlobSize",
            "  [Runtime.InteropServices.Marshal]::Copy($c.CredentialBlob, $protected, 0, $protected.Length)",
            "  $raw = [Security.Cryptography.ProtectedData]::Unprotect($protected, $entropy, [Security.Cryptography.DataProtectionScope]::CurrentUser)",
            "  try { [Console]::Out.Write([Text.Encoding]::ASCII.GetString($raw)) }",
            "  finally { [Array]::Clear($raw, 0, $raw.Length) }",
            "} finally { [NegrescoCredMan]::CredFree($ptr) }",
          ].join('\n')
        : "if (-not [NegrescoCredMan]::CredDelete($target, 1, 0)) { throw 'CRED_DELETE_FAILED' }",
    ].join('\n');
  }

  storeKey(accountId, keyBuffer) {
    assertValidAccountId(accountId);
    this.#assertWindows();
    if (!Buffer.isBuffer(keyBuffer) || keyBuffer.length !== KEY_BYTES) {
      throw new VaultStorageError(VaultErrorCode.KEY_CUSTODY_UNAVAILABLE, '256-bit Buffer required');
    }
    const script = this.buildDpapiCredentialScript('store', accountId);
    const res = this.runner(
      this.powershellPath,
      ['-NoProfile', '-NonInteractive', '-Command', script],
      { input: keyBuffer.toString('hex'), encoding: 'utf8', timeout: 15000, env: this.env }
    );
    if (res.status !== 0) {
      throw new VaultStorageError(
        VaultErrorCode.KEY_CUSTODY_UNAVAILABLE,
        `Windows DPAPI/Credential Manager store failed (exit=${res.status}); plaintext fallback forbidden`
      );
    }
    return Object.freeze({ stored: true, backend: this.backend, accountId });
  }

  retrieveKey(accountId) {
    assertValidAccountId(accountId);
    this.#assertWindows();
    const script = this.buildDpapiCredentialScript('retrieve', accountId);
    const res = this.runner(
      this.powershellPath,
      ['-NoProfile', '-NonInteractive', '-Command', script],
      { encoding: 'utf8', timeout: 15000, env: this.env }
    );
    if (res.status !== 0) {
      throw new VaultStorageError(
        VaultErrorCode.KEY_CUSTODY_UNAVAILABLE,
        `Windows DPAPI/Credential Manager retrieve failed (exit=${res.status})`
      );
    }
    const hex = (res.stdout || '').trim().toLowerCase();
    assertKeyHex(hex);
    return Buffer.from(hex, 'hex');
  }

  deleteKey(accountId) {
    assertValidAccountId(accountId);
    this.#assertWindows();
    const script = this.buildDpapiCredentialScript('delete', accountId);
    const res = this.runner(
      this.powershellPath,
      ['-NoProfile', '-NonInteractive', '-Command', script],
      { encoding: 'utf8', timeout: 15000, env: this.env }
    );
    if (res.status !== 0) {
      throw new VaultStorageError(
        VaultErrorCode.KEY_CUSTODY_UNAVAILABLE,
        `Windows DPAPI/Credential Manager delete failed (exit=${res.status})`
      );
    }
    return Object.freeze({ deleted: true, backend: this.backend, accountId });
  }
}

/**
 * macOS native key custody using Keychain Services (/usr/bin/security -i stdin batch mode).
 * Uses interactive stdin mode so secret material is NEVER exposed in argv/ps output.
 * Fails closed outside darwin.
 */
export class MacOsKeychainKeyProvider {
  constructor({
    binaryPath = '/usr/bin/security',
    platform = process.platform,
    env = process.env,
    runner = spawnSync,
  } = {}) {
    this.platform = platform;
    this.binaryPath = binaryPath;
    this.env = env;
    this.runner = runner;
    this.backend = VaultKeyCustodyBackend.MACOS_KEYCHAIN_SERVICES;
    this.plaintextFallbackAllowed = false;
  }

  #assertMacOs() {
    if (this.platform !== 'darwin') {
      throw new VaultStorageError(
        VaultErrorCode.UNSUPPORTED_PLATFORM,
        'MacOsKeychainKeyProvider requires darwin platform; plaintext fallback forbidden'
      );
    }
  }

  storeKey(accountId, keyBuffer) {
    assertValidAccountId(accountId);
    this.#assertMacOs();
    if (!Buffer.isBuffer(keyBuffer) || keyBuffer.length !== KEY_BYTES) {
      throw new VaultStorageError(VaultErrorCode.KEY_CUSTODY_UNAVAILABLE, '256-bit Buffer required');
    }
    const hex = keyBuffer.toString('hex');
    const batchCmd = `add-generic-password -U -s ${SERVICE_PREFIX} -a ${accountId} -w ${hex}\n`;
    const res = this.runner(this.binaryPath, ['-i'], {
      input: batchCmd,
      encoding: 'utf8',
      timeout: 10000,
      env: this.env,
    });
    if (res.status !== 0) {
      throw new VaultStorageError(
        VaultErrorCode.KEY_CUSTODY_UNAVAILABLE,
        `macOS Keychain store failed (exit=${res.status}); plaintext fallback forbidden`
      );
    }
    return Object.freeze({ stored: true, backend: this.backend, accountId });
  }

  retrieveKey(accountId) {
    assertValidAccountId(accountId);
    this.#assertMacOs();
    const res = this.runner(
      this.binaryPath,
      ['find-generic-password', '-s', SERVICE_PREFIX, '-a', accountId, '-w'],
      { encoding: 'utf8', timeout: 10000, env: this.env }
    );
    if (res.status !== 0) {
      throw new VaultStorageError(
        VaultErrorCode.KEY_CUSTODY_UNAVAILABLE,
        `macOS Keychain lookup failed (exit=${res.status})`
      );
    }
    const hex = (res.stdout || '').trim().toLowerCase();
    assertKeyHex(hex);
    return Buffer.from(hex, 'hex');
  }

  deleteKey(accountId) {
    assertValidAccountId(accountId);
    this.#assertMacOs();
    const res = this.runner(
      this.binaryPath,
      ['delete-generic-password', '-s', SERVICE_PREFIX, '-a', accountId],
      { encoding: 'utf8', timeout: 10000, env: this.env }
    );
    if (res.status !== 0) {
      throw new VaultStorageError(
        VaultErrorCode.KEY_CUSTODY_UNAVAILABLE,
        `macOS Keychain delete failed (exit=${res.status})`
      );
    }
    return Object.freeze({ deleted: true, backend: this.backend, accountId });
  }
}

/**
 * Android key custody boundary descriptor.
 * Raw key bytes NEVER enter JavaScript on Android; all wrapping/unwrapping and
 * BiometricPrompt.CryptoObject operations execute exclusively inside the Kotlin
 * negresco-finance-security module.
 */
export const AndroidKeystoreBridgeDescriptor = Object.freeze({
  platform: VaultPlatform.ANDROID,
  backend: VaultKeyCustodyBackend.ANDROID_KEYSTORE_BIOMETRIC,
  jsKeyMaterialExposureForbidden: true,
  plaintextFallbackAllowed: false,
  nativeModule: 'NegrescoFinanceSecurityV1',
  kotlinContract: 'apps/mobile/modules/negresco-finance-security/android/src/main/java/com/negresco/finance/security/NativeVaultStorageContractV1.kt',
  kotlinDebugAdapter: 'apps/mobile/modules/negresco-finance-security/android/src/debug/java/com/negresco/finance/security/AndroidSqlCipherVaultAdapterV1.kt',
});

/**
 * Explicit in-memory-only key provider strictly for automated mechanism tests
 * (never persists to disk, explicitly labeled EPHEMERAL_TEST_INJECTED_ONLY so
 * it can NEVER masquerade as physical OS key custody).
 */
export class EphemeralTestKeyProvider {
  #keys = new Map();

  constructor() {
    this.backend = VaultKeyCustodyBackend.EPHEMERAL_TEST_INJECTED_ONLY;
    this.plaintextFallbackAllowed = false;
    this.isProductionCustody = false;
  }

  storeKey(accountId, keyBuffer) {
    assertValidAccountId(accountId);
    if (!Buffer.isBuffer(keyBuffer) || keyBuffer.length !== KEY_BYTES) {
      throw new VaultStorageError(VaultErrorCode.KEY_CUSTODY_UNAVAILABLE, '256-bit Buffer required');
    }
    this.#keys.set(accountId, Buffer.from(keyBuffer));
    return Object.freeze({ stored: true, backend: this.backend, accountId });
  }

  retrieveKey(accountId) {
    assertValidAccountId(accountId);
    const k = this.#keys.get(accountId);
    if (!k) {
      throw new VaultStorageError(VaultErrorCode.KEY_CUSTODY_UNAVAILABLE, `No ephemeral test key for ${accountId}`);
    }
    return Buffer.from(k);
  }

  deleteKey(accountId) {
    assertValidAccountId(accountId);
    const k = this.#keys.get(accountId);
    if (k) {
      k.fill(0);
      this.#keys.delete(accountId);
    }
    return Object.freeze({ deleted: true, backend: this.backend, accountId });
  }

  clearAll() {
    for (const k of this.#keys.values()) k.fill(0);
    this.#keys.clear();
  }
}
