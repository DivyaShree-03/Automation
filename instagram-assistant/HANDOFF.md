# Instagram Assistant MVP Handoff

## Current status

The first locally testable MVP is implemented under `instagram-assistant/`. It is a standalone TypeScript/Node.js application and does not use or modify the Chatwoot/FastAPI prototype in the repository root.

Completed capabilities:

- Connect one Instagram account through Unipile native authentication.
- Continue an Instagram verification checkpoint without storing the verification code.
- Connect one WhatsApp account through Unipile QR or pairing-code authentication.
- Select an existing WhatsApp chat as the operator alert destination.
- Receive and deduplicate inbound Instagram text-message webhooks.
- Process persisted webhook jobs in a separate polling worker.
- Answer supported questions using OpenRouter, recent conversation history, and one editable product-context document.
- Ask one clarification when missing information can resolve uncertainty.
- Escalate human requests, complaints, refunds, sensitive topics, unsupported answers, and repeated uncertainty.
- Pause automation before sending escalation messages.
- Send a deterministic Instagram acknowledgement and a WhatsApp operator alert.
- Keep human-owned conversations paused until the operator selects **Resume AI**.
- Display account health, webhook state, conversations, messages, escalation details, failed jobs, and retry controls in the dashboard.

## Architecture

- Next.js 16 App Router and React 19
- TypeScript and Node.js
- Tailwind CSS 4 with application-specific global styling
- SQLite with `better-sqlite3`
- Drizzle ORM and checked-in SQL migrations
- Separate TypeScript polling worker
- Unipile REST APIs through a typed native `fetch` client
- OpenRouter through the OpenAI Node SDK
- Zod validation at environment, provider, action, and LLM boundaries
- HTTP Basic authentication for the local/tunnel dashboard

## Important files

- `src/app/page.tsx` — operations overview
- `src/app/settings/page.tsx` — account, knowledge, destination, and webhook configuration
- `src/app/inbox/page.tsx` — conversation list
- `src/app/inbox/[conversationId]/page.tsx` — timeline and operator controls
- `src/app/api/webhooks/unipile/route.ts` — public Unipile webhook boundary
- `src/app/actions/` — authenticated dashboard mutations
- `src/lib/automation/process-message.ts` — reply and escalation orchestration
- `src/lib/automation/guardrails.ts` — deterministic escalation policy
- `src/lib/openrouter/client.ts` — structured LLM decision contract
- `src/lib/unipile/client.ts` — Unipile API wrapper
- `src/worker/index.ts` — worker runtime
- `src/worker/jobs.ts` — atomic claims, chat serialization, leases, and stale recovery
- `src/db/schema.ts` — local data model
- `drizzle/` — database migrations
- `.env.example` — required configuration
- `README.md` — local setup and demo instructions

## Local startup

```bash
cd instagram-assistant
cp .env.example .env.local
pnpm install
pnpm dev
```

`pnpm dev` applies migrations before starting Next.js and the worker.

Start a public Cloudflare Quick Tunnel separately:

```bash
cloudflared tunnel --url http://localhost:3000
```

Copy the generated HTTPS URL into **Settings → Webhook and tunnel**, then register or refresh the webhook.

## Required environment values

Configure these in `.env.local`:

- `UNIPILE_DSN`
- `UNIPILE_API_KEY`
- `OPENROUTER_API_KEY`
- `DASHBOARD_USERNAME`
- `DASHBOARD_PASSWORD`
- `WEBHOOK_SECRET`

Optional values have working defaults in `.env.example`.

Do not commit `.env.local` or any live credentials.

## Dashboard setup sequence

1. Connect Instagram and finish any verification checkpoint.
2. Connect WhatsApp by scanning the QR code or using a pairing number.
3. Send a message to the connected WhatsApp number so an operator chat exists.
4. Refresh the WhatsApp account status.
5. Select the operator WhatsApp chat.
6. Add product and business context.
7. Enter the current Cloudflare Quick Tunnel URL and register the webhook.
8. Send test Instagram DMs for normal reply, clarification, and escalation scenarios.

## Verification completed

The following commands pass:

```text
pnpm lint
pnpm typecheck
pnpm test       # 20 tests pass
pnpm build
```

A production smoke test also confirmed:

- `/api/health` returns HTTP 200.
- Dashboard requests without Basic Auth return HTTP 401.
- Authenticated dashboard requests return HTTP 200.

## Tests covered

- Hard escalation categories
- Confidence and grounding normalization
- One-clarification limit
- Structured LLM decision validation
- Webhook authentication
- Duplicate webhook idempotency
- Outgoing echo filtering
- Human-owned reply suppression
- Grounded reply persistence
- Escalation acknowledgement and WhatsApp ordering
- Per-chat job serialization
- Worker lease recovery
- Retry-limit handling

## Security and reliability notes

- Instagram passwords and verification codes are forwarded directly to Unipile and never persisted.
- API keys are server-only.
- Unipile webhooks require a timing-safe `Unipile-Auth` header comparison.
- Webhook bodies are limited to 64 KiB.
- Events from unknown accounts and providers are rejected.
- Outgoing message echoes and non-text messages are ignored.
- Conversation ownership is changed to `human_owned` before escalation messages are sent.
- Outbound operations are persisted before external sends.
- Network-ambiguous delivery is not automatically retried. An operator-authorized manual retry can be used after checking the destination.
- Quick Tunnel URLs change after restart, so the webhook must be refreshed when that happens.

## Not yet verified with live services

The implementation has not completed a live end-to-end Instagram → OpenRouter → WhatsApp test because production Unipile and OpenRouter credentials were not available during development.

The next operator should run the dashboard setup sequence with real test accounts and verify:

1. Instagram native login and checkpoint behavior.
2. WhatsApp QR/pairing behavior.
3. Exact live webhook payload compatibility.
4. A grounded Instagram reply.
5. One clarification followed by a supported reply or escalation.
6. Human-request/refund escalation, acknowledgement, WhatsApp alert, and reply suppression.
7. Resume AI behavior on the next inbound DM.

## Deliberate MVP exclusions

- Instagram comments and keyword triggers
- Attachments and voice messages
- Outbound campaigns
- Visual automation builder
- PDF/document ingestion and RAG
- Analytics
- Customer signup, roles, and multi-tenancy
- Human message composer
- Production deployment and an external durable queue
