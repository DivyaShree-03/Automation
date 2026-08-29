"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { conversations, webhookEvents } from "@/db/schema";
import { retryEscalationNotification } from "@/lib/automation/process-message";
import { assertDashboardAuth } from "@/lib/auth";

const idSchema = z.string().trim().min(1);

function revalidateConversation(conversationId: string) {
  revalidatePath("/");
  revalidatePath("/inbox");
  revalidatePath(`/inbox/${conversationId}`);
}

export async function resumeAiAction(formData: FormData) {
  await assertDashboardAuth();
  const conversationId = idSchema.parse(formData.get("conversationId"));

  db.update(conversations)
    .set({
      state: "ai_active",
      clarificationCount: 0,
      escalationReason: null,
      notificationState: "not_sent",
      updatedAt: new Date(),
    })
    .where(eq(conversations.id, conversationId))
    .run();

  revalidateConversation(conversationId);
}

export async function retryEscalationAction(formData: FormData) {
  await assertDashboardAuth();
  const conversationId = idSchema.parse(formData.get("conversationId"));
  await retryEscalationNotification(conversationId, { retryAmbiguous: true });
  revalidateConversation(conversationId);
}

export async function retryFailedEventAction(formData: FormData) {
  await assertDashboardAuth();
  const eventId = idSchema.parse(formData.get("eventId"));
  const event = db
    .select({ conversationId: webhookEvents.chatId })
    .from(webhookEvents)
    .where(eq(webhookEvents.id, eventId))
    .get();

  db.update(webhookEvents)
    .set({
      state: "pending",
      attemptCount: 0,
      nextAttemptAt: new Date(),
      leaseUntil: null,
      lastError: null,
      updatedAt: new Date(),
    })
    .where(
      and(eq(webhookEvents.id, eventId), eq(webhookEvents.state, "failed")),
    )
    .run();

  revalidatePath("/");
  revalidatePath("/inbox");
  if (event) {
    const conversation = db
      .select({ id: conversations.id })
      .from(conversations)
      .where(eq(conversations.chatId, event.conversationId))
      .get();
    if (conversation) revalidatePath(`/inbox/${conversation.id}`);
  }
}
