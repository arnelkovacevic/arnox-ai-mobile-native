# Development notes

This document describes the current state of the project for anyone who wants to continue the work.
For installation and first run, see [SETUP.md](SETUP.md).

## Architecture

- **App** (`app/`): Expo SDK 58, expo-router, local SQLite cache with a sync queue, react-native-svg for icons.
- **Server** (`server/`): Node 22, `node:http`, `node:sqlite`. Accounts, history, projects and attachments live in local databases. The server talks to Ollama on `127.0.0.1` only.
- **Optional services:** whisper.cpp (voice, macOS), Gmail and calendar connectors (OAuth), cloud model providers (the user's own API key).

## Models

- **Local models** come from Ollama. The server lists them with capabilities (tools, vision, thinking). `/models` returns only these.
- **Cloud models** use a prefix: `openrouter:`, `gemini:`, `anthropic:`, `openai:`, `deepseek:`, `kimi:`, `mistral:`, followed by the provider's model id.
- **Keys are per user.** The phone stores the key and the selected models in secure storage, per logged-in account. On the server path the key arrives in the `X-Cloud-Key` header, is used for that request only, and is never stored or logged. The server has no cloud keys of its own.
- **Two paths for cloud chat:**
  - *Server path:* used when tools are on and the server is reachable. Tools run on the server.
  - *Direct path:* used when a key is saved on the phone and tools are off or the server is unreachable. The request goes from the phone straight to the provider, without tools.
- Replies from the direct path are saved locally and queued for sync to the server.

## Adding a cloud provider

1. Server: add `server/src/<provider>.ts` implementing `CloudClient` (Ollama-style chunks, tool calls included), add the prefix in `openrouter.ts`, and select it in `cloud-clients.ts`.
2. App: add `storage/<provider>.ts`, `api/<provider>-models.ts`, `app/settings/<provider>.tsx`, an entry in `connections/cloud-config.ts` and `connections/providers.ts`, the direct path in `api/openrouter-chat.ts`, and an icon.
3. Add texts to all four languages (bs, it, en, de) and tests on both sides.

## Errors

The server answers with codes such as `cloud_no_key`, `cloud_bad_key`, `cloud_no_credit`, `cloud_rate_limited`, `cloud_model_missing`, `cloud_unreachable` and `cloud_error`; the app translates them. A new code must also be listed in `toErrorCode` in `app/src/api/chat.ts`. The server log line is `CHAT_ERROR <reason> status=<n> provider=<name>`, without message content or keys.

## Tool permissions

All tools share one permission window (`app/src/components/tool-confirm.tsx`, logic in `app/src/chat/tool-confirm.ts`). No argument is hidden from the user, and destructive actions have a red approve button.

## Configuration (names only, no values)

Server (`server/.env`, see `server/.env.example`):

| Variable | Purpose |
|---|---|
| `SERVER_TOKEN` | Bearer token for the app (required) |
| `HOST`, `PORT` | Listen address and port |
| `OWNER_EMAIL` | Owner account (cannot be deleted from the command line) |
| `OPENROUTER_BASE_URL` | Optional, defaults to the OpenRouter API |
| `BRAVE_API_KEY` | Optional, Brave web search |
| `RATE_LIMIT_PER_MINUTE` | Requests per minute per client (default 60) |
| `LOCAL_IMAGE_URL` | Optional, local image service (OpenAI images API), loopback only |
| `CREDENTIALS_MASTER_KEY` | Encrypts stored connector tokens (Gmail) |

App (`app/`): `EXPO_OWNER` and `EAS_PROJECT_ID` are read by `app/app.config.js` for EAS builds.

## Limits

- Web search: 30 seconds of web time per answer, 15 seconds per search, at most 10 searches per minute on the server. There is no per-answer count limit and no result cache.
- Tool rounds per answer: a safety guard of 20 rounds against endless loops.
- Model instructions for web search: answer from search results, and open a page when the snippets are not enough. This is a recommendation to the model, not an enforced rule.

## Result cards

When web search is used, the server asks the model to add a fenced block with the language `match` and a JSON object (teams, scores, date, competition, round, scorers). The app renders it as a card. A plain JSON paragraph in the same format is also shown as a card. Invalid JSON stays as normal text.

## Tests and checks

Server (`server/`):
```sh
npm run check        # type check and all tests
```

App (`app/`):
```sh
npx tsc --noEmit
npx eslint src
npx jest
npx expo export --platform android --output-dir <folder-outside-the-repo>   # bundle check
```

Repository guard: `npm run setup:hooks` once after cloning, then `npm run check:personal-data`.

## Decisions to keep in mind

- Cloud models receive the conversation text and the tool results that the server or the phone sends. This is stated in the app.
- Keys are never written to the repository, to logs or to API responses.
- Each account has its own keys and model selection on the phone. The server owner gets no exception.
- Tools are available for cloud models only through the server.
- Cloud image generation never goes through the server; local image generation always does.

## Open items

- The OpenAI, DeepSeek, Kimi and Mistral integrations are covered by tests with mocked responses, but have not been run against the real APIs.
- Verify on a phone: the grouped model picker, connection switches, error messages, the direct path and offline sync.
- Image generation (cloud and local) and image input for cloud models are covered by tests with mocked responses only; nothing was run against real providers or a local image service. Ollama currently rejects image-generation models, so local generation needs a separate OpenAI-compatible service.
- Cloud images live only on the phone (per account); the app must stay open while one is created.
- Web search uses the server's Brave key for all users.
- Web reading is a recommendation to the model. Making it mandatory would make answers slower.
- EAS cloud builds need the `EXPO_OWNER` and `EAS_PROJECT_ID` variables defined for the preview profile. Local APK builds work.
- Windows and Linux have not been tested. iOS has been tested for the app only.
