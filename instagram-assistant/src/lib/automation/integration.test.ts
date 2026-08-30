import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  decideReply: vi.fn(),
  listMessages: vi.fn(),
  sendMessage: vi.fn(),
}));

vi.mock("@/lib/openrouter/client", () => ({
  decideReply: mocks.decideReply,
}));

vi.mock("@/lib/unipile/client", () => {
  class UnipileError extends Error {
    constructor(
      message: string,
      readonly status: number,
    ) {
      super(message);
    }
  }
  class AmbiguousDeliveryError extends Error {}
  return {
    UnipileError,
    AmbiguousDeliveryError,
    unipile: {
      listMessages: mocks.listMessages,
      sendMessage: mocks.sendMessage,
    },
  };
});

let temporaryDirectory: string;
let database: typeof import("@/db");
let schema: typeof import("@/db/schema");
let processMessageEvent: typeof import("./process-message").processMessageEvent;
let webhookPost: typeof import("@/app/api/webhooks/unipile/route").POST;

function payload(overrides: Record<string, unknown> = {}) {
  return {
    account_id: "ig-account",
    account_type: "INSTAGRAM",
    account_info: { user_id: "business-user" },
    event: "message_received",
    chat_id: `chat-${randomUUID()}`,
    timestamp: new Date().toISOString(),
    message_id: `message-${randomUUID()}`,
    message: "What colors are available?",
    sender: {
      attendee_id: "attendee-1",
      attendee_name: "Taylor",
      attendee_provider_id: "customer-1",
    },
    attachments: [],
    ...overrides,
  };
}

function requestFor(body: unknown, secret = "test-webhook-secret") {
  return new Request("http://localhost/api/webhooks/unipile", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "unipile-auth": secret,
    },
    body: JSON.stringify(body),
  });
}

async function persistedEvent(data: ReturnType<typeof payload>) {
  const event = {
    id: randomUUID(),
    eventKey: `${data.account_id}:${data.message_id}`,
    accountId: String(data.account_id),
    chatId: String(data.chat_id),
    messageId: String(data.message_id),
    payload: data,
    state: "pending" as const,
    attemptCount: 1,
    nextAttemptAt: new Date(),
    leaseUntil: null,
    lastError: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  database.db.insert(schema.webhookEvents).values(event).run();
  return event;
}

beforeAll(async () => {
  temporaryDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "instagram-assistant-test-"));
  process.env.DATABASE_PATH = path.join(temporaryDirectory, "test.db");
  process.env.WEBHOOK_SECRET = "test-webhook-secret";
  process.env.LLM_CONFIDENCE_THRESHOLD = "0.7";
  process.env.OPENROUTER_API_KEY = "test-openrouter-key";
  process.env.UNIPILE_DSN = "https://unipile.invalid";
  process.env.UNIPILE_API_KEY = "test-unipile-key";

  database = await import("@/db");
  schema = await import("@/db/schema");
  migrate(database.db, { migrationsFolder: path.resolve("drizzle") });
  ({ processMessageEvent } = await import("./process-message"));
  ({ POST: webhookPost } = await import("@/app/api/webhooks/unipile/route"));

  database.db
    .insert(schema.appSettings)
    .values({
      id: 1,
      instagramAccountId: "ig-account",
      productContext: "The product is available in blue and green.",
      confidenceThreshold: 0.7,
    })
    .onConflictDoUpdate({
      target: schema.appSettings.id,
      set: {
        instagramAccountId: "ig-account",
        productContext: "The product is available in blue and green.",
      },
    })
    .run();
});

beforeEach(() => {
  mocks.decideReply.mockReset();
  mocks.listMessages.mockReset();
  mocks.sendMessage.mockReset();
  mocks.listMessages.mockResolvedValue({ items: [] });
  mocks.sendMessage.mockImplementation(async () => ({
    object: "MessageSent",
    message_id: randomUUID(),
  }));
});

afterAll(() => {
  database?.sqlite.close();
  if (temporaryDirectory) {
    fs.rmSync(temporaryDirectory, { recursive: true, force: true });
  }
});

