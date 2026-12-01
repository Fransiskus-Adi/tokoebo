import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { TransactionForm } from "@/components/transaction-form";
import { TransactionDeliveryButton } from "@/components/transaction-delivery-button";
import { TransactionPaymentForm } from "@/components/transaction-payment-form";
import { AUTH_COOKIE_NAME, verifyAuthToken } from "@/lib/auth";
import { editTransaction, getTransactionById, listProducts, recordTransactionPayment } from "@/lib/store";
import { readMoneyInCents, transactionCurrency as currency } from "@/lib/transaction-money";
import { readTransactionDraft } from "../form-data";

export const dynamic = "force-dynamic";

type TransactionDetailPageProps = {
  params: Promise<{ id: string }>;
};

const jakartaDateTime = new Intl.DateTimeFormat("id-ID", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Jakarta",
});

export default async function TransactionDetailPage({ params }: TransactionDetailPageProps) {
  const { id } = await params;
  const transaction = await getTransactionById(id);

  if (!transaction) notFound();
  const originalItems = transaction.item_details ?? [];
  const catalog = originalItems.length > 0 ? await listProducts() : [];
  const products = new Map(catalog.map((product) => [
    product.id,
    { id: product.id, name: product.name, price: Number(product.price), archived: false },
  ]));
  for (const item of originalItems) {
    products.set(item.product_id, {
      id: item.product_id,
      name: item.product_name,
      price: Number(item.unit_price),
      archived: !products.has(item.product_id),
    });
  }

  const paymentId = randomUUID();
  const detailPath = `/transaction/${encodeURIComponent(id)}`;
  const version = transaction.edit_version;

  async function saveChanges(_: string | null, formData: FormData) {
    "use server";

    const token = (await cookies()).get(AUTH_COOKIE_NAME)?.value;
    if (!token || !verifyAuthToken(token)) redirect(`/login?next=${encodeURIComponent(detailPath)}`);

    const draft = readTransactionDraft(formData);
    if (typeof draft === "string") return draft;

    const result = await editTransaction(id, version, draft);
    if (result.status === "invalid") return result.message;
    if (result.status === "missing") notFound();
    if (result.status === "stale") return "This transaction changed after you opened it. Reload and review the latest details before saving again.";
    if (result.status === "below-paid") return "The new total is below the amount already received. Check recorded payments before changing the total.";
    if (result.status === "unchanged") return null;

    revalidatePath("/");
    revalidatePath("/transaction");
    revalidatePath(detailPath);
    revalidatePath(`${detailPath}/invoice`);
    redirect(detailPath);
  }

  async function recordPayment(_: string | null, formData: FormData) {
    "use server";

    const token = (await cookies()).get(AUTH_COOKIE_NAME)?.value;
    if (!token || !verifyAuthToken(token)) redirect(`/login?next=${encodeURIComponent(detailPath)}`);

    const amount = readMoneyInCents(formData.get("amount"));
    if (amount === null || amount <= 0) return "Enter a payment amount greater than zero.";

    const result = await recordTransactionPayment(id, paymentId, amount / 100);
    if (result === "missing") notFound();
    if (result === "exceeds-balance") return "The payment exceeds the current balance. Reload to check the latest balance.";
    if (result === "already-used") return "A payment from this form was already recorded. Reload before recording another.";

    revalidatePath("/");
    revalidatePath("/transaction");
    revalidatePath(detailPath);
    revalidatePath(`${detailPath}/invoice`);
    redirect(`${detailPath}#payments`);
  }

  return (
    <div className="relative isolate flex flex-col gap-5 overflow-hidden rounded-[2rem] border border-white/70 bg-[linear-gradient(135deg,#f5f1ff_0%,#f8f7ff_42%,#eef8fb_100%)] p-3 shadow-[0_24px_80px_rgba(73,61,112,0.12)] sm:p-5 xl:p-6">
      <div aria-hidden="true" className="absolute -right-24 top-12 -z-10 size-72 rounded-full bg-cyan-300/25 blur-3xl" />
      <div aria-hidden="true" className="absolute -left-20 bottom-20 -z-10 size-64 rounded-full bg-violet-300/20 blur-3xl" />
      <header className="px-1 py-1">
        <p className="text-sm font-medium text-violet-700">Transaction Detail</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-950 sm:text-3xl">{transaction.id}</h1>
        <p className="mt-1 text-sm text-slate-600">Rincian pelanggan, pembayaran, dan pengiriman.</p>
      </header>

      <section id="transaction-details" className="scroll-mt-5 rounded-3xl border border-white/70 bg-white/55 p-4 shadow-[0_18px_50px_rgba(76,65,120,0.10)] backdrop-blur-xl sm:p-6">
        <div className="mb-5 flex flex-wrap gap-x-8 gap-y-3">
          <div>
            <p className="text-xs uppercase tracking-wide text-zinc-500">Payment Status</p>
            <p className={`mt-1 inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${transaction.payment_status === "Paid" ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-700"}`}>{transaction.payment_status}</p>
          </div>
          <div>
            <p className="text-xs uppercase tracking-wide text-zinc-500">Delivery Status</p>
            <p className={`mt-1 inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${transaction.delivery_status === "Pending" ? "bg-slate-100 text-slate-700" : "bg-sky-100 text-sky-700"}`}>{transaction.delivery_status}</p>
          </div>
          {transaction.dispatched_at && (
            <div>
              <p className="text-xs uppercase tracking-wide text-zinc-500">Package Sent</p>
              <time className="mt-1 block text-sm text-zinc-900" dateTime={new Date(transaction.dispatched_at).toISOString()}>
                {jakartaDateTime.format(new Date(transaction.dispatched_at))}
              </time>
            </div>
          )}
          <TransactionDeliveryButton id={id} status={transaction.delivery_status} />
        </div>
        <TransactionForm
          key={id + ":" + version}
          products={[...products.values()]}
          onSubmit={saveChanges}
          edit={{
            customerName: transaction.customer_name,
            dueDate: transaction.due_date,
            scheduledSendDate: transaction.scheduled_send_date,
            deliveryFee: Number(transaction.delivery_fee),
            items: originalItems.map(({ product_id, quantity }) => ({ productId: product_id, quantity })),
            amount: Number(transaction.amount),
            amountPaid: Number(transaction.amount_paid),
            itemSummary: transaction.item_name,
          }}
        />
      </section>

      <section id="payments" className="rounded-3xl border border-white/70 bg-white/55 p-4 shadow-[0_18px_50px_rgba(76,65,120,0.10)] backdrop-blur-xl sm:p-6">
        <h2 className="text-lg font-semibold text-slate-950">Payments</h2>
        <dl className="mt-3 flex flex-wrap gap-x-8 gap-y-2 text-sm">
          <div>
            <dt className="text-zinc-600">Amount received</dt>
            <dd className="font-semibold text-zinc-900">{currency.format(transaction.amount_paid)}</dd>
          </div>
          <div>
            <dt className="text-zinc-600">Balance due</dt>
            <dd className="font-semibold text-zinc-900">{currency.format(transaction.balance_due)}</dd>
          </div>
        </dl>
        {transaction.payments.length === 0 ? (
          <p className="mt-4 text-sm text-zinc-500">No payments recorded.</p>
        ) : (
          <ul aria-label="Payment history" className="mt-4 max-w-sm divide-y divide-violet-100 text-sm">
            {transaction.payments.map((payment) => (
              <li key={payment.id} className="flex justify-between gap-3 py-2">
                <span className="text-zinc-600">
                  {payment.received_at
                    ? <time dateTime={payment.received_at}>{jakartaDateTime.format(new Date(payment.received_at))}</time>
                    : "Migrated payment · date unknown"}
                </span>
                <span className="font-medium text-zinc-900">{currency.format(payment.amount)}</span>
              </li>
            ))}
          </ul>
        )}
        {Number(transaction.balance_due) > 0 && (
          <TransactionPaymentForm
            key={`${id}:${transaction.payments.length}:${transaction.balance_due}`}
            balanceDue={Number(transaction.balance_due)}
            recordPayment={recordPayment}
          />
        )}
      </section>

      <div className="flex flex-wrap gap-3">
        <Link
          href={`/transaction/${transaction.id}/invoice/download`}
          className="inline-flex h-11 items-center rounded-xl bg-violet-700 px-5 text-sm font-semibold text-white shadow-lg shadow-violet-700/20 transition hover:bg-violet-800"
        >
          Download Invoice
        </Link>
        <Link href="/transaction" className="inline-flex h-11 items-center rounded-xl border border-white/90 bg-white/65 px-4 text-sm font-semibold text-slate-600 shadow-sm transition hover:bg-white hover:text-violet-700">
          Back to Transaction List
        </Link>
      </div>
    </div>
  );
}
