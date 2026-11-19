"use client";
import { useEffect } from "react";
import { ANALYTICS_OPT_OUT_KEY } from "@/components/Tracker";

/**
 * Mounted in the admin layout: the first time a browser opens ANY admin page, it is marked
 * "don't count my visits" so the owner's own browsing never skews analytics.
 * An explicit choice made later with the switch on Admin → Analytics ("0" or "1") is always respected.
 */
export default function AutoExclude() {
  useEffect(() => {
    try {
      if (window.localStorage.getItem(ANALYTICS_OPT_OUT_KEY) === null) window.localStorage.setItem(ANALYTICS_OPT_OUT_KEY, "1");
    } catch {
      /* storage blocked — nothing to do */
    }
  }, []);
  return null;
}
