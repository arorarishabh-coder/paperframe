"use server";

import { revalidatePath } from "next/cache";
import { attempt, requireUser } from "@/lib/auth";

export type LotInput = { ticker: string; shares: string; cost_basis: string; account_label: string };

const TICKER = /^[A-Z][A-Z0-9.\-]{0,9}$/;

function parse(input: LotInput) {
  const ticker = input.ticker.trim().toUpperCase();
  if (!TICKER.test(ticker)) throw new Error("Enter a ticker symbol like AAPL, VOO or BRK.B.");
  const shares = Number(input.shares);
  if (!Number.isFinite(shares) || shares <= 0 || shares > 1e9) throw new Error("Shares must be a number above zero.");
  const costText = input.cost_basis.trim();
  const cost = costText === "" ? null : Number(costText.replace(/[$,]/g, ""));
  if (cost !== null && (!Number.isFinite(cost) || cost < 0 || cost > 1e9)) throw new Error("Average cost must be a positive number (or leave it blank).");
  const account_label = input.account_label.trim().slice(0, 30) || null;
  return { ticker, shares, cost_basis: cost, account_label };
}

export async function addLot(input: LotInput) {
  return attempt(async () => {
    const lot = parse(input);
    const { supabase, user } = await requireUser();
    const { error } = await supabase.from("portfolio_lots").insert({ ...lot, user_id: user.id });
    if (error) throw new Error("Couldn't add that holding. Try again.");
    revalidatePath("/app/portfolio");
  });
}

export async function updateLot(id: string, input: LotInput) {
  return attempt(async () => {
    const lot = parse(input);
    const { supabase } = await requireUser();
    const { data, error } = await supabase.from("portfolio_lots").update(lot).eq("id", id).select("id");
    if (error || !data?.length) throw new Error("Couldn't update that holding.");
    revalidatePath("/app/portfolio");
  });
}

export async function setLotHidden(id: string, hidden: boolean) {
  return attempt(async () => {
    const { supabase } = await requireUser();
    const { error } = await supabase.from("portfolio_lots").update({ hidden }).eq("id", id);
    if (error) throw new Error("Couldn't change that holding.");
    revalidatePath("/app/portfolio");
  });
}

export async function deleteLot(id: string) {
  return attempt(async () => {
    const { supabase } = await requireUser();
    const { error } = await supabase.from("portfolio_lots").delete().eq("id", id);
    if (error) throw new Error("Couldn't delete that holding.");
    revalidatePath("/app/portfolio");
  });
}
