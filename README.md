# NETHEREX AI HQ

A Render-hosted AI command dashboard and early agent workspace.

## Deploy on Render

1. Create a new Blueprint and connect this GitHub repository.
2. Render reads render.yaml and creates the Node web service.
3. Wait for deployment and open the generated .onrender.com URL.
4. On first visit, enter at least one Gemini or Claude API key in the setup screen. The server verifies the key and opens HQ.

No API key needs to be added to GitHub or Render Environment variables for this in-memory setup flow.

## Credential handling

- API keys are submitted to the backend over HTTPS and are not embedded in frontend JavaScript.
- The backend keeps keys and the owner session in process memory only.
- Restarting, redeploying, or restarting after sleep clears keys and session. Run setup again with your key(s).
- Keys are not persisted to a database or disk.
- The public Render URL is not private by itself. Anyone who reaches an unconfigured setup page may attempt first-time setup. Do not share the URL publicly; a separate access-control layer is recommended.

## Implemented

- Render Blueprint and Express server.
- First-time provider setup and API key verification.
- Five agent role definitions.
- Text task execution through Gemini or Claude.
- Owner-session protected APIs and live task updates.

## Not yet implemented

The five roles are not yet full autonomous workers. Video editing/rendering, thumbnail generation, YouTube/Instagram/TikTok/Facebook OAuth publishing, voice conversations, durable job queues, persistent task history, and agent-to-agent orchestration still need separate integrations and testing. A queued task is not automatically executed; use the agent task runner for current text-based AI execution.

## Local development

    npm install
    npm start
