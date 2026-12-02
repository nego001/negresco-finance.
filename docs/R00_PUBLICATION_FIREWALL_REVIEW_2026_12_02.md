# R00 — Revisão do firewall de publicação e exposição histórica

Data: 02/12/2026. Gate ativo R00, produção HOLD. Revisão de leitura e evidência; nenhuma integração, execução de workflow, distribuição ou alteração de releases.

## Identidades revisadas

- main: `0b751fddfac98ea9e27a01db92d3c7a7e1dd378b`.
- PR #85 draft, não mesclada, base acima, HEAD `1239ec888091dd315b1de4bd8461fcd929dd9325`.
- Base técnica congelada: `a9501d6431182e19513a24df141ff41cccababc5`.
- Issue #86 aberta. Registro operacional anterior: `ccb8fe761a8403436f3c2a7462dfb8091618b480`.

## Comparação e riscos

| Caminho | main | PR #85 | Base técnica |
|---|---|---|---|
| Android APK | contents:write global; push elegível pode publicar por gh release; opção de assinatura permanente | contents:read; sem gh release, sem secrets, somente artefato temporário e certificado Debug | publicação manual na main, exigindo publish_release e stable_signing; permissões de escrita no publicador; assinatura manual ainda prevista |
| OTA preview | despacho manual com EXPO_TOKEN e eas-cli update | despacho termina com exit 1, sem credenciais, checkout, npm ou deploy | workflow idêntico ao da main; publicação manual ainda prevista |
| APK descartável | não há contenção embedded-only equivalente à PR | helper força OTA desativada somente em cópia de CI, verificações de manifesto existentes | política própria, não substituir workflow complexo pelo antigo sem análise |

Blobs Android: main b7aec83d55811a88563908e2d366044fc6cd4227; PR e5e5976a0345a97f340c02b55b5ec2f8ed47742a; base 10e4c4ffca38f036b636a9bd96311ae3637c7210. Blobs OTA: main/base 8f489a85e395e838db36b707f6c14c472aa02952; PR b2aa3564dc8d6cb70b129db129c2bd091546977c.

Outros três workflows da main (ci, mobile-check, windows-readonly-tools-check) inspecionados por busca textual de padrões de publicação, escrita e secrets: nenhuma ocorrência desses padrões; Windows possui despacho manual. Não equivale a auditoria transitiva de ações, dependências ou permissões de conta. A revisão da base experimental foi limitada aos dois workflows principais, não a todos os workflows. Não afirmar que OTA histórica, outros canais externos ou APKs já instalados foram bloqueados.

## Evidência de CI da PR #85

HEAD exato 1239ec8: CI pull_request 40410832471 (contracts success), CI push 40410826364 (contracts success), Android APK 40410826431 (build-test-apk success). Três execuções históricas concluídas com sucesso. O run 40336902213 pertence a SHA anterior e não é evidência do HEAD atual.

Nesta revisão, 12/12 verificações textuais independentes passaram no conteúdo da PR: permissões read-only, ausência de gh release, ausência de secrets, ausência de opção estável exposta, negação estável antes de npm, Debug fixo, exigência CN=Android Debug, upload de artefato, OTA sem deploy/credenciais, OTA exit 1, chamada helper embedded-only e configuração desativada. O arquivo de testes da PR contém 13 declarações de testes; não reexecutadas nesta sessão. Não confundir verificações textuais com execução de shell, compilação ou segurança criptográfica.

## Issue #86 — inventário de distribuição

API retornou 23 prereleases não-draft, 76 assets, 18 downloads de assets, 10 downloads de APK. Todos os assets possuem campo digest informado pela API. Não foram baixados nem recalculados os hashes; download não demonstra instalação, usuário único ou comprometimento. As contagens podem variar.

