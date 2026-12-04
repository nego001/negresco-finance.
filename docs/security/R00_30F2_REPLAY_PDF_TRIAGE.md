# R00.30F.2 — Triagem de 18 laboratórios de replay e PDF

Base d16bf71c81f207737d4683e14dfd89e841b07189. Triagem textual direta, sem execução. Os 18 workflows apresentam gatilhos push restritos a branches de lab e contents: read. Não foram encontradas referências diretas pesquisadas de publicação privilegiada. Dezesseis workflows referenciam downloads de APK histórico com SHA-256 fixado; quatro runs distintos. Sete workflows fazem upload de recibos/relatórios, não de APK explícito; conteúdo transitivo não validado. Um nome consultado retornou 404; corrigido pelo inventário Git para guardiao-candidate-release-v4-api26-scoped-four-pdf.yml, então inspecionado.

| Workflow (.yml) | Blob | Run histórico | Caminho de upload observado |
|---|---|---|---|
| guardiao-candidate-release-root-v4-sibling-audit-api28 | 807ffd6d7e9b30557f731d823bf0034698d5b7a9 | 43772274643 | none |
| guardiao-candidate-release-v4-api26-pdf-parity | 08dfacefdb8e17aa86a2bad7d77f8f0bd47a4428 | 43772274643 | none |
| guardiao-candidate-release-v4-api26-scoped-four-pdf | 5a2596e41581aea2c060bd5120c555275ba8d9ff | 43772274643 | none |
| guardiao-candidate-release-v4-scoped-four-pdf-api28 | b662127636113bb59c65b91829426d691b1d9677 | 43772274643 | none |
| guardiao-candidate-release-v4-scoped-triplet-api28 | d61904087c9c5dd2aea3c831f61f8cff113d8155 | 43772274643 | none |
| guardiao-candidate-release-v4-triple-clean-stress-api28 | f0f83ca790fb7cf288a810bf51250d1307db8043 | 43772274643 | none |
| guardiao-original-release-api28-retained-state-lab | 501b372269c19d5a6257770d9471e22f08a3f29c | 40617164086 | retained-state-receipts/ |
| guardiao-original-release-api28-same-process-lab | 13fb6d9ba168a9563a65d183e46e1a0c0dc0c009 | 40617164086 | same-process-receipts/ |
| guardiao-original-release-api28-two-cycle-lab | 17999c54716de4d94e663f08cf7e10fd4491fbdf | 40617164086 | two-cycle-receipts/ |
| guardiao-original-release-paired-replay-lab | 3cfdf321bfc91b415d38d1d4f781fde833532bf0 | 40617164086 | guardiao-android-real-pdf-text-receipt.json |
| guardiao-original-release-repeat-api28-lab | 9973a8787ad0a3adc9c71108c6f97423d981990f | 40617164086 | guardiao-android-real-pdf-text-receipt.json |
| guardiao-candidate-home-geometry-phase-probe | 8ca6f65cdf7057c6f0d8c859afb041fe2dba30f3 | 43752538618 | none |
| guardiao-v4-api28-six-independent-first-print | 57665d2faa664aac293ab3b2590680623d5e840e | 43772274643 | none |
| guardiao-v5-owned-uri-four-pdf-samepid-cross-api | e1a936acde271103d763f3e90b6cd46847482ecd | 43789332636 | none |
| guardiao-v5-owned-uri-pdf-cross-api | a24da17e49412df850817e8978920e2da0b05011 | 43789332636 | none |
| guardiao-pdf-multipage-emulator-lab | 8ea7911480d61a3d1518fcb9ab69da6184cacc97 | none | pdf-multipage-emulator-report.json |
| guardiao-pdf-pending-notice-ui-lab | d952e6f7d53ed69d5159232d4b7b9af90fefae05 | none | none |
| guardiao-pdf-ui-emulator-lab | 465b4cd43eed3106e58e1e43e64d77cbc82fc24f | 40617164086 | pdf-ui-emulator-report.json |

Cumulativo: 48/174 triados, 126 restantes. As três rotas explícitas de upload de APK já identificadas continuam abertas para contenção. Não presumir disponibilidade atual dos artefatos históricos nem validade atual de certificados. Sem CI, alteração de workflows, publicação, main ou QA; produção HOLD.
