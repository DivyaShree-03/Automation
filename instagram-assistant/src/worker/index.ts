import { eq } from "drizzle-orm";
import { db, sqlite } from "@/db";
import { webhookEvents, type WebhookEvent } from "@/db/schema";
import { processMessageEvent } from "@/lib/automation/process-message";
import { getEnv } from "@/lib/env";
import { AmbiguousDeliveryError, UnipileError } from "@/lib/unipile/client";
import { createJobQueue } from "./jobs";

const env = getEnv();
let stopping = false;

const jobQueue = createJobQueue(sqlite, {
  leaseMs: env.WORKER_LEASE_MS,
  maxAttempts: env.WORKER_MAX_ATTEMPTS,
});

function claimNext() {
  const eventId = jobQueue.claimNextId();
  if (!eventId) return null;
  return (
    db
      .select()
      .from(webhookEvents)
      .where(eq(webhookEvents.id, eventId))
      .get() ?? null
  );
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message.slice(0, 2000) : "Unknown worker error";
}

function isRetryable(error: unknown) {
  if (error instanceof AmbiguousDeliveryError) return false;
  if (error instanceof UnipileError) {
    return error.status === 408 || error.status === 429 || error.status >= 500;
  }

  if (error && typeof error === "object" && "status" in error) {
    const status = Number((error as { status?: unknown }).status);
    if (Number.isFinite(status)) {
      return status === 408 || status === 429 || status >= 500;
    }
  }

  return true;
}

function markCompleted(event: WebhookEvent) {
  db.update(webhookEvents)
    .set({
      state: "completed",
      leaseUntil: null,
      lastError: null,
      updatedAt: new Date(),
    })
    .where(eq(webhookEvents.id, event.id))
    .run();
}

function markFailed(event: WebhookEvent, error: unknown) {
  const retry =
    isRetryable(error) && event.attemptCount < env.WORKER_MAX_ATTEMPTS;
  const backoffMs = Math.min(60_000, 1000 * 2 ** Math.max(0, event.attemptCount - 1));

  db.update(webhookEvents)
    .set({
      state: retry ? "pending" : "failed",
      nextAttemptAt: retry ? new Date(Date.now() + backoffMs) : new Date(),
      leaseUntil: null,
      lastError: errorMessage(error),
      updatedAt: new Date(),
    })
    .where(eq(webhookEvents.id, event.id))
    .run();

  console.error(
    `[worker] event ${event.id} ${retry ? `will retry in ${backoffMs}ms` : "failed"}: ${errorMessage(error)}`,
  );
}

async function runOnce() {
  jobQueue.recoverStaleJobs();
  const event = claimNext();
  if (!event) return false;

  try {
    await processMessageEvent(event);
    markCompleted(event);
  } catch (error) {
    markFailed(event, error);
  }
  return true;
}

function wait(milliseconds: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, milliseconds));
}

async function main() {
  const recovered = jobQueue.recoverStaleJobs();
  console.log(
    `[worker] started; recovered ${recovered} stale job${recovered === 1 ? "" : "s"}`,
  );

  while (!stopping) {
    const worked = await runOnce();
    if (!worked) await wait(env.WORKER_POLL_MS);
  }

  console.log("[worker] stopped");
}

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    stopping = true;
  });
}

main().catch((error) => {
  console.error("[worker] fatal error", error);
  process.exitCode = 1;
});
