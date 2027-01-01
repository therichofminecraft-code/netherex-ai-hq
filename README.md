# NETHEREX AI HQ

A private, mobile-first, voice-command AI operations workspace for five named specialist agents.

## Deploy

Deploy the repository on Render as a Node web service or Blueprint. Open the HTTPS URL and provide at least one Gemini or Claude API key on the first visit.

## One-time browser setup

The API key is stored in the current browser's localStorage and silently resubmitted after a refresh or server restart. It is not stored in GitHub or the server filesystem. Use the same private browser profile on the same device. Clearing site data, switching browsers/devices, or losing local browser storage means the key must be entered again.

The active key and owner session are held in server memory. A Render restart clears server memory; the browser restores the connection automatically when it reconnects. This means a new device cannot restore the key unless the owner enters it there. Anyone with access to the browser profile can potentially access its localStorage; keep the device private.

## Voice and agent personas

- Atlas — Chief Strategy Officer / analysis.
- Riff — Post-production Director / video editing plans.
- Pixel — Visual Creative Director / thumbnail concepts.
- Nova — Distribution Lead / publishing preparation.
- Forge — Principal Engineer / coding and debugging.

The dashboard uses browser speech recognition for microphone input and browser speech synthesis for spoken answers. It supports Bangla and English command recognition, with nickname-based agent routing. Actual spoken-language output depends on the speech voices installed in the user's browser/device. Chrome on HTTPS is recommended.

## Current implemented features

- Automatic Gemini and Claude model discovery from provider APIs.
- API-key verification with a test generation request.
- Five agent identities, nicknames, roles and personality prompts.
- Voice command input, agent routing, text fallback and spoken response playback.
- Mobile-first responsive interface, reduced-motion support and live task activity.
- Server-side AI provider calls; API keys are not placed in frontend source or GitHub.

## Not yet implemented

This is not yet a fully autonomous company. Native Gemini Live full-duplex audio, reliable Bangla neural TTS on devices without a Bangla system voice, real agent-to-agent delegation, durable task storage, video editing execution, thumbnail image generation, and social-platform OAuth publishing require additional services and implementation.
