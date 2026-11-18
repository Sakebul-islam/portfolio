import Effects from "@/components/Effects";
import Preloader from "@/components/Preloader";
import TimeStrip from "@/components/TimeStrip";
import ChatWidget from "@/components/ChatWidget";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import { SiteProvider } from "@/components/SiteProvider";
import { getProfile } from "@/lib/settings";
import { ldJson, siteJsonLd } from "@/lib/seo";

/** Public site chrome: intro, smooth scroll, header/footer, time tab and AI chat (each switchable in Admin → Settings). */
export default async function SiteLayout({ children }: { children: React.ReactNode }) {
  const [profile, jsonLd] = await Promise.all([getProfile(), siteJsonLd()]);
  const f = profile.features;
  return (
    <SiteProvider value={profile}>
      {/* schema.org Person + WebSite + ProfilePage — read by Google and AI assistants */}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ldJson(jsonLd) }} />
      {f.preloader && <Preloader />}
      <Effects />
      {f.timeTab && <TimeStrip />}
      <Header />
      {/* Right gutter on tablet/desktop keeps content clear of the collapsed time tab. */}
      <div className={f.timeTab ? "sm:pr-14" : ""}>
        {children}
        <Footer />
      </div>
      {f.chat && <ChatWidget />}
    </SiteProvider>
  );
}
