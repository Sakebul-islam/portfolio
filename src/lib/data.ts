
export const profile = {
  name: "Sakebul Islam",
  short: "Sakebul",
  role: "Full-Stack Developer (React, Next.js & Node.js)",
  location: "Dhaka, Bangladesh",
  timeZone: "Asia/Dhaka",
  email: "mdsakebul66@gmail.com",
  phone: "+880 1797-969040",
  phoneHref: "tel:+8801797969040",
  resume: "https://drive.google.com/uc?export=download&id=1Zq_V83n_2IKy0IfZoZFVrqtY6DkHIyP9",
  socials: [
    { label: "GitHub", href: "https://github.com/Sakebul-islam" },
    { label: "LinkedIn", href: "https://www.linkedin.com/in/sakebul-islam/" },
    { label: "Facebook", href: "https://www.facebook.com/Sakebul66/" },
  ],
};

export const nav = [
  { label: "About", href: "/about" },
  { label: "Work", href: "/work" },
  { label: "Services", href: "/services" },
  { label: "Experience", href: "/experience" },
  { label: "Blog", href: "/blog" },
  { label: "Contact", href: "/contact" },
];

/** Footer gets every section, including Learning. */
export const footerNav = [
  ...nav.slice(0, 4),
  { label: "Learning", href: "/#learning" },
  ...nav.slice(4),
];

export type Project = {
  slug: string;
  title: string;
  tag: string;
  role: string;
  desc: string;
  features: string[];
  /** What I learned building it (shown on the card and the detail page). */
  learned?: string[];
  stack: string[];
  /** Local path (/work/x.png) or a Cloudinary URL */
  image: string;
  live: string;
  client: string;
  server: string;
  /** Live demo URL (e.g. a ThemeForest live preview); "" if none. */
  preview?: string;
  accent: string;
  /** Picked for the home page's top 5. */
  featured?: boolean;
  /** Marketplace sales (ThemeForest); /work shows best sellers first. */
  sales?: number;
  /** Has a case study page at /work/<slug> (the text itself comes from getProjectCaseStudy). */
  hasCaseStudy?: boolean;
};

export type ProjectKind = "fullstack" | "nextjs" | "html";

/** Category for the /work filter: ThemeForest / template items by their tech, everything else is a full-stack app. */
export function projectKind(p: Pick<Project, "tag" | "role" | "stack">): ProjectKind {
  const template = /themeforest/i.test(p.tag) || /template/i.test(p.role);
  if (!template) return "fullstack";
  return p.stack.includes("Next.js") ? "nextjs" : "html";
}

export const projects: Project[] = [
  {
    slug: "skillup",
    title: "SkillUP",
    tag: "Online learning platform",
    role: "Full-stack · MERN",
    desc: "An interactive learning platform connecting students and teachers — course purchases with Stripe, teacher onboarding, assignments and three role-based dashboards.",
    features: [
      "International Stripe payments for courses",
      "Experts can apply to become teachers",
      "Teachers publish courses & assignments",
      "Student, Teacher & Admin dashboards",
    ],
    stack: ["React", "Node", "Express", "MongoDB", "Firebase", "Stripe", "Tailwind"],
    image: "/work/skillup.png",
    live: "https://skillup-66.netlify.app/",
    client: "https://github.com/Sakebul-islam/SkillUP",
    server: "https://github.com/Sakebul-islam/skillup-server-side",
    accent: "#a99bff",
  },
  {
    slug: "kola",
    title: "Kola",
    tag: "Community food donation",
    role: "Full-stack · MERN",
    desc: "A food-sharing platform that connects donors with surplus food to people in need — tackling hunger and cutting food waste.",
    features: [
      "Donors post available food",
      "Browse listings & request donations",
      "Pickup & delivery coordination",
      "Donation tracking and history",
    ],
    stack: ["React", "Node", "Express", "MongoDB", "Firebase", "Tailwind"],
    image: "/work/kola.png",
    live: "https://kola-sakib.netlify.app/",
    client: "https://github.com/Sakebul-islam/Kola",
    server: "https://github.com/Sakebul-islam/kola-server-side",
    accent: "#d4ff3f",
  },
  {
    slug: "martaxo",
    title: "Martaxo",
    tag: "Tech marketplace",
    role: "Full-stack · MERN",
    desc: "An electronics marketplace for brands like Apple, Samsung, Sony, Google and Intel — brand-first browsing, reviews and live inventory.",
    features: [
      "Customer reviews and ratings",
      "Sellers can list products",
      "Real-time inventory updates",
      "Category & brand navigation",
    ],
    stack: ["React", "Node", "Express", "MongoDB", "Firebase", "Tailwind"],
    image: "/work/martaxo.png",
    live: "https://martaxo.netlify.app/",
    client: "https://github.com/Sakebul-islam/Martaxo",
    server: "https://github.com/Sakebul-islam/martaxo-server-side",
    accent: "#7dd3fc",
  },
];

