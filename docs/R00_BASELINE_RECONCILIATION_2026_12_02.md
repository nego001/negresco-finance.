# R00 — Reconciliação da base congelada

Data: 02/12/2026. Base técnica: `a9501d6431182e19513a24df141ff41cccababc5`. Auditoria anterior: `c376605f40d1bd7d743e60dfeaba060f8e9c2b5f`. Produção HOLD. Nenhum merge, APK, instalação, acesso a dados reais ou expansão autorizada.

## Inventário e limitações
- main: `0b751fddfac98ea9e27a01db92d3c7a7e1dd378b`; base técnica 2402 ahead/0 behind.
- Comparação retornou 300 arquivos (174 .github, 124 apps, 2 docs). Limite de retorno: não é inventário integral de mudanças. Exigir diff completo de árvores em clone autorizado antes de concluir R00.
- Paginação de branches: 100+100+100+100+3+0 = 403 entradas, cursor final nulo. Inventário nominal, não revisão de cada branch.
- Busca de PRs abertas: 100 recentes e 100 antigas, pelo menos 15 adicionais (#6,14,17,23,34–44). Pelo menos 115 identificadas, não total certificado. Busca separada de issues retornou 19 registros; preservar issues de segurança e backlog.
- CI AI-06.22, run 46802644122: contracts, authority-postgres-lab, sqlcipher-android-lab, native-lock-spike, native-lock-android-lab success; expo-native-diagnostic-compile in_progress; sqlcipher-android-emulator e native-lock-android-emulator skipped. 5/6 obrigatórios, não aprovação total. 2825/2825 contratos conforme auditoria anterior, não reexecutados neste passo.

## Comparação de PRs com a base técnica
Todos os 11 PRs abaixo são drafts não mesclados. Ahead/behind refere-se à base técnica em relação ao head da PR, não à main.

| PR | Ahead | Behind | Gate | Observação |
|---|---:|---:|---|---|
|136|504|0|R01|Storage nativo, ancestral|
|137|500|0|R01|Migração, ancestral|
|138|495|0|R02|Autoridade diagnóstica, ancestral|
|140|485|0|R01/R03|QA físico, ancestral|
|142|477|0|R03|Verificação de assinatura, ancestral|
|144|462|0|R03|Supply chain, ancestral|
|145|320|0|R01|Slice nativo Debug, ancestral|
|146|318|20|R01/R03|Divergência física, reconciliação pendente|
|147|318|0|R01|Correção AES-GCM, ancestral|
|148|303|2|R01|Divergência; dois blobs de correção iguais segundo auditoria anterior|
|149|272|0|R05/R06|Preview financeiro, ancestral|

Ancestralidade não demonstra integração funcional nem homologação no SHA atual.

## PR #146 — triagem de oito caminhos
Head `c6378c68db74c4f138bc5f838e4295df69a35769`; merge base `bcce4af35e77ca9800ee6003ff63969eebab91cc`. Lista de arquivos alterados obtida pela API paginada.

- `SyntheticBiometricSqlcipherManualQaActivity.kt`: blob idêntico `74bdafdfc587346ab4eec59f5b56a6e9eaf15eb8`.
- `SyntheticDebugPersistentFinanceActivity.kt`: diferente (PR `26d1c27b2a8d9fe2a9e0d6af25881d4325ec3910`, base `aff76149748fea108f7c4a3345789b67df5431f1`). Revisar diff sem sobrescrever melhorias posteriores.
- Seis caminhos legíveis no head da PR, mas não recuperados na consulta à base: `.github/workflows/phase1-physical-qa-apk.yml`, `docs/security/P0_PHASE1_PHYSICAL_QA_2026-11-30.md`, `tooling/android/phase1_physical_qa_apk.sh`, `tooling/android/phase1_qa_manifest.py`, `tooling/android/phase1_qa_manifest_test.py`, `tooling/android/phase1_qa_startup_smoke.sh`. Não presumir ausência definitiva sem verificar árvore/erro de acesso. Preservar evidência original e revisar ferramentas antes de portar; não disparar workflow de APK nesta etapa.

## Critérios R00 ainda abertos
- [x] SHA da base e main explicitados; escopo congelado.
- [x] Paginação nominal das branches encerrada.
- [ ] Inventário completo de arquivos e PRs, com divergências reconciliadas e evidências por SHA.
- [ ] PR #146: revisar caminhos não recuperados, atividade divergente e histórico exclusivo; decidir preservação/portabilidade por arquivo.
- [ ] CI obrigatória final AI-06.22, investigar falhas se houver.
- [ ] Atualizar mapa dos gates P0-1..6 e roadmap sem atribuir aprovação física de outro SHA.

R00 permanece ABERTO. R01 não iniciado. Próximo trabalho: reconciliação da PR #146 e inventário integral. Nenhum teste funcional novo, merge, release ou mudança de código realizado por este documento.

Fontes: [auditoria anterior](https://github.com/nego001/negresco-finance./commit/c376605f40d1bd7d743e60dfeaba060f8e9c2b5f), [CI](https://github.com/nego001/negresco-finance./actions/runs/46802644122), [PR 146](https://github.com/nego001/negresco-finance./pull/146), [PR 148](https://github.com/nego001/negresco-finance./pull/148), `docs/APP_RELEASE_READINESS_GATES.md` na base técnica.
