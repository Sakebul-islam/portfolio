"use client";
import { useEffect, useState } from "react";
import { profile } from "@/lib/data";

export default function LocalTime({ seconds = false }: { seconds?: boolean }) {
  const [t, setT] = useState("--:--");
  useEffect(() => {
    const f = () =>
      setT(
        new Date().toLocaleTimeString("en-US", {
          timeZone: profile.timeZone,
          hour: "2-digit",
          minute: "2-digit",
          ...(seconds ? { second: "2-digit" } : {}),
        }),
      );
    f();
    const id = setInterval(f, seconds ? 1000 : 15000);
    return () => clearInterval(id);
  }, [seconds]);
  return <span className="tabular-nums">{t}</span>;
}
