"use server";

import { cookies } from "next/headers";
import { AUTH_COOKIE_NAME, verifyAuthToken } from "@/lib/auth";
import { orderImageError, orderImageLimit, orderMessageLimit, type OrderImportResult } from "@/lib/order-import";
import { extractOrderDraft, readOrderImageType } from "@/modules/transaction/order-import";
import { reserveOrderImport } from "@/modules/transaction/repository";

export async function importOrder(formData: FormData): Promise<OrderImportResult> {
  const token = (await cookies()).get(AUTH_COOKIE_NAME)?.value;
  const user = token && verifyAuthToken(token);
  if (!user) return { error: "Sign in again to import an order." };

  const apiKey = process.env.GROQ_API_KEY?.trim();
  if (!apiKey) return { error: "Order import is unavailable." };
  const entries = formData instanceof FormData ? formData.getAll("source") : [];
  if (entries.length !== 1) return { error: "Paste an order message or choose one image." };
  const [entry] = entries;

  try {
    let source: Parameters<typeof extractOrderDraft>[0];
    if (typeof entry === "string") {
      if (!entry.trim() || entry.length > orderMessageLimit) {
        return { error: `Paste an order of up to ${orderMessageLimit} characters.` };
      }
      source = { message: entry.trim() };
    } else {
      if (entry.size === 0 || entry.size > orderImageLimit) return { error: orderImageError };
      const image = Buffer.from(await entry.arrayBuffer());
      const imageType = readOrderImageType(image);
      if (!imageType) return { error: orderImageError };
      source = { image, imageType };
    }
    if (!(await reserveOrderImport(user.sub))) {
      return { error: "Wait 15 seconds between order drafts." };
    }
    const draft = await extractOrderDraft(source, apiKey);
    if (draft.lines.length === 0) return { error: "No order items found. Check the message or image and try again." };
    return { draft };
  } catch {
    return { error: "Could not read this order. Try again or enter it manually." };
  }
}
