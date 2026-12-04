import { db } from "@/lib/db";
import {
  buildId,
  ensureSchema,
  type CreateTransactionInput,
  type TransactionPricing,
  type TransactionRow,
  type TransactionWithPayments,
} from "@/lib/store.shared";
import type { TransactionDraft } from "@/lib/transaction-draft";

export async function reserveOrderImport(username: string) {
  await ensureSchema();
  const result = await db.query(
    `
      insert into order_import_cooldowns (username, next_request_at)
      values ($1, now() + interval '15 seconds')
      on conflict (username) do update set next_request_at = excluded.next_request_at
      where order_import_cooldowns.next_request_at <= now()
      returning username
    `,
    [username],
  );
  return result.rowCount === 1;
}

const paidAmount = `coalesce((
  select sum(amount) from transaction_payments where transaction_id = t.id
), 0)`;

const transactionSummary = `
  select t.id, t.customer_name, t.item_name, t.item_details, t.amount, t.delivery_fee,
    t.delivery_status, t.due_date::text, t.scheduled_send_date::text, t.dispatched_at::text,
    t.created_at::text, t.edit_version,
    p.amount_paid, t.amount - p.amount_paid as balance_due,
    case
      when p.amount_paid = t.amount then 'Paid'
      when p.amount_paid > 0 then 'Partially paid'
      else 'Unpaid'
    end as payment_status,
    p.has_payments
  from transactions t
  cross join lateral (
    select coalesce(sum(amount), 0) as amount_paid, count(*) > 0 as has_payments
    from transaction_payments
    where transaction_id = t.id
  ) p
`;

export async function findAllTransactions() {
  await ensureSchema();
  const result = await db.query<TransactionRow>(`${transactionSummary} order by t.created_at desc`);
  return result.rows;
}

const transactionsWithPayments = `
  select summary.*, coalesce((
    select jsonb_agg(
      jsonb_build_object('id', id, 'amount', amount, 'received_at', received_at)
      order by received_at asc nulls first, id
    )
    from transaction_payments where transaction_id = summary.id
  ), '[]'::jsonb) as payments
  from (${transactionSummary}) summary
`;

export async function findTransactionById(id: string) {
  await ensureSchema();
  const result = await db.query<TransactionWithPayments>(`${transactionsWithPayments} where summary.id = $1`, [id]);
  return result.rows[0] ?? null;
}

export async function findAllTransactionsWithPayments() {
  await ensureSchema();
  const result = await db.query<TransactionWithPayments>(
    `${transactionsWithPayments} order by summary.created_at::timestamptz desc, summary.id`,
  );
  return result.rows;
}

export async function insertTransaction(input: CreateTransactionInput) {
  await ensureSchema();
  const itemDetails = JSON.stringify(input.itemDetails);
  for (let attempt = 0; attempt < 10; attempt++) {
    const id = buildId("TRX");
    const result = await db.query<{ id: string }>(
      `
        with sale as (
          insert into transactions (
            id, customer_name, item_name, item_details, amount, delivery_fee, due_date, scheduled_send_date,
            submission_id, payment_status
          )
          values ($1, $2, $3, $4::jsonb, $5, $6, $7, $8, $9, 'Unpaid')
          on conflict do nothing
          returning id
        ), initial_payment as (
          insert into transaction_payments (transaction_id, id, amount)
          select id, 'initial', $10::numeric from sale where $10::numeric > 0
        )
        select id from sale
      `,
      [
        id,
        input.customerName,
        input.itemName,
        itemDetails,
        input.amount,
        input.deliveryFee,
        input.dueDate,
        input.scheduledSendDate,
        input.submissionId,
        input.initialPayment,
      ],
    );
    if (result.rows[0]) return result.rows[0].id;

    // A separate query can see a duplicate submission that committed during the insert.
    const existing = await db.query<{ id: string }>(
      "select id from transactions where submission_id = $1",
      [input.submissionId],
    );
    if (existing.rows[0]) return existing.rows[0].id;
  }
  throw new Error("Could not allocate a transaction number.");
}

export async function removeTransactionById(id: string) {
  await ensureSchema();
  return db.transaction(async (client) => {
    await client.query("select id from transactions where id = $1 for update", [id]);
    const result = await client.query(`
      delete from transactions t
      where t.id = $1
        and t.delivery_status = 'Pending'
        and not exists (select 1 from transaction_payments where transaction_id = t.id)
    `, [id]);
    return (result.rowCount ?? 0) > 0;
  });
}

export async function updateTransactionRecord(
  id: string,
  version: number,
  draft: Pick<TransactionDraft, "customerName" | "dueDate" | "scheduledSendDate">,
  pricing: TransactionPricing | null,
): Promise<"updated" | "missing" | "stale" | "below-paid"> {
  await ensureSchema();
  return db.transaction(async (client) => {
    // Share the sale lock with repayments before checking the current paid amount.
    const { rows: [sale] } = await client.query<{ edit_version: number }>(
      "select edit_version from transactions where id = $1 for update",
      [id],
    );
    if (!sale) return "missing";
    if (sale.edit_version !== version) return "stale";

    const result = await client.query(
      `
        update transactions t
        set customer_name = $2, due_date = $3, scheduled_send_date = $4,
          item_name = coalesce($5, t.item_name),
          item_details = coalesce($6::jsonb, t.item_details),
          amount = coalesce($7::numeric, t.amount),
          delivery_fee = coalesce($8::numeric, t.delivery_fee),
          edit_version = edit_version + 1
        where t.id = $1 and ($7::numeric is null or $7::numeric >= ${paidAmount})
      `,
      [
        id,
        draft.customerName,
        draft.dueDate,
        draft.scheduledSendDate,
        pricing?.itemName ?? null,
        pricing ? JSON.stringify(pricing.itemDetails) : null,
        pricing?.amount ?? null,
        pricing?.deliveryFee ?? null,
      ],
    );
    return result.rowCount ? "updated" : "below-paid";
  });
}

export async function insertTransactionPayment(id: string, paymentId: string, amount: number) {
  await ensureSchema();
  return db.transaction(async (client) => {
    // Lock the sale before reading its balance so competing payments serialize.
    const sale = await client.query("select id from transactions where id = $1 for update", [id]);
    if (!sale.rowCount) return "missing";

    const duplicate = await client.query<{ matches: boolean }>(
      "select amount = $3::numeric as matches from transaction_payments where transaction_id = $1 and id = $2",
      [id, paymentId, amount],
    );
    if (duplicate.rows[0]) return duplicate.rows[0].matches ? "recorded" : "already-used";

    const result = await client.query(
      `
        insert into transaction_payments (transaction_id, id, amount)
        select t.id, $2, $3::numeric
        from transactions t
        where t.id = $1 and $3::numeric <= t.amount - ${paidAmount}
      `,
      [id, paymentId, amount],
    );
    return result.rowCount ? "recorded" : "exceeds-balance";
  });
}

export async function advanceTransactionDeliveryRecord(
  id: string,
  nextStatus: "Sent" | "Delivered",
) {
  await ensureSchema();
  const result = await db.query(
    `
      update transactions
      set delivery_status = $2,
        dispatched_at = case when $2 = 'Sent' then statement_timestamp() else dispatched_at end
      where id = $1 and delivery_status = $3
    `,
    [id, nextStatus, nextStatus === "Sent" ? "Pending" : "Sent"],
  );
  return (result.rowCount ?? 0) > 0;
}
