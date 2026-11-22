"use client";
import { createContext, useContext } from "react";
import type { SiteProfile } from "@/lib/settings";
import { profile as fallback } from "@/lib/data";

const defaults: SiteProfile = {
  ...fallback,
  available: true,
  availableText: "Available for new opportunities",
  otherProfiles: [],
  employerUrl: "",
  features: { chat: true, preloader: true, timeTab: true, contactForm: true },
};

const Ctx = createContext<SiteProfile>(defaults);

/** Makes Admin → Settings values (profile, socials, feature switches) available to client components. */
export function SiteProvider({ value, children }: { value: SiteProfile; children: React.ReactNode }) {
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useProfile = () => useContext(Ctx);