| Release | Assets | Downloads totais | Downloads APK |
|---|---:|---:|---:|
| v3.1-candidate-ead111a | 3 | 0 | 0 |
| v3.1-candidate-c8c6153 | 4 | 16 | 8 |
| v3.1-candidate-a229880 | 4 | 0 | 0 |
| v3.1-candidate-96e60fe | 4 | 0 | 0 |
| v3.1-candidate-763591f | 4 | 0 | 0 |
| v3.1-candidate-2743b36 | 4 | 0 | 0 |
| v3.1-candidate-091eb44 | 4 | 0 | 0 |
| v3.1-candidate-0469e8f | 4 | 0 | 0 |
| v3.1-candidate-fe59d31 | 3 | 0 | 0 |
| v3.1-candidate-f935198 | 3 | 0 | 0 |
| v3.1-candidate-eac7f57 | 3 | 0 | 0 |
| v3.1-candidate-c2e3f88 | 3 | 0 | 0 |
| v3.1-candidate-b8961e8 | 3 | 0 | 0 |
| v3.1-candidate-b7d1d56 | 3 | 0 | 0 |
| v3.1-candidate-49d7632 | 3 | 0 | 0 |
| v3.1-candidate-4595103 | 3 | 0 | 0 |
| v3.1-candidate-3a4456e | 3 | 0 | 0 |
| v3.1-candidate-38e1589 | 3 | 0 | 0 |
| v3.1-candidate-1370ab6 | 3 | 2 | 2 |
| v3.1-candidate-11866ce | 3 | 0 | 0 |
| v3.1-candidate-06ae036 | 3 | 0 | 0 |
| v0.2.0-p0 | 3 | 0 | 0 |
| v0.1.0-p0 | 3 | 0 | 0 |

### Inventário de digests declarados (não verificados localmente)

