# Negresco Finance — transferência entre agentes de IA
Data: 08/12/2026. Proprietário: Paulo. Idioma de trabalho: português do Brasil.

## Comece aqui
Este documento permite continuar em Gemini, Antigravity, Codex ou outro agente sem depender de memória de chats. Não é autorização para release. Leia AGENTS.md, docs/DEVELOPMENT_ORDER.md, docs/DEVELOPMENT_STATE.json e docs/R00_MASTER_OPEN_ITEMS_2026_12_02.md na referência de auditoria antes de implementar. A fila única R00 → R16 é obrigatória. A expressão "continua" ou "vai" significa executar o próximo item pendente do gate ativo, não iniciar novos projetos, nem criar laboratórios indefinidamente.

## Repositório e referências imutáveis
- Repo: https://github.com/nego001/negresco-finance. (o ponto final faz parte do nome).
- Branch de integração: integration/r00-consolidation-firewall-20261204; base deste checkpoint: 95bf6f5e846132c5feba8c218f7b2b52dba4bce5.
- Fonte de governança: audit/ordered-resumption-20261202, SHA ae21e75c804e334afe53beb953375c1b3f832f7c.
- main protegida: e17e62073d506b1beadb1da6a04f435cad5a67dd.
- Branch lab/r00-34n-artifact-qualification: 1754703642a5299d1b010d65067f4420984f74a5. Árvore mínima experimental, nunca fazer merge dela em integração/main.
- Confirme HEADs e alterações locais antes de começar; não fazer reset, force push, rebase destrutivo ou checkout sobre arquivos do proprietário. Use commits pequenos e evidências por SHA.
- Estado canônico R00 IN_PROGRESS; R01–R16 LOCKED; produção HOLD. A próxima ação canônica ampla ainda descreve a migração de contratos do firewall; R00.34R é um subitem técnico da consolidação, não uma nova fila. Reconciliar evidências com a auditoria antes de encerrar R00. Não apagar pendências antigas.

## Visão do produto
Aplicativo financeiro modular Negresco Finance, parte do futuro ecossistema Negresco OS. Android existente, Windows, Linux e macOS são alvos oficiais planejados. Expo/React Native/TypeScript em apps/mobile; módulos de domínio em packages/. Não há desktop implementado nesta base. Avaliar Tauri/Rust+React versus Electron no gate aplicável, sem instalar dependências agora. Leia docs/decisions/DESKTOP_MULTIPLATFORM_SCOPE_2026_12_08.md. O escopo inclui identidade, contas/transações, Pix, cartões, metas, investimentos, Guardião, Negresco e agentes, Academy e integrações financeiras, conforme roadmap e gate. Não confundir contratos, demonstrações e protótipos com operações bancárias reais. SQLCipher e arquitetura zero-knowledge são objetivos do Finance, independentes de Security Black. Não afirmar criptografia ou integrações implementadas sem evidência.
- R00 auditoria/consolidação; R01 armazenamento e segurança nativa; R02 integridade/recuperação; R03 assinatura/QA física; R04 identidade; R05 ecossistema financeiro; R06 inteligência financeira; R07 agentes; R08 NCIF Ultimate; R09 Guardião das IAs; R10 IA real; R11 documentos/pesquisa; R12 experiência das IAs; R13 Academy Ultimate; R14 homologação inteligente; R15 integrações externas; R16 experiência Ultimate/lançamento.
- Desktop: núcleo compartilhado onde viável, adaptadores nativos e testes independentes por OS. Windows DPAPI/credenciais, macOS Keychain, Linux Secret Service ou alternativa explícita com passphrase, Android Keystore; todos são candidatos de arquitetura, não garantias. Falha fechada, sem fallback plaintext. Não liberar instaladores, OTA, assinatura de produção ou dados reais.

## Evidências disponíveis (históricas, não somar suítes repetidas)
- R00.34E integridade: 11/11 métodos, sintéticos. R00.34G isolamento: 13/13. R00.34H sandbox: 21/21. R00.34I entrada selada: 18/18. R00.34J transferência: 11 unitários + 1 integração sintética. R00.34K privilégios: 9/9. R00.34L manifesto Ed25519 e staging: 9/9 sintéticos; chave temporária, não há raiz de confiança de produção. R00.34M: 10/10 intake e 2/2 funcionais OpenSSL, extensão real ainda não executada. Consulte os relatórios respectivos em docs/security/; não atribuir esses testes ao aplicativo inteiro.
- R00.34N: GitHub run 47967094981, 54/54 métodos executados e 4/4 artefatos oficiais com SHA-256 correto; conclusão do job FAILURE por newuidmap. R00.34O run 47967557755: 45/45 métodos executados e 4/4 bytes; falha no mapeamento reduzido. R00.34P: checkout v6 node24 (commit d23441a48e516b6c34aea4fa41551a30e30af803) funcionou 3/3; run 48058386301 diagnóstico sucesso, 48058519954 falha de sintaxe, 48058654536 falha na propagação de montagem. Não repetir a mesma rota hospedada sem uma mudança justificada.
- R00.34Q: commit b54f271a1082c21f7edbb016c39bfe0acd91c9e8; preflight sintético passou no container da IA, DNS bloqueou download. NÃO foi teste no PC do proprietário. Runbook anterior exige VM e root; NÃO executar aquele runbook privilegiado no host diário. O proprietário optou por testar no CachyOS real, inicialmente sem sudo.
- Consulte docs/security/R00_34N_CONTROLLED_CI_REPORT.json, R00_34P_AUTHORIZED_UID_DELEGATION_REPORT.json, R00_34Q_NATIVE_LINUX_REPORT.json e R00_34R_OWNER_HOST_CHECKPOINT.json (neste handoff).
- Integração real JAR: 0/2 executados. ZIPs: 2/2 verificados como bytes no GitHub, não extraídos nem executados. Nenhum Gradle autorizado. OpenSSL/Node/SDK e dependências ainda precisam de qualificação apropriada, bem como CI completa, segurança de distribuição e todos os itens da auditoria. Não declarar R00 fechado.

