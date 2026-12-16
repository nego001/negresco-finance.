# R03.2 — Endurecimento do Gate de Release, Auditoria `#83`, Qualificação de Verificadores e Pacote QA-01..40

- **Data:** 2026-12-16
- **Gate ativo:** `R03` — Assinatura e homologação física (`P0-4/5/6`)
- **Subetapa:** `R03.2` (base `b9866b52d89a6ae8195aed9afd960bb7f25bf33d`)
- **Ambiente local:** Linux CachyOS `7.3.7-2-cachyos x86_64`, Node `v24.22.3`, Python `3.14.10`, OpenSSL `4.1.1`
- **Estado de produção:** **`HOLD`** (nenhuma chave real usada, nenhum APK/OTA/release publicado, `main` preservada sob Ruleset `29075727`, `R04–R16 LOCKED`).

---

## 1. Endurecimento do `release-signing-and-qa-gate-v1.mjs` (Itens 1–8)

Arquivo atualizado: `packages/security-core/src/release-signing-and-qa-gate-v1.mjs` (ESM puro, zero `node:*`, `RELEASE_GATE_SCHEMA_VERSION = 2`):

1. **Separação estrutural vs. autenticidade:** `validateReleaseMetadataStructure(...)` valida apenas formato/coerência; `verifyAuthenticEvidenceBundle(...)` exige evidências autênticas (`isSynthetic === false`, `evidenceOrigin === 'authentic_verifier'`).
2. **Bloqueio de booleanos soltos, hashes fictícios e fixtures sintéticas:** `validateEvidenceRecord(...)` rejeita booleanos declarados pelo chamador (`R03_AUTHENTIC_EVIDENCE_REQUIRED`); `assertNonFictitiousHexDigest(...)` rejeita digests repetidos (`aaaa...`), sequenciais (`01234567...`, `deadbeef...`) ou de baixa entropia (< 8 dígitos hex distintos); qualquer `isSynthetic === true` gera `R03_SYNTHETIC_EVIDENCE_FORBIDDEN`.
3. **Integração com verificadores existentes:** criada a ponte Node `packages/security-core/src/adapters/r03-evidence-verifiers-v1.mjs` executando `configure-release-signing.cjs`, `verify_ota_release_signing.cjs`, `verify_release_apk_surface.py` e `npm_lock_cyclonedx_sbom.cjs` e emitindo `EvidenceRecordV1` com `isSynthetic` honesto.
4. **Vínculo estrito à mesma candidata (`R03_CANDIDATE_BINDING_MISMATCH`):** cruza `platform`, `gitSha`, `artifactSha256`, `signingCertificateSha256`, CI e QA físico (incluindo `deviceSerialHash`).
5. **Validação individual dos 5 jobs obrigatórios da CI:** `contracts`, `expo-native-diagnostic-compile`, `sqlcipher-android-lab`, `native-lock-spike`, `native-lock-android-lab` verificados por nome, `conclusion === 'success'`, `commitSha`, `completedAtMs`, repositório canônico `nego001/negresco-finance.`, workflow `.github/workflows/*.yml`, `ref` e `runEmulators === false`.
6. **Evidências verificáveis para `QA-01..40`:** strings `'PASS'` soltas são rejeitadas; exige objeto estruturado `{ status: 'PASS', evidenceRef, evidenceSha256, recordedAtMs, deviceSerialHash, isSynthetic: false }` para cada um dos 40 itens.
7. **Separação de prontidão técnica, autorização do proprietário e permissão de publicação:** `evaluateReleaseReadiness` retorna `structuralValidation`, `technicalReadiness`, `ownerAuthorization` e `publicationPermission`. Com `policy.productionHold !== false` (padrão `true`), `publicationPermission.allowed` é **sempre `false`** (`R03_PRODUCTION_HOLD_ACTIVE`, `status = HOLD_BLOCKED`) independentemente dos demais resultados.
8. **Endurecimento temporal, algoritmos por plataforma e rejeição recursiva de segredos:** `assertNoForbiddenSecretFieldsDeep` percorre objetos/arrays aninhados (com proteção contra ciclos) rejeitando campos secretos (`keystorePassword`, `private_key`, `raw_device_serial`, etc.) e cabeçalhos PEM privados; janela temporal exige margem mínima de 30 dias, skew máximo de 5 min e limite de vida útil por plataforma; algoritmos validados em `ALLOWED_SIGNING_ALGORITHMS_BY_PLATFORM`.

---

## 2. Auditoria Definitiva de Dependências — Issue `#83` (Item 9)

Distinção explícita entre **Inventário SBOM** e **Análise Real de Vulnerabilidades** sobre `apps/mobile/package-lock.json` (`SHA-256: f66d6fd261dea4c82332bf0499058a039774da9dcaa77a6e3c30934e702a7c28`):

| Verificação | Ferramenta | Resultado Literal (16/12/2026) | Papel |
| --- | --- | --- | --- |
| **Inventário SBOM** | `tooling/android/npm_lock_cyclonedx_sbom.cjs` | CycloneDX `1.6`, **`762`** componentes, `sbomSha256: f2aef122daea732bdd4d2dbe3db03c4df59e815cfea66774410ba30f6a0dea0a` | Inventário determinístico (**não** analisa CVEs) |
| **Análise Real de CVEs** | `npm --prefix apps/mobile audit --package-lock-only --json` | **`19` pacotes afetados:** **`1 critical`**, **`1 high`**, `16 moderate`, `1 low`, `0 info` (`node-forge@1.4.4`: **0 advisories**) | Veredito de vulnerabilidades reais |

