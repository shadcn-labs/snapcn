import "server-only";
import { auth } from "@/auth";

/** Comma-separated in `ADMIN_EMAILS`. Unset, nobody is. */
export async function isAdmin(): Promise<boolean> {
  const email = (await auth().catch(() => null))?.user?.email?.toLowerCase();
  const admins = (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  return Boolean(email && admins.includes(email));
}
