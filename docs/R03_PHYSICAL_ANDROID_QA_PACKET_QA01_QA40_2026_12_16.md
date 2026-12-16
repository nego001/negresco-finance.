# Negresco Finance — Pacote Operacional de Homologação Física Android (`QA-01..40` + `#120` + `#126`)

- **Data:** 2026-12-16
- **Gate ativo:** `R03` — Assinatura e homologação física (`P0-4/5/6`)
- **Subetapa:** `R03.2`
- **Referência canônica:** `docs/ANDROID_QA_V3.1.md`, `packages/security-core/src/release-signing-and-qa-gate-v1.mjs`
- **Estado de produção:** **`HOLD`** (este pacote prepara a homologação física; **não autoriza** assinatura permanente, distribuição de APK, OTA ou publicação).

---

## 1. Regra de Ouro e Pré-Condições Obrigatórias

1. **Dispositivo físico obrigatório:** A homologação `QA-01..40` **só pode ser executada em hardware Android físico real** (ex.: Samsung com biometria forte cadastrada e `FLAG_SECURE` verificável). Emuladores, testes unitários sintéticos e CI **não** substituem este pacote (`R03_PHYSICAL_DEVICE_QA_REQUIRED`).
2. **Zero dados financeiros reais:** Utilizar exclusivamente dados sintéticos (CPFs/CNPJs de teste, linhas digitáveis sintéticas, contas fictícias). Nunca capturar CPF real, conta bancária, chave privada, senha de keystore ou número de série bruto do aparelho (`raw_device_serial` é proibido).
3. **Vínculo estrito à mesma candidata:** Toda evidência deve vincular exatamente:
   - `platform`: `"android"`
   - `candidateGitSha`: SHA-1 completo (40 hex) do commit exato da candidata
   - `candidateArtifactSha256`: SHA-256 real (64 hex) do APK instalado
   - `signingCertificateSha256`: SHA-256 real (64 hex) do certificado permanente (nunca `CN=Android Debug` nem `fac61745dc0903786fb9ede62a962b399f7348f0bb6f899b8332667591033b9c`)
   - `deviceSerialHash`: SHA-256 (64 hex) do serial do aparelho (nunca o serial em texto claro)

---

## 2. Pré-Voo Somente Leitura (Antes de Instalar)

Executar sem instalar nem remover nenhum pacote:

1. **Verificação de integridade e superfície do APK candidato:**
   - `sha256sum <candidato-release.apk>` → conferir contra o manifesto de proveniência (`build_provenance_m219.py`).
   - `apksigner verify --verbose --print-certs <candidato-release.apk>` → confirmar `VERIFIES` e `signingCertificateSha256` permanente.
   - `python3 tooling/android/verify_release_apk_surface.py <candidato-release.apk>` → confirmar `PASS: assembled Release APK excludes known Debug-only QA components`.
   - `node tooling/android/verify_ota_release_signing.cjs apps/mobile/app.json` → confirmar `PASS: stable-release OTA policy embedded-only` ou `signed-ota` (nunca canal `preview` sem certificado).
2. **Pré-voo ADB somente leitura no aparelho físico:**
   - Em Windows: `tooling/windows/android-v31-readonly-preflight.ps1` (ver `docs/ANDROID_QA_V3.1.md`).
   - Em Linux/CachyOS (somente leitura):
     ```bash
     adb devices -l
     adb shell getprop ro.product.model
     adb shell getprop ro.build.version.release
     adb shell dumpsys package com.negresco.finance | grep -E "versionCode|versionName|signatures"
     ```
   - **Aviso de preservação de dados:** Se já houver APK anterior instalado com assinatura incompatível, **não desinstalar** antes de decidir o destino dos dados locais.

---

## 3. Formato Obrigatório de Evidência Estruturada (`release-signing-and-qa-gate-v1.mjs`)

Strings soltas como `"PASS"` são **rejeitadas fail-closed** (`R03_AUTHENTIC_EVIDENCE_REQUIRED`). Cada item `QA-01`..`QA-40` deve gerar um registro estruturado:

```json
{
  "status": "PASS",
  "evidenceRef": "qa-run-YYYYMMDD/QA-01-navegacao.log",
  "evidenceSha256": "<sha256-real-64-hex-do-arquivo-de-evidencia>",
  "recordedAtMs": 1797433200000,
  "deviceSerialHash": "<sha256-64-hex-do-serial-do-aparelho>",
  "isSynthetic": false
}
```

---

## 4. Matriz Operacional Completa `QA-01..40`

