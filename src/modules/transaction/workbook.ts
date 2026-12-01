import ExcelJS from "exceljs";
import type { TransactionWithPayments } from "@/lib/store.shared";

const moneyFormat = '"Rp" #,##0.00';
const dateFormat = "yyyy-mm-dd";
const dateTimeFormat = "yyyy-mm-dd hh:mm:ss";
const jakartaClock = new Intl.DateTimeFormat("en-US", {
  timeZone: "Asia/Jakarta",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

function calendarCell(value: string | null) {
  if (!value) return null;
  // Excel's default calendar cannot reliably display older dates as serials.
  if (value < "1900-03-01" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  return new Date(`${value}T00:00:00Z`);
}

function jakartaTimestampCell(value: string | null) {
  if (!value) return null;
  const instant = new Date(value);
  if (Number.isNaN(instant.valueOf())) return value;
  const parts = Object.fromEntries(jakartaClock.formatToParts(instant).map(({ type, value }) => [type, value]));
  const local = `${parts.year.padStart(4, "0")}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}`;
  // Excel serials have no time zone. Store the Jakarta wall-clock time.
  return local < "1900-03-01" || parts.year.length > 4 ? local : new Date(`${local}Z`);
}

function textCell(value: string) {
  if (value.length <= 32_767) return value;
  return value.slice(0, 32_766).replace(/[\uD800-\uDBFF]$/, "") + "…";
}

export async function writeTransactionWorkbook(transactions: TransactionWithPayments[]) {
  const workbook = new ExcelJS.Workbook();
  const transactionsSheet = workbook.addWorksheet("Transactions", { views: [{ state: "frozen", ySplit: 1 }] });
  transactionsSheet.columns = [
    { header: "Transaction ID", width: 43 },
    { header: "Customer", width: 28 },
    { header: "Items", width: 43 },
    { header: "Order Total", width: 21, style: { numFmt: moneyFormat } },
    { header: "Delivery Fee", width: 21, style: { numFmt: moneyFormat } },
    { header: "Amount Received", width: 21, style: { numFmt: moneyFormat } },
    { header: "Balance Due", width: 21, style: { numFmt: moneyFormat } },
    { header: "Payment Status", width: 18 },
    { header: "Payment Due Date", width: 20, style: { numFmt: dateFormat } },
    { header: "Delivery Status", width: 18 },
    { header: "Scheduled Send Date", width: 23, style: { numFmt: dateFormat } },
    { header: "Dispatched At (WIB)", width: 23, style: { numFmt: dateTimeFormat } },
    { header: "Created At (WIB)", width: 23, style: { numFmt: dateTimeFormat } },
  ];

  const paymentsSheet = workbook.addWorksheet("Payments", { views: [{ state: "frozen", ySplit: 1 }] });
  paymentsSheet.columns = [
    { header: "Transaction ID", width: 43 },
    { header: "Payment ID", width: 39 },
    { header: "Amount Received", width: 21, style: { numFmt: moneyFormat } },
    { header: "Received At (WIB)", width: 23, style: { numFmt: dateTimeFormat } },
    { header: "Payment Source", width: 18 },
  ];

  for (const sale of transactions) {
    const saleId = textCell(sale.id);
    transactionsSheet.addRow([
      saleId,
      textCell(sale.customer_name),
      textCell(sale.item_name),
      Number(sale.amount),
      Number(sale.delivery_fee),
      Number(sale.amount_paid),
      Number(sale.balance_due),
      sale.payment_status,
      calendarCell(sale.due_date),
      sale.delivery_status,
      calendarCell(sale.scheduled_send_date),
      jakartaTimestampCell(sale.dispatched_at),
      jakartaTimestampCell(sale.created_at),
    ]);

    for (const payment of sale.payments) {
      paymentsSheet.addRow([
        saleId,
        payment.id,
        Number(payment.amount),
        jakartaTimestampCell(payment.received_at),
        payment.id === "legacy" ? "Migrated" : payment.id === "initial" ? "Checkout" : "Repayment",
      ]);
    }
  }

  for (const sheet of [transactionsSheet, paymentsSheet]) {
    sheet.getRow(1).font = { bold: true };
    sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: sheet.rowCount, column: sheet.columnCount } };
  }

  return new Uint8Array(await workbook.xlsx.writeBuffer());
}
