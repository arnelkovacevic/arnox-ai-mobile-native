<div align="center">

<img src="app/assets/images/icon.png" alt="ArnoxAI-Mob logo" width="120">

# ArnoxAI-Mob

**Your own AI chat, running on your own machine.**

A native mobile app that talks to a small server on your computer, which runs your conversations
on a local [Ollama](https://ollama.com) model. With local models your chats stay on your hardware.
Cloud models are optional, and every user brings their own API key.

<p>
  <img alt="License: MIT" src="https://img.shields.io/badge/License-MIT-green?style=for-the-badge">
  <img alt="Expo SDK 58" src="https://img.shields.io/badge/Expo-SDK%2058-000020?style=for-the-badge&logo=expo&logoColor=white">
  <img alt="Node.js 22+" src="https://img.shields.io/badge/Node.js-22%2B-339933?style=for-the-badge&logo=nodedotjs&logoColor=white">
  <img alt="Self-hosted" src="https://img.shields.io/badge/status-self--hosted-6366f1?style=for-the-badge">
</p>

<p>
  <a href="#-quick-start"><img alt="Quick start" src="https://img.shields.io/badge/%F0%9F%9A%80%20Quick%20start-7c3aed?style=flat-square"></a>
  <a href="docs/SETUP.md"><img alt="Setup guide" src="https://img.shields.io/badge/%F0%9F%93%96%20Setup%20guide-2563eb?style=flat-square"></a>
  <a href="https://github.com/arnelkovacevic/arnox-ai-mobile-native/issues"><img alt="Report an issue" src="https://img.shields.io/badge/%F0%9F%90%9B%20Report%20an%20issue-0f766e?style=flat-square"></a>
  <a href="https://arnox.dev"><img alt="Website" src="https://img.shields.io/badge/%F0%9F%8C%90%20arnox.dev-111827?style=flat-square"></a>
</p>

<img src="docs/media/00-hero.gif" alt="ArnoxAI Mobile in action" width="860">

</div>

---

## 🚀 Features

<table>
<tr>
<td width="50%" valign="top">

### 💬 Chat with local models
Stream answers from any model Ollama serves on your machine, with image attachments.

### ☁️ Cloud models, your own key
OpenRouter, Google Gemini, Anthropic, OpenAI, DeepSeek, Kimi and Mistral AI. Add your key in the app, switch each connection on or off, and pick models grouped by provider.

### 🗂️ Projects
Group conversations into projects, move them between projects, and keep them in sync across your devices.

### 🎙️ Voice input
Record a message and let the server transcribe it with whisper.cpp.

### 📎 Images and files
Attach photos and documents to a conversation, including to cloud models that accept images. Attachments are stored locally and removed with their conversation.

### 🎨 Image generation
An **Images** page with a Local and a Cloud model picker, format and style. Cloud images are created directly by your provider (OpenAI, Gemini, OpenRouter) and stay on your phone; local models go through your server.

### 🔊 Read aloud
Have any answer read in its own language with the voices of your phone, offline.

</td>
<td width="50%" valign="top">

### 📧 Gmail and 📅 calendar (optional)
Connect Gmail with OAuth. Tokens are encrypted on the server. The assistant can read, create and delete calendar events.

### 🛠️ Tools with your permission
Web search, calendar, reminders, contacts, location and Gmail. A clear permission window shows exactly what will run before it runs.

### 📊 System monitor
Memory, CPU, disk and uptime of the machine that runs your models.

### 🗄️ Archive
Browse past conversations and attachments, and see how much storage each user uses.

### 🔒 Private by design
Per-user accounts, bearer-token API, rate limiting, and local models reached only on loopback. Cloud keys stay on your phone.

</td>
</tr>
</table>

---

## 🧭 How it works

<p align="center">
  <img src="docs/media/flow.svg" alt="Animated diagram: the mobile app sends requests over Tailscale to the server, which forwards them to a local Ollama model" width="860">
</p>

```mermaid
flowchart LR
    A["📱 Mobile app<br/>Expo · React Native"] -- "HTTP over Tailscale<br/>bearer token" --> B["🖥️ Server<br/>Node.js 22"]
    B -- "127.0.0.1 only" --> C["🦙 Ollama<br/>local models"]
    B --> D["🗄️ SQLite<br/>accounts · history · projects"]
    B -. optional .-> E["🎙️ whisper.cpp<br/>voice"]
    B -. optional .-> F["📬 Gmail / Calendar<br/>OAuth"]
    B -. "your API key" .-> G["☁️ Cloud models<br/>7 providers"]
    A -. "tools off or server down" .-> G
```

| Part | Folder | What it is |
|---|---|---|
| 📱 Mobile app | [`app/`](app) | Expo SDK app with expo-router, local SQLite cache and sync |
| 🖥️ Server | [`server/`](server) | Node 22 HTTP server with accounts, sessions, history and attachments |
| 🛠️ Tooling | [`scripts/`](scripts) | Personal-data guard and pre-commit hook |

---

## ⚡ Quick start

> ⚠️ **Tested on macOS and iOS.** Windows and Linux have not been tested. The server's system monitor and voice input use macOS-only tools. See the [platform support table](docs/SETUP.md).

```sh
npm run setup:hooks                # install the personal-data pre-commit hook (repo root)

cd server
cp .env.example .env               # fill in the values, see the table below
npm install
npm run user:create                # the first account becomes admin
npm run dev                        # start the server

cd ../app
npm install
npx expo start                     # open in Expo Go or a development build
```

📖 Full walkthrough: **[docs/SETUP.md](docs/SETUP.md)**

### ⚙️ Server configuration

| Variable | Required | What it does |
|---|:---:|---|
| `SERVER_TOKEN` | ✅ | Bearer token for the app. At least 32 characters. |
| `HOST` | ➖ | Listen address. Default `127.0.0.1`. Set your private network address to reach it from the phone. |
| `PORT` | ➖ | Port. Default `8787`. |
| `PUBLIC_SERVER_URL` | ➖ | Address encoded in the pairing QR code. |
| `OWNER_EMAIL` | ➖ | Owner account. Cannot be deleted from the command line. |
| `CREDENTIALS_MASTER_KEY` | 🔌 | Encrypts Gmail tokens. Needed only for the Gmail connector. |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | 🔌 | OAuth client for the Gmail connector. |
| `VOICE_WHISPER_BIN` / `VOICE_MODEL_PATH` | 🔌 | whisper.cpp binary and model file for voice input. |
| `BRAVE_API_KEY` | 🔌 | Brave Search for the web search tool. Without it, DuckDuckGo is used. |
| `CORS_ORIGINS` | ➖ | Allowed web origins. Empty by default. |

✅ required · ➖ optional · 🔌 only for a specific feature

### ☁️ Cloud models (optional)

No server settings are needed. In the app, open **Settings → Connections**, choose a provider, paste your own API key and pick the models. Usage is billed by the provider to your account. Details: [cloud models in the setup guide](docs/SETUP.md#9-cloud-models-optional).

---

## 🙋 Who is this for

- People who want an AI assistant without sending their conversations to a cloud provider.
- People who also want to use cloud models, with their own keys, from the same app.
- Developers who run models with Ollama and want a phone client for them.
- Anyone who wants a self-hosted, auditable starting point for a mobile AI app.

---

## 🧰 Stack

| | | |
|:---:|:---:|:---:|
| ![Expo](https://img.shields.io/badge/-Expo-000020?logo=expo&logoColor=white) | ![React Native](https://img.shields.io/badge/-React%20Native-61DAFB?logo=react&logoColor=black) | ![Reanimated](https://img.shields.io/badge/-Reanimated-6C47FF) |
| ![TypeScript](https://img.shields.io/badge/-TypeScript-3178C6?logo=typescript&logoColor=white) | ![Node.js](https://img.shields.io/badge/-Node.js-339933?logo=nodedotjs&logoColor=white) | ![SQLite](https://img.shields.io/badge/-SQLite-003B57?logo=sqlite&logoColor=white) |
| ![Ollama](https://img.shields.io/badge/-Ollama-111111?logo=ollama&logoColor=white) | ![Tailscale](https://img.shields.io/badge/-Tailscale-000000?logo=tailscale&logoColor=white) | ![EAS](https://img.shields.io/badge/-EAS%20Build-4630EB?logo=expo&logoColor=white) |

---

## 🎬 See it in action

### 🚀 First launch

<p align="center">
  <img src="docs/media/01-welcome.gif" width="260" alt="Welcome screen">
  <br><sub><b>Start with a clean welcome screen</b></sub>
</p>

---

### 💬 Chat

<table>
<tr>
<td align="center" width="50%">
  <img src="docs/media/03-chat-streaming.gif" width="260" alt="Streaming chat">
  <br><sub><b>Answers stream in as they are generated</b></sub>
</td>
<td align="center" width="50%">
  <img src="docs/media/04-response-stats.gif" width="260" alt="Response statistics">
  <br><sub><b>Speed and details for every response</b></sub>
</td>
</tr>
</table>

---

### 🧠 Models

<p align="center">
  <img src="docs/media/02-model-picker.gif" width="260" alt="Model picker">
  <br><sub><b>Pick a local model, or a cloud model from your own connections</b></sub>
</p>

---

### 🔌 Connectors and tools

<table>
<tr>
<td align="center" width="50%">
  <img src="docs/media/06-connectors.gif" width="260" alt="Connectors">
  <br><sub><b>Calendar, reminders, contacts and Gmail</b></sub>
</td>
<td align="center" width="50%">
  <img src="docs/media/07-tools-light.gif" width="260" alt="Built-in tools">
  <br><sub><b>Built-in tools in action</b></sub>
</td>
</tr>
</table>

---

### ⚙️ System

<p align="center">
  <img src="docs/media/05-system-engine.gif" width="260" alt="System and engine monitor">
  <br><sub><b>Live system and engine monitor</b></sub>
</p>

---

## 🛡️ Privacy and repository hygiene

- With local models, conversations never leave your machine. The server reaches Ollama only on `127.0.0.1`.
- With a cloud model, the conversation and any tool results are sent to the provider you chose, under its terms.
- Cloud API keys are stored in the phone's secure storage, per account. The server uses a key only for the request that carries it and never stores or logs it.
- Web search queries are sent to the search provider configured on the server.
- Secrets live in `server/.env`, which is git-ignored.
- A pre-commit hook (`scripts/check-personal-data.sh`) blocks commits that contain private network addresses, personal e-mail addresses or local file paths. Run `npm run setup:hooks` after cloning.

---

## 🗺️ Roadmap

- [ ] Short narrated demo video
- [ ] Release build for iOS
- [ ] Documentation in more languages

---

## 🤝 Contributing

Issues and pull requests are welcome. Before opening a pull request:

1. Run `npm run setup:hooks` in the repo root.
2. Make sure `cd server && npm run check` and `cd app && npx tsc --noEmit && npx jest` pass.
3. Keep personal data (addresses, e-mails, local paths) out of commits. The hook will stop you if you add some.

---

## 📬 Contact

- 🌐 Website: [arnox.dev](https://arnox.dev)

## 📄 License

Released under the [MIT License](LICENSE). © 2026 Arnel Kovacevic.
