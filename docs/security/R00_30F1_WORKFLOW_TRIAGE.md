# R00.30F.1 — Triagem de 20 workflows prioritários

Base beb9a05fa5fe0aaca22891d653bfeaac7a955ca7. Inspeção textual direta, não execução nem auditoria transitiva. Todos os 20 têm gatilho push restrito a branch lab específica, diferente da consolidação. Nenhum apresentou os padrões pesquisados de publicação direta, secrets., contents: write ou id-token: write. Isso não prova ausência de publicação indireta.

| Workflow (.yml) | Superfície observada |
|---|---|
| forge-141-minimum-android-permissions | upload explícito APK release-mode de laboratório não revisado; download na revisão independente |
| forge-141-provenance-lab | upload/download de manifestos, lock e auditoria |
| forge-142-android-minimum-permissions | upload explícito APK release-mode de laboratório não revisado; download na revisão independente |
| guardiao-original-apk-provenance-lab | metadados de proveniência |
| guardiao-integrated-release-m150 | build/runtime; sem upload/download direto encontrado |
| guardiao-integrated-release-m151 | build/runtime; sem upload/download direto encontrado |
| guardiao-integrated-release-m152 | build/runtime; sem upload/download direto encontrado |
| guardiao-integrated-release-m153 | build/runtime; sem upload/download direto encontrado |
| guardiao-integration-candidate-m117 | build/runtime; sem upload/download direto encontrado |
| guardiao-integration-rehearsal-m138 | ensaio; sem upload/download direto encontrado |
| guardiao-contract-differential-m140 | diferencial; sem upload/download direto encontrado |
| guardiao-contract-evidence-m142 | diferencial; sem upload/download direto encontrado |
| guardiao-dependency-contract-migration-m143 | migração; sem upload/download direto encontrado |
| guardiao-tracked-integration-m149 | integração; sem upload/download direto encontrado |
| guardiao-candidate-release-api28-pdf-lab | download artefato preview run 43741679134 |
| guardiao-candidate-release-api28-same-pid-lab | download artefato preview run 43741679134 |
| guardiao-candidate-release-nav-v2-api28-same-pid-lab | download artefato preview run 43752538618 |
| guardiao-candidate-release-root-v3-api28-e2e | download artefato preview run 43763628055 |
| guardiao-candidate-release-root-v4-api28-e2e | download artefato preview run 43772274643 |
| mobile-npm-lock-review | upload lockfile, manifesto e auditoria |

Os dois novos uploads de APK, somados ao forge-141-android-candidate já localizado na R00.30B.2, formam três rotas conhecidas de disponibilização de binário via Actions (distintas de GitHub Releases). Não disparar labs; verificar controle de acesso, retenção, assinatura e proveniência e definir contenção antes de reabrir QA. Os cinco downloads usam artefatos históricos; não são nova publicação, mas dependem de cadeia de custódia. Não inferir disponibilidade atual dos artefatos. Revisar scripts e ações transitivas.

Contagem cumulativa: 30/174 triados; 144 restantes. Os 2 deny-only não entram no denominador. Nenhum workflow, app ou main alterado neste lote; CI não acionada deliberadamente. Produção HOLD.
