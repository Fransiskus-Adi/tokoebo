import type { CreateTransactionInput } from "@/lib/store.shared";
import type { TransactionDraft } from "@/lib/transaction-draft";
import {
  createTransactionService,
  deleteTransactionByIdService,
  editTransactionService,
  getTransactionByIdService,
  listTransactionsService,
  listTransactionsWithPaymentsService,
  recordTransactionPaymentService,
  advanceTransactionDeliveryService,
} from "@/modules/transaction/service";

export async function listTransactions() {
  return listTransactionsService();
}

export async function listTransactionsWithPayments() {
  return listTransactionsWithPaymentsService();
}

export async function getTransactionById(id: string) {
  return getTransactionByIdService(id);
}

export async function createTransaction(input: CreateTransactionInput) {
  return createTransactionService(input);
}

export async function editTransaction(id: string, version: number, draft: TransactionDraft) {
  return editTransactionService(id, version, draft);
}

export async function deleteTransactionById(id: string) {
  return deleteTransactionByIdService(id);
}

export async function recordTransactionPayment(id: string, paymentId: string, amount: number) {
  return recordTransactionPaymentService(id, paymentId, amount);
}

export async function advanceTransactionDelivery(
  id: string,
  nextStatus: "Sent" | "Delivered",
) {
  return advanceTransactionDeliveryService(id, nextStatus);
}
