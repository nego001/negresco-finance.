# R00.30B.2 — Triagem inicial de rotas remanescentes (04/12/2026)

Base inspecionada: e33ca7e98963702959305819f229f916d28cf958. Inventário Git sem truncamento: 176 workflows, dos quais 2 deny-only e 174 remanescentes. Triagem textual direta de 10/174 remanescentes, não auditoria transitiva nem homologação.

| Workflow | Blob | Escopo observado |
|---|---|---|
| ci.yml | a8bff6b004971fa9096872219a418ea58456c621 | push/PR; token read; seis uploads de evidência/inventário/testes; execução transitiva ainda não qualificada |
| mobile-check.yml | 63cc6894c1a838378d1ce660b28ca43476f39247 | push/PR por caminho; token read |
| guardiao-distribution-rehearsal-m159.yml | 1ed3cea1109efe543a5a9acedba6a624bb2bb45b | push de branch de lab específica; incompatibilidade com firewall |
| guardiao-integrated-release-m154.yml | 263fcb04339e73490d3c04adc3009d6d26f1f491 | push de lab específica; token read |
| guardiao-integrated-release-m157.yml | 25cbedeca10d964ffdf9b79f5bdfaf604fcb9a76 | push de lab específica; token read |
| guardiao-integrated-release-m158.yml | d8561d79e8009a2912e9089f34019f6959dd6e0a | push de lab específica; token read |
| guardiao-reviewed-ci-m148.yml | 6c585b59498f71744c55538bca917360c878830e | push de lab específica; token read |
| guardiao-stable-policy-rehearsal-m147.yml | 50ccef61f9ddbb191be1ff49e9add36a05b26f74 | push de lab específica; token read |
| forge-141-android-candidate.yml | 265aeddd2acae6e2d202d6f802b47e09bfe05911 | push de lab específica; upload de APK debug para Actions |
| android-upgrade-github-preflight.yml | 0b7ab363e505e2d35f9fa1f34f9d6d50122c652d | manual e push por caminho; contents/actions read; upload de evidência |

## Bloqueios
- M159: compara candidato gerado com o YAML ativo e substitui temporariamente esse YAML dentro do checkout descartável antes de npm test. A comparação com deny-only não representa a mesma rota e os testes ativos de contenção não devem ser executados contra YAML histórico substituído. Migrar ensaio para uma fixture explícita sem escrever em .github/workflows; conservar teste diferencial e prova M148. Trigger observado não corresponde à branch de consolidação. Não executar esse ensaio agora.
- Forge 1.4.1: existe upload explícito de apps/mobile/android/app/build/outputs/apk/release/app-release.apk sob nome de artifact debug não revisado. Não confundir Actions artifact com GitHub Release; é superfície de acesso a binário a inventariar. Trigger observado é específico de lab.
- CI geral: push/PR com token read, seis uploads de inventários/relatórios; revisar scripts, actions, permissões e conteúdo real dos artifacts antes de dispatch. Token read não impede upload de Actions artifact.
- Nenhum comando direto de publicação gh release create/edit/upload/delete, eas update/submit, referência secrets. ou contents: write apareceu na triagem textual dos dez YAMLs. Não implica ausência indireta nem prova global.

Restam 164 workflows sem triagem inicial, testes Android restantes e referências OTA, além da análise transitiva. Nenhum workflow alterado nesta etapa. Sem CI, build QA, merge, publicação ou avanço de gate. R00 IN_PROGRESS; produção HOLD; issue #86 permanece no escopo.
