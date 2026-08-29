import "../../envConfig";
import { z } from "zod";

const optionalSecret = z.string().trim().optional().default("");

const envSchema = z.object({
  DATABASE_PATH: z.string().trim().min(1).default("./data/instagram-assistant.db"),
  UNIPILE_DSN: z.string().trim().optional().default(""),
  UNIPILE_API_KEY: optionalSecret,
  OPENROUTER_API_KEY: optionalSecret,
  OPENROUTER_BASE_URL: z
    .url()
    .default("https://openrouter.ai/api/v1"),
  OPENROUTER_MODEL: z.string().trim().min(1).default("openai/gpt-4.1-mini"),
  OPENROUTER_SITE_URL: z.string().trim().optional().default(""),
  OPENROUTER_APP_NAME: z.string().trim().min(1).default("Instagram Assistant"),
  LLM_CONFIDENCE_THRESHOLD: z.coerce.number().min(0).max(1).default(0.7),
  DASHBOARD_USERNAME: optionalSecret,
  DASHBOARD_PASSWORD: optionalSecret,
  WEBHOOK_SECRET: optionalSecret,
  WORKER_POLL_MS: z.coerce.number().int().min(250).default(1000),
  WORKER_LEASE_MS: z.coerce.number().int().min(5000).default(60000),
  WORKER_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(20).default(5),
});

export type AppEnv = z.infer<typeof envSchema>;

let cachedEnv: AppEnv | undefined;

export function getEnv(): AppEnv {
  cachedEnv ??= envSchema.parse(process.env);
  return cachedEnv;
}

export function requireUnipileConfig() {
  const env = getEnv();
  if (!env.UNIPILE_DSN || !env.UNIPILE_API_KEY) {
    throw new Error("UNIPILE_DSN and UNIPILE_API_KEY must be configured");
  }
  return {
    dsn: env.UNIPILE_DSN.replace(/\/$/, ""),
    apiKey: env.UNIPILE_API_KEY,
  };
}

export function requireOpenRouterConfig() {
  const env = getEnv();
  if (!env.OPENROUTER_API_KEY) {
    throw new Error("OPENROUTER_API_KEY must be configured");
  }
  return env;
}
