import type { Metadata } from "next";
import Breadcrumbs from "@/components/Breadcrumbs";
import { RETENTION_DAYS } from "@/lib/features/analytics";
import { getProfile } from "@/lib/settings";
import VisitChoice from "./VisitChoice";

const description = "What sakebul.com records about your visit, who else handles it, how long it is kept, and how to have it deleted.";

export const metadata: Metadata = {
  title: "Privacy",
  description,
  alternates: { canonical: "/privacy" },
  openGraph: { url: "/privacy", title: "Privacy — Sakebul Islam", description },
};

/** Change this whenever the text below changes. */
const UPDATED = "12 December 2026";

const link = "text-paper underline decoration-dim underline-offset-4 transition hover:decoration-paper";

function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id} className="grid gap-4 border-t border-line py-10 md:grid-cols-[15rem_1fr] md:gap-12">
      <h2 id={id} className="scroll-mt-28 text-xl font-medium tracking-tight">
        {title}
      </h2>
      <div className="max-w-2xl space-y-4 leading-relaxed text-dim text-pretty [&_li]:pl-1 [&_strong]:font-medium [&_strong]:text-paper [&_ul]:list-disc [&_ul]:space-y-2 [&_ul]:pl-5">
        {children}
      </div>
    </section>
  );
}

/**
 * Keep this page true to the code. It describes: /api/track, /api/contact, /api/subscribe, /api/testimonials, /api/ask,
 * the clean-up jobs (src/lib/maintenance.ts) and the backups. "About a week" is the 7 daily copies set in Admin > Backups:
 * update the text if that number changes.
 */
export default async function PrivacyPage() {
  const { name, email, location } = await getProfile();
  const mail = (
    <a href={`mailto:${email}`} className={link}>
      {email}
    </a>
  );

  return (
    <main className="mx-auto max-w-[1100px] px-5 pt-36 pb-24 sm:px-8">
      <Breadcrumbs items={[{ label: "Privacy" }]} />
      <h1 className="mt-8 text-5xl font-medium tracking-[-0.035em] sm:text-6xl">Privacy</h1>
      <p className="mt-6 max-w-2xl text-lg leading-relaxed text-dim text-pretty">
        I&apos;m {name}, a developer in {location}. I run this site myself and I decide what it stores. I don&apos;t sell your data
        and there are no ads here.
      </p>
      <p className="mt-4 mb-14 text-sm text-dim">Last updated {UPDATED}</p>

      <Section id="visits" title="When you visit">
        <p>Each time you open a page, the site records:</p>
        <ul>
          <li>your IP address (for IPv6, only the network part)</li>
          <li>your country, region and city, estimated from that address</li>
          <li>your browser, operating system, device type, language and screen size</li>
          <li>the page, how long it was on your screen and how far you scrolled</li>
          <li>the website or campaign link that brought you here</li>
        </ul>
        <p>
          I use this to see which pages are read and to spot abuse. Only I look at it. Each visit is deleted after{" "}
          <strong>{RETENTION_DAYS} days</strong>.
        </p>
        <VisitChoice />
      </Section>

      <Section id="contact" title="When you write to me">
        <p>
          The contact form saves your name, email address, message, IP address and browser details. A copy comes to my email. I keep
          messages so I can follow up later, and delete them when you ask.
        </p>
        <p>I sometimes use Google Gemini to draft a reply. Your name and message are then sent to Google. I read every reply before it goes out.</p>
      </Section>

      <Section id="chat" title="When you ask my AI">
        <p>
          Your question and the last few messages of the chat go to Google Gemini, which writes the answer. Google handles them under its
          own terms, so please don&apos;t type anything private.
        </p>
        <p>
          I keep questions and answers for <strong>90 days</strong> to improve the replies. They are saved without your name or IP address.
        </p>
      </Section>

      <Section id="newsletter" title="Newsletter and testimonials">
        <p>
          If you subscribe, I keep your email address and the page you signed up on. Every email has an unsubscribe link. After you use
          it, your address stays on a list of people not to email, unless you ask me to delete it.
        </p>
        <p>
          If you send a testimonial, your name, role, company, rating and words can appear on this site once I approve them. Your email
          address is never shown.
        </p>
      </Section>

      <Section id="browser" title="In your browser">
        <p>
          There are no tracking or advertising cookies. Your browser&apos;s own storage remembers small things, such as the light or dark
          theme, whether you have seen the intro, and your choice about visits above.
        </p>
      </Section>

      <Section id="services" title="Who else handles it">
        <p>These companies run parts of the site for me. They may process data outside your country, including in the United States.</p>
        <ul>
          <li>
            <strong>Netlify</strong> hosts the site, so it sees every request, including your IP address.
          </li>
          <li>
            <strong>Neon</strong> hosts the database.
          </li>
          <li>
            <strong>Cloudinary</strong> stores images and backups. Some images load straight from Cloudinary, which then sees your IP address.
          </li>
          <li>
            <strong>Google</strong> provides Gemini and Gmail.
          </li>
        </ul>
        <p>My other email, sent from this domain, goes through the domain&apos;s mail provider.</p>
      </Section>

      <Section id="keeping" title="Backups and limits">
        <p>
          A backup of the database is made every day and kept for about a week, so deleted data can stay in a backup that much longer.
        </p>
        <p>
          To stop spam, the forms and the chat count requests per IP address. Those counters are deleted within a few days. Attempts to sign in to my private area are logged with their IP address for 180 days.
        </p>
      </Section>

      <Section id="rights" title="Your rights">
        <p>
          You can ask for a copy of what I hold about you, or ask me to correct it or delete it. Write to {mail}. To find your visits I need
          the IP address you used and roughly when.
        </p>
        <p>
          If you are in the EU or the UK: I rely on my legitimate interest for visit statistics, security and answering messages, and on
          your consent for the newsletter and testimonials. You can object, or withdraw consent, at any time. You can also complain to your
          local data protection authority.
        </p>
      </Section>
    </main>
  );
}
