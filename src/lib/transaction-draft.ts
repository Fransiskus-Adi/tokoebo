export type TransactionDraft = {
  customerName: string;
  dueDate: string | null;
  scheduledSendDate: string | null;
  deliveryFee: number;
  items: Array<{ productId: string; quantity: number }>;
};

export function sameTransactionItems(items: TransactionDraft["items"], original: TransactionDraft["items"]) {
  if (items.length !== original.length) return false;
  const quantities = new Map(original.map(({ productId, quantity }) => [productId, quantity]));
  for (const { productId, quantity } of items) {
    if (quantities.get(productId) !== quantity) return false;
    quantities.delete(productId);
  }
  return quantities.size === 0;
}
