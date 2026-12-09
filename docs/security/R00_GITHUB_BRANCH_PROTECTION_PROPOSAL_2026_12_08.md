# R00 — Auditoria de Proteções Efetivas no GitHub e Proposta de Rulesets (08/12/2026)

- **Status:** **PROPOSTA SOMENTE-LEITURA — NENHUMA CONFIGURAÇÃO ADMINISTRATIVA DO GITHUB FOI MODIFICADA.**
- **Repositório:** `nego001/negresco-finance.` (`visibility: public`, `default_branch: main`)
- **Observação:** `default_workflow_permissions = read`, `can_approve_pull_request_reviews = false`, `actions.sha_pinning_required = false`.

## 1. Estado efetivo auditado via API oficial do GitHub (08/12/2026)

| Branch | SHA observado | `protected` | Classic Branch Protection | Rulesets efetivos | Risco observado |
|---|---|---|---|---:|---|
| `main` | `e17e62073d50` | `false` | Ausente (`404`) | `0` | Firewall `#85` ativo no código (`android-apk.yml`/`ota-preview.yml` deny-only), mas sem proteção administrativa contra push direto, force push ou deleção |
| `integration/r00-consolidation-firewall-20261204` | `9207d10ffa6b` | `false` | Ausente (`404`) | `0` | Sem proteção administrativa contra force push ou deleção acidental |
| `docs/negresco-vision-ai-ecosystem-v1` | `177df8c2a89b` | `false` | Ausente (`404`) | `0` | **ALTO RISCO OPERACIONAL:** preserva `android-apk.yml` histórico com `on.push` (`apps/mobile/**`, `tests/mobile-baseline.test.mjs`, `.github/workflows/android-apk.yml`), `permissions: contents: write` e `gh release create/upload --clobber` sem guard `refs/heads/main` (`workflow_dispatch` está bloqueado pela `main`, mas qualquer `push` nesses paths dispararia o workflow antigo) |

## 2. Proposta 1 (Prioritária) — Congelar `docs/negresco-vision-ai-ecosystem-v1` preservando SHA `177df8c2`

Payload JSON pronto para criação via `POST /repos/nego001/negresco-finance./rulesets` **somente após aprovação explícita do proprietário**:

```json
{
  "name": "r00-freeze-historical-docs-vision-branch",
  "target": "branch",
  "enforcement": "active",
  "conditions": {
    "ref_name": {
      "include": ["refs/heads/docs/negresco-vision-ai-ecosystem-v1"],
      "exclude": []
    }
  },
  "rules": [
    { "type": "update" },
    { "type": "deletion" },
    { "type": "non_fast_forward" }
  ],
  "bypass_actors": []
}
```

- **Efeito:** impede qualquer push/update, force push ou exclusão da branch `docs/negresco-vision-ai-ecosystem-v1`, eliminando o risco de disparo acidental do `android-apk.yml` antigo e **preservando intacto o SHA original `177df8c2a89b0a5c762de54e51a43b8dd81d8757` e a PR #23**.

## 3. Proposta 2 (Recomendada) — Proteger `main` e impedir force push/deleção na branch de integração

1. **`main` (`r00-protect-main-hold`):** Ruleset `active` sobre `refs/heads/main` com regras `deletion`, `non_fast_forward` e `update` (ou `pull_request` com aprovação obrigatória), impedindo pushes diretos e force pushes na `main` durante o `HOLD`.
2. **`integration/r00-consolidation-firewall-20261204` (`r00-protect-integration-history`):** Ruleset `active` sobre `refs/heads/integration/r00-consolidation-firewall-20261204` com regras `deletion` e `non_fast_forward` (permite commits fast-forward normais dos gates R01+, mas bloqueia force push e exclusão acidental).

## 4. Aprovação necessária antes de aplicar
Nenhuma alteração administrativa foi feita no GitHub. Aguardando sua aprovação explícita indicando quais propostas deseja aplicar:
- **P1:** Aplicar Ruleset de congelamento (`update` + `deletion` + `non_fast_forward`) em `docs/negresco-vision-ai-ecosystem-v1` (preservando SHA `177df8c2`).
- **P2:** Aplicar Ruleset de proteção em `main` (`update` + `deletion` + `non_fast_forward`) e proteção anti-force-push/deleção em `integration/r00-consolidation-firewall-20261204`.
