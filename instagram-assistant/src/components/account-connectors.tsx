"use client";

import Image from "next/image";
import { useActionState } from "react";
import {
  connectInstagramAction,
  connectWhatsAppAction,
  resendInstagramCheckpointAction,
  solveInstagramCheckpointAction,
  type AccountActionState,
} from "@/app/actions/accounts";
import { SubmitButton } from "@/components/submit-button";

const initialState: AccountActionState = { ok: false };

function ResultMessage({ state }: { state: AccountActionState }) {
  if (state.error) return <p className="form-message error">{state.error}</p>;
  if (state.message) return <p className="form-message success">{state.message}</p>;
  return null;
}

export function InstagramConnector({
  checkpointAccountId,
}: {
  checkpointAccountId?: string;
}) {
  const [state, action] = useActionState(connectInstagramAction, initialState);
  const [checkpointState, checkpointAction] = useActionState(
    solveInstagramCheckpointAction,
    initialState,
  );
  const [resendState, resendAction] = useActionState(
    resendInstagramCheckpointAction,
    initialState,
  );
  const activeCheckpointId = state.checkpoint
    ? state.accountId
    : checkpointState.ok && !checkpointState.checkpoint
      ? undefined
      : checkpointAccountId;

  return (
    <div className="connector-stack">
      <form action={action} className="form-grid">
        <label>
          Instagram username
          <input name="username" autoComplete="username" required />
        </label>
        <label>
          Instagram password
          <input name="password" type="password" autoComplete="current-password" required />
        </label>
        <div className="form-actions">
          <SubmitButton pendingLabel="Connecting…">Connect Instagram</SubmitButton>
        </div>
        <ResultMessage state={state} />
      </form>

      {activeCheckpointId ? (
        <form action={checkpointAction} className="checkpoint-box">
          <input type="hidden" name="accountId" value={activeCheckpointId} />
          <div>
            <strong>Verification required</strong>
            <p>Enter the current Instagram verification code. Codes are forwarded to Unipile and never saved.</p>
          </div>
          <label>
            Verification code
            <input name="code" inputMode="numeric" autoComplete="one-time-code" required />
          </label>
          <SubmitButton pendingLabel="Verifying…">Verify account</SubmitButton>
          <ResultMessage state={checkpointState} />
        </form>
      ) : null}

      {activeCheckpointId ? (
        <form action={resendAction} className="form-grid">
          <input type="hidden" name="accountId" value={activeCheckpointId} />
          <p className="field-help">
            Code expired or never arrived? This asks Instagram to send a new one to the
            same account instead of starting a whole new connection attempt — repeated
            fresh connection attempts can make Instagram stop sending codes.
          </p>
          <SubmitButton pendingLabel="Requesting…">Resend code</SubmitButton>
          <ResultMessage state={resendState} />
        </form>
      ) : null}
    </div>
  );
}

export function WhatsAppConnector() {
  const [state, action] = useActionState(connectWhatsAppAction, initialState);

  return (
    <div className="connector-stack">
      <form action={action} className="form-grid">
        <label>
          Pairing phone number <span className="muted">(optional)</span>
          <input
            name="pairingPhoneNumber"
            inputMode="tel"
            placeholder="33612345678"
            autoComplete="tel"
          />
        </label>
        <p className="field-help">
          Leave blank for a QR code, or include country code to request a pairing code.
        </p>
        <div className="form-actions">
          <SubmitButton pendingLabel="Starting…">Connect WhatsApp</SubmitButton>
        </div>
        <ResultMessage state={state} />
      </form>

      {state.qrDataUrl ? (
        <div className="qr-panel">
          <Image
            src={state.qrDataUrl}
            alt="WhatsApp connection QR code"
            width={280}
            height={280}
            unoptimized
          />
          <p>Open WhatsApp → Linked devices → Link a device, then scan this code.</p>
        </div>
      ) : null}
      {state.pairingCode ? (
        <div className="pairing-code">
          <span>Pairing code</span>
          <strong>{state.pairingCode}</strong>
        </div>
      ) : null}
    </div>
  );
}
