# Development notes

This document describes the current state of the project for anyone who wants to continue the work.
For installation and first run, see [SETUP.md](SETUP.md).

## Architecture

- **App** (`app/`): Expo SDK 58, expo-router, local SQLite cache with a sync queue, react-native-svg for icons.
- **Server** (`server/`): Node 22, `node:http`, `node:sqlite`. Accounts, history, projects and attachments live in local databases. The server talks to Ollama on `127.0.0.1` only.
- **Optional services:** whisper.cpp (voice, macOS), Gmail and calendar connectors (OAuth), OpenRouter (cloud models).

## Models

- **Local models** come from Ollama. The server lists them with capabilities (tools, vision, thinking).
- **Cloud models** use the prefix `openrouter:` followed by the OpenRouter model id. They are listed in the app with a provider field (`ollama` or `openrouter`).
- **Two paths for cloud chat:**
  - *Server path:* used when tools are on and the server is reachable. Tools run on the server.
  - *Direct path:* used when a key is saved on the phone and tools are off or the server is unreachable. The request goes from the phone straight to OpenRouter, without tools.
- The OpenRouter key and the selected models are stored on the phone per logged-in account.
- Replies from the direct path are saved locally and queued for sync to the server.

## Configuration (names only, no values)

Server (`server/.env`, see `server/.env.example`):

| Variable | Purpose |
|---|---|
| `SERVER_TOKEN` | Bearer token for the app (required) |
| `HOST`, `PORT` | Listen address and port |
| `OWNER_EMAIL` | Owner account (cannot be deleted from the command line) |
| `OPENROUTER_API_KEY` | Key used by the server for cloud models with tools |
| `OPENROUTER_BASE_URL` | Optional, defaults to the OpenRouter API |
| `OPENROUTER_MODELS` | Comma-separated list, each item `id` or `id=Display name` |
| `RATE_LIMIT_PER_MINUTE` | Requests per minute per client (default 60) |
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
- Each account has its own OpenRouter key and model selection on the phone.
- Tools are available for cloud models only through the server.

## Open items

- Verify on a phone that the direct path, sync of direct chats and the offline behaviour work end to end.
- Web reading is a recommendation to the model. Making it mandatory would make answers slower.
- The name shown for a cloud model comes from the server when it is reachable; without the server the OpenRouter name is shown.
- EAS cloud builds need the `EXPO_OWNER` and `EAS_PROJECT_ID` variables defined for the preview profile. Local APK builds work.
- Windows and Linux have not been tested. iOS has been tested for the app only.
