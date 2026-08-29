import Database from "better-sqlite3";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createJobQueue } from "./jobs";

let sqlite: Database.Database;

function insertJob(input: {
  id: string;
  chatId: string;
  state?: "pending" | "processing";
  attemptCount?: number;
  leaseUntil?: number | null;
  createdAt?: number;
}) {
  const now = Date.now();
  sqlite
    .prepare(`
      INSERT INTO webhook_events (
        id, chat_id, state, attempt_count, next_attempt_at,
        lease_until, last_error, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, NULL, ?, ?)
    `)
    .run(
      input.id,
      input.chatId,
      input.state || "pending",
      input.attemptCount || 0,
      now - 1000,
      input.leaseUntil ?? null,
      input.createdAt || now,
      now,
    );
}

beforeEach(() => {
  sqlite = new Database(":memory:");
  sqlite.exec(`
    CREATE TABLE webhook_events (
      id TEXT PRIMARY KEY,
      chat_id TEXT NOT NULL,
      state TEXT NOT NULL,
      attempt_count INTEGER NOT NULL,
      next_attempt_at INTEGER NOT NULL,
      lease_until INTEGER,
      last_error TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    )
  `);
});

afterEach(() => sqlite.close());

describe("worker job queue", () => {
  it("serializes jobs for the same chat", () => {
    insertJob({ id: "first", chatId: "chat-1", createdAt: 1 });
    insertJob({ id: "second", chatId: "chat-1", createdAt: 2 });
    const queue = createJobQueue(sqlite, { leaseMs: 60_000, maxAttempts: 5 });

    expect(queue.claimNextId()).toBe("first");
    expect(queue.claimNextId()).toBeNull();

    sqlite.prepare("UPDATE webhook_events SET state = 'completed' WHERE id = 'first'").run();
    expect(queue.claimNextId()).toBe("second");
  });

  it("recovers stale work below the retry limit and terminates exhausted work", () => {
    insertJob({
      id: "retryable",
      chatId: "chat-1",
      state: "processing",
      attemptCount: 2,
      leaseUntil: Date.now() - 1000,
    });
    insertJob({
      id: "exhausted",
      chatId: "chat-2",
      state: "processing",
      attemptCount: 5,
      leaseUntil: Date.now() - 1000,
    });
    const queue = createJobQueue(sqlite, { leaseMs: 60_000, maxAttempts: 5 });

    expect(queue.recoverStaleJobs()).toBe(2);
    const rows = sqlite
      .prepare("SELECT id, state, last_error FROM webhook_events ORDER BY id")
      .all() as Array<{ id: string; state: string; last_error: string | null }>;
    expect(rows).toEqual([
      {
        id: "exhausted",
        state: "failed",
        last_error: "Worker lease expired at the retry limit.",
      },
      { id: "retryable", state: "pending", last_error: null },
    ]);
  });

  it("does not claim a pending job already at the retry limit", () => {
    insertJob({ id: "exhausted", chatId: "chat-1", attemptCount: 5 });
    const queue = createJobQueue(sqlite, { leaseMs: 60_000, maxAttempts: 5 });
    expect(queue.claimNextId()).toBeNull();
  });
});
