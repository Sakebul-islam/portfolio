"use client";
import { useTransition } from "react";
import toast from "react-hot-toast";
import { ShieldCheck, ShieldOff } from "lucide-react";
import { excludeThisNetwork, forgetNetworks } from "@/app/admin/analytics-actions";
import { confirmDialog } from "@/components/admin/confirm";

/**
 * Admin → Analytics: shows whether your current network is excluded from the stats. The network you use the
 * admin from is excluded automatically (every device on it, for 90 days); localhost and private networks never count.
 */
export default function OwnerNetworks({ thisNetwork, local, count }: { thisNetwork: boolean; local: boolean; count: number }) {
  const [pending, start] = useTransition();

  const exclude = () =>
    start(async () => {
      await excludeThisNetwork();
      toast.success("Visits from this network won't be counted.");
    });

  const forget = async () => {
    const ok = await confirmDialog({
      title: "Forget your excluded networks?",
      message: `The ${count === 1 ? "network" : `${count} networks`} you've used the admin from will be counted again until you next open the admin from them. Past stats don't change.`,
      confirmLabel: "Forget",
      tone: "danger",
    });
    if (!ok) return;
    start(async () => {
      await forgetNetworks();
      toast.success("Excluded networks forgotten.");
    });
  };

  return (
    <div className="mb-6 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-line bg-ink-2 px-4 py-3 text-sm">
      {thisNetwork ? (
        <span className="inline-flex items-center gap-2 text-paper">
          <ShieldCheck className="size-4 text-ok" />
          {local ? "This is a local network. It is never counted." : "Your visits from this network (all its devices) aren't counted."}
        </span>
      ) : (
        <span className="inline-flex items-center gap-2 text-paper">
          <ShieldOff className="size-4 text-amber-400" />
          This network is still counted.
          <button type="button" onClick={exclude} disabled={pending} className="text-paper underline decoration-paper/30 underline-offset-4 hover:decoration-paper disabled:opacity-60">
            Exclude it
          </button>
        </span>
      )}
      <span className="text-dim">
        {count} excluded {count === 1 ? "network" : "networks"} · added automatically when you use the admin, kept 90 days · only a hash is stored
      </span>
      {count > 0 && (
        <button type="button" onClick={forget} disabled={pending} className="ml-auto text-xs text-dim hover:text-red-400 disabled:opacity-60">
          Forget all
        </button>
      )}
    </div>
  );
}
