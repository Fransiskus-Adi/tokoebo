import { db } from "@/lib/db";

export type TransactionRow = {
  id: string;
  customer_name: string;
  item_name: string;
  item_details: Array<{
    product_id: string;
    product_name: string;
    quantity: number;
    unit_price: number;
    subtotal: number;
  }>;
  amount: number;
  delivery_fee: number;
  amount_paid: number;
  balance_due: number;
  has_payments: boolean;
  payment_status: "Paid" | "Partially paid" | "Unpaid";
  delivery_status: "Pending" | "Sent" | "Delivered";
  due_date: string | null;
  scheduled_send_date: string | null;
  dispatched_at: string | null;
  edit_version: number;
  created_at: string;
};

export type TransactionPayment = {
  id: string;
  amount: number;
  received_at: string | null;
};

export type TransactionWithPayments = TransactionRow & { payments: TransactionPayment[] };

export type CreateTransactionInput = {
  submissionId: string;
  customerName: string;
  itemName: string;
  itemDetails: TransactionRow["item_details"];
  amount: number;
  deliveryFee: number;
  initialPayment: number;
  dueDate: string | null;
  scheduledSendDate: string | null;
};

export type TransactionPricing = Pick<CreateTransactionInput, "itemName" | "itemDetails" | "amount" | "deliveryFee">;

export type ProductRow = {
  id: string;
  name: string;
  category: string;
  price: number;
  stock: number;
  image_url: string;
  created_at: string;
};

export type CategoryRow = {
  id: string;
  name: string;
  created_at: string;
};

let schemaReady: Promise<unknown> | undefined;

export function ensureSchema() {
  schemaReady ??= initializeSchema().catch((error) => {
    schemaReady = undefined;
    throw error;
  });
  return schemaReady;
}

function initializeSchema() {
  return db.query(`
    select pg_advisory_xact_lock(807202601);

    create table if not exists transactions (
      id text primary key,
      customer_name text not null,
      item_name text not null default '',
      item_details jsonb not null default '[]'::jsonb,
      amount numeric(14,2) not null check (amount >= 0),
      delivery_fee numeric(14,2) not null default 0 check (delivery_fee >= 0),
      payment_status text not null default 'Unpaid' check (payment_status in ('Paid', 'Unpaid')),
      delivery_status text not null default 'Pending',
      due_date date,
      created_at timestamptz not null default now()
    );
    do $$
    begin
      if exists (
        select 1
        from information_schema.columns
        where table_name = 'transactions'
          and table_schema = current_schema()
          and column_name = 'status'
      ) and not exists (
        select 1
        from information_schema.columns
        where table_name = 'transactions'
          and table_schema = current_schema()
          and column_name = 'payment_status'
      ) then
        alter table transactions rename column status to payment_status;
      end if;
    end $$;
    alter table transactions
    add column if not exists item_name text not null default '';

    alter table transactions
    add column if not exists item_details jsonb not null default '[]'::jsonb;

    alter table transactions
    add column if not exists delivery_fee numeric(14,2) not null default 0;

    alter table transactions
    add column if not exists payment_status text not null default 'Unpaid';

    alter table transactions
    add column if not exists delivery_status text not null default 'Pending';

    alter table transactions add column if not exists due_date date;
    alter table transactions add column if not exists edit_version integer not null default 0;
    alter table transactions add column if not exists scheduled_send_date date;
    alter table transactions add column if not exists dispatched_at timestamptz;
    alter table transactions add column if not exists submission_id uuid;
    create unique index if not exists transactions_submission_id_idx on transactions (submission_id);

    update transactions
    set delivery_status = coalesce(delivery_status, 'Pending')
    where delivery_status is null;

    do $$
    begin
      if not exists (
        select 1 from pg_constraint
        where conrelid = 'transactions'::regclass and conname = 'transactions_delivery_workflow_check'
      ) then
        alter table transactions
          drop constraint if exists transactions_delivery_status_check,
          alter column delivery_status set not null,
          add constraint transactions_delivery_workflow_check check (
            (delivery_status = 'Pending' and dispatched_at is null)
            or (delivery_status = 'Sent' and dispatched_at is not null)
            or delivery_status = 'Delivered'
          );
      end if;
    end $$;

    create table if not exists transaction_payments (
      transaction_id text not null references transactions(id) on delete restrict,
      id text not null,
      amount numeric(14,2) not null,
      received_at timestamptz default now(),
      primary key (transaction_id, id),
      check (
        (id = 'legacy' and received_at is null and amount >= 0)
        or (id <> 'legacy' and received_at is not null and amount > 0)
      )
    );
    alter table transaction_payments enable row level security;

    create table if not exists order_import_cooldowns (
      username text primary key,
      next_request_at timestamptz not null
    );
    alter table order_import_cooldowns enable row level security;

    create table if not exists push_subscriptions (
      device_id text primary key,
      username text not null,
      endpoint text not null,
      p256dh text not null,
      auth text not null,
      last_reminder_date date
    );
    alter table push_subscriptions enable row level security;
    alter table push_subscriptions
      add column if not exists dispatch_reminders boolean not null default true,
      add column if not exists payment_reminders boolean not null default true;

    -- The old status column is retained as the source of the historical backfill.
    insert into transaction_payments (transaction_id, id, amount, received_at)
    select id, 'legacy', amount, null
    from transactions
    where payment_status = 'Paid'
    on conflict (transaction_id, id) do nothing;

    create table if not exists products (
      id text primary key,
      name text not null,
      category text not null,
      price numeric(14,2) not null check (price >= 0),
      stock integer not null default 0 check (stock >= 0),
      image_url text not null default '',
      created_at timestamptz not null default now()
    );
    alter table products
    add column if not exists image_url text not null default '';

    create table if not exists categories (
      id text primary key,
      name text not null unique,
      created_at timestamptz not null default now()
    );
  `);
}

export function buildId(prefix: "PRD" | "CAT" | "TRX") {
  const token = Math.floor(100000 + Math.random() * 900000);
  return `${prefix}-${token}`;
}
