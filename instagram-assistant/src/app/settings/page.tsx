import { connection } from "next/server";
import {
  disconnectAccountAction,
  refreshAccountAction,
} from "@/app/actions/accounts";
import {
  saveOperatorChatAction,
  saveProductSettingsAction,
} from "@/app/actions/settings";
import { db } from "@/db";
import { connectedAccounts } from "@/db/schema";
import { InstagramConnector, WhatsAppConnector } from "@/components/account-connectors";
import { StatusBadge } from "@/components/status-badge";
import { SubmitButton } from "@/components/submit-button";
import { WebhookForm } from "@/components/webhook-form";
import { getEnv } from "@/lib/env";
import { getOrCreateSettings } from "@/lib/settings";
import { unipile } from "@/lib/unipile/client";

export default async function SettingsPage() {
  await connection();
  const settings = getOrCreateSettings();
  const accounts = db.select().from(connectedAccounts).all();
  const instagram = settings.instagramAccountId
    ? accounts.find((item) => item.id === settings.instagramAccountId)
    : undefined;
  const whatsapp = settings.whatsappAccountId
    ? accounts.find((item) => item.id === settings.whatsappAccountId)
    : undefined;

  let whatsappChats: Array<{ id: string; name: string }> = [];
  let chatLoadError = "";
  if (whatsapp?.status === "connected") {
    try {
      const response = await unipile.listChats(whatsapp.id, "WHATSAPP");
      whatsappChats = response.items.map((chat) => ({ id: chat.id, name: chat.name }));
    } catch (error) {
      chatLoadError = error instanceof Error ? error.message : "Could not load WhatsApp chats";
    }
  }

  return (
    <div className="page-wrap">
      <header className="page-header">
        <div>
          <p className="eyebrow">Configuration</p>
          <h1>Settings</h1>
          <p>Connect channels, teach the assistant about the business, and register the tunnel webhook.</p>
        </div>
      </header>

      <section className="settings-section">
        <div className="section-intro">
          <span>01</span>
          <div><h2>Channel connections</h2><p>Credentials and verification codes are sent directly to Unipile and are never stored.</p></div>
        </div>
        <div className="settings-grid">
          <article className="panel settings-card">
            <div className="card-title-row">
              <div><span className="service-icon instagram">IG</span><div><h3>Instagram</h3><p>Inbound direct messages</p></div></div>
              <StatusBadge value={instagram?.status || "disconnected"} />
            </div>
            {instagram ? (
              <div className="connected-summary">
                <div><span>Account</span><strong>{instagram.displayName || instagram.id}</strong></div>
                <div className="form-actions">
                  <form action={refreshAccountAction}>
                    <input type="hidden" name="accountId" value={instagram.id} />
                    <SubmitButton className="button secondary" pendingLabel="Checking…">Refresh status</SubmitButton>
                  </form>
                  <form action={disconnectAccountAction}>
                    <input type="hidden" name="accountId" value={instagram.id} />
                    <SubmitButton className="button secondary" pendingLabel="Disconnecting…">Disconnect</SubmitButton>
                  </form>
                </div>
                {instagram.lastError ? <p className="form-message error">{instagram.lastError}</p> : null}
              </div>
            ) : null}
            <InstagramConnector
              checkpointAccountId={instagram?.status === "checkpoint" ? instagram.id : undefined}
            />
          </article>

          <article className="panel settings-card">
            <div className="card-title-row">
              <div><span className="service-icon whatsapp">WA</span><div><h3>WhatsApp</h3><p>Human escalation alerts</p></div></div>
              <StatusBadge value={whatsapp?.status || "disconnected"} />
            </div>
            {whatsapp ? (
              <div className="connected-summary">
                <div><span>Account</span><strong>{whatsapp.displayName || whatsapp.id}</strong></div>
                <div className="form-actions">
                  <form action={refreshAccountAction}>
                    <input type="hidden" name="accountId" value={whatsapp.id} />
                    <SubmitButton className="button secondary" pendingLabel="Checking…">Refresh status</SubmitButton>
                  </form>
                  <form action={disconnectAccountAction}>
                    <input type="hidden" name="accountId" value={whatsapp.id} />
                    <SubmitButton className="button secondary" pendingLabel="Disconnecting…">Disconnect</SubmitButton>
                  </form>
                </div>
                {whatsapp.lastError ? <p className="form-message error">{whatsapp.lastError}</p> : null}
              </div>
            ) : null}
            <WhatsAppConnector />
          </article>
        </div>
      </section>

      <section className="settings-section">
        <div className="section-intro">
          <span>02</span>
          <div><h2>Operator destination</h2><p>Select the WhatsApp chat that receives human handoff alerts.</p></div>
        </div>
        <article className="panel narrow-panel">
          {chatLoadError ? <p className="form-message error">{chatLoadError}</p> : null}
          {whatsappChats.length ? (
            <form action={saveOperatorChatAction} className="inline-form">
              <label>
                Alert destination
                <select
                  name="operatorWhatsappChatId"
                  defaultValue={settings.operatorWhatsappChatId || ""}
                  required
                >
                  <option value="" disabled>Select a WhatsApp chat</option>
                  {whatsappChats.map((chat) => <option key={chat.id} value={chat.id}>{chat.name}</option>)}
                </select>
              </label>
              <SubmitButton pendingLabel="Saving…">Save destination</SubmitButton>
            </form>
          ) : (
            <div className="empty-state compact">
              <span>→</span><strong>No WhatsApp chats available</strong>
              <p>Connect WhatsApp, send its number a message, then refresh the account status.</p>
            </div>
          )}
        </article>
      </section>

      <section className="settings-section">
        <div className="section-intro">
          <span>03</span>
          <div><h2>Assistant knowledge</h2><p>One editable source of truth keeps the MVP simple and answers grounded.</p></div>
        </div>
        <article className="panel">
          <form action={saveProductSettingsAction} className="form-grid knowledge-form">
            <label>
              Product and business context
              <textarea
                name="productContext"
                defaultValue={settings.productContext}
                rows={16}
                placeholder="Describe products, pricing, availability, shipping, policies, and common questions…"
              />
            </label>
            <div className="form-row">
              <label>
                OpenRouter model override
                <input
                  name="modelOverride"
                  defaultValue={settings.modelOverride || ""}
                  placeholder={getEnv().OPENROUTER_MODEL}
                />
              </label>
              <label>
                Minimum confidence
                <input
                  name="confidenceThreshold"
                  type="number"
                  min="0"
                  max="1"
                  step="0.05"
                  defaultValue={settings.confidenceThreshold}
                  required
                />
              </label>
            </div>
            <div className="form-actions spread">
              <p className="field-help">The assistant receives this text plus the 20 most recent Instagram messages.</p>
              <SubmitButton pendingLabel="Saving…">Save knowledge</SubmitButton>
            </div>
          </form>
        </article>
      </section>

      <section className="settings-section">
        <div className="section-intro">
          <span>04</span>
          <div><h2>Webhook and tunnel</h2><p>Point Unipile at the current Cloudflare Quick Tunnel URL.</p></div>
        </div>
        <article className="panel narrow-panel">
          <WebhookForm publicUrl={settings.publicUrl || ""} />
          {settings.webhookId ? <p className="technical-id">Webhook ID: {settings.webhookId}</p> : null}
        </article>
      </section>
    </div>
  );
}
