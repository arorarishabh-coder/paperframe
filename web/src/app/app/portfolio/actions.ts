"use server";

import { revalidatePath } from "next/cache";
import { attempt, requireUser, UserError } from "@/lib/auth";
import { queueRender } from "@/lib/data/queue-render";
import { refreshQuotes } from "@/lib/data/markets";
import { ReconnectError } from "@/lib/data/oauth";
import { disconnectSchwab, getSchwabLink, schwabStatus, syncSchwab } from "@/lib/data/schwab";
import { allow } from "@/lib/device/rate-limit";

export type LotInput = { ticker: string; shares: string; cost_basis: string; account_label: string };

const TICKER = /^[A-Z][A-Z0-9.\-]{0,9}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const checkId = (id: unknown) => {
  if (typeof id !== "string" || !UUID.test(id)) throw new UserError("Invalid holding.");
};

function parse(input: LotInput) {
  if (!input || ["ticker", "shares", "cost_basis", "account_label"].some((k) => typeof (input as Record<string, unknown>)[k] !== "string")) throw new UserError("Invalid holding.");
  const ticker = input.ticker.trim().toUpperCase();
  if (!TICKER.test(ticker)) throw new UserError("Enter a ticker symbol like AAPL, VOO or BRK.B.");
  const shares = Number(input.shares);
  if (!Number.isFinite(shares) || shares <= 0 || shares > 1e9) throw new UserError("Shares must be a number above zero.");
  const costText = input.cost_basis.trim();
  const cost = costText === "" ? null : Number(costText.replace(/[$,]/g, ""));
  if (cost !== null && (!Number.isFinite(cost) || cost < 0 || cost > 1e9)) throw new UserError("Average cost must be a positive number (or leave it blank).");
  const account_label = input.account_label.trim().slice(0, 30) || null;
  return { ticker, shares, cost_basis: cost, account_label };
}

export async function addLot(input: LotInput) {
  return attempt(async () => {
    const lot = parse(input);
    const { supabase, user } = await requireUser();
    const { error } = await supabase.from("portfolio_lots").insert({ ...lot, user_id: user.id });
    if (error) throw new UserError("Couldn't add that holding. Try again.");
    queueRender(user.id);
    revalidatePath("/app/portfolio");
  });
}

export async function updateLot(id: string, input: LotInput) {
  return attempt(async () => {
    checkId(id);
    const lot = parse(input);
    const { supabase, user } = await requireUser();
    const { data, error } = await supabase.from("portfolio_lots").update(lot).eq("id", id).is("connection_provider", null).select("id");
    if (error || !data?.length) throw new UserError("Couldn't update that holding.");
    queueRender(user.id);
    revalidatePath("/app/portfolio");
  });
}

export async function setLotHidden(id: string, hidden: boolean) {
  return attempt(async () => {
    checkId(id);
    if (typeof hidden !== "boolean") throw new UserError("Invalid request.");
    const { supabase, user } = await requireUser();
    const { error } = await supabase.from("portfolio_lots").update({ hidden }).eq("id", id);
    if (error) throw new UserError("Couldn't change that holding.");
    queueRender(user.id);
    revalidatePath("/app/portfolio");
  });
}

export async function deleteLot(id: string) {
  return attempt(async () => {
    checkId(id);
    const { supabase, user } = await requireUser();
    const { data, error } = await supabase.from("portfolio_lots").delete().eq("id", id).is("connection_provider", null).select("id");
    if (error || !data?.length) throw new UserError("Couldn't delete that holding.");
    queueRender(user.id);
    revalidatePath("/app/portfolio");
  });
}

/** Pull Schwab holdings now (also refreshes their prices). */
export async function refreshSchwabNow() {
  return attempt(async () => {
    const { user } = await requireUser();
    if (!(await allow(`schwab-sync:${user.id}`, 6, 3600))) throw new UserError("Please wait a few minutes before refreshing again.");
    const link = await getSchwabLink(user.id);
    if (!link) throw new UserError("Schwab isn't connected.");
    if (schwabStatus(link).state === "expired") throw new UserError("Your Schwab sign-in expired. Reconnect Schwab.");
    try {
      const r = await syncSchwab(link);
      await refreshQuotes({ userId: user.id }).catch(() => {});
      queueRender(user.id);
      revalidatePath("/app/portfolio");
      return r;
    } catch (e) {
      revalidatePath("/app/portfolio");
      throw new UserError(e instanceof ReconnectError ? e.message : "Couldn't reach Schwab. Try again in a minute.");
    }
  });
}

export async function disconnectSchwabAction() {
  return attempt(async () => {
    const { user } = await requireUser();
    await disconnectSchwab(user.id);
    queueRender(user.id);
    revalidatePath("/app/portfolio");
  });
}