### Raízes reais identificadas pelo `npm audit` (16/12/2026)
1. **`cross-spawn` (CRITICAL + 2 HIGH):** `GHSA-ghv9-86vm-4v8m`, `GHSA-m6qr-m48x-3xhh`, `GHSA-w3gc-668g-rf8f` (command/argument injection no Windows em `>=7.0.0 <7.1.1`).
2. **`tar` (HIGH, 23 advisories em `<8.0.0`/`<8.0.2`):** symlink escape, PAX header forgery e OOM DoS (`GHSA-mhqm-9wj8-w7r4`, `GHSA-mpg7-vg3p-wc3m`, `GHSA-7c32-79xj-j3jp`, etc.).
3. **`glob` (MODERATE, 2 advisories em `<=14.0.5`):** `GHSA-qxr8-q827-836c`, `GHSA-c6wh-w8c3-cv3g` (propaga por 16 pacotes Expo/React Native/tooling).
4. **`minimatch` (LOW):** `GHSA-3924-r96c-gp9w`.
5. **`node-forge@1.4.4`:** `NODE_FORGE_IN_AUDIT: false` (0 advisories atuais na versão `1.4.4`, confirmando a nota da auditoria mestre).

**Veredito da Issue `#83`:** **ABERTA / BLOQUEADA** para release estável até remediação controlada de `cross-spawn` (CRITICAL) e `tar` (HIGH) com reauditoria do lockfile e da árvore Expo/React Native.

---

## 3. Qualificação dos Verificadores com Material Sintético (Item 10)

Executado via `tests/r03-release-signing-and-qa-gate-v1.test.mjs` usando exclusivamente arquivos temporários sintéticos em `/tmp` (limpos após a execução, zero chaves reais):

- **`configure-release-signing.cjs`:** PASS — patch em `build.gradle` sintético injeta `negrescoStableRelease` usando apenas `System.getenv(...)`, zero segredos literais no arquivo Gradle, keystore sintético criado com modo `0600`, marcado `isSynthetic: true`.
- **`verify_ota_release_signing.cjs`:**
  - Positivo `embedded-only` (`updates.enabled: false`): PASS.
  - Positivo `signed-ota` (certificado X.509 RSA-2048 sintético gerado via OpenSSL em `/tmp`, canal `production`, endpoint pinado): PASS.
  - Negativo sobre o `apps/mobile/app.json` real do repositório (canal `preview` sem certificado): **BLOQUEADO** conforme esperado (`BLOCK: unsigned Expo OTA stable release: enabled stable OTA requires only the production update channel`).
- **`verify_release_apk_surface.py`:**
  - Positivo (ZIP sintético limpo com `classes.dex` e `AndroidManifest.xml`): PASS.
  - Negativo (ZIP sintético contaminado com `SyntheticBiometricManualQaActivity`): **BLOQUEADO** (`SEC05 BLOCK`).

---

## 4. Pacote Operacional de Homologação Física Android (Item 11)

Preparado em `docs/R03_PHYSICAL_ANDROID_QA_PACKET_QA01_QA40_2026_12_16.md`, cobrindo pré-voo read-only, formato obrigatório de evidência estruturada (`isSynthetic: false`, `deviceSerialHash`), todos os 40 itens `QA-01..40` e o protocolo dedicado de revalidação das pendências `#120` e `#126` na candidata Release exata.

---

## 5. Resultados Literais dos Testes Locais

- **Suíte direcionada R03.2 (`PYTHONDONTWRITEBYTECODE=1 node --test tests/r03-release-signing-and-qa-gate-v1.test.mjs`):**
  `tests 4 | pass 4 | fail 0 | skipped 0 | duration_ms 421.50`
- **Regressão completa (`PYTHONDONTWRITEBYTECODE=1 node --test tests/*.test.mjs`):**
  `tests 2891 | pass 2891 | fail 0 | skipped 0 | duration_ms 60701.72`
- **Limpeza de temporários:** `/tmp/negresco-r03-qual-*` inexistente; `tooling/android/__pycache__` removido.

---

## 6. Bloqueios Obrigatórios Mantidos Abertos (Pré-Release)

1. **Issue `#83` (Dependências):** `1 critical` (`cross-spawn`) e `1 high` (`tar`) abertos no `apps/mobile/package-lock.json` atual.
2. **OTA `apps/mobile/app.json`:** ainda configurado no canal `preview` sem certificado X.509 de produção.
3. **Homologação física Android (`QA-01..40` + `#120`/`#126`)** em dispositivo real.
4. **Execução nativa Windows (`win32` DPAPI/CredMan) e macOS (`darwin` Keychain).**
5. **Autoridade externa independente da R02** (`EXTERNAL_SERVICE_ENDPOINT_NOT_PROVISIONED`).
6. **Validação definitiva `5/5` da CI controlada** (`native-lock-spike` a ser revalidado no commit da R03.2).
7. **Cerimônia da chave permanente de assinatura** (nenhuma chave real configurada) e **Produção em `HOLD`**.
