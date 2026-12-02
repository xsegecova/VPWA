# Serpent - VPWA chat

A Slack-like chat: channels, invitations, commands like `/join` and `/invite`,
live messages and mentions.

- `frontend/` - Quasar (Vue 3) app, runs on http://localhost:9000
- `backend/` - AdonisJS API with PostgreSQL and socket.io, runs on http://localhost:3333

## What you need

1. Node.js 24 or newer: https://nodejs.org/en/download
2. pnpm: `npm install -g pnpm`
3. Quasar CLI: `pnpm add -g @quasar/cli@latest`
4. PostgreSQL with an empty database (the default name is `backend`)

## Start the backend

```bash
cd backend
pnpm install
copy .env.example .env     # on macOS/Linux: cp .env.example .env
```

Fill in `DB_USER`, `DB_PASSWORD` and `DB_DATABASE` in `backend/.env`, then:

```bash
node ace generate:key      # writes APP_KEY into .env
node ace migration:run     # creates the tables
pnpm dev
```

## Start the frontend

```bash
cd frontend
pnpm install
pnpm quasar dev
```

The first time you open the project in VS Code it offers to install the
recommended extensions. Say yes and restart VS Code.

## Where things are

| Folder | What is inside |
| --- | --- |
| `backend/start/routes.ts` | Every HTTP endpoint (`/api/v1/...`) |
| `backend/app/controllers/` | Login, sign up, channels, invitations |
| `backend/app/services/channel_access.ts` | Shared checks: is the user a member, is the user banned |
| `backend/providers/socket_provider.ts` | Live chat: loading and sending messages over socket.io |
| `backend/database/migrations/` | Database tables |
| `frontend/src/services/` | Calls to the backend (HTTP and socket) |
| `frontend/src/composables/useChannel.ts` | Chat state: channels, messages, invitations |
| `frontend/src/composables/useTerminal.ts` | The `/commands` typed in the input |
| `frontend/src/layouts/`, `pages/`, `components/` | The screens |
