import type { TransactionDraft } from "@/lib/transaction-draft";
import { readMoneyInCents } from "@/lib/transaction-money";

function isCalendarDate(value: string | null) {
  if (value === null) return true;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000")) return false;
  const date = new Date(value + "T00:00:00Z");
  return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}

export function readTransactionDraft(formData: FormData): TransactionDraft | string {
  const customer = formData.get("customerName");
  const customerName = typeof customer === "string" ? customer.trim() : "";
  const productIds = formData.getAll("productIds").map(String);
  const quantities = formData.getAll("quantities").map(Number);
  const deliveryFee = readMoneyInCents(formData.get("deliveryFee") || "0");
  const dueDate = String(formData.get("dueDate") ?? "").trim() || null;
  const scheduledSendDate = String(formData.get("scheduledSendDate") ?? "").trim() || null;

  if (!customerName || deliveryFee === null) return "Check the customer name and delivery fee.";
  if (
    productIds.length !== quantities.length ||
    productIds.some((id) => !id) ||
    new Set(productIds).size !== productIds.length ||
    quantities.some((quantity) => !Number.isFinite(quantity) || quantity <= 0)
  ) {
    return "Check the products and quantities.";
  }
  if (!isCalendarDate(dueDate)) return "Enter a valid payment due date.";
  if (!isCalendarDate(scheduledSendDate)) return "Enter a valid scheduled send date.";
  return {
    customerName,
    dueDate,
    scheduledSendDate,
    deliveryFee: deliveryFee / 100,
    items: productIds.map((productId, index) => ({ productId, quantity: quantities[index] })),
  };
}
