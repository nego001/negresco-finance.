# R00.30B.1 — Migração inicial dos contratos históricos (04/12/2026)

Base: 402bcdcd50e55d0ca232b0ccc815bb0a99953f23. Produção HOLD; R00 IN_PROGRESS; R01–R16 LOCKED.

Os contratos abaixo passam a ler o snapshot histórico Android inerte, preservado pelo blob 10e4c4ffca38f036b636a9bd96311ae3637c7210. A transformação é reversível byte a byte: apenas comentário explicativo e substituição literal do caminho; nenhum assert, fixture funcional ou código de verificação removido. A suite r00-publication-firewall-hold.test.mjs permanece responsável pelos dois YAMLs ativos e pela integridade dos arquivos históricos. Aprovação histórica não equivale a proteção ativa.

| Arquivo | Referências migradas | Blob original |
|---|---:|---|
| tests/android-signing.test.mjs | 2 | 5a115a66b6360d81ad7b6e24aa47dd803b6cb261 |
| tests/mobile-baseline.test.mjs | 2 | 29bec11b5af1e5371b375c93b6e035776a1a4488 |
| tests/android-publish-compiled-ota-policy.test.mjs | 1 | b067ef5d3dddfd8db08fbb9b58d8d58e9edee310 |
| tests/android-ota-release-signing.test.mjs | 1 | 04f14ff8866763c24c3667f9ee2af6d283b2d706 |
| tests/android-apk-ci-permissions.test.mjs | 1 | cc0f4fc5ef63952f7fbf921c3d5eba547172edee |
| tests/android-no-debug-signed-publication.test.mjs | 1 | 1ff6cf055cd7189045051c1642c02eac8d7541c6 |
| tests/android-ota-runtime-override-firewall.test.mjs | 1 | 77afbd0a14d1a428d336649f63485cbf7b374ef0 |
| tests/android-readonly-release-policy-credential.test.mjs | 1 | f2a8029311c81dab2f9eacf9a77ecf9a898f8b29 |
| tests/android-publish-apk-identity.test.mjs | 1 | 59f9cd9d29469f4296d836902ca7b2bdcc8c9fdc |
| tests/android-publish-artifact-reverification.test.mjs | 1 | 1135632e65a72846e526912ad34f08edc2d44474 |
| tests/android-stable-npm-lock-gate.test.mjs | 1 | c0bbf0744ea36befc15686f402674fbef73b8f67 |

Migração parcial, sem execução de Node/Bash/Python e sem homologação. O inventário ainda não é exaustivo; revisar os testes restantes (inclusive OTA), os 174 demais workflows e suas dependências transitivas. Manter assinatura estável, compilação QA e publicação bloqueadas nas rotas substituídas; não alegar contenção global. Sem alteração de main, aplicativo, M148/M154, fixtures ou YAMLs ativos. CI deliberadamente não acionada nesta alteração enquanto rotas restantes não forem revisadas.
