import { ImageResponse } from "next/og";
import { getSeo } from "@/lib/seo";

// Share image for the homepage (and default for every page without its own).
export const alt = "Sakebul Islam — React & Next.js Developer";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function Image() {
  const seo = await getSeo();
  const host = seo.siteUrl.replace(/^https?:\/\//, "");
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", background: "#0a0a0b", color: "#f4f3ee", padding: 72, position: "relative" }}>
        <div style={{ position: "absolute", top: -200, right: -150, width: 700, height: 700, borderRadius: 9999, background: "radial-gradient(circle, rgba(212,255,63,.28), rgba(212,255,63,0) 65%)", display: "flex" }} />
        <div style={{ position: "absolute", bottom: -260, left: -200, width: 640, height: 640, borderRadius: 9999, background: "radial-gradient(circle, rgba(169,155,255,.22), rgba(169,155,255,0) 65%)", display: "flex" }} />

        <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
          <div style={{ width: 72, height: 72, borderRadius: 20, background: "#d4ff3f", color: "#0a0a0b", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 38, fontWeight: 800 }}>SI</div>
          <div style={{ display: "flex", fontSize: 30, color: "#8b8b91" }}>{host}</div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          <div style={{ display: "flex", fontSize: 92, fontWeight: 700, letterSpacing: -3, lineHeight: 1 }}>Sakebul Islam</div>
          <div style={{ display: "flex", fontSize: 40, color: "#d4ff3f" }}>React & Next.js Developer · Dhaka, Bangladesh</div>
        </div>

        <div style={{ display: "flex", gap: 14 }}>
          {["React", "Next.js", "TypeScript", "Node.js", "MongoDB", "AI"].map((t) => (
            <div key={t} style={{ display: "flex", padding: "10px 22px", borderRadius: 999, border: "2px solid rgba(244,243,238,.15)", fontSize: 26, color: "#f4f3ee" }}>
              {t}
            </div>
          ))}
        </div>
      </div>
    ),
    size,
  );
}
