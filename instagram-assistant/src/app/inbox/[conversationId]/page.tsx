import { asc, desc, eq } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import {
  resumeAiAction,
  retryEscalationAction,
  retryFailedEventAction,
} from "@/app/actions/conversations";
import { db } from "@/db";
import { conversations, escalations, messages, webhookEvents } from "@/db/schema";
import { StatusBadge } from "@/components/status-badge";
import { SubmitButton } from "@/components/submit-button";

function formatTime(date: Date) {
  return new Intl.DateTimeFormat("en", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

export default async function ConversationPage({
  params,
}: {
  params: Promise<{ conversationId: string }>;
}) {
  await connection();
  const { conversationId } = await params;
  const conversation = db
    .select()
    .from(conversations)
    .where(eq(conversations.id, conversationId))
    .get();
  if (!conversation) notFound();

  const timeline = db
    .select()
    .from(messages)
    .where(eq(messages.conversationId, conversationId))
    .orderBy(asc(messages.providerTimestamp))
    .all();
  const escalation = db
    .select()
    .from(escalations)
    .where(eq(escalations.conversationId, conversationId))
    .orderBy(desc(escalations.createdAt))
    .limit(1)
    .get();
  const jobs = db
    .select()
    .from(webhookEvents)
    .where(eq(webhookEvents.chatId, conversation.chatId))
    .orderBy(desc(webhookEvents.createdAt))
    .limit(10)
    .all();

  return (
    <div className="page-wrap conversation-page">
      <Link href="/inbox" className="back-link">← Back to inbox</Link>
      <header className="conversation-header panel">
        <div className="conversation-identity">
          <span className="avatar large">{conversation.participantName.slice(0, 2).toUpperCase()}</span>
          <div>
            <p className="eyebrow">Instagram direct message</p>
            <h1>{conversation.participantName}</h1>
            <small>{conversation.participantId || conversation.chatId}</small>
          </div>
        </div>
        <div className="conversation-controls">
          <StatusBadge value={conversation.state} />
          {conversation.state === "human_owned" ? (
            <form action={resumeAiAction}>
              <input type="hidden" name="conversationId" value={conversation.id} />
              <SubmitButton pendingLabel="Resuming…">Resume AI</SubmitButton>
            </form>
          ) : null}
        </div>
      </header>

      <div className="conversation-layout">
        <section className="panel timeline-panel">
          <div className="panel-heading">
            <div><p className="eyebrow">Timeline</p><h2>Messages</h2></div>
          </div>
          {timeline.length ? (
            <div className="message-timeline">
              {timeline.map((message) => (
                <article
                  key={message.id}
                  className={`message-bubble ${message.direction === "inbound" ? "inbound" : "outbound"}`}
                >
                  <div className="message-meta">
                    <strong>
                      {message.direction === "inbound"
                        ? conversation.participantName
                        : message.channel === "WHATSAPP"
                          ? "WhatsApp alert"
                          : "Relay assistant"}
                    </strong>
                    <span>{formatTime(message.providerTimestamp)}</span>
                  </div>
                  <p>{message.text}</p>
                  <div className="message-status">
                    <span>{message.channel}</span>
                    <StatusBadge value={message.deliveryState} />
                  </div>
                  {message.lastError ? <small className="error-text">{message.lastError}</small> : null}
                </article>
              ))}
            </div>
          ) : (
            <div className="empty-state compact"><span>…</span><strong>No messages stored</strong></div>
          )}
        </section>

        <aside className="conversation-sidebar">
          <section className="panel detail-card">
            <p className="eyebrow">Ownership</p>
            <h2>{conversation.state === "human_owned" ? "Waiting for a person" : "AI is active"}</h2>
            <p>
              {conversation.state === "human_owned"
                ? "Automatic replies are paused. Resume only after the operator has handled the customer."
                : conversation.state === "awaiting_clarification"
                  ? "The assistant asked one clarification and will escalate if uncertainty remains."
                  : "Grounded inbound messages will be answered automatically."}
            </p>
          </section>

          {escalation ? (
            <section className="panel detail-card escalation-card">
              <div className="panel-heading"><div><p className="eyebrow">Latest escalation</p><h2>{escalation.category.replaceAll("_", " ")}</h2></div><StatusBadge value={escalation.notificationState} /></div>
              <dl>
                <div><dt>Reason</dt><dd>{escalation.reason}</dd></div>
                <div><dt>Summary</dt><dd>{escalation.summary}</dd></div>
                <div><dt>Instagram acknowledgement</dt><dd>{escalation.acknowledgementSentAt ? formatTime(escalation.acknowledgementSentAt) : "Not confirmed"}</dd></div>
              </dl>
              {escalation.lastError ? <p className="form-message error">{escalation.lastError}</p> : null}
              {escalation.notificationState === "failed" ? (
                <form action={retryEscalationAction}>
                  <input type="hidden" name="conversationId" value={conversation.id} />
                  <SubmitButton pendingLabel="Retrying…">Retry WhatsApp alert</SubmitButton>
                </form>
              ) : null}
            </section>
          ) : null}

          <section className="panel detail-card">
            <p className="eyebrow">Automation jobs</p>
            <h2>Recent events</h2>
            {jobs.length ? (
              <div className="job-list">
                {jobs.map((job) => (
                  <div key={job.id}>
                    <div><StatusBadge value={job.state} /><small>{formatTime(job.createdAt)}</small></div>
                    {job.lastError ? <p>{job.lastError}</p> : null}
                    {job.state === "failed" ? (
                      <form action={retryFailedEventAction}>
                        <input type="hidden" name="eventId" value={job.id} />
                        <SubmitButton className="button secondary small" pendingLabel="Queueing…">Retry job</SubmitButton>
                      </form>
                    ) : null}
                  </div>
                ))}
              </div>
            ) : <p className="muted">No webhook jobs stored for this chat.</p>}
          </section>
        </aside>
      </div>
    </div>
  );
}
