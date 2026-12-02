# R00 — Reconciliação PR #142, M218 (02/12/2026)

Base congelada a9501d6431182e19513a24df141ff41cccababc5; PR #142 HEAD f43afb79b69ec4b6de5552a4671c4e722ec18ff3, Draft. Quatro caminhos completos, árvores não truncadas, três blobs iguais, zero ausentes.

| Caminho | Blob PR | Blob base |
|---|---|---|
| docs/security/P0_RELEASE_ARTIFACT_VERIFICATION_M218.md | 2df13e66958ccb49f3fd4ffdf729138b47d1c7ad | igual |
| tooling/android/release_artifact_verification_m218.py | 309a7d4064b1815b0cdc69adb8e8d6d2c6d383d4 | igual |
| tooling/android/release_artifact_verification_m218_test.py | 79872213b1c6bb1e248835ff9e8f24735b664ab2 | igual |
| .github/workflows/ci.yml | 793c6204ecb7545a57b2f2fefd2ee50a2393e4bc | a8bff6b004971fa9096872219a418ea58456c621 |

CI mantém comando exato python3 tooling/android/release_artifact_verification_m218_test.py no job contracts, sem condição de skip individual. Acrescenta M219 source inputs/proveniência e M221 inventário npm; não equivale a atestação de build.

## Evidência de execução recuperada
- #46332593674, HEAD exato #142, 9/9 jobs success. Job contracts 141565601236, etapa M218 success; log 30/11: Ran 7 tests in 0.030s, OK.
- #46802644122, HEAD exato da base congelada: 6 jobs success, 3 emuladores skipped. Job contracts 143192693536, etapa M218 success; log 02/12: Ran 7 tests in 0.004s, OK. M217 e M219 também têm etapa success. Não somar execuções como testes distintos, não contar skip como aprovação.
- Nenhum teste novo executado neste turno. Resultados históricos consultados por API e logs.

## Contratos de segurança observados
Verifier inspect recebe SHA-256 do artefato e pin do certificado esperados, ambos hex lowercase de 64 caracteres. Fonte arquivo .apk não symlink no momento da checagem; snapshot temporário privado com hash em fluxo, limite 1 GiB. ZIP exige manifest/classes.dex, nomes únicos, 1..100000 entradas, rejeita caminhos absolutos POSIX, barra invertida, segmentos '..' e entradas cifradas. apksigner verify --verbose --print-certs exige retorno 0, Verifies, v2/v3 verificadas, um signatário e digest do certificado igual ao pin. aapt dump badging exige com.negresco.finance, 3.1.3, versionCode 34 e ausência de application-debuggable. Ambos leem a mesma cópia. Sucesso retorna MATCHED_OFFLINE, decision HOLD, releaseAuthorization=false, blockers BUILD_PROVENANCE_UNVERIFIED, PHYSICAL_QUALIFICATION_REQUIRED, PRODUCTION_GATES_HOLD. CLI exit 0 é inspeção concluída, não aprovação de release.

Sete métodos cobrem identidade vs app.json, pin correto/incorreto, controles negativos de assinatura, identidade/depurabilidade, ZIP inválido, integração mockada (snapshot, digest e HOLD) e SDK com retorno não zero. Não há APK criptograficamente assinado nem SDK real nesses testes. Nenhum pin de produção validado. APK não depurável não implica assinatura de produção; cert pin precisa de fonte independente e autorização.

## R03: lacunas e critérios de aceite
1. Integração real offline com SDK/JDK revisados e versão fixada, usando fixtures descartáveis assinadas exclusivamente para teste: positiva, byte alterado, assinatura/pin errados, identidade/versão incompatível, debuggable e assinatura v1-only. Nunca usar chaves de produção.
2. Obter digest esperado e pin de fonte independente autenticada; impedir circularidade de aceitar hash/cert informado pelo próprio APK. Vincular artefato a commit, inputs, ferramentas e evidência de build, separada de M218 e M217; verificar artefato final exato.
3. Robustez de inspeção: timeout SDK 90s, limite stdout/stderr 2M chars verificado somente depois de capture_output=True (não limite de memória durante captura). Inventário ZIP materializado antes da checagem de quantidade; revisar limites efetivos e comportamento em arquivos malformados, paths/atributos especiais e falhas de filesystem, sem afirmar exploração comprovada. Testar corrida de troca de fonte; digest independente deve rejeitar bytes diferentes, mas checagem inicial de is_file/is_symlink não é abertura atômica.
4. Verificar manifest/permissions, backup, OTA, símbolos Debug, dependências e upgrade/rollback em controles próprios. M218 não substitui scanner de distribuição, proveniência, QA físico ou release policy. Validar pin debug vs estável na política adequada, sem liberar distribuição.
5. Preservar HOLD, ausência de autorização e falha fechada em qualquer consumo do resultado. Testar consumidor que interpreta exit 0 ou MATCHED_OFFLINE como informação, nunca concessão. Qualificação física e distribuição somente com gates e autorização explícita.

## Disposição
Reconciliação estática #142 concluída, testes históricos do mesmo código comprovados nos dois SHAs. Não reimplementar nem restaurar CI antiga. Limitações registradas para R03. Não executar SDK real, nova CI, assinatura, APK, publicação, instalação ou merge neste turno. R00 continua ativa; R01–R16 bloqueadas; próxima revisão #145 do núcleo financeiro sintético nativo.
