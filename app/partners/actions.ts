"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { partners } from "@/lib/db/schema";
import { isPartnerSlug, PARTNER, totalsOf } from "@/lib/partners";
import { isAdmin } from "@/lib/server/admin";
import { getDb } from "@/lib/server/db";
import { recordPayout } from "@/lib/server/partners";

/** `values` comes back on a failure so a rejected form keeps what was typed. */
export type FormState = {
  error?: string;
  done?: string;
  values?: Record<string, string>;
};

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
  if (!isPartnerSlug(values.slug))
    return {
      error:
        "The link name needs 2–40 letters, numbers, - or _, and can't be a site like x or github.",
      values,
    };
  try {
    const added = await getDb()
      .insert(partners)
      .values({ ...values, percent: PARTNER.percent })
      .onConflictDoNothing()
      .returning();
    if (added.length === 0)
      return { error: `"${values.slug}" is already a partner.`, values };
  } catch (err) {
    console.error("[partners] add failed:", err);
    return { error: "Couldn't save that. Try again.", values };
  }
  revalidatePath("/partners");
  return { done: `${values.name} added. Send them both links below.` };
}

export async function savePayTo(
  _: FormState,
  form: FormData,
): Promise<FormState> {
  if (!(await isAdmin())) return { error: "Not allowed." };
  const payTo = text(form, "payTo").slice(0, 300);
  const values = { payTo };
  try {
    const saved = await getDb()
      .update(partners)
      .set({ payTo: payTo || null })
      .where(eq(partners.slug, text(form, "slug")))
      .returning({ slug: partners.slug });
    if (saved.length === 0) return { error: "No such partner.", values };
  } catch (err) {
    console.error("[partners] pay-to failed:", err);
    return { error: "Couldn't save that. Try again.", values };
  }
  revalidatePath("/partners");
  return { done: payTo ? "Saved." : "Removed.", values };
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
    revalidatePath("/partners");
    const total = totalsOf(paid.map((s) => ({ ...s, status: "paid" }))).paid;
    return { done: `Recorded ${total}.` };
  } catch (err) {
    console.error("[partners] payout failed:", err);
    return { error: "Couldn't record that. Nothing was saved.", values };
  }
}
