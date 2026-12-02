# R00 — Revisão comportamental #6/#14, parte B (02/12/2026)

Base congelada a9501d6431182e19513a24df141ff41cccababc5; #6 HEAD 731e772ea5a9a363f2111c0c1913c628ec907fa6; #14 HEAD e9a0002a53f767b4ad793b14b40b30c61979b73a. Complementa parte A d8b63b9023a9947f68396ef2cf57d97f00ea6335. Revisão estática dos itens restantes, não homologação funcional.

## Workflows
| Arquivo | #6 blob | #14 blob | Base blob |
|---|---|---|---|
| android-apk.yml | 60f9f86c81472b707f27ee2673eb494fef181159 | a92116c3ab6e1872721cf74de787bf4b7ea80d5a | 10e4c4ffca38f036b636a9bd96311ae3637c7210 |
| ci.yml | d783e4833dd02f98270709fbacd7f0f8d17da6c9 | 9b481aa4a85d8ecf642f6dc973a575a2944d6e5a | a8bff6b004971fa9096872219a418ea58456c621 |

#6 global contents:write, publicação condicionada a dispatch main + publish_release. #14 global read, job publicador com write, assinatura estável condicionada ao dispatch main, publicador não exige stable_signing. Base global read, publicação exige dispatch main + publish_release + stable_signing; job publicador write. Verificação lockfile antes da instalação/segredos linhas 116–122, auditoria npm fail-closed 126–142, instalação bloqueada por lock 143–145 quando presente; verificação OTA antes de assinatura 253–265; bloqueio de gatilho inadequado 267–276. Criação draft/ uploads e finalização 2539–2622. Não interpretar controles como autorização. Base ainda contém referências a segredos de assinatura e job publicador; ota-preview.yml contém EXPO_TOKEN e eas-cli update manual. Firewall efetivo #85 somente na main e17e62073d506b1beadb1da6a04f435cad5a67dd. Antes de consolidar candidata, portar contenção seletiva: retirar capacidade de assinatura/publicação/OTA sob HOLD, manter lockfile, auditoria, checks de APK/ZIP, proveniência e testes offline, atualizar contratos que hoje esperam publicador. Não copiar workflow antigo sobre pipeline avançado nem executar dispatch.

CI: contents:read, push/PR, concurrency cancela revisão anterior; contracts inclui inventário npm, proveniência de inputs (não atestação), npm test, M217, M218 e M219; policyCheck e compilações Android preservadas. Três jobs de emulador condicionados a pull_request. Última CI da base 46802644122: 6 success e 3 skipped; exigir PR/candidata com execução real desses três antes de fechar R01/R03 conforme gates. M218 offline test explicitamente presente (linha 34), sem alegar resultado novo; #142 diferença de CI deve ser confirmada em sua revisão específica.

