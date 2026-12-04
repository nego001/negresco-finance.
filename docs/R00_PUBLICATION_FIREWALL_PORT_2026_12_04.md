# R00.30A — Porte inicial do firewall #85 (04/12/2026)

Base técnica a9501d6431182e19513a24df141ff41cccababc5; checkpoint anterior 3c0b25948840062f4b28ac8f609581712b824750. Main permanece e17e62073d506b1beadb1da6a04f435cad5a67dd. Branch separada integration/r00-consolidation-firewall-20261204, commit 402bcdcd50e55d0ca232b0ccc815bb0a99953f23, tree 9210aced3eec938fd3eb89d9fe8a2fced71b183f. Não é candidata homologada.

## Decisão de contenção
Workflow experimental Android com 2675 linhas conserva rota privilegiada de publicação, inputs stable_signing/publish_release, referências de credenciais e verificadores modernos; não copiar workflow antigo da main por cima nem perder os verificadores. Workflow OTA experimental ainda permite publicação manual com credencial. Substituir ambos por rotas deny-only na branch isolada. Android manual sem inputs, contents:read, único passo echo/exit 1, sem checkout, instalação, Gradle, credencial ou upload. OTA usa blob exato já integrado pela #85. Os dois originais ficam fora de .github/workflows como arquivos .txt inertes, preservar blobs sem alterar conteúdo. Nenhuma modificação do app, M148, M154, testes antigos ou 174 outros workflows. A configuração app.json versionada ainda é preview; não alegar APK embedded-only novo. Build QA intencionalmente bloqueado até migrar contratos.

## Verificação por API após criação
10/10 verificações estruturais: branch no SHA, main no SHA anterior, árvores completas, dois arquivos arquivados com blobs originais, OTA igual ao firewall main, Android deny-only, M148 idêntico, M154 idêntico, somente dois workflows alterados, apps/mobile sem alteração. Diff de seis caminhos:
- .github/workflows/android-apk.yml: 37762f746fa1615b859e342259a31c67f9b9895a
- .github/workflows/ota-preview.yml: b2aa3564dc8d6cb70b129db129c2bd091546977c
- tooling/android/fixtures/r00-publication-firewall/android-apk.yml.txt: 10e4c4ffca38f036b636a9bd96311ae3637c7210
- tooling/android/fixtures/r00-publication-firewall/ota-preview.yml.txt: 8f489a85e395e838db36b707f6c14c472aa02952
- tests/r00-publication-firewall-hold.test.mjs: quatro novos contratos, não executados
- docs/security/R00_CONSOLIDATION_FIREWALL_HOLD.md

Commit com [skip ci] deliberado para evitar execução de jobs antes de revisão; consulta por SHA retornou zero runs. Não é controle permanente, nem CI aprovada. Não executados npm test, Bash remoto, build, assinatura, instalação, download ou publicação. Contratos antigos exigem rota removida ou extraem verificadores do YAML ativo (android-signing, mobile-baseline, android-publish-compiled-ota-policy e outros). Incompatibilidade conhecida por inspeção, não contagem de falhas executadas. Migrar testes históricos para fixture inerte/verificador puro com equivalência, adicionar contratos reais deny-only e não enfraquecer assertions. Revisar 174 outros workflows: sem alegação de firewall global. #86 e demais P0 permanecem abertos. Próximo R00-MIGRATE-FIREWALL-CONTRACTS; R00 IN_PROGRESS, R01–R16 LOCKED, produção HOLD.
