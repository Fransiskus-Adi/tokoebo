import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { DeleteConfirmButton } from "@/components/delete-confirm-button";
import { AUTH_COOKIE_NAME, verifyAuthToken } from "@/lib/auth";
import { advanceTransactionDelivery, type TransactionRow } from "@/lib/store";

export function TransactionDeliveryButton({ id, status }: { id: string; status: TransactionRow["delivery_status"] }) {
  if (status === "Delivered") return null;
  const nextStatus = status === "Pending" ? "Sent" : "Delivered";
  const detailPath = `/transaction/${encodeURIComponent(id)}`;

  async function advance() {
    "use server";

    const token = (await cookies()).get(AUTH_COOKIE_NAME)?.value;
    if (!token || !verifyAuthToken(token)) redirect(`/login?next=${encodeURIComponent(detailPath)}`);

    await advanceTransactionDelivery(id, nextStatus);
    revalidatePath("/");
    revalidatePath("/transaction");
    revalidatePath(detailPath);
    revalidatePath(`${detailPath}/invoice`);
  }

  return (
    <form action={advance}>
      <DeleteConfirmButton
        className="h-8 rounded-lg bg-violet-700 px-3 text-xs font-semibold text-white shadow-sm transition hover:bg-violet-800"
        label={nextStatus === "Sent" ? "Confirm package sent" : "Mark Delivered"}
        confirmMessage={nextStatus === "Sent" ? `Confirm the package for ${id} was sent?` : `Mark transaction ${id} as delivered?`}
      />
    </form>
  );
}
