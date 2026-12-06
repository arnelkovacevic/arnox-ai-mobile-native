# Setup guide: self-hosting ArnoxAI-Mob

This guide runs the server on your own computer and connects the mobile app to it.
Traffic goes over a private network (Tailscale recommended), and the model runs
locally through Ollama.

Replace the example values in this guide with your own:

- `203.0.113.10`: the address of your server on the private network
- `you@example.com`: an account e-mail
- `example-host`: your machine name

## 1. Prerequisites

| Item | Why | Check |
|---|---|---|
| Node.js 22+ | Server runtime (`node:sqlite`) | `node -v` |
| Ollama | Runs the chat models | `ollama list` |
| Tailscale (recommended) | Private access from your phone | `tailscale ip -4` |
| whisper.cpp (optional) | Voice input | `whisper-cli --help` |
| Expo Go or an EAS account | Running or building the app | — |

Pull at least one chat model, for example:

```sh
ollama pull <model-name>
```

Ollama must listen on the loopback address. The server refuses any other Ollama host.

## 2. Configure the server

```sh
cd server
cp .env.example .env
npm install
```

Edit `server/.env`. The file is ignored by git and must stay private.

| Variable | Required | Value |
|---|---|---|
| `SERVER_TOKEN` | yes | At least 32 characters. Generate with `openssl rand -hex 32`. |
| `HOST` | no | Default `127.0.0.1`. Set it to your Tailscale address (for example `203.0.113.10`) so the phone can reach the server. |
| `PORT` | no | Default `8787`. |
| `PUBLIC_SERVER_URL` | no | Address shown in the pairing QR code, for example `http://203.0.113.10:8787`. |
| `OWNER_EMAIL` | recommended | The owner account. This account cannot be deleted from the command line. Leave empty to refuse all account deletion. |
| `CREDENTIALS_MASTER_KEY` | for Gmail | Base64 of 32 bytes. Generate with `openssl rand -base64 32`. |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | for Gmail | OAuth client from your Google Cloud project. |
| `CORS_ORIGINS` | no | Empty by default. Only needed for a web client. |
| `DB_PATH`, `ATTACHMENTS_DB` | no | Database locations. Default: files under `server/data/`. |
| `VOICE_WHISPER_BIN`, `VOICE_MODEL_PATH` | for voice | Path to `whisper-cli` and to a ggml model file. |

Do not paste the values of these variables into issues, chats or commits.

## 3. Create an account and start the server

```sh
npm run user:create            # the first account becomes the admin
npm run dev                    # development mode
# or
npm run build && npm start     # compiled build
```

Check the server locally:

```sh
curl -H "Authorization: Bearer $SERVER_TOKEN" http://127.0.0.1:8787/health
```

A response with status 200 means the server is running. To list accounts, run
`npm run user:list`.

## 4. Voice input (optional)

1. Install whisper.cpp and build `whisper-cli`.
2. Download a ggml model file (for example `ggml-small.bin`) and set
   `VOICE_MODEL_PATH` to its location.
3. On macOS the server converts recordings with the built-in `afconvert` tool.
   Set `VOICE_CONVERTER_BIN` if you use another converter.

## 5. Gmail and calendar connectors (optional)

1. Create an OAuth client in Google Cloud Console and add its ID and secret to `.env`.
2. Set `CREDENTIALS_MASTER_KEY`. Without it the Gmail connection stays disabled and the rest of the server works.
3. Connect the account with `npm run gmail:connect` and follow the prompts.

## 6. Set up the mobile app

```sh
cd app
npm install
npx expo start
```

Open the project in Expo Go on the same Tailscale network, or build a development
client. In the app, enter the server address (for example `http://203.0.113.10:8787`)
and the token from `server/.env`, or scan the pairing QR code when
`PUBLIC_SERVER_URL` is set.

### EAS builds (optional)

The EAS owner and project ID are not stored in the repository. Set them in your
shell or in `app/.env` before building:

```sh
export EXPO_OWNER=<your-expo-username>
export EAS_PROJECT_ID=<your-eas-project-id>
npx eas-cli build --platform android --profile preview   # Android APK
```

`app/app.config.js` reads these variables. Without them, the placeholder values
in `app/app.json` are used and the build fails, which is intended.

## 7. Contributing: personal data guard

Run this once in the repository root after cloning:

```sh
npm run setup:hooks
```

The pre-commit hook runs `scripts/check-personal-data.sh --staged`. It blocks
commits that contain private addresses, personal e-mail addresses or local file
paths. To check the whole working tree at any time, run:

```sh
npm run check:personal-data
```

## Troubleshooting

| Symptom | Likely cause |
|---|---|
| Server exits: `SERVER_TOKEN` error | Token is shorter than 32 characters. |
| Phone cannot connect | `HOST` is still `127.0.0.1`, or the phone is not on the same private network. |
| Chat shows no models | Ollama is not running on `127.0.0.1:11434`, or no model is pulled. |
| Voice fails | `whisper-cli` or the model path is wrong, or the recording is larger than the limit. |
| Account deletion refused | `OWNER_EMAIL` is not set, or the account is the owner account. |
