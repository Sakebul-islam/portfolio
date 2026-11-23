"use server";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { forgetOwnerNetworks, markOwnerNetwork } from "@/lib/features/owner-network";
import { clientInfo } from "@/lib/security";

/** Admin → Analytics: stop counting the network you're on now (every device on it). */
export async function excludeThisNetwork() {
  await requireAdmin();
  const { ip } = await clientInfo();
  await markOwnerNetwork(ip);
  revalidatePath("/admin/analytics");
}

/** Admin → Analytics: forget every remembered network (the one you're on is added back the next time you open the admin). */
export async function forgetNetworks() {
  await requireAdmin();
  await forgetOwnerNetworks();
  revalidatePath("/admin/analytics");
}