describe("Unipile webhook ingestion", () => {
  it("requires the private webhook header", async () => {
    const response = await webhookPost(requestFor(payload(), "wrong-secret"));
    expect(response.status).toBe(401);
  });

  it("persists one job for duplicate deliveries", async () => {
    const message = payload();
    const first = await webhookPost(requestFor(message));
    const second = await webhookPost(requestFor(message));
    expect(first.status).toBe(200);
    expect(await second.json()).toMatchObject({ accepted: true, duplicate: true });

    const stored = database.db
      .select()
      .from(schema.webhookEvents)
      .all()
      .filter((event) => event.messageId === message.message_id);
    expect(stored).toHaveLength(1);
  });

  it("ignores outgoing message echoes", async () => {
    const response = await webhookPost(
      requestFor(
        payload({
          sender: {
            attendee_id: "self",
            attendee_name: "Business",
            attendee_provider_id: "business-user",
          },
        }),
      ),
    );
    expect(await response.json()).toMatchObject({ ignored: "outgoing_echo" });
  });

  it("ignores outgoing echoes flagged by is_sender even when the sender's provider id differs from account_info.user_id", async () => {
    // Regression test: on Instagram, the connected account can report a
    // different id as a message sender (attendee_provider_id) than its own
    // account_info.user_id. Relying on that comparison alone let the bot's
    // own replies be treated as new customer messages, causing it to reply
    // to itself forever. is_sender must be checked directly.
    const response = await webhookPost(
      requestFor(
        payload({
          is_sender: true,
          sender: {
            attendee_id: "self",
            attendee_name: "Business",
            attendee_provider_id: "a-completely-different-id",
          },
        }),
      ),
    );
    expect(await response.json()).toMatchObject({ ignored: "outgoing_echo" });
  });
});

describe("message processing state machine", () => {
  it("stores a message without calling AI when a conversation is human-owned", async () => {
    const message = payload();
    database.db.insert(schema.conversations).values({
      id: randomUUID(),
      chatId: String(message.chat_id),
      accountId: "ig-account",
      participantName: "Taylor",
      state: "human_owned",
      lastMessagePreview: "Previous message",
      lastMessageAt: new Date(),
    }).run();
    const event = await persistedEvent(message);

    await processMessageEvent(event);

    expect(mocks.decideReply).not.toHaveBeenCalled();
    expect(mocks.sendMessage).not.toHaveBeenCalled();
    const stored = database.db
      .select()
      .from(schema.messages)
      .where((await import("drizzle-orm")).eq(schema.messages.providerMessageId, String(message.message_id)))
      .get();
    expect(stored?.direction).toBe("inbound");
  });

  it("sends and records a grounded reply", async () => {
    const message = payload();
    const event = await persistedEvent(message);
    mocks.decideReply.mockResolvedValue({
      action: "reply",
      message: "It is available in blue and green.",
      reason: "The colors are listed in product context.",
      category: "normal",
      grounded: true,
      confidence: 0.96,
      summary: "Color availability",
    });

    await processMessageEvent(event);

    expect(mocks.sendMessage).toHaveBeenCalledOnce();
    expect(mocks.sendMessage.mock.calls[0]?.[1]).toBe("It is available in blue and green.");
    const outbound = database.db
      .select()
      .from(schema.messages)
      .all()
      .find((item) => item.operationKey === `event:${event.eventKey}:instagram-response`);
    expect(outbound?.deliveryState).toBe("sent");
  });

  it("pauses first, acknowledges on Instagram, then alerts WhatsApp", async () => {
    database.db
      .update(schema.appSettings)
      .set({ whatsappAccountId: "wa-account", operatorWhatsappChatId: "wa-chat" })
      .run();
    const message = payload({ message: "Please let me speak to a human" });
    const event = await persistedEvent(message);

    await processMessageEvent(event);

    expect(mocks.decideReply).not.toHaveBeenCalled();
    expect(mocks.sendMessage).toHaveBeenCalledTimes(2);
    expect(mocks.sendMessage.mock.calls[0]?.[1]).toContain("person from our team");
    expect(mocks.sendMessage.mock.calls[1]?.[0]).toBe("wa-chat");
    const conversation = database.db
      .select()
      .from(schema.conversations)
      .all()
      .find((item) => item.chatId === message.chat_id);
    expect(conversation?.state).toBe("human_owned");
    expect(conversation?.notificationState).toBe("sent");
  });
});