## Contratos e testes restantes
- android-readiness.test.mjs 6712fada → 380a3b1: exige revokeOnUnsafeRead em leituras contraditórias e presença de regressões de falha/ausência de registro.
- android-signing.test.mjs fd0c519 → 5a115a6; android-apk-ci-permissions.test.mjs bdd1d58 → cc0f4fc: publicação exige stable_signing, verificação sha256 strict e caminhos seguros. mobile-baseline.test.mjs 435ec8c → 29bec11: exige artifacts antes da publicação draft verificada. Contratos atuais não implementam HOLD global; adaptar conjuntamente quando portar firewall.
- Native-lock Android Gradle 195aef3 → b872898: minSdk 26 permanece, compileSdk 35, JDK17, runner AndroidJUnitRunner; BC 1.86 androidTest somente, distinto do BC 1.87 em SQLCipher lab. Conferir resolução real, SBOM e avisos em R03; versões não foram auditadas externamente neste turno.
- NativeLockCoordinatorTest.kt 6f904ee → 0bf9452: amplia harness SEC-05K de processos descartáveis, recuperação/rekey e checkpoints de interrupção; segredo sintético por stdin, limpeza antes de sair. Não prova durabilidade contra perda elétrica nem autoridade externa em produção.
- SuspendingNativeLockCoordinatorTest.kt d6e0b64 → b756cdf: 33→40 cenários declarados; 34 leitura falha, 35 ausente, 36 falha pós-prompt, 37 nova negativa, 38 prompt cancelado, 39 opt-out negado, 40 opt-out cancelado. Contagens de código, não execução nesta sessão.
- BiometricManualRealPromptInstrumentedTest.kt c74c419 → 7c68780: duas rotinas novas de append e commit/replay identificado, exigem negrescoBiometricManual=true, fixture limpa, BIOMETRIC_STRONG e biometria nova; não considerar aprovadas por CI comum.
- SyntheticBiometricSqlcipherManualQaActivity.kt 4f3d57f → 74bdafd: atividade sintética Debug evoluída com dois prompts, AAD após CryptoObject autenticado (#147), chave aleatória 32 bytes (não String), criação exclusiva de arquivo, leitura SQLCipher, verificação fixture e presets, limpeza de buffer controlado sem promessa sobre buffers nativos. QA físico candidato ainda pendente.
- Documento P0_1_ANDROID_RELEASE_BUNDLE_CONSISTENCY_V1.md 7cb5fef → a3d074e: limites por membro, rejeição symlink, especial, criptografia ZIP, LZMA e compressão >200:1; coerente com verificador/testes parte A.

## Matriz de regressão de revogação — R01, não executada
Pré-condição comum: fixture isolada, registro válido enabled/revision, sessão previamente autorizada, observador atrasado/controlado. Não usar biometria/dados reais neste harness. Verificar estado da sessão imediatamente após retorno/exception, sem snapshot ou Flow mascarando falta de revogação; leitura saudável posterior não pode restaurar grant antigo; novo prompt necessário. Estado durável deve permanecer protegido, inclusive marcador pending se commit chegou a ocorrer. Propagar CancellationException, sem retorno falso de sucesso.
| ID | Falha injetada | Resultado a demonstrar |
|---|---|---|
| LOCK-R01-01 | unlock: cancelamento em leitura anterior ao prompt | Sem grant anterior após cancelamento |
| LOCK-R01-02 | unlock: cancelamento em leitura posterior ao prompt | Sem grant anterior nem novo |
| LOCK-R01-03 | prepareDisableForLab: leitura inicial com erro ou ausência | HOLD, revogação imediata, sem escrita |
| LOCK-R01-04 | prepareDisableForLab: leitura inicial cancelada | Revogação, cancelamento propagado |
| LOCK-R01-05 | prepareDisableForLab: revisão concorrente / stale no update | Sem grant residual, sem sobrescrita de revisão |
| LOCK-R01-06 | prepareDisableForLab: falha de escrita antes de commit | Sem grant residual; registro protegido |
| LOCK-R01-07 | prepareDisableForLab: cancelamento durante escrita / commit incerto | Sem grant; reconciliação durável, nunca auto-desativar |
| LOCK-R01-08 | Lifecycle muda durante leitura/preparação e observador atrasado | Nenhum sucesso stale; opt-out pending permanece protegido |
Reutilizar testes 34–40 sem duplicar cobertura já existente. Confirmar hipótese por teste antes de alterar código; nenhuma vulnerabilidade provada nesta leitura. Qualquer correção exige controles positivos e negativos e CI no SHA exato.

## Disposição
Partes A/B classificam os grupos de divergências #6/#14, preservam evolução e registram lacunas para validação R01/R03. Não constituem auditoria semântica exaustiva de cada linha nem testes novos. Nenhum merge, build manual, APK, alteração de código ou produção. Próximo R00: #125 Guardião/PDF, depois #142/#145. R01–R16 permanecem LOCKED.
