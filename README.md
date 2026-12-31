# NETHEREX AI HQ

A cloud-hosted command dashboard and planned AI agent team for the NETHEREX workspace.

## Deploy on Render

This repository includes a Render Blueprint file. In Render:

1. Create a new **Blueprint** and connect this GitHub repository.
2. Render reads `render.yaml` and creates the Node web service.
3. Open the service's **Environment** settings and set `OWNER_TOKEN` to a long, unique secret.
4. Deploy, then open the generated `.onrender.com` URL and enter the same owner token.

Do not put your owner token in GitHub or share it in chat.

## Current implementation

- Node.js + Express web service, configured to bind to Render's `PORT` and `0.0.0.0`.
- Health endpoint at `/api/health`.
- Owner-token-protected overview and task APIs.
- Browser dashboard with owner unlock, task creation, and Socket.IO live updates.
- Five initial agent role definitions.

## Important limitations

This is the Render-ready foundation, **not yet a fully autonomous AI team**. The agents are currently role definitions only: Gemini/Claude model calls, agent-to-agent orchestration, video processing, thumbnail generation, voice, social-platform OAuth/publishing, approval workflows, and background job execution still need to be implemented and tested.

Tasks and messages currently live in process memory. They will be cleared when the service restarts or redeploys. Persistent storage/database integration is a later step; Render's local filesystem should not be treated as permanent storage on a free web service.

## Local development

```bash
npm install
cp .env.example .env
npm start
```

Set a private `OWNER_TOKEN` in `.env` before using protected API routes.
