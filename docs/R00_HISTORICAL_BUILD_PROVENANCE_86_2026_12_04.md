# R00.29 — Correlação histórica de build/publicação #86 (04/12/2026)

Base a9501d6431182e19513a24df141ff41cccababc5; checkpoint 4fc1d2bf2ecef720eca4bb77e65bc57b066fa22d. Inventário docs/security/r00_historical_releases_86_inventory.json atualizado. Consultadas CI de push por SHA das 21 releases restantes; duas prioridades R00.28 mantidas. Todos 23 jobs originais success e saída apksigner v2 true; 21 V3.1 com hash APK log idêntico ao digest declarado do asset e publicação da tag nos logs. Duas P0 divergem; investigação dos 220 runs de 18/10 em três páginas encontrou duas compilações posteriores correspondentes. 25 runs históricos correlacionados, não novos testes.

| Tag | Run original | Job | Hash coincide com asset atual? | Identidade de certificado no log |
|---|---:|---:|---|---|
| v3.1-candidate-ead111a | 39178831925 | 117827064117 | SIM | V2_CERTIFICATE_IDENTITY_NOT_RECORDED |
| v3.1-candidate-c8c6153 | 39193439255 | 117870973444 | SIM | DEBUG_V2 |
| v3.1-candidate-a229880 | 39183858494 | 117842069422 | SIM | DEBUG_V2 |
| v3.1-candidate-96e60fe | 39185574044 | 117847191277 | SIM | DEBUG_V2 |
| v3.1-candidate-763591f | 39190129786 | 117860896835 | SIM | DEBUG_V2 |
| v3.1-candidate-2743b36 | 39180555345 | 117832450448 | SIM | DEBUG_V2 |
| v3.1-candidate-091eb44 | 39191401642 | 117864922536 | SIM | DEBUG_V2 |
| v3.1-candidate-0469e8f | 39188139930 | 117854820536 | SIM | DEBUG_V2 |
| v3.1-candidate-fe59d31 | 39178760055 | 117826855314 | SIM | V2_CERTIFICATE_IDENTITY_NOT_RECORDED |
| v3.1-candidate-f935198 | 39178355541 | 117825629040 | SIM | V2_CERTIFICATE_IDENTITY_NOT_RECORDED |
| v3.1-candidate-eac7f57 | 39177372103 | 117822718425 | SIM | V2_CERTIFICATE_IDENTITY_NOT_RECORDED |
| v3.1-candidate-c2e3f88 | 39177298920 | 117822498634 | SIM | V2_CERTIFICATE_IDENTITY_NOT_RECORDED |
| v3.1-candidate-b8961e8 | 39177259797 | 117822379363 | SIM | V2_CERTIFICATE_IDENTITY_NOT_RECORDED |
| v3.1-candidate-b7d1d56 | 39178317974 | 117825517712 | SIM | V2_CERTIFICATE_IDENTITY_NOT_RECORDED |
| v3.1-candidate-49d7632 | 39178233743 | 117825267287 | SIM | V2_CERTIFICATE_IDENTITY_NOT_RECORDED |
| v3.1-candidate-4595103 | 39177380306 | 117822743134 | SIM | V2_CERTIFICATE_IDENTITY_NOT_RECORDED |
| v3.1-candidate-3a4456e | 39178207312 | 117825185866 | SIM | V2_CERTIFICATE_IDENTITY_NOT_RECORDED |
| v3.1-candidate-38e1589 | 39177361493 | 117822685394 | SIM | V2_CERTIFICATE_IDENTITY_NOT_RECORDED |
| v3.1-candidate-1370ab6 | 39175111945 | 117816052008 | SIM | V2_CERTIFICATE_IDENTITY_NOT_RECORDED |
| v3.1-candidate-11866ce | 39178659566 | 117826553861 | SIM | V2_CERTIFICATE_IDENTITY_NOT_RECORDED |
| v3.1-candidate-06ae036 | 39178282562 | 117825409416 | SIM | V2_CERTIFICATE_IDENTITY_NOT_RECORDED |
| v0.2.0-p0 | 39152274587 | 117748178551 | NÃO | V2_CERTIFICATE_IDENTITY_NOT_RECORDED |
| v0.1.0-p0 | 39150979823 | 117744392955 | NÃO | V2_CERTIFICATE_IDENTITY_NOT_RECORDED |

