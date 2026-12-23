"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { readBank } from "@/lib/bank";
import { partners } from "@/lib/db/schema";
import { isPartnerSlug, PARTNER, totalsOf } from "@/lib/partners";
import { isAdmin } from "@/lib/server/admin";
import { getDb } from "@/lib/server/db";
import { partnerWelcomeEmail, sendEmail } from "@/lib/server/email";
import {
  joinPartners,
  partnerOf,
  recordPayout,
  removePartner,
  saveBank,
} from "@/lib/server/partners";
import { checkRateLimit } from "@/lib/server/rate-limit";

/** `values` comes back on a failure so a rejected form keeps what was typed. */
export type FormState = {
  error?: string;
  done?: string;
  values?: Record<string, string>;
};

const BAD_SLUG =
  "Use 2–40 letters, numbers, - or _ for the link name. Site names like x or github are reserved.";

const text = (form: FormData, name: string) =>
  String(form.get(name) ?? "").trim();

/**
 * Every action checks the admin itself. A server action is a public endpoint:
 * the page that renders its form being hidden protects nothing.
 */
export async function addPartner(
  _: FormState,
  form: FormData,
): Promise<FormState> {
  if (!(await isAdmin())) return { error: "Not allowed." };
  const values = {
    name: text(form, "name").slice(0, 80),
    email: text(form, "email").toLowerCase(),
    slug: text(form, "slug").toLowerCase(),
  };
  if (!values.name) return { error: "Add their name.", values };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email))
    return { error: "That email doesn't look right.", values };
  if (!isPartnerSlug(values.slug)) return { error: BAD_SLUG, values };
  let emailed = false;
  try {
    const added = await getDb()
      .insert(partners)
      .values({ ...values, percent: PARTNER.percent })
      .onConflictDoNothing()
      .returning();
    if (added.length === 0)
      return { error: `"${values.slug}" is taken.`, values };
    emailed = await sendEmail(partnerWelcomeEmail(added[0]));
  } catch (err) {
    console.error("[partners] add failed:", err);
    return { error: "Couldn't save that. Try again.", values };
  }
  revalidatePath("/partners/admin");
  return {
    done: emailed
      ? `${values.name} added. We emailed them their link.`
      : `${values.name} added, but the email didn't go out. Send them the link below.`,
  };
}

/** The signed-in partner's own actions take no id: whose page it is, is the session's to say. */
async function member() {
  const user = (await auth().catch(() => null))?.user;
  return user?.id && user.email
    ? { id: user.id, email: user.email, name: user.name }
    : null;
}

const SIGNED_OUT = "You've been signed out. Sign in again to continue.";
const TOO_FAST = "That's a lot of tries. Wait a minute and try again.";

export async function join(_: FormState, form: FormData): Promise<FormState> {
  const values = {
    name: text(form, "name").slice(0, 80),
    slug: text(form, "slug").toLowerCase(),
  };
  const user = await member();
  if (!user) return { error: SIGNED_OUT, values };
  if (!checkRateLimit(user.id, "partner")) return { error: TOO_FAST, values };
  if (!values.name) return { error: "Add your name.", values };
  if (!isPartnerSlug(values.slug)) return { error: BAD_SLUG, values };
  try {
    if (!(await joinPartners(user, values)))
      return { error: `"${values.slug}" is taken. Try another.`, values };
  } catch (err) {
    console.error("[partners] join failed:", err);
    return { error: "Couldn't save that. Try again.", values };
  }
  revalidatePath("/partners");
  return { done: "You're in." };
}

export async function setBank(
  _: FormState,
  form: FormData,
): Promise<FormState> {
  const user = await member();
  if (!user) return { error: SIGNED_OUT };
  if (!checkRateLimit(user.id, "partner")) return { error: TOO_FAST };
  // The form ran the same check, so an error here is somebody else's form.
  const read = readBank(
    Object.fromEntries(
      [...form].flatMap(([name, value]) =>
        typeof value === "string" ? [[name, value.slice(0, 200)]] : [],
      ),
    ),
  );
  if ("errors" in read) return { error: Object.values(read.errors)[0] };
  try {
    const partner = await partnerOf(user);
    if (!partner || partner.removedAt)
      return { error: "This affiliate account is closed." };
    await saveBank(partner, read.bank);
  } catch (err) {
    // Never the details themselves: a log is not the place for them.
    console.error("[partners] bank details not saved:", err);
    return { error: "Couldn't save that. Try again." };
  }
  revalidatePath("/partners");
  return { done: "Saved." };
}

export async function remove(_: FormState, form: FormData): Promise<FormState> {
  if (!(await isAdmin())) return { error: "Not allowed." };
  try {
    if (!(await removePartner(text(form, "slug"))))
      return { error: "Already removed. Reload the page." };
  } catch (err) {
    console.error("[partners] remove failed:", err);
    return { error: "Couldn't remove them. Try again." };
  }
  revalidatePath("/partners/admin");
  return { done: "Removed." };
}

export async function markPaid(
  _: FormState,
  form: FormData,
): Promise<FormState> {
  if (!(await isAdmin())) return { error: "Not allowed." };
  const reference = text(form, "reference").slice(0, 120);
  const values = { reference };
  if (!reference)
    return { error: "Add the transfer reference, so they can find it." };
  try {
    const paid = await recordPayout(
      text(form, "slug"),
      form.getAll("payment").map(String),
      reference,
    );
    if (paid.length === 0)
      return { error: "Nothing to pay any more. Reload the page.", values };
    revalidatePath("/partners/admin");
    const total = totalsOf(paid.map((s) => ({ ...s, status: "paid" }))).paid;
    return { done: `Recorded ${total}.` };
  } catch (err) {
    console.error("[partners] payout failed:", err);
    return { error: "Couldn't record that. Nothing was saved.", values };
  }
}
