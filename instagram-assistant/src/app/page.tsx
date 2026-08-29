import { desc, eq } from "drizzle-orm";
import Link from "next/link";
import { connection } from "next/server";
import { db } from "@/db";
import {
  connectedAccounts,
  conversations,
  webhookEvents,
} from "@/db/schema";
import { StatusBadge } from "@/components/status-badge";
import { getOrCreateSettings } from "@/lib/settings";

function formatTime(date: Date) {
  return new Intl.DateTimeFormat("en", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

export default async function Home() {
  await connection();
  const settings = getOrCreateSettings();
  const accounts = db.select().from(connectedAccounts).all();
  const allConversations = db.select().from(conversations).all();
  const activeCount = allConversations.filter((item) => item.state !== "human_owned").length;
  const humanCount = allConversations.filter((item) => item.state === "human_owned").length;
  const failedJobs = db
    .select()
    .from(webhookEvents)
    .where(eq(webhookEvents.state, "failed"))
    .orderBy(desc(webhookEvents.updatedAt))
    .limit(5)
    .all();
  const instagram = accounts.find((item) => item.id === settings.instagramAccountId);
  const whatsapp = accounts.find((item) => item.id === settings.whatsappAccountId);

  return (
    <div className="page-wrap">
      <header className="page-header hero-header">
        <div>
          <p className="eyebrow">Operations</p>
          <h1>Instagram support, on autopilot.</h1>
          <p>
            Grounded answers for routine DMs. A clean handoff to WhatsApp when a person is needed.
          </p>
        </div>
        <Link href="/inbox" className="button primary">Open inbox</Link>
      </header>

      <section className="metric-grid" aria-label="Conversation summary">
        <article className="metric-card accent">
          <span>AI-managed</span>
          <strong>{activeCount}</strong>
          <small>active conversations</small>
        </article>
        <article className="metric-card">
          <span>Human-owned</span>
          <strong>{humanCount}</strong>
          <small>paused for operator</small>
        </article>
        <article className="metric-card">
          <span>Failed jobs</span>
          <strong>{failedJobs.length}</strong>
          <small>need review or retry</small>
        </article>
        <article className="metric-card">
          <span>Knowledge</span>
          <strong>{settings.productContext.trim() ? "Ready" : "Empty"}</strong>
          <small>{settings.productContext.length.toLocaleString()} characters</small>
        </article>
      </section>

      <div className="two-column-grid">
        <section className="panel">
          <div className="panel-heading">
            <div>
              <p className="eyebrow">Connections</p>
              <h2>System readiness</h2>
            </div>
            <Link href="/settings" className="text-link">Configure</Link>
          </div>
          <div className="readiness-list">
            <div>
              <span className="service-icon instagram">IG</span>
              <div><strong>Instagram</strong><small>{instagram?.displayName || "Not connected"}</small></div>
              <StatusBadge value={instagram?.status || "disconnected"} />
            </div>
            <div>
              <span className="service-icon whatsapp">WA</span>
              <div><strong>WhatsApp</strong><small>{whatsapp?.displayName || "Not connected"}</small></div>
              <StatusBadge value={whatsapp?.status || "disconnected"} />
            </div>
            <div>
              <span className="service-icon webhook">WH</span>
              <div><strong>Message webhook</strong><small>{settings.publicUrl || "Public URL not set"}</small></div>
              <StatusBadge value={settings.webhookId ? "connected" : "disconnected"} />
            </div>
            <div>
              <span className="service-icon model">AI</span>
              <div><strong>Product context</strong><small>Confidence threshold {settings.confidenceThreshold}</small></div>
              <StatusBadge value={settings.productContext.trim() ? "connected" : "disconnected"} />
            </div>
          </div>
        </section>

        <section className="panel">
          <div className="panel-heading">
            <div>
              <p className="eyebrow">Worker</p>
              <h2>Recent failures</h2>
            </div>
          </div>
          {failedJobs.length ? (
            <div className="failure-list">
              {failedJobs.map((job) => (
                <div key={job.id}>
                  <div>
                    <strong>Instagram message job</strong>
                    <small>{job.lastError || "Unknown error"}</small>
                  </div>
                  <time>{formatTime(job.updatedAt)}</time>
                </div>
              ))}
            </div>
          ) : (
            <div className="empty-state compact">
              <span>✓</span>
              <strong>No failed jobs</strong>
              <p>The automation queue is clear.</p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