## P0: quebra comprovada de procedência tag/asset declarado
### v0.1.0-p0
- SHA tag 5baa0030ee60603d58c5e42c7fd1a3c79e928090; log original 8326e49fffdb77f100ec690240745667706e6f401bdc9e641086d02b0732eb3a.
- Build posterior SHA a3e36862d131f32de34fe8f93e30cd1fce3db89f, run 39152260806, job 117748137577, log hash caf5771d63575a21e575f70f253d7860ddea67996581208689fefdbc9af6ae5c, igual digest declarado atual. Publicação log 2026-10-18T18:07:58.5222339Z; asset APK criado 2026-10-18T18:07:59Z. 
- aapt histórico package com.negresco.finance, versionName 0.2.0, versionCode 2; apksigner v2 passou, identidade não impressa. OTA fonte ENABLED_WITHOUT_ENDPOINT_IN_SOURCE; manifesto gerado NOT_OBSERVED.
- Workflow posterior fixa TAG=v0.1.0-p0, gh release edit existente sem retarget e gh release upload --clobber. Código copia APK sem transformação; correspondência hash e timestamp explica divergência original com evidência forte de sobrescrita. Não afirmar autoria maliciosa, nem confiar em tag como prova dos bytes distribuídos.

### v0.2.0-p0
- SHA tag 097b7d66857f13eb9cef1920d22b1f689cca1cbf; log original 88041ee99c7536cc191e8cb946c41b5aedd535431750c49a9549127b7f8c6931.
- Build posterior SHA 98ce3af663cf9ce803ff51923b8f1932704c44e5, run 39162197774, job 117777655064, log hash 2b5cc6fa53184df890c9af07c839369af4e02b4e2f95fea6279e95bb8bfd95f2, igual digest declarado atual. Publicação log 2026-10-18T20:19:42.4431215Z; asset APK criado 2026-10-18T20:19:43Z. 
- aapt histórico package com.negresco.finance, versionName 0.2.0, versionCode 2; apksigner v2 passou, identidade não impressa. OTA fonte ENABLED_PREVIEW_ON_LOAD; manifesto gerado ENABLED_PREVIEW.
- Workflow posterior fixa TAG=v0.2.0-p0, gh release edit existente sem retarget e gh release upload --clobber. Código copia APK sem transformação; correspondência hash e timestamp explica divergência original com evidência forte de sobrescrita. Não afirmar autoria maliciosa, nem confiar em tag como prova dos bytes distribuídos.


Ambas P0: quarentena lógica HOLD na auditoria, sem alteração pública. v0.1.0 nominal na verdade corresponde a 0.2.0 no build posterior; v0.2.0 posterior declara endpoint OTA preview apesar da configuração da tag original sem endpoint. Não recomendar instalação, downgrade ou migração. Não confundir metadata com rehash local. Nenhum asset baixado. Endpoint workflow/runs filtrado recusado pelo conector; consulta alternativa actions/runs por data e três páginas funcionou.

## Assinatura e OTA
Sete V3.1 com relatório de certificado (c8c6153, a229880, 96e60fe, 763591f, 2743b36, 091eb44, 0469e8f): logs DN Android Debug e SHA256 fac61745dc0903786fb9ede62a962b399f7348f0bb6f899b8332667591033b9c, mesmo certificado histórico; isso não é certificado permanente confiável. Outras 16 versões com identidade não impressa, v2 verificado historicamente mas sem pin. Não assumir mesmo certificado. Nos builds correlacionados aos assets atuais, 21 V3.1 e v0.2.0 P0 posterior mostram manifesto gerado OTA enabled preview; v0.1.0 posterior não tem prova de manifesto compilado/OTA na execução consultada. Nenhuma das 23 recebeu verificação binária independente atual. Nenhuma conclusão sobre atualizações servidas atualmente, usuários instalados ou adulteração.

## Aceite e continuidade
23/23 digests declarados correlacionados a logs históricos (21 no SHA tag; 2 em SHA diferente). #86 permanece OPEN. Independente verificação APK/ZIP/checksum, certificado e manifesto compilado, comunicação a testadores conhecidos e disposição humana permanecem pendentes. Preservar tags/assets, não apagar ou sobrescrever. Próximo porte seletivo #85 para candidata experimental com bloqueio de publicação, OTA embedded-only, M148, isolamento e prova por SHA. R00 IN_PROGRESS, R01–R16 LOCKED, produção HOLD. Nenhum teste, build, download, alteração de código, publicação ou merge novo.
