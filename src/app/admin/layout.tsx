import type { Metadata } from "next";

/** Admin always waits for live data (auth + database): opt out of instant-navigation validation. */
export const instant = false;

export const metadata: Metadata = {
  title: "Admin",
  robots: { index: false, follow: false },
};

export default function AdminRoot({ children }: { children: React.ReactNode }) {
  return <div className="min-h-svh bg-ink text-paper">{children}</div>;
}
