import { NextRequest } from "next/server";
import { AUTH_COOKIE_NAME, getBearerTokenFromHeader, verifyAuthToken } from "@/lib/auth";
import { listTransactionsWithPayments } from "@/lib/store.transaction";
import { writeTransactionWorkbook } from "@/modules/transaction/workbook";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const token = getBearerTokenFromHeader(request.headers.get("authorization")) ?? request.cookies.get(AUTH_COOKIE_NAME)?.value;
  if (!token || !verifyAuthToken(token)) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const transactions = await listTransactionsWithPayments();
  const workbook = await writeTransactionWorkbook(transactions);
  return new Response(workbook, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": 'attachment; filename="transactions.xlsx"',
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
