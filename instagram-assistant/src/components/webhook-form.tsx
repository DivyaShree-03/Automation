"use client";

import { useActionState } from "react";
import {
  refreshWebhookAction,
  type WebhookActionState,
} from "@/app/actions/webhooks";
import { SubmitButton } from "@/components/submit-button";

const initialState: WebhookActionState = { ok: false };

export function WebhookForm({ publicUrl }: { publicUrl: string }) {
  const [state, action] = useActionState(refreshWebhookAction, initialState);

  return (
    <form action={action} className="form-grid">
      <label>
        Cloudflare Quick Tunnel URL
        <input
          name="publicUrl"
          type="url"
          defaultValue={publicUrl}
          placeholder="https://example.trycloudflare.com"
          required
        />
      </label>
      <p className="field-help">
        Quick Tunnel URLs change after restart. Refresh the webhook whenever the URL changes.
      </p>
      <div className="form-actions">
        <SubmitButton pendingLabel="Registering…">Register / refresh webhook</SubmitButton>
      </div>
      {state.error ? <p className="form-message error">{state.error}</p> : null}
      {state.message ? <p className="form-message success">{state.message}</p> : null}
    </form>
  );
}
