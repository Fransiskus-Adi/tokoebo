export const transactionCurrency = new Intl.NumberFormat("id-ID", {
  style: "currency",
  currency: "IDR",
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

// Match the scale and range of the database's numeric(14,2) amounts.
export const maxMoneyInCents = 99_999_999_999_999;

export function isMoneyAmount(amount: number) {
  return Number.isFinite(amount) && amount >= 0 && amount <= maxMoneyInCents / 100
    && Number(amount.toFixed(2)) === amount;
}

export function readMoneyInCents(value: FormDataEntryValue | null) {
  if (typeof value !== "string" || !/^(?:\d{1,12}(?:\.\d{1,2})?|\.\d{1,2})$/.test(value)) return null;
  return Math.round(Number(value) * 100);
}