| Release | Asset | Digest API | Downloads |
|---|---|---|---:|
| v3.1-candidate-ead111a | Negresco-Finance-V3.1-candidate.apk | sha256:5097122848252b302a3d3d25a3523224f055188f64807395158afc41c7461b88 | 0 |
| v3.1-candidate-ead111a | Negresco-Finance-V3.1-candidate.zip | sha256:222d97cadcfd16cdb62f5c1c31ad0166fbbe7555b7cd831da8b66fd81da8e549 | 0 |
| v3.1-candidate-ead111a | SHA256-release.txt | sha256:3c68c2165c53ff59fd522b771e0148ca633cf21d3c6d2c5ecea2b126cf825d1f | 0 |
| v3.1-candidate-c8c6153 | APK-SIGNATURE.txt | sha256:d3f9e564daa1f8874b2fa80116e8ff75f72412c8b88087cc3d0815861751d3d4 | 4 |
| v3.1-candidate-c8c6153 | Negresco-Finance-V3.1-candidate.apk | sha256:51a923bc771bfff320282d6aa8206a4053d6d19e25f033769b82a4910503826c | 8 |
| v3.1-candidate-c8c6153 | Negresco-Finance-V3.1-candidate.zip | sha256:c7eea17ae71d8a1494d09c2a595229838d6eee53a2c8df8fe818ec0908e81fbd | 0 |
| v3.1-candidate-c8c6153 | SHA256-release.txt | sha256:16d0362903c32e64552e82b50b66d80e4476fcb9789993e436f7683df3e8b477 | 4 |
| v3.1-candidate-a229880 | APK-SIGNATURE.txt | sha256:d3f9e564daa1f8874b2fa80116e8ff75f72412c8b88087cc3d0815861751d3d4 | 0 |
| v3.1-candidate-a229880 | Negresco-Finance-V3.1-candidate.apk | sha256:83e43792ff268e9cf3d8249703740d073b2514f2e7340b1218b6143b74cf050c | 0 |
| v3.1-candidate-a229880 | Negresco-Finance-V3.1-candidate.zip | sha256:9e8116354a0482708ee7a27828a1051cb6664e0a0e4b89a46c6700c924a97b08 | 0 |
| v3.1-candidate-a229880 | SHA256-release.txt | sha256:772585968df4c9f0db445749c853c2feb04c956c1417fa771f2ef926fa54c7af | 0 |
| v3.1-candidate-96e60fe | APK-SIGNATURE.txt | sha256:d3f9e564daa1f8874b2fa80116e8ff75f72412c8b88087cc3d0815861751d3d4 | 0 |
| v3.1-candidate-96e60fe | Negresco-Finance-V3.1-candidate.apk | sha256:312248231dfc4d97a02b12e935aa328765d1413a3494e616ab1132fbf5622250 | 0 |
| v3.1-candidate-96e60fe | Negresco-Finance-V3.1-candidate.zip | sha256:c5d0fd09db703a9d694028ee4276915f41161c63612eda016fc4abc6e98d1111 | 0 |
| v3.1-candidate-96e60fe | SHA256-release.txt | sha256:96272d73e396f508bf625cf10493598b57a3ac68dfa429d5e8ff3862498388a2 | 0 |
| v3.1-candidate-763591f | APK-SIGNATURE.txt | sha256:d3f9e564daa1f8874b2fa80116e8ff75f72412c8b88087cc3d0815861751d3d4 | 0 |
| v3.1-candidate-763591f | Negresco-Finance-V3.1-candidate.apk | sha256:f3f84e30d578161bd5d981e2dfb6cf3abb2e84ab0b0da9e9fe739df441e452a3 | 0 |
| v3.1-candidate-763591f | Negresco-Finance-V3.1-candidate.zip | sha256:222e41528658572af257cbe72a8f29bc6b60f5af35c24ab894a81f62f1a81016 | 0 |
| v3.1-candidate-763591f | SHA256-release.txt | sha256:5e61d47555e09deedc1162b9402858b40503ac3e18c0cfef4658e39f08343a88 | 0 |
| v3.1-candidate-2743b36 | APK-SIGNATURE.txt | sha256:d3f9e564daa1f8874b2fa80116e8ff75f72412c8b88087cc3d0815861751d3d4 | 0 |
| v3.1-candidate-2743b36 | Negresco-Finance-V3.1-candidate.apk | sha256:52f0a9da489e625c6f4e0196bd0aa42211fd8cf50bef808edb0ae9fdd1fc1b64 | 0 |
| v3.1-candidate-2743b36 | Negresco-Finance-V3.1-candidate.zip | sha256:0483f56b8416f1785a722adea8861916decd3484d75e91fb82cafe228a48998d | 0 |
| v3.1-candidate-2743b36 | SHA256-release.txt | sha256:b5dc61a7e1d32f4cf76a96400fa27b91487f5745695baec90345cc23d7706cb7 | 0 |
| v3.1-candidate-091eb44 | APK-SIGNATURE.txt | sha256:d3f9e564daa1f8874b2fa80116e8ff75f72412c8b88087cc3d0815861751d3d4 | 0 |
| v3.1-candidate-091eb44 | Negresco-Finance-V3.1-candidate.apk | sha256:bc920f06d87f145847b3a910614bf2c66f7dc38e9caf12f179bdabebcfbd047c | 0 |
| v3.1-candidate-091eb44 | Negresco-Finance-V3.1-candidate.zip | sha256:a8c07f454a60591190805e5aa83017878962dfc85459b6221bf5cdafad3fc0cd | 0 |
| v3.1-candidate-091eb44 | SHA256-release.txt | sha256:350f08a9cf9eaca30a97f49a0aed6e75a72a0f30203b8a4c145a7c62511c16ef | 0 |
| v3.1-candidate-0469e8f | APK-SIGNATURE.txt | sha256:d3f9e564daa1f8874b2fa80116e8ff75f72412c8b88087cc3d0815861751d3d4 | 0 |
| v3.1-candidate-0469e8f | Negresco-Finance-V3.1-candidate.apk | sha256:9afbb1a9d871f4eb60cf9db53e703c86b49a6e228c45407b97c9fe8e8156325f | 0 |
| v3.1-candidate-0469e8f | Negresco-Finance-V3.1-candidate.zip | sha256:22a9db5c4ca977919da2f8c829b632e53799b857378ebe2c2863e7f7c23b2ed3 | 0 |
| v3.1-candidate-0469e8f | SHA256-release.txt | sha256:6638f6dabebb210375b03a6d021709dcb9d03baaf457681c801c4040a8930057 | 0 |
| v3.1-candidate-fe59d31 | Negresco-Finance-V3.1-candidate.apk | sha256:f8109f0cb31616ce7a89f9991caa966ce5445db7d85adbaf138c9804acf0a6db | 0 |
| v3.1-candidate-fe59d31 | Negresco-Finance-V3.1-candidate.zip | sha256:e54567852749f9c0da49636844a557edc861b21d8565ce1bc38928b69b0d85e0 | 0 |
| v3.1-candidate-fe59d31 | SHA256-release.txt | sha256:4e870c774db23db89d8bcf409cabb13debb9c7605b9c9490f55408218432e6cf | 0 |
| v3.1-candidate-f935198 | Negresco-Finance-V3.1-candidate.apk | sha256:6f7336fe3e72980ba5f7e79c3cca60594717d063d681703a0f5dc8a397ccac51 | 0 |
| v3.1-candidate-f935198 | Negresco-Finance-V3.1-candidate.zip | sha256:d4ce18a7f0bf641fd808dbb2c37e36d3e673ffb6137d351a2040be70d490240a | 0 |
| v3.1-candidate-f935198 | SHA256-release.txt | sha256:974f2f2e2c8d3717946dccc4d75b339857ac429155d181c8a238c60bb7f73e80 | 0 |
| v3.1-candidate-eac7f57 | Negresco-Finance-V3.1-candidate.apk | sha256:4068465234560d9b2fa740e81e304ebb812b6b9b5e7b773ee9189fbf3defdded | 0 |
| v3.1-candidate-eac7f57 | Negresco-Finance-V3.1-candidate.zip | sha256:d9af3401fbd44839e52a05ca9c142c84d1548a0775bbd4fbc06eb092137f7fa1 | 0 |
| v3.1-candidate-eac7f57 | SHA256-release.txt | sha256:bb79f9d558c31e3ea96956973d0f42cd56c55c7e4a2e61a3df217aff060e4d99 | 0 |
| v3.1-candidate-c2e3f88 | Negresco-Finance-V3.1-candidate.apk | sha256:1b31330acf705ba2cc238383963d28a3a4619c06a2c9c2cebead41ce1c6a1878 | 0 |
| v3.1-candidate-c2e3f88 | Negresco-Finance-V3.1-candidate.zip | sha256:7750f71ab3cd9ffad1bab4afa1d073f73c3e68aa458ca71b87e5e111d4a29d06 | 0 |
| v3.1-candidate-c2e3f88 | SHA256-release.txt | sha256:1c1ffe73dd132d04273ddd196a5f9ae399f124706517ef0b156e6a54eb1c6d48 | 0 |
| v3.1-candidate-b8961e8 | Negresco-Finance-V3.1-candidate.apk | sha256:80d8366181014092ed8544b9f1b1f55c6df05b41fb7a5baba3be0a6d3c36ca75 | 0 |
| v3.1-candidate-b8961e8 | Negresco-Finance-V3.1-candidate.zip | sha256:de7670851a1991bb39405186aff480a4010754e50333228d93c54f4a388c0369 | 0 |
| v3.1-candidate-b8961e8 | SHA256-release.txt | sha256:20fd007871be3b2b8e0aed56b24ff24524bfebda4faf49a5f09e8376ca8b0a9e | 0 |
| v3.1-candidate-b7d1d56 | Negresco-Finance-V3.1-candidate.apk | sha256:e9deabd6b5751a0a2242705b7a72f8f606ed12e6ebec1a4515cf55484a0a1df3 | 0 |
| v3.1-candidate-b7d1d56 | Negresco-Finance-V3.1-candidate.zip | sha256:37b05f6b5459f3d10840b57f38f45b1f82a39c9eab8e831ece3ad34c7687ba29 | 0 |
| v3.1-candidate-b7d1d56 | SHA256-release.txt | sha256:565b874d3916eeddb744ee4a4e9f38eab3c75e4aef9bc90fd04e05e983fcf767 | 0 |
| v3.1-candidate-49d7632 | Negresco-Finance-V3.1-candidate.apk | sha256:dd8a36b1b696ecd4a7fc18159b196da6db0fcb1a41fe1be8f4624a5cda301304 | 0 |
| v3.1-candidate-49d7632 | Negresco-Finance-V3.1-candidate.zip | sha256:aabb630b0f026f19c7d70da41ab38293f62dda093700753435697cb2d05729c6 | 0 |
| v3.1-candidate-49d7632 | SHA256-release.txt | sha256:26956ce5dfdfdc0fe38925325d52340ab3c352ec1d230c6b1bb8c73fc4b64019 | 0 |
| v3.1-candidate-4595103 | Negresco-Finance-V3.1-candidate.apk | sha256:d8c3425484907b843a1a666b2e82610dc68261d91a36ed5ab64f6a5e8d755524 | 0 |
| v3.1-candidate-4595103 | Negresco-Finance-V3.1-candidate.zip | sha256:29611a3eac38014b760827c04cac8c40ebd8be501feeee96ebbbacfdd64e6094 | 0 |
| v3.1-candidate-4595103 | SHA256-release.txt | sha256:4f4c43f45c5b0b6624b7821833b1e2063bf74372b540cf1f5b3ab0679fe1936f | 0 |
| v3.1-candidate-3a4456e | Negresco-Finance-V3.1-candidate.apk | sha256:07a18bbaad0da8cd7c25767f8b5d962b87f1e99df30e43b271759c0924e798d7 | 0 |
| v3.1-candidate-3a4456e | Negresco-Finance-V3.1-candidate.zip | sha256:71bbef0a8dfb0e4e6b4b96a4b877714fee72c4c742edc5bce3b417461e133217 | 0 |
| v3.1-candidate-3a4456e | SHA256-release.txt | sha256:f6b6a18af82482afb08c0d5a91f141ae8d92131eb39233a01e52c15a752340e7 | 0 |
| v3.1-candidate-38e1589 | Negresco-Finance-V3.1-candidate.apk | sha256:66e4f1e2356cea482cbf0fc2131a5880947bbf5d5695d3aafc5a76aed77babf0 | 0 |
| v3.1-candidate-38e1589 | Negresco-Finance-V3.1-candidate.zip | sha256:1b748c3023887a74fd1b92d3c9d2f7274a61c2242158b32d3c76618e65c18984 | 0 |
| v3.1-candidate-38e1589 | SHA256-release.txt | sha256:89a0f929e0f73d7a3ce1dafbcf3658ee75b283bfe149bfc504bb29d05384e1c8 | 0 |
| v3.1-candidate-1370ab6 | Negresco-Finance-V3.1-candidate.apk | sha256:78bf8028f2ede764203af41c3ee9152d46113251eb92879e413875b7c61f506e | 2 |
| v3.1-candidate-1370ab6 | Negresco-Finance-V3.1-candidate.zip | sha256:efef7607e2ea2070ccedd8c45d87c895b8d5ee0b41dcc4c3543d358140858ec3 | 0 |
| v3.1-candidate-1370ab6 | SHA256-release.txt | sha256:1988d9032f65a13cc796249c865621b50dbb37125f5552889762740a56185f6f | 0 |
| v3.1-candidate-11866ce | Negresco-Finance-V3.1-candidate.apk | sha256:554a08223786f068ec851016bee6eb9e848cb5ef0e6a973163e5091a324f695f | 0 |
| v3.1-candidate-11866ce | Negresco-Finance-V3.1-candidate.zip | sha256:d4b422b2d1d3ef6335917018e26983a0934e48030b42b80ee7caf0e6ae377e9e | 0 |
| v3.1-candidate-11866ce | SHA256-release.txt | sha256:5c5657aef1529e23ce7c680fb50a5fe58045c2b7c7f40844905785b337d0d2a6 | 0 |
| v3.1-candidate-06ae036 | Negresco-Finance-V3.1-candidate.apk | sha256:d69a6c409f029f55d80ab4d63750aa18b942a6d7f39b72745b44dd5f69184f8d | 0 |
| v3.1-candidate-06ae036 | Negresco-Finance-V3.1-candidate.zip | sha256:f3fbcabb2458b677b33bb5e3ccabe4a131dcdeb8077323f00b7675c236b07c1f | 0 |
| v3.1-candidate-06ae036 | SHA256-release.txt | sha256:acfd5aeef5c5483764aa90650ed38b2c5b87cc3c27be7487c1b1da33523ab594 | 0 |
| v0.2.0-p0 | Negresco-Finance-P0-v0.2.0.apk | sha256:2b5cc6fa53184df890c9af07c839369af4e02b4e2f95fea6279e95bb8bfd95f2 | 0 |
| v0.2.0-p0 | Negresco-Finance-P0-v0.2.0.zip | sha256:7e32a13ea8b6eef4c86c1a9973696e8e141f3b541074147bf94d693e23a75978 | 0 |
| v0.2.0-p0 | SHA256-release.txt | sha256:386d168642e4da1e0cb726a6213ce8b493b8a483e636a09a3cf13917884c6947 | 0 |
| v0.1.0-p0 | Negresco-Finance-P0-v0.1.0.apk | sha256:caf5771d63575a21e575f70f253d7860ddea67996581208689fefdbc9af6ae5c | 0 |
| v0.1.0-p0 | Negresco-Finance-P0-v0.1.0.zip | sha256:a68867a8dbff1583496beb05e915606fab33efe255a057b9dcc2092cc9ea41e8 | 0 |
| v0.1.0-p0 | SHA256-release.txt | sha256:d06609917dbd224fef58e543778ece2029fda0193bb614c13a2ede6150c9e357 | 0 |

