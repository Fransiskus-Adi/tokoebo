import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { TransactionForm } from "@/components/transaction-form";
import { AUTH_COOKIE_NAME, verifyAuthToken } from "@/lib/auth";
import { createTransaction, listProducts } from "@/lib/store";
import { readMoneyInCents } from "@/lib/transaction-money";
import { priceTransactionItems } from "@/modules/transaction/service";
import { readTransactionDraft } from "../form-data";
import { importOrder } from "./order-import-action";

export const dynamic = "force-dynamic";

async function createTransactionAction(submissionId: string, formData: FormData) {
  const token = (await cookies()).get(AUTH_COOKIE_NAME)?.value;
  if (!token || !verifyAuthToken(token)) redirect("/login?next=/transaction/new");

  const draft = readTransactionDraft(formData);
  if (typeof draft === "string") return draft;

  const paymentMode = formData.get("paymentMode");
  if (paymentMode !== "none" && paymentMode !== "deposit" && paymentMode !== "full") {
    return "Check the payment option.";
  }

  const pricing = await priceTransactionItems(draft);
  if (typeof pricing === "string") return pricing;

  const totalInCents = Math.round(pricing.amount * 100);
  const deposit = paymentMode === "deposit" ? readMoneyInCents(formData.get("initialPayment")) : 0;
  if (paymentMode === "deposit" && (deposit === null || deposit <= 0 || deposit >= totalInCents)) {
    return "Enter a down payment greater than zero and below the transaction total.";
  }
  const initialPaymentInCents = paymentMode === "full" ? totalInCents : (deposit ?? 0);
  await createTransaction({
    submissionId,
    customerName: draft.customerName,
    dueDate: draft.dueDate,
    scheduledSendDate: draft.scheduledSendDate,
    ...pricing,
    initialPayment: initialPaymentInCents / 100,
  });
  revalidatePath("/");
  revalidatePath("/transaction");
  redirect("/transaction");
}

export default async function NewTransactionPage() {
  const products = await listProducts();
  const submissionId = randomUUID();

  async function submit(_: string | null, formData: FormData) {
    "use server";
    return createTransactionAction(submissionId, formData);
  }

  return (
    <div className="relative isolate flex flex-col gap-5 overflow-hidden rounded-[2rem] border border-white/70 bg-[linear-gradient(135deg,#f5f1ff_0%,#f8f7ff_42%,#eef8fb_100%)] p-3 shadow-[0_24px_80px_rgba(73,61,112,0.12)] sm:p-5 xl:p-6">
      <div aria-hidden="true" className="absolute -right-24 top-12 -z-10 size-72 rounded-full bg-cyan-300/25 blur-3xl" />
      <div aria-hidden="true" className="absolute -left-20 bottom-20 -z-10 size-64 rounded-full bg-violet-300/20 blur-3xl" />
      <header className="px-1 py-1">
        <p className="text-sm font-medium text-violet-700">Transaction</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-950 sm:text-3xl">Add Transaction</h1>
        <p className="mt-1 text-sm text-slate-600">Catat pesanan baru dan rincian pembayarannya.</p>
      </header>

      <section className="rounded-3xl border border-white/70 bg-white/55 p-4 shadow-[0_18px_50px_rgba(76,65,120,0.10)] backdrop-blur-xl sm:p-6">
        <TransactionForm
          products={products.map((product) => ({
            id: product.id,
            name: product.name,
            price: Number(product.price),
          }))}
          onSubmit={submit}
          importOrderAction={process.env.GROQ_API_KEY?.trim() ? importOrder : undefined}
        />
      </section>
    </div>
  );
}
