"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";

type TransactionPaymentFormProps = {
  balanceDue: number;
  recordPayment: (previousState: string | null, formData: FormData) => Promise<string | null>;
};

export function TransactionPaymentForm({ balanceDue, recordPayment }: TransactionPaymentFormProps) {
  const [error, submit, pending] = useActionState(recordPayment, null);

  return (
    <form action={submit} className="mt-5 flex flex-wrap items-end gap-3">
      <label className="grid gap-2 text-sm font-semibold text-slate-700">
        Payment amount
        <input
          name="amount"
          type="number"
          inputMode="decimal"
          min="0.01"
          max={balanceDue}
          step="0.01"
          required
          defaultValue={balanceDue}
          className="h-11 rounded-xl border border-violet-100 bg-white px-3 font-normal text-zinc-900"
        />
      </label>
      <Button type="submit" disabled={pending} className="h-11 rounded-xl bg-violet-700 px-5 hover:bg-violet-800">
        {pending ? "Recording…" : "Record payment"}
      </Button>
      {error && <p role="alert" className="w-full text-sm text-rose-700">{error}</p>}
    </form>
  );
}