export type Job = {
  title: string;
  company: string;
  monogram: string;
  /** Company logo (a /path or https:// link); falls back to the monogram. */
  logo?: string;
  type: string;
  mode: string;
  location: string;
  /** ISO month, e.g. "2024-04" */
  start: string;
  /** ISO month, or null while still in the role */
  end: string | null;
  summary: string;
  /** One point per line; **double asterisks** make a phrase bold (numbers, key results). */
  highlights: string[];
  stack: string[];
  /** Products worked on in this role: "Name" or "Name | https://link". */
  products?: string[];
};

// Edit `highlights` to match your real work — they're written from your known skills.
export const jobs: Job[] = [
  {
    title: "Mid-level Frontend Developer",
    company: "Unlocklive IT Limited",
    monogram: "UL",
    logo: "/logos/unlocklive-mark.svg",
    type: "Full-time",
    mode: "On-site",
    location: "Mirpur, Dhaka, Bangladesh",
    start: "2024-04",
    end: null,
    summary:
      "Building production web interfaces with React and Next.js — for client products and for premium website templates sold on ThemeForest.",
    highlights: [
      "Build and ship premium website templates for ThemeForest (Envato Market)",
      "Turn Figma designs into responsive, pixel-accurate React & Next.js pages",
      "Build reusable UI components and keep them consistent across products",
      "Integrate REST APIs and handle loading, error and empty states",
      "Collaborate with designers and backend developers through Git-based reviews",
    ],
    stack: ["React", "Next.js", "JavaScript", "Tailwind", "Git", "Figma"],
  },
];

export const independent = {
  title: "Independent full-stack projects",
  when: "Before 2024",
  summary:
    "Designed, built and deployed three MERN applications end-to-end — authentication, Stripe payments, role-based dashboards and REST APIs.",
};

export const missions = [
  { n: "01", title: "TypeScript", detail: "Types, generics, OOP & problem solving" },
  { n: "02", title: "Scalable Backends", detail: "Node internals, Express, PostgreSQL, JWT auth" },
  { n: "03", title: "Databases", detail: "Modeling, normalization, JOINs, query tuning" },
  { n: "04", title: "SaaS Product", detail: "Drizzle ORM, multi-tenancy, RBAC, Next.js" },
  { n: "05", title: "Ship to Production", detail: "Docker, Compose, Nginx, VPS & CI/CD" },
  { n: "06", title: "AI Systems", detail: "LLM apps, LangChain, RAG, LangGraph agents" },
];

export const extraTracks = ["System Design", "NestJS", "Vitest & Supertest", "AWS"];

export const stack = [
  "React", "Next.js", "TypeScript", "JavaScript", "Node.js", "Express", "MongoDB",
  "PostgreSQL", "Prisma", "Drizzle", "Tailwind", "Firebase", "Stripe", "Docker", "Nginx",
  "LangChain", "Git", "Figma", "Vercel",
];