## Último ponto real — R00.34R
Relato do proprietário no terminal, não observado diretamente pelo agente:
CachyOS kernel 7.3.7-2-cachyos; util-linux 2.42.4; OpenSSL 4.1.1; Python 3.14.10; git 2.56.1; curl 8.23.0. LSM capability,landlock,lockdown,yama,bpf; user.max_user_namespaces=47145. systemd-detect-virt=none; NAMESPACE_EXIT=0. Delegação do usuário UID/GID 100000..165535 (65536 IDs). MAPPING_EXIT=0, mapas UID e GID internos 0→1000 (1), 65534→100000 (1); setgroups=allow. Supervisor dentro do namespace uid/gid 0, grupos 0 e 65534; CapInh/CapAmb zero, CapPrm/CapEff/CapBnd=000001ffffffffff, NoNewPrivs=0. Isso é normal no supervisor e NÃO prova receptor sem privilégios.
Próxima ação: executar o teste fixo de receptor abaixo, sem sudo, pedir o resultado real ao proprietário, ou executar diretamente somente se a ferramenta tiver acesso autorizado ao ambiente e o comando for revisado. Nenhum resultado de RECEIVER_EXIT foi fornecido. Não repetir perguntas já respondidas.

### Próximo comando (Bash; funciona a partir do Fish)
```bash
bash -c '
uid=$(id -u)
gid=$(id -g)
test "$uid" = 1000 && test "$gid" = 1000 || exit 1
unshare --user --map-users="0:$uid:1" --map-users=65534:100000:1 \
  --map-groups="0:$gid:1" --map-groups=65534:100000:1 \
  --mount --net --fork --kill-child --propagation private \
  /usr/bin/setpriv --reuid=65534 --regid=65534 --clear-groups \
  --bounding-set=-all --inh-caps=-all --ambient-caps=-all --no-new-privs \
  /usr/bin/python3 -I -B -c "
import os, pathlib
fields = dict(line.split(\":\",1) for line in pathlib.Path(\"/proc/self/status\").read_text().splitlines() if \":\" in line)
assert os.getresuid() == (65534,)*3
assert os.getresgid() == (65534,)*3
assert not os.getgroups()
assert all(int(fields[k],16)==0 for k in (\"CapInh\",\"CapPrm\",\"CapEff\",\"CapBnd\",\"CapAmb\"))
assert fields[\"NoNewPrivs\"].strip()==\"1\"
print(\"RECEIVER_IDENTITY=PASS\")
print(\"CAPABILITIES=ZERO; GROUPS=EMPTY; NO_NEW_PRIVS=1\")
"
code=$?
echo "RECEIVER_EXIT=$code"
exit "$code"
'
```

Expected: RECEIVER_EXIT=0 and all assertions pass. Stop and diagnose any failure. Command not executed as part of this handoff; do not claim approval. For subsequent steps: verify private tmpfs read-only/nosuid/nodev/noexec with a fixed synthetic fixture and EROFS, then download exact artifacts to a private directory and verify with tooling/android/r00_real_artifact_gate.py (without --integrated initially). Before running real integration, adapt the old root identity mapping check to the actual delegated rootless maps; audit file readability for receiver, inherited FD set, group removal, cleanup and timeouts. Do not change /etc/subuid or /etc/subgid, use sudo, disable LSMs, weaken checks, or run on production files to force a pass. The Q preflight and existing integrated gate hardcode different identity mappings and must not be blindly invoked on the owner's host. If safe rootless qualification fails, report blocker and discuss a disposable VM. Use only synthetic fixtures or pinned official binaries, never financial data. No Gradle extraction/execution.
Known artifact pins: see docs/security/R00_34N_CONTROLLED_CI_REPORT.json and tooling/android/r00_real_artifact_gate.py. Both Wrapper JAR references share identical 43583-byte content. Both ZIPs are old versions used for historical verification, not new production recommendations.

## How to work
Read actual repository files and tests, use real tools, verify exact branch and SHA. Prefer small integrated changes over multiplying labs. Preserve prior tests; no fabricated output, no marking skipped jobs as passes. Report separately planned, implemented, executed, qualified and blocked. Log commit SHA, command, environment, counts and actual result in durable files; reconcile canonical state, update the next action, keep R00 open until all audit criteria satisfied. No broad permission changes, external sharing, new production credentials, publication or destructive operations without specific approval. Do not commit tokens, secrets, machine credentials or financial records. Keep local host tests unprivileged and scoped. User likes clear Brazilian Portuguese, commands one stage at a time and concise progress. Ask only for necessary access/results; do not repeatedly request facts already in this file.

## Entry point for a new agent
Read this entire handoff and the governance files. Confirm current branch and SHA, inspect the exact pending receiver test, and continue R00.34R from the last observed owner output. Do not restart R00, claim full CI success, begin the desktop implementation prematurely, or close the gate. If your environment cannot run the owner-host test, provide the single next command and wait for actual output.
