import type { TransactionRow } from "@/lib/store.shared";
import { jakartaCalendarDate } from "@/lib/transaction-dates";

export function getTransactionReminders(transactions: TransactionRow[], now = new Date()) {
  const today = jakartaCalendarDate(now);
  const dispatch = [];
  const payment = [];
  const undatedPayments = [];

  for (const sale of transactions) {
    if (sale.delivery_status === "Pending" && sale.scheduled_send_date && sale.scheduled_send_date <= today) {
      dispatch.push({ sale, date: sale.scheduled_send_date });
    }
    if (Number(sale.balance_due) <= 0) continue;
    if (!sale.due_date) undatedPayments.push(sale);
    else if (sale.due_date <= today) payment.push({ sale, date: sale.due_date });
  }

  const byDate = (a: { date: string }, b: { date: string }) => a.date.localeCompare(b.date);
  return { today, dispatch: dispatch.sort(byDate), payment: payment.sort(byDate), undatedPayments };
}
