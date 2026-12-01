import type { CreateTransactionInput, TransactionPricing, TransactionRow } from "@/lib/store.shared";
import { sameTransactionItems, type TransactionDraft } from "@/lib/transaction-draft";
import { isMoneyAmount, maxMoneyInCents } from "@/lib/transaction-money";
import { getProductsByIds } from "@/modules/product/controller";
import {
  findAllTransactions,
  findAllTransactionsWithPayments,
  findTransactionById,
  insertTransaction,
  insertTransactionPayment,
  removeTransactionById,
  advanceTransactionDeliveryRecord,
  updateTransactionRecord,
} from "@/modules/transaction/repository";

export async function listTransactionsService() {
  return findAllTransactions();
}

export async function listTransactionsWithPaymentsService() {
  return findAllTransactionsWithPayments();
}

export async function getTransactionByIdService(id: string) {
  return findTransactionById(id);
}

export async function createTransactionService(input: CreateTransactionInput) {
  if (!isMoneyAmount(input.amount) || !isMoneyAmount(input.deliveryFee)) {
    throw new Error("Invalid transaction total or delivery fee.");
  }
  if (!isMoneyAmount(input.initialPayment) || input.initialPayment > input.amount) {
    throw new Error("Initial payment must be between zero and the transaction total.");
  }
  return insertTransaction(input);
}

export async function priceTransactionItems(
  draft: TransactionDraft,
  originalItems: TransactionRow["item_details"] = [],
): Promise<TransactionPricing | string> {
  if (draft.items.length === 0 || draft.items.some(({ quantity }) => !Number.isSafeInteger(quantity) || quantity <= 0)) {
    return "Add at least one product with a whole-number quantity.";
  }
  if (!isMoneyAmount(draft.deliveryFee)) return "Enter a valid delivery fee.";

  const originals = new Map(originalItems.map((item) => [item.product_id, item]));
  const newIds = draft.items.map(({ productId }) => productId).filter((id) => !originals.has(id));
  const products = new Map((await getProductsByIds(newIds)).map((product) => [product.id, product]));
  const itemDetails: TransactionRow["item_details"] = [];
  let totalInCents = Math.round(draft.deliveryFee * 100);
  for (const { productId, quantity } of draft.items) {
    const original = originals.get(productId);
    const product = products.get(productId);
    const productName = original?.product_name ?? product?.name;
    if (productName === undefined) return "A selected product is no longer available.";
    const unitPrice = Number(original?.unit_price ?? product?.price);
    if (!isMoneyAmount(unitPrice)) return "A selected product has an invalid price.";
    const subtotalInCents = Math.round(unitPrice * 100) * quantity;
    totalInCents += subtotalInCents;
    if (!Number.isSafeInteger(totalInCents) || totalInCents > maxMoneyInCents) {
      return "The transaction total exceeds the supported amount.";
    }
    itemDetails.push({
      product_id: productId,
      product_name: productName,
      quantity,
      unit_price: unitPrice,
      subtotal: subtotalInCents / 100,
    });
  }
  return {
    itemName: itemDetails.map((item) => `${item.product_name} x${item.quantity}`).join(", "),
    itemDetails,
    amount: totalInCents / 100,
    deliveryFee: draft.deliveryFee,
  };
}

export async function editTransactionService(id: string, version: number, draft: TransactionDraft) {
  const sale = await findTransactionById(id);
  if (!sale) return { status: "missing" } as const;
  if (sale.edit_version !== version) return { status: "stale" } as const;

  const original = sale.item_details ?? [];
  const originalQuantities = original.map(({ product_id, quantity }) => ({ productId: product_id, quantity }));
  const changesCharges = draft.deliveryFee !== Number(sale.delivery_fee) ||
    !sameTransactionItems(draft.items, originalQuantities);
  if (
    !changesCharges && draft.customerName === sale.customer_name.trim() &&
    draft.dueDate === sale.due_date && draft.scheduledSendDate === sale.scheduled_send_date
  ) {
    return { status: "unchanged" } as const;
  }
  if (changesCharges && original.length === 0) {
    return { status: "invalid", message: "Only the customer name and dates can be changed on this older transaction." } as const;
  }
  const pricing = changesCharges ? await priceTransactionItems(draft, original) : null;
  if (typeof pricing === "string") return { status: "invalid", message: pricing } as const;
  return { status: await updateTransactionRecord(id, version, draft, pricing) };
}

export async function deleteTransactionByIdService(id: string) {
  return removeTransactionById(id);
}

export async function recordTransactionPaymentService(id: string, paymentId: string, amount: number) {
  if (!isMoneyAmount(amount) || amount <= 0) {
    throw new Error("Payment amount must be positive and have at most two decimal places.");
  }
  return insertTransactionPayment(id, paymentId, amount);
}

export async function advanceTransactionDeliveryService(
  id: string,
  nextStatus: "Sent" | "Delivered",
) {
  return advanceTransactionDeliveryRecord(id, nextStatus);
}
