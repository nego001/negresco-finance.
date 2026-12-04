# R00.26 — Armazenamento, migração e procedência M211–M221, #136–#144 (04/12/2026)

Base congelada a9501d6431182e19513a24df141ff41cccababc5; checkpoint 121ec3285b2933c9613f555ce2243062dad0f271. Nove PRs Draft, HEADs e árvores completas conferidos, comparação por ocorrência PR/caminho.

| PR | HEAD | Ocorrências | Iguais | Divergentes | CI PR histórica |
|---|---|---:|---:|---:|---|
| #136 | 0eacb6f8d0ec2037069de11ddc5441ef189d9ab8 | 3 | 2 | 1 | 9/9, run 46329873302 |
| #137 | 9ca8b9030fc2f4f5fc34f7ab7074da2ff14e2d84 | 4 | 2 | 2 | 9/9, run 46330117383 |
| #138 | 04f0f5c25c0c7756ac0b06affb29414f0e0a82b2 | 5 | 5 | 0 | 9/9, run 46330500034 |
| #139 | e3509fe25e8c32e243b1847e964104ca5cfbf179 | 5 | 4 | 1 | 9/9, run 46331376094 |
| #140 | 7c1cd1de928cd7ebe358bc67df0677ab5a734ec6 | 3 | 3 | 0 | 9/9, run 46332171616 |
| #141 | f6359b8f2494c9a038b0bde82059d04ce159803c | 4 | 3 | 1 | 8/9, run 46332387760 |
| #142 | f43afb79b69ec4b6de5552a4671c4e722ec18ff3 | 4 | 3 | 1 | 9/9, run 46332593674 |
| #143 | dbb007ce11fbdb9684ae3b95653e7f70f43ba573 | 4 | 3 | 1 | 6/9, run 46332853792 |
| #144 | 2506fcdfdd1a684254e9e1de3143ee7bad808c67 | 9 | 9 | 0 | 9/9, run 46333961656 |
| Total | | 41 | 34 | 7 | 77/81 |

Zero ausentes. Revisão estrutural e focada, não equivalência semântica exaustiva.

## Controles preservados e limites
- #136–#138: M211/M212 divergem nas primeiras PRs, mas são idênticos à revisão M213 na base, incluindo todos os cinco caminhos #138. Código em androidTest do SQLCipher lab. Documentação revisada: diretório no-backup descartável, lock cooperativo, marcador HMAC, segredo aleatório 32 bytes envolvido AES-256-GCM, geração autenticada, SQLCipher; raiz sintética, não Keystore de produção. Atomic rename e force de arquivo não certificam fsync de diretório/power loss. Pending preserva artefatos, sem resume/key recovery; testes de interrupção são retornos injetados. M212 copia 1–1000 entradas fictícias, transação com recibo count/balance/digest, replay exato e rejeição de divergência, não migra legado real nem cutover/delete; falhas injetadas não são morte real. M213 Ed25519 com provider instrumental, pin fornecido, nonce 32 bytes, operação/revisão/geração e 30s, segunda auditoria; signer local, sem autoridade implantada ou garantia de anti-rollback total/atomic action. Todos HOLD. Sem rebaixar #138 a versões anteriores.
- #139 M214: auditor Python exige 105 nomes exatos em seis classes, rejeita ausência/duplicidade/falha/skip de caso obrigatório; XML local não autentica origem. Workflow atual mantém auditor e testes linhas 376–378. Protocolo dez cenários físicos NOT_RUN no documento; nenhum foi executado nesta etapa.
- #140 M216: harness androidTest opt-in de dois cenários integrados com prompts reais (provision/migrate/verify e cancelamento), compilado na CI, ambos SKIPPED por padrão. Requer aparelho dedicado Android 11+, biometria já cadastrada; não alterar aparelho pessoal ou apagar instalação. Sem grant, root secret apenas lab, signer local. Não confundir execução em emulador com biometria física.
- #141 M217: consistência offline de metadados/commit/jobs/QA e hash/tamanho opcional, sempre HOLD. #142 M218 fonte verificada: snapshot privado limitado, ZIP inventory, apksigner oficial, um signer, v2/v3, pin SHA256 independente e aapt package/version, rejeita debuggable. Testes mockados não são verificação real de certificado de APK; não confiar em pin vindo do próprio candidato. Workflow só executa testes offline.
- #143 M219: Git HEAD/tree limpos, nove hashes de inputs, pins M148. Git status inclui untracked e submodules; ignored files/ambiente/builder/geração não cobertos. #144 M220/M221: CI atual captura fonte antes dos testes, PYTHONDONTWRITEBYTECODE global; npm inventory 762 locais/hash/registry, grafo Maven resolvido do módulo diagnóstico debug/release, não grafo inteiro do APK/SBOM/assinatura/attestation. M220 Maven Central antes Plugin Portal, sem drift de versão. Não substituir verificação de binário exato pelos relatórios de insumos.

## Evidência histórica consultada (30/11/2026)
CI por HEAD de PR. #136–140, #142, #144 9/9 cada. #141 run 46332387760 8/9: job 141564939752 falhou resolução BOM Kotlin 2.0.21 antes de assertions; push 46332371914 success. #143 run 46332853792 6/9: contracts 141566432773 2001/2001 Node e três suites Python 7 métodos cada, depois BLOCK source input provenance capture incomplete. Causa __pycache__ plausível segundo doc, não comprovada. SQLCipher build job 141566432825 HTTP429 Maven, emulator skipped. Não apagar falhas nem inferir defeito funcional de transação.
#139 job 141565018047 e #140 job 141565608255: M214 105/105 e nove métodos auditor offline; #140 dois testes M216 SKIPPED nominalmente, nove skips totais. #144 run 46333961656: 9/9, contratos job 141569990707 2003/2003, 0 falhas/ignorados Node, M221 762 entradas; logs confirmam uploads npm 15338549871 e source 15339296793. Job 141569990805 native module graph artifact 15339286900, nove cenários M166 Gradle reais sintéticos PASS, sem app build. SQLCipher job 141570708831 confirma 105/105 e dois M216 skipped, nove skips totais. Nenhum artifact baixado novamente; não afirmar revalidação de bytes. Somente sete CI PR success, duas failure, 77 jobs success, 3 failure, 1 skipped. Push cancelados não contados.
Não houve nova execução de teste/build, assinatura ou inspeção de APK real. A evidência M218 nesta etapa é mockada, e todos os gates permanecem HOLD.

## Próximo passo
#145–#149 conforme fila mestre, examinar preview financeira real e APK isolado, correção AAD e formulário, insights autenticados. Manter #83/#86/#93/#98/#119/#120/#126 e firewall. R00 ativa. Nenhum código de produto alterado, migração real, grant, publicação, merge, OTA ou nova autorização de produção.
