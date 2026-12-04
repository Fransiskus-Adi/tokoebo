"use client";

import Image from "next/image";
import { useEffect, useId, useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import {
  isOrderQuantity,
  orderImageError,
  orderImageLimit,
  orderImageTypes,
  orderMessageLimit,
  type OrderImportDraft,
  type OrderImportResult,
} from "@/lib/order-import";
import type { TransactionDraft } from "@/lib/transaction-draft";
import { transactionCurrency } from "@/lib/transaction-money";

type Product = { id: string; name: string; price: number };

type ReviewLine = {
  id: number;
  wording: string;
  productId: string;
  quantity: string;
  matches: string[];
};

const reviewFieldClass = "h-10 w-full rounded-lg border border-violet-200 bg-white px-2 text-sm text-slate-900";
const dateLabel = new Intl.DateTimeFormat("id-ID", { dateStyle: "long", timeZone: "UTC" });

function normalizeName(name: string) {
  return name.normalize("NFKC").toLowerCase().match(/[\p{L}\p{N}]+/gu)?.join(" ") ?? "";
}

function reviewLines(draft: OrderImportDraft, products: Product[]): ReviewLine[] {
  const catalog = products.map((product) => ({ id: product.id, name: normalizeName(product.name) }));
  return draft.lines.map(({ wording, quantity }, id) => {
    const name = normalizeName(wording);
    const exact = catalog.filter((product) => name && product.name === name);
    const matches = catalog.filter((product) =>
      name && name.split(" ").every((word) => product.name.split(" ").some((part) => part.startsWith(word))),
    );
    return {
      id,
      wording,
      productId: exact.length === 1 ? exact[0].id : "",
      quantity: quantity?.toString() ?? "",
      matches: matches.map((product) => product.id),
    };
  });
}

function confirmedItems(lines: ReviewLine[], products: Product[]): TransactionDraft["items"] | null {
  if (lines.length === 0) return null;
  const quantities = new Map<string, number>();
  for (const line of lines) {
    const quantity = Number(line.quantity);
    const total = (quantities.get(line.productId) ?? 0) + quantity;
    if (!products.some(({ id }) => id === line.productId) || !isOrderQuantity(quantity) || !isOrderQuantity(total)) {
      return null;
    }
    quantities.set(line.productId, total);
  }
  return Array.from(quantities, ([productId, quantity]) => ({ productId, quantity }));
}

export function OrderImportForm({
  products,
  importOrderAction,
  onApply,
  hasExistingItems,
  saving,
}: {
  products: Product[];
  importOrderAction: (source: FormData) => Promise<OrderImportResult>;
  onApply: (draft: Pick<OrderImportDraft, "customerName" | "scheduledSendDate"> & { items: TransactionDraft["items"] }) => void;
  hasExistingItems: boolean;
  saving: boolean;
}) {
  const messageId = useId();
  const imageInput = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState("");
  const [attachment, setAttachment] = useState<{ file: File; preview: string } | null>(null);
  const [draft, setDraft] = useState<OrderImportDraft | null>(null);
  const [lines, setLines] = useState<ReviewLine[]>([]);
  const [error, setError] = useState("");
  const [applied, setApplied] = useState(false);
  const [pending, startTransition] = useTransition();
  const items = confirmedItems(lines, products);

  useEffect(() => {
    if (attachment) return () => URL.revokeObjectURL(attachment.preview);
  }, [attachment]);

  function resetReview() {
    setDraft(null);
    setLines([]);
    setError("");
    setApplied(false);
  }

  function clearImage() {
    setAttachment(null);
    if (imageInput.current) imageInput.current.value = "";
  }

  function updateLine(id: number, change: Partial<Pick<ReviewLine, "productId" | "quantity">>) {
    setLines((previous) => previous.map((line) => line.id === id ? { ...line, ...change } : line));
  }

  return (
    <details className="mb-4 rounded-2xl border border-violet-100 bg-violet-50/60 p-4">
      <summary className="cursor-pointer text-sm font-semibold text-violet-800">Import order</summary>
      <form
        className="mt-3"
        onSubmit={(event) => {
          event.preventDefault();
          resetReview();
          const source = new FormData();
          source.set("source", attachment?.file ?? message);
          startTransition(async () => {
            try {
              const result = await importOrderAction(source);
              if ("error" in result) {
                setError(result.error);
                return;
              }
              setLines(reviewLines(result.draft, products));
              setDraft(result.draft);
            } catch {
              setError("Could not read this order. Try again or enter it manually.");
            }
          });
        }}
      >
        <fieldset disabled={pending || saving} className="grid gap-2">
          <p id={`${messageId}-help`} className="text-xs text-slate-600">
            The message or selected image is sent to Groq. Remove or crop out unrelated customer details before submitting.
          </p>
          <label htmlFor={messageId} className="text-sm font-medium">Paste order message</label>
          <textarea
            id={messageId}
            aria-describedby={`${messageId}-help`}
            rows={4}
            maxLength={orderMessageLimit}
            disabled={attachment !== null}
            required={!attachment}
            value={message}
            onChange={(event) => {
              setMessage(event.target.value);
              resetReview();
            }}
            className="w-full rounded-lg border border-violet-200 bg-white p-2 text-sm text-slate-900"
          />
          <label htmlFor={`${messageId}-image`} className="text-sm font-medium">Upload order image</label>
          <p id={`${messageId}-image-help`} className="text-xs text-slate-600">
            {attachment ? "The selected image will be used for this draft." : "Choose one JPEG, PNG, or WebP screenshot or photo up to 3 MB."}
          </p>
          <input
            ref={imageInput}
            id={`${messageId}-image`}
            type="file"
            accept={orderImageTypes.join(",")}
            aria-describedby={`${messageId}-image-help ${messageId}-help`}
            className="text-sm text-slate-700 file:mr-2 file:rounded-lg file:border-0 file:bg-violet-100 file:px-3 file:py-2 file:font-medium file:text-violet-800"
            onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              resetReview();
              if (!file || file.size === 0 || file.size > orderImageLimit ||
                  (file.type && !orderImageTypes.some((type) => type === file.type))) {
                clearImage();
                if (file) setError(orderImageError);
                return;
              }
              setAttachment({ file, preview: URL.createObjectURL(file) });
            }}
          />
          {attachment && (
            <div className="grid justify-items-start gap-2">
              <Image unoptimized src={attachment.preview} alt="Selected order image" width={640} height={480}
                className="h-auto max-h-72 w-auto max-w-full rounded-lg border border-violet-100 object-contain" />
              <Button type="button" variant="ghost" onClick={() => {
                clearImage();
                resetReview();
                imageInput.current?.focus();
              }}>Remove image</Button>
            </div>
          )}
          <Button type="submit" variant="outline" disabled={!attachment && !message.trim()} className="justify-self-start">
            {pending ? "Reading order…" : attachment ? "Read image" : "Read order"}
          </Button>
        </fieldset>
      </form>
      {error && <p role="alert" className="mt-2 text-sm text-rose-700">{error}</p>}
      <p role="status" className={applied || pending ? "mt-2 text-sm text-slate-700" : "sr-only"}>
        {pending ? "Reading order…" : applied ? "Draft applied. Check the transaction and save when ready." : draft ? "Order draft ready for review." : ""}
      </p>
      {draft && (
        <fieldset disabled={pending || saving} className="mt-4 space-y-3 border-t border-violet-100 pt-3">
          <h2 className="text-sm font-semibold text-slate-900">Review draft</h2>
          <div className="text-sm text-slate-700">
            {draft.customerName && <p>Customer · {draft.customerName}</p>}
            {draft.scheduledSendDate && (
              <p>Scheduled send date · {dateLabel.format(new Date(`${draft.scheduledSendDate}T00:00:00Z`))}</p>
            )}
            <p>Check the suggested products and fill in any missing quantities. You can also remove a line.</p>
            <p>Applying fills in the suggested customer and send date. You can edit both in the transaction form.</p>
          </div>
          {lines.map((line) => (
            <div key={line.id} className="grid gap-2 rounded-xl border border-violet-100 bg-white/70 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-medium text-slate-800">“{line.wording}”</p>
                <Button type="button" variant="ghost" aria-label={`Remove ${line.wording}`} onClick={() =>
                  setLines((previous) => previous.filter(({ id }) => id !== line.id))
                }>Remove</Button>
              </div>
              <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_7rem]">
                <label className="space-y-1 text-xs font-medium text-slate-700">
                  <span>Product</span>
                  <select className={reviewFieldClass} value={line.productId} onChange={(event) => updateLine(line.id, { productId: event.target.value })}>
                    <option value="">{line.matches.length ? "Choose a match" : "Choose a product"}</option>
                    {products.map((product) => (
                      <option key={product.id} value={product.id}>
                        {product.name} · {transactionCurrency.format(product.price)} · {product.id}
                        {line.matches.includes(product.id) ? " (possible match)" : ""}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1 text-xs font-medium text-slate-700">
                  <span>Quantity</span>
                  <input type="number" inputMode="numeric" min="1" step="1" placeholder="Enter qty"
                    className={reviewFieldClass} value={line.quantity} onChange={(event) => updateLine(line.id, { quantity: event.target.value })} />
                </label>
              </div>
            </div>
          ))}
          {hasExistingItems && <p className="text-sm text-slate-700">Applying this draft replaces the products already in the form.</p>}
          <Button type="button" disabled={!items} onClick={() => {
            if (!items) return;
            onApply({ customerName: draft.customerName, scheduledSendDate: draft.scheduledSendDate, items });
            setDraft(null);
            setLines([]);
            setMessage("");
            clearImage();
            setError("");
            setApplied(true);
            if (attachment) imageInput.current?.focus();
            else document.getElementById(messageId)?.focus();
          }}>
            {hasExistingItems ? "Replace order items" : "Apply draft"}
          </Button>
        </fieldset>
      )}
    </details>
  );
}
