# NETHEREX AI HQ — Roadmap

## Stage 1 — Cloud foundation
- [x] Render Blueprint and Node web service
- [x] Owner-token protected API
- [x] Dashboard task submission and live updates
- [x] Initial five-agent roster

## Stage 2 — Real AI agents
- [ ] Add a provider adapter for Gemini and/or Claude
- [ ] Give each agent a bounded role prompt and structured output
- [ ] Add task routing, retries, timeouts, and execution logs
- [ ] Add explicit owner approval gates for external actions

## Stage 3 — Persistent operations
- [ ] Add a managed database for tasks, messages, settings, and audit logs
- [ ] Add durable background jobs and worker health monitoring
- [ ] Add secure session management and token rotation

## Stage 4 — Media and publishing workers
- [ ] Add a separate worker for video rendering and file-heavy jobs
- [ ] Add thumbnail generation and review workflow
- [ ] Add OAuth connections for each publishing platform
- [ ] Add per-platform preview and owner approval before publishing

## Stage 5 — Voice and team collaboration
- [ ] Add voice input/output
- [ ] Add agent-to-agent message threads
- [ ] Add owner notifications and mobile-friendly controls

Never store API keys, OAuth tokens, or owner secrets in source control. Use Render environment variables or a dedicated secrets manager.
