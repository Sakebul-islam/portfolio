/**
 * What I offer on /services (also summarised in /llms.txt). Every claim is backed by real work on the site —
 * keep it that way: each service links to its proof.
 */
export type Service = {
  slug: string;
  title: string;
  /** One line under the title. */
  lead: string;
  text: string;
  /** What the client gets. `**bold**` marks the key phrase. */
  includes: string[];
  stack: string[];
  proof: { label: string; href: string }[];
};

export const services: Service[] = [
  {
    slug: "nextjs-react",
    title: "Next.js & React development",
    lead: "Websites and web apps that are fast, typed and easy to grow.",
    text: "Production interfaces in Next.js and React with TypeScript — the same work I do every day on client products like the Muckard and PostGhost dashboards.",
    includes: [
      "**Marketing sites and web apps** on the Next.js App Router, with server rendering and caching",
      "**Reusable components** with clear props, so every new page is quicker than the last",
      "The **loading, error and empty states** real users hit, not just the happy path",
      "**Clean Git history** and readable code your team can pick up",
    ],
    stack: ["Next.js", "React", "TypeScript", "Tailwind", "shadcn/ui"],
    proof: [
      { label: "Experience at Unlocklive", href: "/experience" },
      { label: "This website (case study)", href: "/work/sakebul-com" },
    ],
  },
  {
    slug: "figma-to-code",
    title: "Figma to code",
    lead: "Your design, built pixel-accurate and responsive.",
    text: "I turn Figma designs into responsive pages that match the design — spacing, type and motion included — and check them on real phones before handing over.",
    includes: [
      "**Pixel-accurate pages** from Figma, from a 320px phone up to wide screens",
      "**Smooth animations** on scroll and hover that respect reduced-motion settings",
      "**Light and dark themes**, accessible contrast and keyboard-friendly markup",
      "Delivered as **Next.js / React** or clean **HTML, SCSS and JavaScript**",
    ],
    stack: ["Figma", "Next.js", "React", "Tailwind", "JavaScript"],
    proof: [
      { label: "HTML & Next.js templates", href: "/work" },
      { label: "Dinevo case study", href: "/work/dinevo-nextjs" },
    ],
  },
  {
    slug: "full-stack-saas",
    title: "Full-stack apps & SaaS",
    lead: "From sign-in to payments to the dashboard behind it.",
    text: "End-to-end products with a Node.js API and a Next.js front end — the kind of work behind EduFlow LMS and the trading and social-media platforms I build at Unlocklive.",
    includes: [
      "**Authentication** with user roles and **OTP sign-in**",
      "**Stripe payments** and **role-based dashboards** for admins, staff and customers",
      "**REST APIs** on Node.js and Express with **PostgreSQL** (**Prisma**) or **MongoDB**, and **Redis** caching",
      "**Third-party integrations** — OAuth sign-in, social networks and exchange APIs",
    ],
    stack: ["Node.js", "Express", "PostgreSQL", "Prisma", "MongoDB", "Redis", "Stripe"],
    proof: [
      { label: "EduFlow LMS case study", href: "/work/eduflow-lms" },
      { label: "Muckard & PostGhost work", href: "/experience" },
    ],
  },
  {
    slug: "landing-speed-seo",
    title: "Landing pages, speed & SEO",
    lead: "Pages that load fast, rank and turn visitors into leads.",
    text: "Landing pages and template customisation, plus fixes for slow or hard-to-find sites — Core Web Vitals, technical SEO and accessibility.",
    includes: [
      "**Landing pages** and **ThemeForest template customisation** for your brand",
      "**Core Web Vitals** work: lighter pages, optimised images and fonts, cached data",
      "**Technical SEO**: metadata, sitemaps, structured data and instant indexing (IndexNow)",
      "**Accessibility checks**: colour contrast, headings, labels and keyboard use",
    ],
    stack: ["Next.js", "React", "TypeScript", "Vercel"],
    proof: [
      { label: "SaasLyn template", href: "/work/saaslyn-nextjs" },
      { label: "This website (case study)", href: "/work/sakebul-com" },
    ],
  },
];

export const steps = [
  { title: "Talk", text: "You share the idea, design or problem. I ask the questions that shape the scope and send a clear quote and timeline." },
  { title: "Plan", text: "We agree on pages, features and milestones. If there's a Figma file, I review it first and flag anything that needs a decision." },
  { title: "Build", text: "I build in small steps with a live preview link, so you see progress and give feedback early — not at the end." },
  { title: "Launch", text: "I deploy, hand over the code and notes, and stay around after launch to fix anything that comes up." },
];

export const faqs = [
  {
    q: "How much does a project cost?",
    a: "It depends on the scope. Tell me what you need — pages, features, deadline — and I'll send a fixed quote before any work starts.",
  },
  {
    q: "How long does it take?",
    a: "A landing page usually takes days; a web app or dashboard takes weeks. You get a timeline with milestones together with the quote.",
  },
  {
    q: "Do you work with clients outside Bangladesh?",
    a: "Yes. I work remotely from Dhaka (GMT+6) and communicate in English by email, chat or video call.",
  },
  {
    q: "Can you work with my existing team or codebase?",
    a: "Yes. I'm used to Git-based reviews and working alongside designers and backend developers, and I can pick up an existing Next.js or React project.",
  },
  {
    q: "What do you need from me to start?",
    a: "A short description of the goal, any designs or examples you like, and your deadline. A Figma file helps, but isn't required.",
  },
  {
    q: "Do you help after launch?",
    a: "Yes. I fix issues that come up after launch, and I'm available for ongoing updates and new features.",
  },
];
