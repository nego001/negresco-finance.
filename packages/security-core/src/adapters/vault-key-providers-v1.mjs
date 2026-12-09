/**
 * Negresco Finance — Platform Native Key Custody Providers V1 (R01.1, hardened in R01.2)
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
 * - R01.2: key material is handled exclusively as Buffers (no immutable JS strings):
 *   hex encoding/decoding is done byte-wise into Buffers that are zeroed after use,
 *   child-process stdin/stdout are Buffers, stderr is never logged or surfaced.
 * - R01.2: every provider reports `executionMode` — 'native-os-process' only when the
 *   real OS binary is spawned; injected runners are labelled 'injected-simulation'
 *   and can never count as native execution or physical QA.
 */
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import {
  AuthorizationAssurance,
  VaultAuthMechanism,
  VaultErrorCode,
  VaultKeyCustodyBackend,
  VaultPlatform,
  VaultStorageError,
  assertValidAccountId,
} from '../native-vault-storage-contract-v1.mjs';

const KEY_BYTES = 32;
const SERVICE_PREFIX = 'com.negresco.finance.vault';
const HEX_ALPHABET = Buffer.from('0123456789abcdef', 'ascii');

export const ProviderExecutionMode = Object.freeze({
  NATIVE_OS_PROCESS: 'native-os-process',
  INJECTED_SIMULATION: 'injected-simulation',
  IN_MEMORY_TEST_ONLY: 'in-memory-test-only',
});

/** Byte-wise lowercase hex encoding into a Buffer (caller must zero the result). */
export function hexEncodeToBuffer(keyBuf) {
  if (!Buffer.isBuffer(keyBuf)) {
    throw new VaultStorageError(VaultErrorCode.KEY_CUSTODY_UNAVAILABLE, 'Buffer required');
  }
  const out = Buffer.alloc(keyBuf.length * 2);
  for (let i = 0; i < keyBuf.length; i += 1) {
    out[2 * i] = HEX_ALPHABET[keyBuf[i] >> 4];
    out[2 * i + 1] = HEX_ALPHABET[keyBuf[i] & 0x0f];
  }
  return out;
}

function nibble(c) {
  if (c >= 0x30 && c <= 0x39) return c - 0x30;
  if (c >= 0x61 && c <= 0x66) return c - 0x61 + 10;
  if (c >= 0x41 && c <= 0x46) return c - 0x41 + 10;
  return -1;
}

/**
 * Strict 256-bit hex decoder working on raw bytes (no intermediate JS string).
 * Accepts surrounding whitespace only. Zeroes partial output on failure.
 */
export function hexDecodeKeyStrict(asciiBuf) {
  if (!Buffer.isBuffer(asciiBuf)) {
    throw new VaultStorageError(VaultErrorCode.KEY_CUSTODY_UNAVAILABLE, 'Key output must be a Buffer');
  }
  let start = 0;
  let end = asciiBuf.length;
  const ws = c => c === 0x20 || c === 0x0a || c === 0x0d || c === 0x09;
  while (start < end && ws(asciiBuf[start])) start += 1;
  while (end > start && ws(asciiBuf[end - 1])) end -= 1;
  if (end - start !== KEY_BYTES * 2) {
    throw new VaultStorageError(
      VaultErrorCode.KEY_CUSTODY_UNAVAILABLE,
      'Key material must be a strict 64-char hex 256-bit key'
    );
  }
  const out = Buffer.alloc(KEY_BYTES);
  for (let i = 0; i < KEY_BYTES; i += 1) {
    const hi = nibble(asciiBuf[start + 2 * i]);
    const lo = nibble(asciiBuf[start + 2 * i + 1]);
    if (hi < 0 || lo < 0) {
      out.fill(0);
      throw new VaultStorageError(VaultErrorCode.KEY_CUSTODY_UNAVAILABLE, 'Key material contains non-hex bytes');
    }
    out[i] = (hi << 4) | lo;
  }
  return out;
}

function zeroResult(res) {
  if (res && Buffer.isBuffer(res.stdout)) res.stdout.fill(0);
  if (res && Buffer.isBuffer(res.stderr)) res.stderr.fill(0);
}

