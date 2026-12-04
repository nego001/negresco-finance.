# R00.20 — Procedência Forge e permissões Android #94/#95/#97–#99 (04/12/2026)

Base congelada a9501d6431182e19513a24df141ff41cccababc5; checkpoint e0b4e7d3991060ba5b8fbe905f67ac2d07eeaa76. Cinco PRs Draft, HEADs conferidos, árvores não truncadas, listas de arquivos completas. Contagem por ocorrência PR/caminho.

| PR | HEAD | Ocorrências | Iguais | Divergentes | Ausentes |
|---|---|---:|---:|---:|---:|
| #94 | b54475517a832d9f9c6abcfee5b204f8dc955b04 | 4 | 4 | 0 | 0 |
| #95 | 102fcd55ee5f06d87c9d9e3b97b02196bb098295 | 4 | 4 | 0 | 0 |
| #97 | fcd193b1d865c99c25cdff4fa480be38de6ffc50 | 4 | 1 | 3 | 0 |
| #98 | 55cccf495d2667c38dd677c2b87a70b0fbfb40c0 | 4 | 1 | 0 | 3 |
| #99 | 59a789ed3328fdd754eddeee8f995c29d9938c56 | 5 | 4 | 1 | 0 |
| Total | | 21 | 14 | 4 | 3 |

Ausentes da #98:
- .github/workflows/forge-142-provenance-lab.yml
- docs/security/P0_1_FORGE_142_REGISTRY_PROVENANCE.md
- tests/forge-142-registry-provenance.test.mjs

## Revisão focada de controles
- #94/#95: todos os caminhos idênticos. forge_141_registry_provenance.cjs valida SHA-512 do tarball frente ao lock, igualdade de lib/rsa.js instalado e upstream pinado 8a917370ec51731e817c2d547b7329a58f8210af, invariantes textuais DER e snapshot de audit zero. #95 vincula APK/Hermes e prova de origem. Resultados históricos do APK corrigido referem-se ao SHA 0deb789, não transferir automaticamente ao HEAD ou base.
- #97: workflow idêntico; app.json, teste e verificador evoluíram. Base bloqueia SYSTEM_ALERT_WINDOW, WRITE_EXTERNAL_STORAGE, READ_EXTERNAL_STORAGE e READ_MEDIA_IMAGES, em vez de apenas duas. verify_compiled_minimum_permissions.py a93968b88f3bc21ee44cf336671311a482efc88f exige INTERNET/USE_BIOMETRIC, analisa AXML e rejeita permissões proibidas, nomes duplicados, valores não literais, manifestos duplicados e entradas inseguras. android-apk.yml chama verificador no produtor linha 322 e usa inspeção aapt no download linhas 533–539. Não constitui allowlist completa, análise de permissões concedidas ou QA funcional. Preservar quatro bloqueios; não restaurar app.json antigo.
- #98: verificador forge_142_registry_provenance.cjs d5410b1bd065ff62f0ab6cf831923c2c3e69a6ca idêntico, também incluído na #99. Workflow independente, doc e teste específico ausentes. Verifica SHA-512, igualdade de lib/rsa.js e lib/pem.js com fontes do commit 7928054627d93ab8c0216b756246e8ca8d62a93e, invariantes de DER e conversão PEM para string, audit zero. Teste funcional PEM Buffer é etapa do workflow, não do verificador de bytes. Preservar a história e contratos negativos, portar para a versão exata atual em vez de restaurar laboratório de resolução antiga.
- #99: workflow, doc, inventário APK e verificador provenance idênticos; teste divergente. Workflow 1.4.2 executa npm ci sem ignore-scripts no produtor (linha 40) e com ignore-scripts no independente (186), npm pack --ignore-scripts, fontes upstream pinadas, PEM Buffer sintético, verificações de rede/backup/permissões/OTA e inventário. Não copiar esse fluxo de instalação para QA moderno: M148 exige npm ci --ignore-scripts e adapter pinado. Inventário histórico fixa 56 .so/3 DEX e preview; não usar como política geral. Prova de dois arquivos upstream não autentica toda a biblioteca; não é assinatura de tag, attestation ou prova de ausência de malware. Parser de audit antigo menos estrito que gate #71; preservar verificador estrito atual e validar origem dos insumos.

## Evidência histórica
- #94 run 40459439860: 2/2 jobs success (lista reconsultada).
- #97 run 40521152774: 2/2 jobs success; log independente 122253964027 confirma origem, APK/Hermes, HTTPS-only, backup e ausência de overlay/escrita legada.
- #98 run 40533936692: 2/2 jobs success; log 122294280594 confirma PEM Buffer sintético ABC e reprodução independente de procedência 1.4.2.
- #99 run 40549362782: 2/2 jobs success, log 122353342040 confirma procedência, PEM Buffer, APK/Hermes, rede, backup e duas permissões antigas; CI 40549371936 9/9 success, job 122348919845 1110 pass/0 fail/0 skipped. APK unsigned OTA preview, Debug, não candidata embedded-only. Comparação 718/720 entradas iguais entre #97/#99 consta no relato PR, não reexecutada. Não baixar APK novamente nem inferir execução Forge no Android.
- Lock ativo: única entrada node-forge 1.4.4, registry HTTPS, SHA-512 declarado, 762 pacotes. M135 run 45736752784, job 139631722660 em 26/11/2026: logs confirmam SHA256 f66d6fd261dea4c82332bf0499058a039774da9dcaa77a6e3c30934e702a7c28, 762 componentes, total zero, seis consumidores Expo e smokes Metro, sem APK. M137 registra reconstrução exata do blob 3ecd2e62032db0e8724ab3d5aa117e08b922ad4c, M149 registra sua integração rastreada. É evidência histórica do mesmo lock, não auditoria atual nem verificação da tag/tarball 1.4.4. Não encerrar #83.

## Critérios de porte
1. Verificar procedência 1.4.4 do tarball exato e commit upstream confiável, equivalência de fontes relevantes e regressões RSA/PEM com entradas sintéticas, sem downgrade, com instalação M148. Preservar fixtures e registro #98; revisar se cobertura equivalente moderna já existe antes de introduzir duplicação.
2. Executar audit atual no lock exato e preservar contagens/erro sem supressão; diferenciar risco de host e Android. Não extrapolar audit histórico zero.
3. Preservar bloqueios de quatro permissões, verificar manifesto compilado, inventário completo de permissões/componentes/exported, rede/backup, assinatura Debug e OTA desativada da candidata; testar PDF e URI em Android antigos e físico. Não inferir funcionalidade de ausência de permissões.
4. Manter #83/#86/#93/#98 e #120/#126 pendentes; próximo #100–#105, depois demais PRs conforme fila.

Nenhum novo teste, npm audit, build, instalação, release, merge, EAS, assinatura ou alteração de código do produto. R00 ativa; produção HOLD. Revisão estrutural e focada, não equivalência semântica integral.
