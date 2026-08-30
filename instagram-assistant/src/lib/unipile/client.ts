import { requireUnipileConfig } from "@/lib/env";
import {
  accountConnectionResponseSchema,
  accountSchema,
  chatListSchema,
  checkpointResendSchema,
  messageListSchema,
  messageSentSchema,
  webhookCreatedSchema,
  webhookListSchema,
} from "./schemas";

export class UnipileError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly type?: string,
  ) {
    super(message);
    this.name = "UnipileError";
  }
}

export class UnipileNetworkError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UnipileNetworkError";
  }
}

export class AmbiguousDeliveryError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AmbiguousDeliveryError";
  }
}

async function parseBody(response: Response) {
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
}

export class UnipileClient {
  private async request(path: string, init: RequestInit = {}) {
    const { dsn, apiKey } = requireUnipileConfig();
    let response: Response;

    try {
      response = await fetch(`${dsn}${path}`, {
        ...init,
        cache: "no-store",
        headers: {
          Accept: "application/json",
          "X-API-KEY": apiKey,
          ...init.headers,
        },
      });
    } catch (error) {
      throw new UnipileNetworkError(
        error instanceof Error ? error.message : "Unipile network request failed",
      );
    }

    const body = await parseBody(response);
    if (!response.ok) {
      const payload =
        body && typeof body === "object" ? (body as Record<string, unknown>) : {};
      throw new UnipileError(
        String(payload.detail ?? payload.title ?? `Unipile returned ${response.status}`),
        response.status,
        typeof payload.type === "string" ? payload.type : undefined,
      );
    }

    return body;
  }

  async connectInstagram(username: string, password: string) {
    const body = await this.request("/api/v1/accounts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ provider: "INSTAGRAM", username, password }),
    });
    return accountConnectionResponseSchema.parse(body);
  }

  async connectWhatsApp(pairingPhoneNumber?: string) {
    const body = await this.request("/api/v1/accounts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        provider: "WHATSAPP",
        ...(pairingPhoneNumber
          ? { pairing_phone_number: pairingPhoneNumber.replace(/\D/g, "") }
          : {}),
      }),
    });
    return accountConnectionResponseSchema.parse(body);
  }

  async solveCheckpoint(accountId: string, code: string) {
    const body = await this.request("/api/v1/accounts/checkpoint", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ provider: "INSTAGRAM", account_id: accountId, code }),
    });
    return accountConnectionResponseSchema.parse(body);
  }

  // Unipile only supports checkpoint resend for LINKEDIN, INSTAGRAM, and
  // MESSENGER. WhatsApp uses a QR/pairing code issued directly on connect,
  // not an OTP notification, so it has no resend concept.
  async resendCheckpoint(accountId: string) {
    const body = await this.request("/api/v1/accounts/checkpoint/resend", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ account_id: accountId, provider: "INSTAGRAM" }),
    });
    return checkpointResendSchema.parse(body);
  }

  async deleteAccount(accountId: string) {
    await this.request(`/api/v1/accounts/${encodeURIComponent(accountId)}`, {
      method: "DELETE",
    });
  }

  async getAccount(accountId: string) {
    return accountSchema.parse(
      await this.request(`/api/v1/accounts/${encodeURIComponent(accountId)}`),
    );
  }

  async listChats(accountId: string, accountType?: "INSTAGRAM" | "WHATSAPP") {
    const query = new URLSearchParams({ account_id: accountId, limit: "100" });
    if (accountType) query.set("account_type", accountType);
    return chatListSchema.parse(await this.request(`/api/v1/chats?${query}`));
  }

  async listMessages(chatId: string, limit = 30) {
    const query = new URLSearchParams({ limit: String(limit) });
    return messageListSchema.parse(
      await this.request(
        `/api/v1/chats/${encodeURIComponent(chatId)}/messages?${query}`,
      ),
    );
  }

  async sendMessage(chatId: string, text: string, accountId?: string) {
    const form = new FormData();
    form.set("text", text);
    if (accountId) form.set("account_id", accountId);

    try {
      return messageSentSchema.parse(
        await this.request(
          `/api/v1/chats/${encodeURIComponent(chatId)}/messages`,
          { method: "POST", body: form },
        ),
      );
    } catch (error) {
      if (error instanceof UnipileNetworkError) {
        throw new AmbiguousDeliveryError(error.message);
      }
      throw error;
    }
  }

  async listWebhooks() {
    return webhookListSchema.parse(await this.request("/api/v1/webhooks?limit=100"));
  }

  async createMessagingWebhook(input: {
    requestUrl: string;
    accountId: string;
    secret: string;
  }) {
    const body = await this.request("/api/v1/webhooks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        request_url: input.requestUrl,
        name: "Instagram Assistant messages",
        format: "json",
        account_ids: [input.accountId],
        enabled: true,
        source: "messaging",
        events: ["message_received"],
        headers: [
          { key: "Content-Type", value: "application/json" },
          { key: "Unipile-Auth", value: input.secret },
        ],
      }),
    });
    return webhookCreatedSchema.parse(body);
  }

  async deleteWebhook(webhookId: string) {
    await this.request(`/api/v1/webhooks/${encodeURIComponent(webhookId)}`, {
      method: "DELETE",
    });
  }
}

export const unipile = new UnipileClient();
