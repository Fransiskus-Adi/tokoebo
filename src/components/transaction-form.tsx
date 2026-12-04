"use client";

import Link from "next/link";
import { Fragment, useActionState, useMemo, useState } from "react";
import { OrderImportForm } from "@/components/order-import-form";
import { Button } from "@/components/ui/button";
import type { OrderImportResult } from "@/lib/order-import";
import { sameTransactionItems, type TransactionDraft } from "@/lib/transaction-draft";
import { transactionCurrency as currency } from "@/lib/transaction-money";

const fieldClass =
  "h-11 rounded-xl border border-white/90 bg-white/70 px-3 text-sm text-slate-900 shadow-sm outline-none transition focus:border-violet-300 focus:ring-4 focus:ring-violet-100/70";
const quantityButtonClass =
  "grid size-8 place-items-center rounded-lg border border-violet-100 bg-white/75 text-sm font-semibold text-violet-700 shadow-sm transition hover:bg-violet-50";

type ProductOption = {
  id: string;
  name: string;
  price: number;
  archived?: boolean;
};

type TransactionFormProps = {
  products: ProductOption[];
  onSubmit: (previousState: string | null, formData: FormData) => Promise<string | null>;
  importOrderAction?: (source: FormData) => Promise<OrderImportResult>;
  edit?: TransactionDraft & { amount: number; amountPaid: number; itemSummary: string };
};

