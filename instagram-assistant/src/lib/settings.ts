import { eq } from "drizzle-orm";
import { db } from "@/db";
import { appSettings } from "@/db/schema";
import { getEnv } from "@/lib/env";

export function getOrCreateSettings() {
  db.insert(appSettings)
    .values({
      id: 1,
      confidenceThreshold: getEnv().LLM_CONFIDENCE_THRESHOLD,
    })
    .onConflictDoNothing()
    .run();

  const settings = db
    .select()
    .from(appSettings)
    .where(eq(appSettings.id, 1))
    .get();

  if (!settings) throw new Error("Unable to initialize application settings");
  return settings;
}
