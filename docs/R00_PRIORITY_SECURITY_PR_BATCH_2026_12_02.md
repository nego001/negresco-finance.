# R00 — Prioridade P0: comparação estrutural de 12 PRs (02/12/2026)

Base congelada a9501d6431182e19513a24df141ff41cccababc5. Todas as 12 PRs abertas, draft, não mescladas, pertencentes à cadeia ancestral conforme inventário mestre; confirmação de árvore recursiva completa para cada HEAD e base. Listas de arquivos completas, incluindo três páginas de #14 (283). Contagem por ocorrência PR/caminho, não arquivos únicos, percentual de produto ou cobertura funcional. Zero caminhos ausentes. CI indicada é histórica, conclusão do run success no HEAD consultado; não equivale a todos os jobs executados.

| PR | HEAD | Ocorrências | Iguais | Divergentes | CI histórica success | Gate de implementação/QA |
|---|---|---:|---:|---:|---:|---|
| #6 | 731e772ea5a9a363f2111c0c1913c628ec907fa6 | 65 | 51 | 14 | 39376392294 | R01/R03 |
| #14 | e9a0002a53f767b4ad793b14b40b30c61979b73a | 283 | 258 | 25 | 40070600259 | R01/R02/R03 |
| #125 | 0df39d87f53bc4dea41ba4e8eb68e62141c97e3c | 52 | 41 | 11 | 42380297322 | R01 |
| #136 | 0eacb6f8d0ec2037069de11ddc5441ef189d9ab8 | 3 | 2 | 1 | 46329873302 | R01 |
| #137 | 9ca8b9030fc2f4f5fc34f7ab7074da2ff14e2d84 | 4 | 2 | 2 | 46330117383 | R01/R02 |
| #138 | 04f0f5c25c0c7756ac0b06affb29414f0e0a82b2 | 5 | 5 | 0 | 46330500034 | R02 |
| #140 | 7c1cd1de928cd7ebe358bc67df0677ab5a734ec6 | 3 | 3 | 0 | 46332171616 | R01/R03 |
| #142 | f43afb79b69ec4b6de5552a4671c4e722ec18ff3 | 4 | 3 | 1 | 46332593674 | R03 |
| #144 | 2506fcdfdd1a684254e9e1de3143ee7bad808c67 | 9 | 9 | 0 | 46333961656 | R03 |
| #145 | 13e6d60f6ed5b504e2cc8c0cfed11dcea029612e | 44 | 34 | 10 | 46346210096 | R01 |
| #147 | bcce4af35e77ca9800ee6003ff63969eebab91cc | 2 | 1 | 1 | 46430358435 | R01 |
| #149 | bc0c644d1b0449311770d08b955414d973943ad5 | 19 | 19 | 0 | 46503242014 | R05/R06 |
| Total | | 493 | 428 | 65 | | |

## Disposições
- #138, #140, #144, #149: 36/36 ocorrências idênticas. Não reaplicar mudanças. #138 é autoridade local de teste, não autorização de produção; #140 QA opt-in não comprova biometria física; #144 evidência do grafo nativo não substitui auditoria atual de dependências; #149 insights sintéticos não comprovam persistência de metas, orçamento nem modelos preditivos.
- #136/#137: revisão textual comparativa dos dois arquivos Kotlin. M211 dbScope<T> mantém abertura/uso delimitado e acrescenta callback interno para migração fixa e auditoria, ambas condicionadas à fase 2; material secreto limpo no finally observado. M212 extrai verificação de receipt e acrescenta auditExisting somente leitura, que recalcula contagem/saldo/digest e valida recibo. Evolução compatível com M213, não prova ausência de regressões. Ambos permanecem em src/androidTest; não confundir com integração real. Validar concorrência, falhas, lifecycle, migração real e autoridade independente em R01/R02.
- #147: AAD dentro do callback autenticado já confirmado na reconciliação #146; atividade manual com blob igual, outra evoluída com fix preservado. QA físico da candidata atual pendente.
- #145: 10 diferenças nos formulários, painel, atividade e ledger sintéticos; #147/#148 cobrem parte da evolução, #149 acrescenta insights. Não substituir arquivos por versões antigas. Revisão comportamental completa e integração nativa pendentes.
- #142: diferença apenas CI.yml; checar que contrato offline de assinatura permanece executado, não inferir a partir de igualdade do verificador.
- #6/#14: maior parte igual, mas App.tsx, bridges, envelope, crash provider, Gradle, workflows e verificadores divergentes exigem revisão individual e verificação de critérios P0, sem aceitar versão antiga automaticamente. Firewall #85 já na main, ainda precisa porte seletivo à base candidata.
- #125: CI e várias execuções históricas verdes, mas run 42380293358 (same-process dois PDFs Release Android 9) failure no HEAD. Não apagar falha com sucesso de fresh cycles ou retained state. #120/#126 e validação PDF/mesmo PID da candidata continuam em R01.

## Próxima análise comportamental, sem pular gate
Priorizar #6/#14: bloqueio local, envelope e bridge nativa, Gradle, verificador de bundle e permissões da CI; depois #125 navegação/PDF, #142 CI, #145 ledger/painéis e diferenças remanescentes. Classificar cada divergência com evidência e critério de aceite; não declarar as 65 ocorrências resolvidas por presença. Em seguida completar as demais PRs/questões do inventário e consolidar candidata com contenção. R00 continua aberta, R01–R16 bloqueadas.

Nenhuma nova CI ou QA físico executado, nenhuma modificação de produto, merge, publicação ou alteração da main. A comparação de hashes e leitura dos dois arquivos M211/M212 não substituem testes. A lista de runs históricos inclui cancelamentos não contados como sucesso; #125 possui falha explícita acima.
