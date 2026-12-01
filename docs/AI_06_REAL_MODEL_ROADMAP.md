# AI-06 — Real model integration
Status: implementation of experimental local model bridge; live inference not yet homologated.
Security expansion frozen after AI-05.4F.19; native vault deferred, not removed from backlog.
Preserve existing 17 visible catalog identities (Nilo, Dante, Helena, Lívia, Raul, Caio, Valentina, Yasmin, Isabela, Beatriz, Enzo, Cecília, Arthur, Gabriel, Clara, Bianca, Otávio).
1. AI-06.1: local model adapter, explicit synthetic fixture, no tools.
2. AI-06.2: live model smoke and response quality evaluation, distinct specialist profiles.
3. AI-06.3: independent specialist dialogue and disagreement.
4. AI-06.4: scoped evidence and memory integration.
5. AI-06.5: supervised orchestration and interface integration.
No financial execution, real account access, autonomous background agents or model-training claims.
Ollama API: https://docs.ollama.com/api/chat
Manual lab requires an already installed local model and running local Ollama, offline configuration controlled by operator. Run:
`node tooling/ai/local-model-smoke.mjs <installed-model-tag> finance`
HTTP fixture tests use a mock server, not actual model inference. Loopback does not establish server identity, offline status, or truth of model output. Do not provide personal or financial data. No paid API, downloads or credentials are configured.
