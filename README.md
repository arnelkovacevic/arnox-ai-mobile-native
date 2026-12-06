# ArnoxAI-Mob

A self-hosted AI chat app. A mobile client (Expo / React Native) talks to a small
Node.js server that you run on your own machine. The server forwards chats to a
local [Ollama](https://ollama.com) instance, so your conversations and models stay
on hardware you control.

## Features

- Chat with any model that Ollama serves locally, with image attachments.
- Projects: group conversations and move them between projects; sync across devices.
- Voice input: recordings are transcribed on the server with whisper.cpp.
- Optional Gmail and calendar connectors (OAuth, credentials encrypted on the server).
- System monitor for the host machine (memory, CPU, disk, uptime).
- Local archive of conversations and attachments, with per-user accounts.
- Android APK builds through EAS.

## Architecture

```
 mobile app (app/)  --HTTPS/HTTP, bearer token-->  server (server/)  --loopback-->  Ollama
                                                        |
                                                        +--> whisper.cpp (voice)
```

- `app/`: Expo SDK application (expo-router, SQLite for local data, offline-first sync).
- `server/`: Node 22 HTTP server (`node:http`, `node:sqlite`). Accounts, sessions,
  history, attachments and projects are stored in local SQLite databases under `server/data/`.
- `scripts/`: repository tooling, including the personal-data guard.

The server only talks to Ollama on `127.0.0.1`. Keep the server reachable only
over a private network such as [Tailscale](https://tailscale.com).

## Requirements

- Node.js 22 or newer
- Ollama with at least one model pulled
- For voice input (optional): whisper.cpp (`whisper-cli`) and a ggml model file
- For the mobile app: Expo Go for development, or an EAS account for builds

## Quick start

See [docs/SETUP.md](docs/SETUP.md) for the full guide. In short:

```sh
npm run setup:hooks            # install the personal-data pre-commit hook (repo root)

cd server
cp .env.example .env           # then fill in the values (see docs/SETUP.md)
npm install
npm run user:create            # create the first (admin) account
npm run dev                    # start the server

cd ../app
npm install
npx expo start                 # open in Expo Go or a development build
```

## Configuration

Configuration lives in `server/.env` (never committed). The mobile app reads
`EXPO_OWNER` and `EAS_PROJECT_ID` from the environment for EAS builds, see
`app/app.config.js`.

## Development

```sh
cd server && npm run check     # type check and server tests
cd app && npx tsc --noEmit && npx jest
```

## Privacy and repository hygiene

Before every commit, the pre-commit hook runs `scripts/check-personal-data.sh`
in staged mode. It rejects private network addresses, personal e-mail
addresses and local file paths. If gitleaks is installed, it also scans for
secrets. Do not bypass the hook.

## License

MIT. See [LICENSE](LICENSE).
