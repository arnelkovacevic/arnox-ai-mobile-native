# Setup guide: self-hosting ArnoxAI-Mob

This guide runs the server on your own computer and connects the mobile app to it.
Traffic goes over a private network (Tailscale), and models run locally through Ollama.
Cloud models are optional (section 9).

## ⚠️ Platform support

**The project has been tested on macOS and iOS.** Windows and Linux have not been tested.

| Part | macOS | iOS | Windows | Linux |
|---|:---:|:---:|:---:|:---:|
| Server (`server/`) | ✅ tested | — | ❌ not tested | ❌ not tested |
| Mobile app, development with Expo Go (`app/`) | ✅ tested | ✅ tested | ❌ not tested | ❌ not tested |
| Android APK build with EAS | ✅ tested | — | ❌ not tested | ❌ not tested |

Some features use macOS-only tools, so they will not work on other systems without changes:

- **System monitor** uses `vm_stat`, `sysctl`, `sw_vers` and `/System/Volumes/Data`.
- **Voice input** converts recordings with `afconvert`, which exists only on macOS.

Chat and the rest of the server are not tested on other systems either.

The steps below assume a Mac for the server.

## 1. What you need

| Item | Why | How to check |
|---|---|---|
| A Mac with macOS | Server and development (tested platform) | — |
| Node.js 22 or newer | Runs the server | `node -v` |
| Ollama | Runs the chat models on your Mac | `ollama list` |
| Tailscale | Private network between your Mac and your phone | `tailscale ip -4` |
| Expo Go on your phone | Opens the app during development | App Store / Google Play |