| Grupo | IDs | Escopo Verificado no Aparelho Físico | Evidência Obrigatória por Item |
| --- | --- | --- | --- |
| **Navegação & Preferências** | `QA-01`, `QA-02`, `QA-13`, `QA-14` | Alternância entre todas as telas sem crash; persistência de tema/preferências; ausência de operações bancárias reais ou IA online; estabilidade com/sem internet | Log de sessão anonimizado + SHA-256 de captura/gravação sem PII |
| **Guardião Local & Histórico** | `QA-03`, `QA-04`, `QA-05`, `QA-06`, `QA-07`, `QA-15`, `QA-16`, `QA-18` | Análise de `123` e 47 zeros; persistência após reinício sem linha digitável completa; filtro e limpeza de histórico; descarte de evidência antiga ao alterar boleto; limpeza ao trocar de aba | Log/export sanitizado + SHA-256 confirmando ausência de linha digitável completa |
| **Guardião CNPJ & PDF** | `QA-08`, `QA-09`, `QA-10`, `QA-11`, `QA-12`, `QA-17` | Mapa de evidências inicial "Não consultado"; consulta BrasilAPI com autorização explícita; cancelamento/offline sem travar; PDF sem CNPJ e com CNPJ sem vazar URL/CNPJ completo/linha digitável | PDF gerado (com dados sintéticos) + SHA-256 + inspeção textual confirmando zero vazamento |
| **Privacidade & `FLAG_SECURE`** | `QA-19`, `QA-20`, `QA-35`, `QA-36` | Limpeza de textos temporários na troca de aba/alternador; bloqueio efetivo de print/gravação/miniatura no Guardião e sob biometria ativa; liberação da tela Início após desativar biometria (Guardião permanece protegido) | Foto externa ou log de tentativa de captura bloqueada + SHA-256 (execução física obrigatória) |
| **Integridade, Assinatura & Upgrade** | `QA-21`, `QA-22`, `QA-23`, `QA-24`, `QA-38` | Pré-voo ADB somente leitura; conferência SHA-256 do APK; rejeição de Debug como release; **QA-24:** duas compilações com a mesma chave permanente atualizando sem perda de dados fictícios; comparação pré-upgrade read-only | Saída literal `apksigner` + `sha256sum` + relatório de upgrade entre builds sintéticos |
| **Biometria, Keystore & Ciclo de Vida** | `QA-25`, `QA-26`, `QA-27`, `QA-28`, `QA-29`, `QA-30`, `QA-31`, `QA-32`, `QA-33`, `QA-34`, `QA-37`, `QA-39`, `QA-40` | Bloqueio opcional inicial; ativação/desativação com biometria forte; bloqueio ao reabrir/segundo plano; rejeição de cancelamento/impressão errada; teste Keystore (gravar/ler/apagar + cancelamento + invalidação biométrica); ausência de segredos em logs; `inactive` vs `background` no prompt; diário `optout.v1=pending` sob interrupção abrupta (`QA-39`); leitura inicial interrompida (`QA-40`) | `logcat` sanitizado filtrado para `com.negresco.finance` + registro de transição de estados + SHA-256 |

---

## 5. Protocolo Dedicado para Pendências `#120` e `#126` (Obrigatório na Candidata Release Exata)

> **Contexto da Auditoria Mestre:** O marco histórico `M118` registrou 2/2 PDFs, dois retornos seguros e mesmo PID apenas em **Debug Android 9**, e `M149` integrou candidato e lock em branch isolada. **Não é permitido declarar `#120` ou `#126` encerradas** com base naquela evidência Debug.

### Procedimento obrigatório na candidata Release exata:
1. **Cenário `#120` (Retorno seguro após compartilhamento/PDF no Guardião + ciclo de vida):**
   - Com biometria forte ativa e `FLAG_SECURE` habilitado, executar análise sintética no Guardião e gerar **2 PDFs consecutivos** (`PDF #1` sem CNPJ e `PDF #2` com CNPJ sintético/autorizado).
   - Compartilhar/abrir o seletor de compartilhamento do Android e retornar ao Negresco Finance em ambas as execuções.
   - Registrar via `adb shell pidof com.negresco.finance` (somente leitura) antes e depois de cada retorno que:
     - o processo manteve estabilidade (ou, em caso de recriação pelo SO, retornou em estado bloqueado fail-closed sem expor conteúdo sensível);
     - ambos os retornos foram seguros (sem tela branca travada, sem vazamento de estado temporário, sem bypass do lock biométrico).
2. **Cenário `#126` (Lock nativo + `FLAG_SECURE` + transições `inactive`/`background` sob interrupção real):**
   - Durante o prompt biométrico e durante o retorno do compartilhamento de PDF, alternar para outro aplicativo (`background`) e retornar.
   - Confirmar que nenhum callback tardio desbloqueia a sessão, que a miniatura no alternador de apps permanece protegida (`FLAG_SECURE`) e que não há crash nem corrupção do estado do cofre.
3. **Evidência requerida para fechar `#120` e `#126`:**
   - Objeto `externalBlockers.issues120And126Evidence` com `status: "PASS"`, `candidateGitSha`, `evidenceRef`, `evidenceSha256`, `recordedAtMs` e `isSynthetic: false`, respaldado pelos logs `pidof`/`logcat` anonimizados da **candidata Release exata**.

---

## 6. Critério de Conclusão do Pacote

Este pacote **só será considerado concluído** quando:
- Todos os `40/40` itens (`QA-01..40`) tiverem evidência estruturada verificável (`isSynthetic: false`) em aparelho Android físico real;
- `#120` e `#126` forem revalidados na candidata Release exata;
- O resultado passar por `verifyAuthenticEvidenceBundle(...)` com `0` bloqueios no bloco `physicalQa` e `issues120And126Evidence`.
