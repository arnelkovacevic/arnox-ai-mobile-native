<div align="center">

# ✨ ArnoxAI-Mob

**Your own AI chat, running on your own machine.**

A native mobile app that talks to a small server on your computer, which forwards every
conversation to a local [Ollama](https://ollama.com) model. Nothing leaves your hardware.

<p>
  <img alt="Expo" src="https://img.shields.io/badge/Expo-SDK%2058-000020?style=for-the-badge&logo=expo&logoColor=white">
  <img alt="React Native" src="https://img.shields.io/badge/React%20Native-61DAFB?style=for-the-badge&logo=react&logoColor=black">
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white">
  <img alt="Node.js" src="https://img.shields.io/badge/Node.js-22+-339933?style=for-the-badge&logo=nodedotjs&logoColor=white">
  <img alt="Ollama" src="https://img.shields.io/badge/Ollama-local%20models-111111?style=for-the-badge&logo=ollama&logoColor=white">
  <img alt="SQLite" src="https://img.shields.io/badge/SQLite-local%20data-003B57?style=for-the-badge&logo=sqlite&logoColor=white">
  <img alt="Tailscale" src="https://img.shields.io/badge/Tailscale-private%20network-000000?style=for-the-badge&logo=tailscale&logoColor=white">
  <img alt="License" src="https://img.shields.io/badge/License-MIT-green?style=for-the-badge">
</p>

[**Features**](#-features) · [**How it works**](#-how-it-works) · [**Screenshots**](#-screenshots) · [**Quick start**](#-quick-start) · [**Setup guide**](docs/SETUP.md)

</div>

---

## 🚀 Features

<table>
<tr>
<td width="50%" valign="top">

### 💬 Chat with local models
Stream answers from any model Ollama serves on your machine, with image attachments.

### 🗂️ Projects
Group conversations into projects, move them between projects, and keep them in sync across your devices.

### 🎙️ Voice input
Record a message and let the server transcribe it with whisper.cpp.

### 🖼️ Images and files
Attach photos and documents to a conversation. Attachments are stored locally and removed with their conversation.

</td>
<td width="50%" valign="top">

### 📬 Gmail and calendar (optional)
Connect Gmail with OAuth. Tokens are encrypted on the server.

### 📊 System monitor
See memory, CPU, disk and uptime of the machine that runs your models.

### 🗄️ Archive
Browse past conversations and attachments, and see how much storage each user uses.

### 🔐 Private by design
Per-user accounts, bearer-token API, rate limiting, and a server that only talks to Ollama on loopback.

</td>
</tr>
</table>

---

## 🧭 How it works

```mermaid
flowchart LR
    A["📱 Mobile app<br/>Expo · React Native"] -- "HTTP over Tailscale<br/>bearer token" --> B["🖥️ Server<br/>Node.js 22"]
    B -- "127.0.0.1 only" --> C["🦙 Ollama<br/>local models"]
    B --> D["🗄️ SQLite<br/>accounts · history · projects"]
    B -. optional .-> E["🎙️ whisper.cpp<br/>voice"]
    B -. optional .-> F["📬 Gmail / Calendar<br/>OAuth"]
```

| Part | Folder | What it is |
|---|---|---|
| 📱 Mobile app | [`app/`](app) | Expo SDK app with expo-router, local SQLite cache and sync |
| 🖥️ Server | [`server/`](server) | Node 22 HTTP server with accounts, sessions, history and attachments |
| 🛠️ Tooling | [`scripts/`](scripts) | Personal-data guard and pre-commit hook |

---

## 📸 Screenshots

> Screenshots and a short demo GIF are coming soon.

<!-- When the images are added, replace this block with a table like:
| Chat | Projects | Voice | System |
|:---:|:---:|:---:|:---:|
| <img src="docs/media/chat.png" width="200"> | <img src="docs/media/projects.png" width="200"> | <img src="docs/media/voice.png" width="200"> | <img src="docs/media/system.png" width="200"> |
-->

---

## ⚡ Quick start

```sh
npm run setup:hooks                # install the personal-data pre-commit hook (repo root)

cd server
cp .env.example .env               # fill in the values, see docs/SETUP.md
npm install
npm run user:create                # first account becomes admin
npm run dev                        # start the server

cd ../app
npm install
npx expo start                     # open in Expo Go or a development build
```

📖 Full walkthrough: **[docs/SETUP.md](docs/SETUP.md)**

---

## 🧰 Stack

| | | |
|:---:|:---:|:---:|
| ![Expo](https://img.shields.io/badge/-Expo-000020?logo=expo&logoColor=white) | ![React Native](https://img.shields.io/badge/-React%20Native-61DAFB?logo=react&logoColor=black) | ![Reanimated](https://img.shields.io/badge/-Reanimated-6C47FF) |
| ![TypeScript](https://img.shields.io/badge/-TypeScript-3178C6?logo=typescript&logoColor=white) | ![Node.js](https://img.shields.io/badge/-Node.js-339933?logo=nodedotjs&logoColor=white) | ![SQLite](https://img.shields.io/badge/-SQLite-003B57?logo=sqlite&logoColor=white) |
| ![Ollama](https://img.shields.io/badge/-Ollama-111111?logo=ollama&logoColor=white) | ![Tailscale](https://img.shields.io/badge/-Tailscale-000000?logo=tailscale&logoColor=white) | ![EAS](https://img.shields.io/badge/-EAS%20Build-4630EB?logo=expo&logoColor=white) |

---

## 🛡️ Privacy and repository hygiene

- Conversations never leave your machine. The server reaches Ollama only on `127.0.0.1`.
- Secrets live in `server/.env`, which is git-ignored.
- A pre-commit hook (`scripts/check-personal-data.sh`) blocks commits that contain private network addresses, personal e-mail addresses or local file paths. Run `npm run setup:hooks` after cloning.

---

## 🧪 Development

```sh
cd server && npm run check             # type check and server tests
cd app && npx tsc --noEmit && npx jest # type check and app tests
```

---

## 📄 License

Released under the [MIT License](LICENSE). © 2026 Arnel Kovacevic.
