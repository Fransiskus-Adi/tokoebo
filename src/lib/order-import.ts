export const orderMessageLimit = 3000;
export const orderImageLimit = 3_000_000;
export const orderImageTypes = ["image/jpeg", "image/png", "image/webp"] as const;
export const orderImageError = "Choose a JPEG, PNG, or WebP image up to 3 MB.";

export type OrderImportDraft = {
  customerName: string | null;
  scheduledSendDate: string | null;
  lines: Array<{ wording: string; quantity: number | null }>;
};

export type OrderImportResult = { draft: OrderImportDraft } | { error: string };

export function isOrderQuantity(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}