## Decisão e aceite restante

- Revisão estática da PR #85 e inventário de metadados da #86 concluídos. Reutilizar a PR; não criar outro firewall por duplicação.
- Contenção real da main ainda BLOQUEADA: requer autorização específica do proprietário para integrar a PR #85, revalidar refs e condições de merge, e confirmar que a mudança não dispara publicação. A política R00 vigente proíbe merge automático. Não fechar #85/#86.
- Para a candidata futura, preservar as verificações da base experimental e portar apenas a política de bloqueio de distribuição/OTA após revisão e testes isolados. Não transplantar cegamente os workflows antigos.
- Preservar as 23 prereleases e seus assets; verificar hashes, certificados e política OTA na etapa aplicável, decidir comunicação/advertência/retirada com proprietário. Sem remoção unilateral.
- Próximo ponto operacional: decisão explícita de integração da contenção #85, seguida de reconciliação #146/#148/#17/#23 e demais PRs conforme fila. R00 não concluída; R01–R16 bloqueadas.

Fontes: [PR #85](https://github.com/nego001/negresco-finance./pull/85), [issue #86](https://github.com/nego001/negresco-finance./issues/86), [CI PR](https://github.com/nego001/negresco-finance./actions/runs/40410832471), [CI push](https://github.com/nego001/negresco-finance./actions/runs/40410826364), [Android](https://github.com/nego001/negresco-finance./actions/runs/40410826431), API GitHub Releases e conteúdo dos workflows nos SHAs indicados.
