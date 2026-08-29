# Relay Instagram Assistant

A local, single-operator Instagram DM assistant built with Next.js, TypeScript, SQLite, Unipile, and OpenRouter. It answers supported questions from one editable business-context document and pauses automation when a person is needed.

## Message flow

```mermaid
flowchart LR
  IG[Instagram DM] --> U[Unipile webhook]
  U --> Q[(SQLite job queue)]
  Q --> W[Worker]
  W --> G{Grounded and safe?}
  G -->|Yes| R[Instagram reply]
  G -->|One detail missing| C[Ask one clarification]
  G -->|Human needed| P[Pause AI ownership]
  P --> A[Instagram acknowledgement]
  A --> WA[WhatsApp operator alert]
  WA --> H[Operator handles customer]
  H --> X[Resume AI in dashboard]
```

## Requirements

- Node.js 20+
- pnpm 10
- A Unipile DSN and API key
- An OpenRouter API key
- `cloudflared` for a temporary public webhook URL

## Local setup

```bash
cd instagram-assistant
cp .env.example .env.local
pnpm install
```

Fill in `.env.local`. Generate strong dashboard and webhook secrets, for example:

```bash
openssl rand -hex 32
```

Start the Next.js app and polling worker together:

```bash
pnpm dev
```

`predev` applies checked-in Drizzle migrations automatically. Open [http://localhost:3000](http://localhost:3000) and authenticate with `DASHBOARD_USERNAME` and `DASHBOARD_PASSWORD`.

## Cloudflare Quick Tunnel

Install Cloudflare's tunnel client if needed:

```bash
brew install cloudflared
```

In a second terminal:

```bash
cloudflared tunnel --url http://localhost:3000
```

Copy the generated `https://…trycloudflare.com` URL. In **Settings**:

1. Connect Instagram and complete any verification checkpoint.
2. Connect WhatsApp by QR code or pairing number.
3. Message the connected WhatsApp number, refresh its status, and select that chat as the operator destination.
4. Add product and business context.
5. Paste the current Quick Tunnel URL and register the webhook.

Quick Tunnel URLs normally change after restart. Register/refresh the webhook again whenever the URL changes.

## Commands

```bash
pnpm dev          # migrate, then run web + worker
pnpm build        # production build
pnpm start        # migrate, then run production web + worker
pnpm lint
pnpm typecheck
pnpm test
pnpm db:generate
pnpm db:migrate
```

## Safety and data handling

- Instagram passwords, WhatsApp credentials, and Instagram verification codes are never written to SQLite.
- Unipile and OpenRouter keys remain server-only.
- The dashboard is protected with HTTP Basic authentication because the tunnel URL is public.
- The webhook requires the private `Unipile-Auth` header, validates the active Instagram account, ignores outgoing echoes, and limits request bodies to 64 KiB.
- A conversation is changed to `human_owned` before acknowledgement or WhatsApp delivery is attempted.
- Network-ambiguous outbound sends remain pending for manual review instead of being retried automatically and potentially duplicated.

## MVP boundaries

This version handles text-only inbound Instagram DMs for one business. It intentionally excludes comments, campaigns, attachments, a visual automation builder, document upload/RAG, multi-tenancy, roles, and a human message composer.
