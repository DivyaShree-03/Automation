"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { appSettings } from "@/db/schema";
import { assertDashboardAuth } from "@/lib/auth";
import { getOrCreateSettings } from "@/lib/settings";

const productSettingsSchema = z.object({
  productContext: z.string().trim().max(100_000, "Product context is too long"),
  modelOverride: z.string().trim().max(200).optional().default(""),
  confidenceThreshold: z.coerce.number().min(0).max(1),
});

export async function saveProductSettingsAction(formData: FormData) {
  await assertDashboardAuth();
  const input = productSettingsSchema.parse({
    productContext: formData.get("productContext"),
    modelOverride: formData.get("modelOverride") || "",
    confidenceThreshold: formData.get("confidenceThreshold"),
  });

  getOrCreateSettings();
  db.update(appSettings)
    .set({
      productContext: input.productContext,
      modelOverride: input.modelOverride || null,
      confidenceThreshold: input.confidenceThreshold,
      updatedAt: new Date(),
    })
    .where(eq(appSettings.id, 1))
    .run();

  revalidatePath("/");
  revalidatePath("/settings");
}

export async function saveOperatorChatAction(formData: FormData) {
  await assertDashboardAuth();
  const chatId = z.string().trim().min(1).parse(formData.get("operatorWhatsappChatId"));

  getOrCreateSettings();
  db.update(appSettings)
    .set({ operatorWhatsappChatId: chatId, updatedAt: new Date() })
    .where(eq(appSettings.id, 1))
    .run();

  revalidatePath("/");
  revalidatePath("/settings");
}
