# NETHEREX AI HQ

A private Render-hosted AI operations dashboard with voice-first command input.

## Deploy

Connect this repository to Render as a Blueprint and deploy the latest commit. Open the HTTPS service URL, enter a Gemini or Claude API key once, and allow the provider connection check to complete.

## API key persistence

The key is stored in this browser's localStorage so the same browser can restore the server session after a page refresh or Render restart. It is sent to the backend over HTTPS and is never included in frontend source or GitHub. This is browser-specific: another device/browser needs its own key entry. Anyone with access to this browser profile can potentially access the stored key; use a private device and do not share the dashboard URL.

The server keeps the active key in memory. When Render restarts, the browser silently resubmits its saved key and reinitializes the server. Clearing site data removes the saved key.

## Voice interface

The dashboard uses browser speech recognition for microphone input and browser speech synthesis for spoken responses. Bangla and English recognition can be switched. Browser support varies; microphone permission and HTTPS are required. This is a voice-command interface using the selected Gemini/Claude text model, not yet a native full-duplex Gemini Live speech-to-speech session.

## Current capabilities

- Automatic Gemini/Claude model discovery.
- Five specialist role profiles and basic intent routing for voice commands.
- Spoken responses and text transcript.
- Server-side API calls; keys are not exposed to frontend JavaScript.
- In-memory task/activity state.

## Still to build for full autonomy

Native Gemini Live audio streaming, interruptible speech-to-speech, real agent-to-agent delegation, persistent task database, video editing worker, thumbnail image generation, and social-platform OAuth publishing are not yet implemented. Browser speech recognition support depends on the browser/device.
