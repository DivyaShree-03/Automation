import { desc } from "drizzle-orm";
import Link from "next/link";
import { connection } from "next/server";
import { db } from "@/db";
import { conversations } from "@/db/schema";
import { StatusBadge } from "@/components/status-badge";

function formatActivity(date: Date) {
  const now = Date.now();
  const difference = now - date.getTime();
  if (difference < 60_000) return "now";
  if (difference < 3_600_000) return `${Math.floor(difference / 60_000)}m`;
  if (difference < 86_400_000) return `${Math.floor(difference / 3_600_000)}h`;
  return new Intl.DateTimeFormat("en", { month: "short", day: "numeric" }).format(date);
}

function initials(name: string) {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();
}

export default async function InboxPage() {
  await connection();
  const items = db
    .select()
    .from(conversations)
    .orderBy(desc(conversations.lastMessageAt))
    .all();

  return (
    <div className="page-wrap inbox-page">
      <header className="page-header">
        <div>
          <p className="eyebrow">Conversations</p>
          <h1>Inbox</h1>
          <p>Read every Instagram DM and see exactly where AI ownership has paused.</p>
        </div>
        <div className="inbox-count"><strong>{items.length}</strong><span>total threads</span></div>
      </header>

      <section className="panel inbox-panel">
        <div className="inbox-table-head">
          <span>Customer</span><span>Latest message</span><span>Ownership</span><span>Activity</span>
        </div>
        {items.length ? (
          <div className="conversation-list">
            {items.map((conversation) => (
              <Link href={`/inbox/${conversation.id}`} key={conversation.id} className="conversation-row">
                <div className="customer-cell">
                  <span className="avatar">{initials(conversation.participantName) || "IG"}</span>
                  <div><strong>{conversation.participantName}</strong><small>{conversation.participantId || "Instagram DM"}</small></div>
                </div>
                <div className="preview-cell">
                  <p>{conversation.lastMessagePreview || "No text preview"}</p>
                  {conversation.escalationReason ? <small>{conversation.escalationReason}</small> : null}
                </div>
                <div className="state-cell">
                  <StatusBadge value={conversation.state} />
                  {conversation.notificationState === "failed" ? <span className="failure-flag">WhatsApp failed</span> : null}
                </div>
                <time>{formatActivity(conversation.lastMessageAt)}</time>
              </Link>
            ))}
          </div>
        ) : (
          <div className="empty-state">
            <span>✦</span><strong>Your inbox is ready</strong>
            <p>New Instagram direct messages will appear here after the webhook is registered.</p>
          </div>
        )}
      </section>
    </div>
  );
}
