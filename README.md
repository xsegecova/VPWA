# Serpent - VPWA chat

A Slack-like chat: channels, invitations, commands like `/join` and `/invite`,
live messages and mentions.

- `frontend/` - Quasar (Vue 3) app, runs on http://localhost:9000
- `backend/` - AdonisJS API with PostgreSQL and socket.io, runs on http://localhost:3333

## Project documentation

[Dokumentácia projektu](docs/dokumentacia.pdf)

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

## PWA

Install the PWA-specific dependencies once, then start PWA development mode:

```bash
cd frontend
pnpm --dir src-pwa install --frozen-lockfile
pnpm dev:pwa
```

For testing on a phone on the same local network, open the computer's address,
for example `http://10.1.1.99:9200`. Keep the backend running on the computer.
The development server forwards `/api` and `/socket.io` to `http://localhost:3333`;
the phone does not need to access port 3333. Leave `API_BASE_URL` unset for this
setup. If the backend uses another local address, set `API_PROXY_TARGET` when
starting the frontend. HTTP over a LAN address allows testing the chat;
service worker registration and PWA installation require a secure context (HTTPS).

For the production version, run `pnpm build` in `frontend/`. The installable app
is generated in `frontend/dist/pwa/`. Serve that directory with a static web
server; opening `index.html` directly does not register a service worker.
For example, with the global Quasar CLI installed as described above:

```bash
quasar serve dist/pwa --port 9000
```

Open `http://localhost:9000` and use the browser's **Install app** option. On
iOS, use Safari's **Share → Add to Home Screen**. Production hosting needs HTTPS,
and the API must also be reachable over HTTPS. Configure the API address through
`API_BASE_URL` when building and allow the deployed frontend origin in the
backend's HTTP CORS and socket.io CORS configuration.

The service worker caches the application interface and static assets. Sending
messages, logging in and loading chat data still require a connection to the
backend. When hosting, send `Cache-Control: no-cache` for `sw.js` and `index.html`
so updates can be detected. The app offers a reload when a new version is ready.

PWA setup follows the [Quasar PWA documentation](https://quasar.dev/quasar-cli-vite/developing-pwa/configuring-pwa/).
Regular SPA development remains available through `pnpm dev`; `pnpm build:spa`
creates a SPA build if needed.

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
