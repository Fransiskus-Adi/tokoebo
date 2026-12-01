import type { TransactionRow } from "@/lib/store.shared";

const jakartaCalendar = new Intl.DateTimeFormat("en-US", {
  timeZone: "Asia/Jakarta",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function getTransactionReminders(transactions: TransactionRow[], now = new Date()) {
  const parts = jakartaCalendar.formatToParts(now);
  const datePart = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value;
  const today = `${datePart("year")}-${datePart("month")}-${datePart("day")}`;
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