function assertKeyBuffer(keyBuffer) {
  if (!Buffer.isBuffer(keyBuffer) || keyBuffer.length !== KEY_BYTES) {
    throw new VaultStorageError(VaultErrorCode.KEY_CUSTODY_UNAVAILABLE, '256-bit Buffer required');
  }
}

export function generateVaultKeyMaterial() {
  return randomBytes(KEY_BYTES);
}

function executionModeFor(runner) {
  return runner === spawnSync ? ProviderExecutionMode.NATIVE_OS_PROCESS : ProviderExecutionMode.INJECTED_SIMULATION;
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
    this.vaultPlatform = VaultPlatform.LINUX;
    this.authMechanism = VaultAuthMechanism.LINUX_SECRET_SERVICE_SESSION;
    this.plaintextFallbackAllowed = false;
    this.executionMode = executionModeFor(runner);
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
    assertKeyBuffer(keyBuffer);
    const hex = hexEncodeToBuffer(keyBuffer);
    const input = Buffer.concat([hex, Buffer.from('\n', 'ascii')]);
    hex.fill(0);
    let res;
    try {
      res = this.runner(
        this.binaryPath,
        [
          'store',
          `--label=Negresco Finance Vault (${accountId})`,
          'service', SERVICE_PREFIX,
          'account', accountId,
          'purpose', 'sqlcipher-page',
        ],
        { input, timeout: 10000, env: this.env, windowsHide: true }
      );
    } finally {
      input.fill(0);
    }
    const status = res?.status;
    zeroResult(res);
    if (status !== 0) {
      throw new VaultStorageError(
        VaultErrorCode.KEY_CUSTODY_UNAVAILABLE,
        `Linux Secret Service store failed (exit=${status}); plaintext fallback forbidden`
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
      { timeout: 10000, env: this.env, windowsHide: true }
    );
    try {
      if (res?.status !== 0) {
        throw new VaultStorageError(
          VaultErrorCode.KEY_CUSTODY_UNAVAILABLE,
          `Linux Secret Service lookup failed (exit=${res?.status})`
        );
      }
      const out = Buffer.isBuffer(res.stdout) ? res.stdout : Buffer.from(String(res.stdout || ''), 'ascii');
      try {
        return hexDecodeKeyStrict(out);
      } finally {
        out.fill(0);
      }
    } finally {
      zeroResult(res);
    }
  }

  probeCustody(accountId) {
    const k = this.retrieveKey(accountId);
    k.fill(0);
    return Object.freeze({ available: true, backend: this.backend, executionMode: this.executionMode });
  }

  deleteKey(accountId) {
    assertValidAccountId(accountId);
    this.#assertAvailable();
    const res = this.runner(
      this.binaryPath,
      ['clear', 'service', SERVICE_PREFIX, 'account', accountId, 'purpose', 'sqlcipher-page'],
      { timeout: 10000, env: this.env, windowsHide: true }
    );
    const status = res?.status;
    zeroResult(res);
    if (status !== 0) {
      throw new VaultStorageError(
        VaultErrorCode.KEY_CUSTODY_UNAVAILABLE,
        `Linux Secret Service clear failed (exit=${status})`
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
    this.vaultPlatform = VaultPlatform.WINDOWS;
    this.authMechanism = VaultAuthMechanism.WINDOWS_DPAPI_CURRENT_USER;
    this.plaintextFallbackAllowed = false;
    this.executionMode = executionModeFor(runner);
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
            // Read raw stdin bytes (no PowerShell string for the secret).
            "$stdin = [Console]::OpenStandardInput()",
            "$raw = New-Object byte[] 64",
            "$read = 0",
            "while ($read -lt 64) { $n = $stdin.Read($raw, $read, 64 - $read); if ($n -le 0) { break }; $read += $n }",
            "if ($read -ne 64) { [Array]::Clear($raw, 0, $raw.Length); throw 'INVALID_KEY_LENGTH' }",
            "foreach ($b in $raw) { if (-not (($b -ge 48 -and $b -le 57) -or ($b -ge 97 -and $b -le 102))) { [Array]::Clear($raw, 0, $raw.Length); throw 'INVALID_KEY_HEX' } }",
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
            // Write raw bytes to stdout (no intermediate PowerShell string).
            "  try { $out = [Console]::OpenStandardOutput(); $out.Write($raw, 0, $raw.Length); $out.Flush() }",
            "  finally { [Array]::Clear($raw, 0, $raw.Length) }",
            "} finally { [NegrescoCredMan]::CredFree($ptr) }",
          ].join('\n')
        : "if (-not [NegrescoCredMan]::CredDelete($target, 1, 0)) { throw 'CRED_DELETE_FAILED' }",
    ].join('\n');
  }

  storeKey(accountId, keyBuffer) {
    assertValidAccountId(accountId);
    this.#assertWindows();
    assertKeyBuffer(keyBuffer);
    const script = this.buildDpapiCredentialScript('store', accountId);
    const input = hexEncodeToBuffer(keyBuffer);
    let res;
    try {
      res = this.runner(
        this.powershellPath,
        ['-NoProfile', '-NonInteractive', '-Command', script],
        { input, timeout: 15000, env: this.env, windowsHide: true }
      );
    } finally {
      input.fill(0);
    }
    const status = res?.status;
    zeroResult(res);
    if (status !== 0) {
      throw new VaultStorageError(
        VaultErrorCode.KEY_CUSTODY_UNAVAILABLE,
        `Windows DPAPI/Credential Manager store failed (exit=${status}); plaintext fallback forbidden`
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
      { timeout: 15000, env: this.env, windowsHide: true }
    );
    try {
      if (res?.status !== 0) {
        throw new VaultStorageError(
          VaultErrorCode.KEY_CUSTODY_UNAVAILABLE,
          `Windows DPAPI/Credential Manager retrieve failed (exit=${res?.status})`
        );
      }
      const out = Buffer.isBuffer(res.stdout) ? res.stdout : Buffer.from(String(res.stdout || ''), 'ascii');
      try {
        return hexDecodeKeyStrict(out);
      } finally {
        out.fill(0);
      }
    } finally {
      zeroResult(res);
    }
  }

  probeCustody(accountId) {
    const k = this.retrieveKey(accountId);
    k.fill(0);
    return Object.freeze({ available: true, backend: this.backend, executionMode: this.executionMode });
  }

  deleteKey(accountId) {
    assertValidAccountId(accountId);
    this.#assertWindows();
    const script = this.buildDpapiCredentialScript('delete', accountId);
    const res = this.runner(
      this.powershellPath,
      ['-NoProfile', '-NonInteractive', '-Command', script],
      { timeout: 15000, env: this.env, windowsHide: true }
    );
    const status = res?.status;
    zeroResult(res);
    if (status !== 0) {
      throw new VaultStorageError(
        VaultErrorCode.KEY_CUSTODY_UNAVAILABLE,
        `Windows DPAPI/Credential Manager delete failed (exit=${status})`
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
    this.vaultPlatform = VaultPlatform.MACOS;
    this.authMechanism = VaultAuthMechanism.MACOS_KEYCHAIN_AUTH;
    this.plaintextFallbackAllowed = false;
    this.executionMode = executionModeFor(runner);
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
    assertKeyBuffer(keyBuffer);
    const hex = hexEncodeToBuffer(keyBuffer);
    const input = Buffer.concat([
      Buffer.from(`add-generic-password -U -s ${SERVICE_PREFIX} -a ${accountId} -w `, 'ascii'),
      hex,
      Buffer.from('\n', 'ascii'),
    ]);
    hex.fill(0);
    let res;
    try {
      res = this.runner(this.binaryPath, ['-i'], {
        input,
        timeout: 10000,
        env: this.env,
      });
    } finally {
      input.fill(0);
    }
    const status = res?.status;
    zeroResult(res);
    if (status !== 0) {
      throw new VaultStorageError(
        VaultErrorCode.KEY_CUSTODY_UNAVAILABLE,
        `macOS Keychain store failed (exit=${status}); plaintext fallback forbidden`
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
      { timeout: 10000, env: this.env }
    );
    try {
      if (res?.status !== 0) {
        throw new VaultStorageError(
          VaultErrorCode.KEY_CUSTODY_UNAVAILABLE,
          `macOS Keychain lookup failed (exit=${res?.status})`
        );
      }
      const out = Buffer.isBuffer(res.stdout) ? res.stdout : Buffer.from(String(res.stdout || ''), 'ascii');
      try {
        return hexDecodeKeyStrict(out);
      } finally {
        out.fill(0);
      }
    } finally {
      zeroResult(res);
    }
  }

  probeCustody(accountId) {
    const k = this.retrieveKey(accountId);
    k.fill(0);
    return Object.freeze({ available: true, backend: this.backend, executionMode: this.executionMode });
  }

  deleteKey(accountId) {
    assertValidAccountId(accountId);
    this.#assertMacOs();
    const res = this.runner(
      this.binaryPath,
      ['delete-generic-password', '-s', SERVICE_PREFIX, '-a', accountId],
      { timeout: 10000, env: this.env }
    );
    const status = res?.status;
    zeroResult(res);
    if (status !== 0) {
      throw new VaultStorageError(
        VaultErrorCode.KEY_CUSTODY_UNAVAILABLE,
        `macOS Keychain delete failed (exit=${status})`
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
  kotlinDebugAuthorizer: 'apps/mobile/modules/negresco-finance-security/android/src/debug/java/com/negresco/finance/security/AndroidKeystoreOperationAuthorizerV1.kt',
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
    this.executionMode = ProviderExecutionMode.IN_MEMORY_TEST_ONLY;
  }

  storeKey(accountId, keyBuffer) {
    assertValidAccountId(accountId);
    assertKeyBuffer(keyBuffer);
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

  probeCustody(accountId) {
    const k = this.retrieveKey(accountId);
    k.fill(0);
    return Object.freeze({ available: true, backend: this.backend, executionMode: this.executionMode });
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

/**
 * Desktop attestor (Linux/Windows/macOS): issuance requires a REAL native custody
 * round-trip (Secret Service lookup / DPAPI unprotect / Keychain lookup) for the
 * account. Assurance is OS_USER_SESSION_CUSTODY: it proves the OS user session
 * can unlock the custody item, NOT per-operation user presence. Destructive
 * operations therefore remain blocked in production on desktop until a verified
 * presence mechanism (Windows Hello / macOS LocalAuthentication / polkit) exists.
 */
export class KeyCustodyPresenceAttestor {
  #keyProvider;

  constructor({ keyProvider, allowSimulation = false } = {}) {
    if (!keyProvider || typeof keyProvider.probeCustody !== 'function') {
      throw new VaultStorageError(VaultErrorCode.KEY_CUSTODY_UNAVAILABLE, 'Key provider with probeCustody required');
    }
    const simulated = keyProvider.executionMode !== ProviderExecutionMode.NATIVE_OS_PROCESS;
    if (simulated && !allowSimulation) {
      throw new VaultStorageError(
        VaultErrorCode.INVALID_AUTHORIZATION,
        'Custody attestor requires a native OS process provider (simulation/in-memory providers rejected)'
      );
    }
    this.#keyProvider = keyProvider;
    this.assurance = simulated ? AuthorizationAssurance.SYNTHETIC_TEST_ONLY : AuthorizationAssurance.OS_USER_SESSION_CUSTODY;
    this.authMechanism = simulated
      ? VaultAuthMechanism.SYNTHETIC_TEST_MECHANISM_ONLY
      : (keyProvider.authMechanism || VaultAuthMechanism.SYNTHETIC_TEST_MECHANISM_ONLY);
    this.isProductionEvidence = !simulated;
  }

  async attest({ accountId, signal = null } = {}) {
    if (signal?.aborted) {
      throw new VaultStorageError(VaultErrorCode.OPERATION_CANCELLED, 'Aborted before custody attestation');
    }
    const probe = this.#keyProvider.probeCustody(accountId);
    if (!probe || probe.available !== true) {
      throw new VaultStorageError(VaultErrorCode.KEY_CUSTODY_UNAVAILABLE, 'Custody probe failed');
    }
    return Object.freeze({
      verified: true,
      assurance: this.assurance,
      evidence: `custody-roundtrip:${this.#keyProvider.backend}:${probe.executionMode}`,
    });
  }
}
