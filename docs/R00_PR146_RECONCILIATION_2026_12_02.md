# R00 — Reconciliação da PR #146 e homologação pós-merge #85

02/12/2026. Produção HOLD, R00 ativa. Nenhuma alteração em main ou base experimental nesta sessão.

## Firewall #85
main e17e62073d506b1beadb1da6a04f435cad5a67dd. Runs 46805035199 e 46805035229 concluídos success no SHA exato. Build passou inspeção Expo, desativação OTA na cópia descartável, assinatura Debug e preservação de artifacts. Etapa de negação de assinatura estável skipped porque não solicitada; não contar como teste executado. 23 releases/76 assets observados, sem nova release. Issue #86 permanece aberta, proteção de outras rotas e porte à candidata não concluídos.

## PR #146 — classificação dos oito caminhos
HEAD c6378c68db74c4f138bc5f838e4295df69a35769, draft, não mesclada. Base técnica a9501d6431182e19513a24df141ff41cccababc5. Árvores recursivas completas sem truncamento. Não fazer merge indiscriminado.

| Caminho | Situação | Disposição |
|---|---|---|
| SyntheticBiometricSqlcipherManualQaActivity.kt | Blob igual 74bdafdfc587346ab4eec59f5b56a6e9eaf15eb8 | Não duplicar |
| SyntheticDebugPersistentFinanceActivity.kt | PR 26d1c27b2a8d9fe2a9e0d6af25881d4325ec3910; base aff76149748fea108f7c4a3345789b67df5431f1 | Correção AAD já presente na base: callback onAuthenticationSucceeded linha 396, identidade do cipher linha 400, updateAAD linha 402. Preservar lógica de cancelamento posterior; não substituir arquivo inteiro. |
| docs/security/P0_PHASE1_PHYSICAL_QA_2026-11-30.md | Ausente na base | Arquivado na branch de auditoria com blob original 820aee436e5edff46217b9d18ab387e417a246aa; evidência histórica, não homologação do novo SHA |
| .github/workflows/phase1-physical-qa-apk.yml | Ausente | Preservar na PR original; não ativar. Trigger e referência de branch fixos. Requalificar na candidata R01/R03. |
| tooling/android/phase1_physical_qa_apk.sh | Ausente | Preservar histórico; script exige ancestral bcce4af e igualdade de apps/mobile, branch antiga; precisa adaptação revisada para nova candidata. Overlay de captura restrito ao Debug isolado; não portar para produção. |
| tooling/android/phase1_qa_manifest.py | Ausente | Reutilizar após revisão e testes R01/R03: pacote isolado, Debug, backup e OTA desativados, sem INTERNET, atividade privada. |
| tooling/android/phase1_qa_manifest_test.py | Ausente | Reutilizar com parser, testar no contexto da candidata. |
| tooling/android/phase1_qa_startup_smoke.sh | Ausente | Revisar antes de portar: duas cláusulas elif kind==central (segunda inalcançável); após tocar native e sair do loop, reutiliza XML anterior e toca de novo. Não afirmar que causou falha, mas eliminar toque duplicado e validar estado atual. Capturas/logcat/XML somente em emulador descartável sintético. |

## Evidências exatas
- HEAD #146: CI 46482033781 9/9 success; build QA 46482033834 success. V6/build17 SHA 0f86ef21df9deb99f1350320e03e644fdc91de53: CI 46459529701 9/9, build 46459529603 success, static 46459529677 success.
- Relato físico V6 preservado integralmente: CRUD, reabertura, saldo sintético, PDF retry, privacidade observada. Ressalvas: identidade do APK instalado não vinculada independentemente, force-stop controlado, cancelamento biométrico, PDF vazio inicial, migração e anti-rollback pendentes. Não extrapolar CI emulador ou relato físico para a base atual.

## Decisão
Oito caminhos classificados, fix AAD localizado, documento histórico recuperado sem modificar bytes. Cinco arquivos de ferramenta/workflow continuam pendentes de adaptação e homologação na candidata nos gates R01/R03; nenhum workflow ativado ou código de produção modificado. PR #146 continua Draft; não fechar nem dizer totalmente integrada. Próximo item #148, depois #17 e #23. R00 aberta. Nenhum novo teste funcional ou físico executado nesta sessão; verificação de código por leitura.
