"use client";
import { useEffect, useState } from "react";
import { yearsSince } from "@/lib/years";

/** Shows the server's value first (no hydration mismatch), then refreshes it in the browser so a long-cached page never goes stale. */
export default function YearsSince({ start, initial }: { start: string; initial: string }) {
  const [value, setValue] = useState(initial);
  useEffect(() => {
    const t = setTimeout(() => setValue(yearsSince(start, new Date())), 0);
    return () => clearTimeout(t);
  }, [start]);
  return <>{value}</>;
}
