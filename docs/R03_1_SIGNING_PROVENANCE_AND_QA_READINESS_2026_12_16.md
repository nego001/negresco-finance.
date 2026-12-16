# R03.1 — Assinatura Definitiva, Proveniência, SBOM CycloneDX 1.6 e Gate Fail-Closed `QA-01..40` (`P0-4/5/6`)

- **Data:** 16/12/2026
- **Projeto & Workspace:** Negresco Finance — `/home/negresco-os/Projetos/negresco-finance`
- **Branch de integração:** `integration/r00-consolidation-firewall-20261204`
- **Branch canônica reconciliada:** `audit/ordered-resumption-20261202` — SHA `5e7d5eefdb0b0e60ff0039edfcf77e7648b31825` (`PUSHED`)
- **Status dos gates:** `R00: DONE` | `R01: TECH_COMPLETE_EXTERNAL_QA_BLOCKED` | `R02: TECH_COMPLETE_EXTERNAL_BOUNDARY_PENDING` | `R03: IN_PROGRESS` | `R04–R16: LOCKED` | **Produção: `HOLD`**
- **Ambiente verificado:** `Linux 7.3.7-2-cachyos x86_64`, Node `v24.22.3`, Python `3.14.10`.

## 1. Ferramentas e artefatos existentes reaproveitados (sem criar laboratórios redundantes)
- `tooling/android/configure-release-signing.cjs` — patch Gradle para assinatura estável via variáveis de ambiente (zero segredos literais).
- `tooling/android/build_provenance_m219.py` — captura determinística do manifesto de fontes/entradas (exige working tree limpo).
- `tooling/android/npm_lock_inventory_m221.cjs` e `tooling/android/npm_lock_cyclonedx_sbom.cjs` — inventário do lockfile e SBOM CycloneDX 1.6 determinístico com verificação de hashes SHA-512.
- `tooling/android/verify_combined_apk_provenance.cjs` — vínculo SHA-256 entre lockfile e APK candidato.
- `tooling/android/verify_ota_release_signing.cjs` — verificação X.509 de assinatura de código para Expo OTA (proíbe OTA não assinado).
- `tooling/android/verify_release_apk_surface.py` — gate fail-closed contra vazamento de classes Debug/QA no APK Release.
- `docs/ANDROID_QA_V3.1.md` — roteiro físico completo `QA-01..40`.

## 2. Implementação entregue na R03.1
- **Criado:** `packages/security-core/src/release-signing-and-qa-gate-v1.mjs` (ESM puro zero `node:*`, portável Android/Linux/Windows/macOS):
  - `validateReleaseCertificateMetadata`: rejeita `CN=Android Debug`, SHA-256 histórico de debug (`fac61745...`), certificados expirados, algoritmos fracos (`SHA1withRSA`), custódia HSM/KMS não verificada e qualquer campo de chave privada/senha (`R03_SECRET_FIELD_FORBIDDEN`).
  - `validateArtifactProvenanceBundle`: exige `gitSha` 40-hex, hashes SHA-256 de proveniência (`M219`/`M221`), SBOM CycloneDX 1.6 e artefato, `apksignerVerified`, `releaseSurfaceClean`, `otaDisabled || otaCodeSigningVerified`, `#83` e `#86`.
  - `validateControlledCiVerdict`: exige 100% dos jobs qualificados em `SUCCESS` (`failedQualifiedJobs === 0`); rejeita explicitamente execuções parciais como `4/5` com `HTTP 429` (`R03_CI_NOT_FULLY_QUALIFIED`).
  - `validatePhysicalQaChecklist`: impõe todos os 40 itens `QA-01..40` em `PASS` no hardware físico real com `candidateArtifactSha256` idêntico ao artefato, rejeitando emulador/simulação (`R03_PHYSICAL_DEVICE_QA_REQUIRED`).
  - `evaluateReleaseReadiness`: consolida todos os validadores + os bloqueios externos pré-release em um veredito fail-closed (`HOLD_BLOCKED` vs. `QUALIFIED_FOR_OWNER_RELEASE_APPROVAL`) com auditoria somente metadados via `packages/audit-core/src/events.mjs`.
- **Criado:** `tests/r03-release-signing-and-qa-gate-v1.test.mjs` — testes negativos/adversariais, contrato sintético positivo e avaliação real do candidato atual usando `npm_lock_inventory_m221.cjs` + `npm_lock_cyclonedx_sbom.cjs` (`capture` + `verify` CycloneDX 1.6), confirmando que o candidato real permanece estritamente **`HOLD_BLOCKED`**.

## 3. Resultados reais verificados
- **Suíte direcionada R03 (`node --test tests/r03-release-signing-and-qa-gate-v1.test.mjs`):** **`3 passed / 0 failed / 0 skipped`** (`600,88 ms`).
- **Regressão completa do repositório (`PYTHONDONTWRITEBYTECODE=1 node --test tests/*.test.mjs`, `472` arquivos):** **`2.890 passed / 0 failed / 0 skipped / 0 cancelled`** (`49,73 s`).
- **Limpeza de `/tmp`:** confirmada (`0` diretórios temporários remanescentes).

## 4. Bloqueios obrigatórios mantidos abertos pré-release
1. **Homologação física Android (`QA-01..40` + `AndroidKeystoreOperationAuthorizerV1` + `AndroidSqlCipherVaultAdapterV1`)** em dispositivo real.
2. **Issues `#120` e `#126`** (Guardião / segurança nativa física Android) e **Issue `#83`** (auditoria definitiva de dependências para release).
3. **Execução nativa em host Windows real (DPAPI + Credential Manager) e host macOS real (Keychain Services).**
4. **Autoridade externa independente da R02** provisionada e verificada (`EXTERNAL_SERVICE_ENDPOINT_NOT_PROVISIONED` fail-closed).
5. **Validação definitiva `5/5` da CI controlada**, incluindo revalidação limpa de `native-lock-spike` (Run `48989221348` registrou `4/5 SUCCESS` + `FAILURE` por `HTTP 429` externo do Maven Central — NÃO declarado `5/5`).
6. **Cerimônia de certificado permanente de assinatura** (sem uso de chaves reais nem publicação sem autorização específica do proprietário).