Install Node.js from [nodejs.org](https://nodejs.org) (version 22 or newer), Ollama from
[ollama.com](https://ollama.com), and Tailscale from [tailscale.com](https://tailscale.com).
Sign in to Tailscale on the Mac and on the phone with the same account.

Download at least one model. Any model from the [Ollama library](https://ollama.com/library) works, for example:

```sh
ollama pull gemma3
```

Ollama runs on your Mac and listens on `127.0.0.1:11434`. The server talks only to that address.

## 2. Get the code

Open Terminal and run:

```sh
git clone https://github.com/arnelkovacevic/arnox-ai-mobile-native.git
cd arnox-ai-mobile-native
npm run setup:hooks
```

`npm run setup:hooks` installs a small check that stops commits containing personal data.
You can skip it if you only run the app, but it is recommended for anyone who changes the code.

## 3. Configure the server

```sh
cd server
cp .env.example .env
npm install
```

Create a secret token for the app and copy the output:

```sh
openssl rand -hex 32
```

Open `server/.env` in any text editor and fill in these values:

| Variable | What to put there |
|---|---|
| `SERVER_TOKEN` | The token you just generated (at least 32 characters). |
| `HOST` | Your Mac's Tailscale address, from `tailscale ip -4` (for example `203.0.113.10`). Leave it at `127.0.0.1` if you only test on the Mac itself. |
| `OWNER_EMAIL` | The e-mail address of your own account. It cannot be deleted from the command line. |

Optional values:

| Variable | When you need it |
|---|---|
| `PUBLIC_SERVER_URL` | To show a pairing QR code in the app, for example `http://203.0.113.10:8787`. |
| `CREDENTIALS_MASTER_KEY` | Only for Gmail. Generate it with `openssl rand -base64 32`. |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Only for Gmail. Create them in Google Cloud Console. |
| `VOICE_WHISPER_BIN`, `VOICE_MODEL_PATH` | Only for voice input (see section 10). |
| `LOCAL_IMAGE_URL` | Only for local image models (section 9). Loopback address only. |
| `BRAVE_API_KEY` | Only for Brave web search (see section 10). |

Cloud model keys do **not** go into `server/.env`. Every user adds their own key in the app (section 9).

Keep `server/.env` private. It is ignored by git, so it will not be uploaded. Do not paste its
values into chats, issues or commits.

## 4. Create your account (Terminal)

The app has no sign-up screen. The first account is created in Terminal, in the `server` folder:

```sh
npm run user:create
```

Enter your e-mail address and a password when asked. This first account becomes the **admin**.
Admins can create more accounts later in the app (Settings → Users).

To see the accounts that exist, run `npm run user:list`.

## 5. Start the server

```sh
npm run dev
```

Leave this Terminal window open while you use the app. The server stops when you close it.

To check that it works, open a second Terminal window and run:

```sh
curl -H "Authorization: Bearer <your SERVER_TOKEN>" http://127.0.0.1:8787/health
```

Replace `<your SERVER_TOKEN>` with the token from `server/.env`. A response with status `200`
means the server is running.

## 6. Set up the phone app

On your Mac, in a new Terminal window:

```sh
cd arnox-ai-mobile-native/app
npm install
npx expo start
```

A QR code appears in Terminal. On your phone:

1. Make sure Tailscale is connected (the same account as on the Mac).
2. Open **Expo Go** and scan the QR code.

If Expo Go cannot connect, stop `npx expo start` and start it with your Mac's Tailscale address:

```sh
REACT_NATIVE_PACKAGER_HOSTNAME=<your Tailscale address> npx expo start
```

## 7. Connect the app to the server

In the app: **Settings → Server and model**.

1. **Server address:** enter `http://<your Tailscale address>:8787`, for example `http://203.0.113.10:8787`.
2. **Token:** enter the `SERVER_TOKEN` from `server/.env`.
3. Tap **Test connection**. You should see a success message.
4. Tap **Save**.

If you set `PUBLIC_SERVER_URL` on the server, you can scan the pairing QR code instead.

## 8. Sign in

Enter the e-mail and password you created in section 4. After that, pick a model and send your first message.

If no models appear, check that Ollama is running and that you pulled a model (section 1).

## 9. Cloud models (optional)

You can use cloud models next to your local ones. Each account uses its **own** API key, including
the owner. No server setting is needed.

| Provider | Where to create the key |
|---|---|
| OpenRouter | [openrouter.ai/keys](https://openrouter.ai/keys) |
| Google Gemini | [aistudio.google.com/apikey](https://aistudio.google.com/apikey) |
| Anthropic | [console.anthropic.com](https://console.anthropic.com) |
| OpenAI | [platform.openai.com/api-keys](https://platform.openai.com/api-keys) |
| DeepSeek | [platform.deepseek.com](https://platform.deepseek.com) |
| Kimi | [platform.moonshot.ai](https://platform.moonshot.ai) |
| Mistral AI | [console.mistral.ai](https://console.mistral.ai) |

A chat subscription (for example ChatGPT Plus or Claude Pro) is not an API key and does not work here.
Usage is billed by the provider. Check its current prices and free limits before you start.

In the app:

1. Open **Settings → Connections** and choose a provider.
2. Paste your API key and save it.
3. Load the model list and select the models you want.
4. Keep the connection switched **on**.

The models then appear under **Cloud** in the model picker and in the Hub, grouped by provider.
A connection that is switched off, or has no key, is hidden. Removing the key also removes the model
selection from the phone.

**How requests travel:**

| Situation | Path | Tools |
|---|---|---|
| Tools on and server reachable | Phone → your server → provider | ✅ |
| Tools off, or server unreachable | Phone → provider directly | ❌ |

The key is stored in the phone's secure storage. On the server path it is sent with the request and is
not stored or logged.

**Images to cloud models:** photos are sent to the provider together with the message they belong to.
Models that report no image support block the send; for providers that do not report it (Gemini, OpenAI,
DeepSeek, Kimi) the photo is sent and the provider decides.

**Reading answers aloud** uses the voices of the phone itself (`expo-speech`). Nothing leaves the device.
The language is detected from the answer (Bosnian, Italian, English, German).

### Image generation (Images page)

Open **Images** in the side menu. Pick a model under **Local** or **Cloud**, describe the image, choose a
format and style, and tap **Create**.

- **Cloud** (OpenAI, Google Gemini, OpenRouter): the phone calls the provider directly with your key, the
  server is not involved. Every image is billed by the provider. Images are stored **on the phone only**,
  per account, so they are not on your other devices and are removed with the app. Save the ones you need to
  the gallery. Keep the app open while an image is being created.
- **Local**: goes through your server. Ollama does not generate images yet, so set `LOCAL_IMAGE_URL` in
  `server/.env` to a service on the same machine that offers the OpenAI images API
  (`/v1/models`, `/v1/images/generations`), for example `http://127.0.0.1:9000`. Without it the Local tab
  is empty. These images are stored on the server, per account.

## 10. Optional features

**Web search:** without any setting the server uses DuckDuckGo. For Brave Search, set `BRAVE_API_KEY`
in `server/.env` and restart the server. The key belongs to the server, so all users share its quota.
Details: [brave-pretraga.md](brave-pretraga.md) (in Bosnian).

**Voice input (macOS):**

1. Install whisper.cpp and build `whisper-cli`.
2. Download a ggml model file, for example `ggml-small.bin`.
3. In `server/.env`, set `VOICE_WHISPER_BIN` to the `whisper-cli` path and `VOICE_MODEL_PATH` to the model file.
4. The server converts recordings with the built-in `afconvert` tool. Only macOS has it.

**Gmail and calendar:**

1. Create an OAuth client in Google Cloud Console and put its ID and secret in `server/.env`.
2. Set `CREDENTIALS_MASTER_KEY`. Without it, Gmail stays disabled and the rest works.
3. Connect your account with `npm run gmail:connect -- <email of the account in the app>` and follow the prompts.

**Tool permissions:** in the app, each tool can be set to never, ask every time, or always. When it asks,
the window shows what will run. Deleting calendar events has its own setting and removes one
occurrence at a time.

## 11. Build an Android APK (optional)

Building uses [EAS](https://expo.dev) and requires an Expo account. The owner and project ID are
not stored in the repository. Set them before building:

```sh
export EXPO_OWNER=<your Expo username>
export EAS_PROJECT_ID=<your EAS project ID>
cd app
npx eas-cli build --platform android --profile preview
```

`app/app.config.js` reads these two values. Without them, the placeholder values in `app/app.json`
are used, and the build will not succeed until you set them.

## Updating

```sh
git pull
cd server && npm install && npm run build
cd ../app && npm install
```

Restart the server after updating. An app installed from an older APK cannot use cloud models through
the server, so build a new APK.

## Troubleshooting

| Problem | What to check |
|---|---|
| Server stops with a `SERVER_TOKEN` error | The token must be at least 32 characters. Generate a new one with `openssl rand -hex 32`. |
| Phone cannot reach the server | `HOST` must be your Tailscale address, not `127.0.0.1`. Tailscale must be connected on both devices. |
| Expo Go cannot load the app | Use `REACT_NATIVE_PACKAGER_HOSTNAME=<Tailscale address> npx expo start` (section 6). |
| No models in the app | Ollama must be running, and at least one model must be pulled (`ollama list`). |
| "Server is unreachable" in the chat | The Mac is awake, the server is running, and Tailscale is connected on both devices. |
| "No API key for this model" or "connection is off" | **Settings → Connections**: add the key and switch the connection on. |
| "The provider rejected your API key" | Create a new key at the provider and save it again. |
| "No credit left" or "limit reached" | Add credit at the provider, wait, or choose another model. |
| Login fails | Use the e-mail and password from `npm run user:create`. Check the account with `npm run user:list`. |
| Voice fails | Check `VOICE_WHISPER_BIN` and `VOICE_MODEL_PATH`. Voice works on macOS only. |
| Account deletion refused | `OWNER_EMAIL` is not set, or the account is the owner account. |

## Contributing: personal data guard

After cloning, run `npm run setup:hooks` once. The pre-commit hook runs
`scripts/check-personal-data.sh --staged`, which blocks commits with private addresses,
personal e-mail addresses or local file paths. To check the whole working tree at any time:

```sh
npm run check:personal-data
```
