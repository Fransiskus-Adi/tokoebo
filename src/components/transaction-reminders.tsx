import Link from "next/link";
import type { TransactionRow } from "@/lib/store.shared";
import { transactionCurrency as currency } from "@/lib/transaction-money";
import type { getTransactionReminders } from "@/lib/transaction-reminders";

const dateLabel = new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeZone: "UTC" });

export function TransactionReminders({ reminders }: { reminders: ReturnType<typeof getTransactionReminders> }) {
  const groups = [
    { title: "Paket perlu dikirim", entries: reminders.dispatch, showBalance: false },
    { title: "Tagihan jatuh tempo", entries: reminders.payment, showBalance: true },
    {
      title: "Tagihan tanpa tanggal jatuh tempo",
      entries: reminders.undatedPayments.map((sale) => ({ sale, date: null })),
      showBalance: true,
    },
  ].filter(({ entries }) => entries.length > 0);

  function reminderLink(sale: TransactionRow, date: string | null, showBalance: boolean) {
    const href = `/transaction/${encodeURIComponent(sale.id)}${showBalance ? "#payments" : "#transaction-details"}`;
    return (
      <Link href={href} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-lg px-2 py-2 text-sm hover:bg-violet-50 focus-visible:outline-2 focus-visible:outline-violet-700">
        <span className="min-w-0 break-words font-medium text-slate-900">{sale.customer_name}</span>
        <span className="flex flex-wrap gap-x-2 text-xs text-slate-600">
          {date && (
            <time dateTime={date} className={date < reminders.today ? "text-rose-700" : "text-amber-800"}>
              {date === reminders.today ? "Hari ini" : "Terlambat"} · {dateLabel.format(new Date(`${date}T00:00:00Z`))}
            </time>
          )}
          {showBalance && <span className="font-semibold text-slate-800">{currency.format(sale.balance_due)}</span>}
        </span>
      </Link>
    );
  }

  return (
    <section id="reminders" className="scroll-mt-5 rounded-3xl border border-white/70 bg-white/70 p-4 shadow-sm sm:p-6">
      <h2 className="text-lg font-semibold text-slate-950">Pengingat transaksi</h2>
      {groups.length === 0 ? (
        <p className="mt-3 text-sm text-slate-600">Tidak ada pengingat saat ini.</p>
      ) : (
        <div className={`mt-4 grid items-start gap-4 ${groups.length > 1 ? "lg:grid-cols-2" : ""}`}>
          {groups.map(({ title, entries, showBalance }) => (
            <section key={title} className="min-w-0 rounded-xl border border-violet-100">
              <h3 className="border-b border-violet-100 px-3 py-2 text-sm font-semibold text-slate-800">{title} ({entries.length})</h3>
              <ul className="max-h-56 divide-y divide-violet-50 overflow-y-auto px-1">
                {entries.map(({ sale, date }) => <li key={sale.id}>{reminderLink(sale, date, showBalance)}</li>)}
              </ul>
            </section>
          ))}
        </div>
      )}
    </section>
  );
}