export function TransactionForm({ products, onSubmit, importOrderAction, edit }: TransactionFormProps) {
  const [error, submit, pending] = useActionState(onSubmit, null);
  const [customerName, setCustomerName] = useState(edit?.customerName ?? "");
  const [dueDate, setDueDate] = useState(edit?.dueDate ?? "");
  const [scheduledSendDate, setScheduledSendDate] = useState(edit?.scheduledSendDate ?? "");
  const [paymentMode, setPaymentMode] = useState("none");
  const [deposit, setDeposit] = useState("");
  const [selectedProductId, setSelectedProductId] = useState(products.find((product) => !product.archived)?.id ?? "");
  const [quantityInput, setQuantityInput] = useState<number>(1);
  const [items, setItems] = useState<TransactionDraft["items"]>(edit?.items ?? []);
  const [feeInput, setFeeInput] = useState(String(edit?.deliveryFee ?? 0));
  const deliveryFee = Number(feeInput);
  const selectedProduct = products.find((product) => product.id === selectedProductId) ?? null;
  const legacy = edit?.items.length === 0;

  const subtotal = useMemo(() => {
    const lookup = new Map(products.map((product) => [product.id, product]));
    return items.reduce((sum, item) => {
      const product = lookup.get(item.productId);
      if (!product) return sum;
      return sum + Number(product.price) * item.quantity;
    }, 0);
  }, [products, items]);

  const chargesChanged = edit && (deliveryFee !== edit.deliveryFee || !sameTransactionItems(items, edit.items));
  const hasChanges = !edit || chargesChanged || customerName.trim() !== edit.customerName.trim() ||
    dueDate !== (edit.dueDate ?? "") || scheduledSendDate !== (edit.scheduledSendDate ?? "");
  const grandTotal = edit && !chargesChanged ? edit.amount : Math.round((subtotal + deliveryFee) * 100) / 100;
  const initialPayment = edit?.amountPaid ?? (paymentMode === "full" ? grandTotal : paymentMode === "deposit" ? Number(deposit) : 0);

  return (
    <>
      {!edit && importOrderAction && products.length > 0 && (
        <OrderImportForm
          products={products.filter((product) => !product.archived)}
          importOrderAction={importOrderAction}
          hasExistingItems={items.length > 0}
          saving={pending}
          onApply={(draft) => {
            if (draft.customerName !== null) setCustomerName(draft.customerName);
            if (draft.scheduledSendDate !== null) setScheduledSendDate(draft.scheduledSendDate);
            setItems(draft.items);
          }}
        />
      )}
    <form action={submit} className="grid gap-4 sm:grid-cols-2">
      <label className="flex flex-col gap-2 sm:col-span-2">
        <span className="text-sm font-semibold text-slate-700">Customer Name</span>
        <input
          name="customerName"
          required
          value={customerName}
          onChange={(event) => setCustomerName(event.target.value)}
          className={fieldClass}
          placeholder="Input customer name"
        />
      </label>

      {items.map((item) => (
        <Fragment key={item.productId}>
          <input type="hidden" name="productIds" value={item.productId} />
          <input type="hidden" name="quantities" value={item.quantity} />
        </Fragment>
      ))}

      {legacy ? (
        <div className="rounded-xl border border-violet-100 bg-white/60 p-3 text-sm text-zinc-700 sm:col-span-2">
          <p>{edit.itemSummary || "No item summary available."}</p>
          <p className="mt-1 text-zinc-600">This older transaction has a fixed order total. You can change the customer name and dates.</p>
        </div>
      ) : (
        <div className="flex flex-col gap-2 sm:col-span-2">
          <span className="text-sm font-semibold text-slate-700">Ordered Products</span>
          <div className="rounded-2xl border border-white/90 bg-white/35 p-4 shadow-sm">
            <div className="grid gap-2 sm:grid-cols-[1fr_120px_auto]">
              <label className="flex flex-col gap-1">
                <span className="text-xs font-medium text-zinc-500">Product</span>
                <select
                  value={selectedProductId}
                  onChange={(event) => setSelectedProductId(event.target.value)}
                  className={fieldClass}
                >
                  {products.filter((product) => !product.archived).map((product) => (
                    <option key={product.id} value={product.id}>
                      {product.name} ({currency.format(product.price)})
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-xs font-medium text-zinc-500">Quantity</span>
                <input
                  type="number"
                  min="1"
                  value={quantityInput}
                  onChange={(event) => setQuantityInput(Math.max(1, Number(event.target.value) || 1))}
                  className={fieldClass}
                  placeholder="Qty"
                />
              </label>
              <button
                type="button"
                className="h-11 rounded-xl bg-violet-700 px-4 text-sm font-semibold text-white shadow-lg shadow-violet-700/20 transition hover:bg-violet-800 sm:mt-[20px]"
                onClick={() => {
                  if (!selectedProductId) return;
                  setItems((prev) => {
                    const existing = prev.find((item) => item.productId === selectedProductId);
                    if (existing) {
                      return prev.map((item) =>
                        item.productId === selectedProductId
                          ? { ...item, quantity: item.quantity + quantityInput }
                          : item,
                      );
                    }
                    return [...prev, { productId: selectedProductId, quantity: quantityInput }];
                  });
                  setQuantityInput(1);
                }}
              >
                Add Product
              </button>
            </div>

            {selectedProduct ? (
              <p className="mt-2 text-xs text-zinc-500">
                Unit price: <span className="font-medium text-zinc-700">{currency.format(selectedProduct.price)}</span>
              </p>
            ) : null}

            <div className="mt-4 space-y-2">
              {items.length === 0 ? (
                <div className="rounded-xl border border-dashed border-violet-200 bg-white/45 p-3 text-xs text-slate-500">
                  No products added yet. Pick a product, set quantity, then click Add Product.
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="space-y-2 sm:hidden">
                    {items.map((item) => {
                      const product = products.find((p) => p.id === item.productId);
                      if (!product) return null;
                      return (
                        <div key={item.productId} className="rounded-xl border border-white/90 bg-white/55 p-3 text-sm shadow-sm">
                          <p className="font-medium text-zinc-900">{product.name}</p>
                          <p className="mt-1 text-xs text-zinc-600">Unit price: {currency.format(product.price)}</p>
                          <div className="mt-2 flex items-center justify-between">
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                className={quantityButtonClass}
                                onClick={() =>
                                  setItems((prev) =>
                                    prev.map((entry) =>
                                      entry.productId === item.productId
                                        ? { ...entry, quantity: Math.max(1, entry.quantity - 1) }
                                        : entry,
                                    ),
                                  )
                                }
                              >
                                -
                              </button>
                              <span className="min-w-5 text-center font-medium">{item.quantity}</span>
                              <button
                                type="button"
                                className={quantityButtonClass}
                                onClick={() =>
                                  setItems((prev) =>
                                    prev.map((entry) =>
                                      entry.productId === item.productId
                                        ? { ...entry, quantity: entry.quantity + 1 }
                                        : entry,
                                    ),
                                  )
                                }
                              >
                                +
                              </button>
                            </div>
                            <button
                              type="button"
                              className="text-xs text-rose-600 hover:underline"
                              onClick={() =>
                                setItems((prev) => prev.filter((entry) => entry.productId !== item.productId))
                              }
                            >
                              Remove
                            </button>
                          </div>
                          <p className="mt-2 text-sm font-semibold text-zinc-800">
                            Subtotal: {currency.format(Number(product.price) * item.quantity)}
                          </p>
                        </div>
                      );
                    })}
                  </div>

                  <div className="hidden overflow-x-auto rounded-xl border border-white/90 bg-white/40 sm:block">
                    <table className="w-full text-left text-sm">
                      <thead className="bg-violet-50/60 text-slate-600">
                        <tr>
                          <th className="px-3 py-2 font-medium">Product</th>
                          <th className="px-3 py-2 font-medium">Unit Price</th>
                          <th className="px-3 py-2 font-medium">Quantity</th>
                          <th className="px-3 py-2 font-medium">Subtotal</th>
                          <th className="px-3 py-2 font-medium">Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {items.map((item) => {
                          const product = products.find((p) => p.id === item.productId);
                          if (!product) return null;
                          return (
                            <tr key={item.productId} className="border-t border-white/90">
                              <td className="px-3 py-2">{product.name}</td>
                              <td className="px-3 py-2">{currency.format(product.price)}</td>
                              <td className="px-3 py-2">
                                <div className="inline-flex items-center gap-2">
                                  <button
                                    type="button"
                                    className={quantityButtonClass}
                                    onClick={() =>
                                      setItems((prev) =>
                                        prev.map((entry) =>
                                          entry.productId === item.productId
                                            ? { ...entry, quantity: Math.max(1, entry.quantity - 1) }
                                            : entry,
                                        ),
                                      )
                                    }
                                  >
                                    -
                                  </button>
                                  <span className="min-w-6 text-center font-medium">{item.quantity}</span>
                                  <button
                                    type="button"
                                    className={quantityButtonClass}
                                    onClick={() =>
                                      setItems((prev) =>
                                        prev.map((entry) =>
                                          entry.productId === item.productId
                                            ? { ...entry, quantity: entry.quantity + 1 }
                                            : entry,
                                        ),
                                      )
                                    }
                                  >
                                    +
                                  </button>
                                </div>
                              </td>
                              <td className="px-3 py-2 font-medium">
                                {currency.format(Number(product.price) * item.quantity)}
                              </td>
                              <td className="px-3 py-2">
                                <button
                                  type="button"
                                  className="text-xs text-rose-600 hover:underline"
                                  onClick={() =>
                                    setItems((prev) => prev.filter((entry) => entry.productId !== item.productId))
                                  }
                                >
                                  Remove
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <label className="flex flex-col gap-2">
        <span className="text-sm font-semibold text-slate-700">Delivery Fee</span>
        <input
          name="deliveryFee"
          type="number"
          inputMode="decimal"
          min="0"
          step="0.01"
          readOnly={legacy}
          value={feeInput}
          onChange={(event) => setFeeInput(event.target.value)}
          className={fieldClass}
          placeholder="0"
        />
      </label>

      <label className="flex flex-col gap-2">
        <span className="text-sm font-semibold text-slate-700">Payment Due Date</span>
        <input name="dueDate" type="date" value={dueDate} onChange={(event) => setDueDate(event.target.value)} className={fieldClass} />
      </label>
      <label className="flex flex-col gap-2">
        <span className="text-sm font-semibold text-slate-700">Scheduled Send Date</span>
        <input name="scheduledSendDate" type="date" value={scheduledSendDate} onChange={(event) => setScheduledSendDate(event.target.value)} className={fieldClass} />
      </label>

      {!edit && (
        <>
        <label className="flex flex-col gap-2">
          <span className="text-sm font-semibold text-slate-700">Payment at checkout</span>
          <select
            name="paymentMode"
            value={paymentMode}
            onChange={(event) => setPaymentMode(event.target.value)}
            className={fieldClass}
          >
            <option value="none">No payment</option>
            <option value="deposit">Down payment (DP)</option>
            <option value="full">Full payment</option>
          </select>
        </label>

        {paymentMode === "deposit" && (
          <label className="flex flex-col gap-2">
            <span className="text-sm font-semibold text-slate-700">Down payment amount</span>
            <input
              name="initialPayment"
              type="number"
              inputMode="decimal"
              min="0.01"
              max={Math.round(grandTotal * 100 - 1) / 100}
              step="0.01"
              required
              value={deposit}
              onChange={(event) => setDeposit(event.target.value)}
              className={fieldClass}
            />
          </label>
        )}

        </>
      )}

      <div className="rounded-2xl border border-violet-100 bg-violet-50/55 p-4 text-sm shadow-sm sm:col-span-2">
        <p className="text-zinc-600">Subtotal Product: <span className="font-medium text-zinc-900">{currency.format(grandTotal - deliveryFee)}</span></p>
        <p className="text-zinc-600">Delivery Fee: <span className="font-medium text-zinc-900">{currency.format(deliveryFee)}</span></p>
        <p className="mt-1 text-zinc-700">Total: <span className="text-base font-semibold text-zinc-900">{currency.format(grandTotal)}</span></p>
        {(!edit || chargesChanged) && (
          <p className="text-zinc-700">{edit ? "Balance due after saving" : "Balance due"} <span className="font-semibold text-zinc-900">{currency.format(Math.max(0, grandTotal - initialPayment))}</span></p>
        )}
      </div>

      {error && <p role="alert" className="text-sm text-rose-700 sm:col-span-2">{error}</p>}
      <div className="mt-2 flex gap-3 sm:col-span-2">
        <Button type="submit" disabled={pending || !hasChanges} className="h-11 rounded-xl bg-violet-700 px-5 font-semibold shadow-lg shadow-violet-700/20 hover:bg-violet-800">
          {pending ? "Saving…" : edit ? "Save Changes" : "Save Transaction"}
        </Button>
        {!edit && (
          <Link href="/transaction" className="inline-flex h-11 items-center rounded-xl border border-white/90 bg-white/65 px-4 text-sm font-semibold text-slate-600 shadow-sm transition hover:bg-white hover:text-violet-700">
            Cancel
          </Link>
        )}
      </div>
    </form>
    </>
  );
}
