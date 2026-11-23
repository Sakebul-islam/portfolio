/**
 * One-off: adds my ThemeForest HTML and Next.js templates as projects (WordPress and Figma items are left out).
 * Items come from the portfolios of wprealizer, pixavation and gloryui, plus Zorax (bugfixx).
 *
 *   npm run import:themeforest            # dry run: lists what would be added and what's skipped
 *   npm run import:themeforest -- --apply # adds them
 *
 * For each new item it copies the item's preview image (recorded below from its item page) into Cloudinary
 * (portfolio/projects/themeforest-<slug>; ThemeForest images are never hot-linked) and inserts a project row
 * with the item page as the live URL and its real demo site as the preview URL (not featured; pick the home
 * page's top 5 in Admin → Projects). The item pages aren't re-read here: ThemeForest answers scripted
 * requests from Node with 403.
 * Idempotent: an item whose slug already exists is skipped (only a still-framed ThemeForest preview link on
 * it is swapped for the real demo URL), so it's safe to run again.
 * Titles, taglines, descriptions and features below were taken from each item page and shortened.
 *
 * Uses DATABASE_URL and SETTINGS_ENCRYPTION_KEY (for the Cloudinary keys in Settings → Media) from .env.local.
 */
import { readFileSync } from "node:fs";

for (const l of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
  const m = /^([A-Z_][A-Z0-9_]*)=(.*)$/.exec(l);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}

const APPLY = process.argv.includes("--apply");

type Item = {
  /** ThemeForest item path: "<item-slug>/<id>" */
  path: string;
  slug: string;
  title: string;
  niche: string;
  tech: "html" | "nextjs";
  desc: string;
  features: string[];
  /** Tailwind instead of Bootstrap, TypeScript, … */
  extra?: string[];
  accent: string;
};

const C = {
  agency: "#d4ff3f",
  saas: "#8b7cff",
  food: "#ff8a3d",
  edu: "#5b9dff",
  travel: "#2ec4b6",
  nft: "#e357ff",
  folio: "#f5c542",
  marketing: "#ff5c7a",
  green: "#4ade80",
  event: "#ff6b6b",
};

const ITEMS: Item[] = [
  // ── wprealizer ──
  { path: "agencicoresponsive-landing-page-html-templates/36771251", slug: "agencico-html", title: "Agencico", niche: "Agency & startup landing pages", tech: "html", accent: C.agency,
    desc: "Responsive landing-page templates for agencies, SaaS products and startups, with neatly organised, easy-to-customise code.",
    features: ["5 unique home pages plus inner pages", "Built with Bootstrap 5 and SCSS", "Sticky header and clean, modern layout"] },
  { path: "agencico-multipurpose-react-next-js-landing-pages-and-website-templates/37440892", slug: "agencico-nextjs", title: "Agencico", niche: "Agency & startup landing pages", tech: "nextjs", accent: C.agency,
    desc: "The React / Next.js version of Agencico: landing pages for agencies, SaaS and startups, server-rendered for SEO.",
    features: ["Next.js with server-side rendering", "Slick and elastic carousels", "Count-up stats and date pickers"] },
  { path: "saasto-software-saas-startup-html5-template/37120550", slug: "saasto-html", title: "Saasto", niche: "Software & SaaS startup", tech: "html", accent: C.saas,
    desc: "A lightweight, responsive HTML5 template for SaaS products, software, app showcases and startups.",
    features: ["3 home pages plus inner pages", "SEO-friendly markup", "A-grade GTmetrix score (97%+)"] },
  { path: "saasto-digital-agency-multipurpose-react-nextjs-template/47105292", slug: "saasto-nextjs", title: "Saasto", niche: "Software & SaaS startup", tech: "nextjs", accent: C.saas,
    desc: "A sleek, flexible Next.js template for SaaS products, mobile apps, digital agencies and modern websites.",
    features: ["Developer-friendly, reusable components", "SEO best practices built in", "Sections and layouts for any industry"] },
  { path: "educoda-education-and-assignment-services-html-template/37318487", slug: "educoda-html", title: "Educoda", niche: "Education & assignment services", tech: "html", accent: C.edu,
    desc: "An education template with assignments, course details and student registration, plus a blog, FAQ and gallery.",
    features: ["3 home pages", "Assignment and course detail pages", "Blog, FAQ and gallery pages"] },
  { path: "nftocean-nft-marketplace-website-template-light-dark/38156332", slug: "nftocean-html", title: "NFTOcean", niche: "NFT marketplace", tech: "html", accent: C.nft,
    desc: "A complete NFT marketplace HTML template with light and dark modes for trading digital art and collectibles.",
    features: ["3 home pages, light & dark", "Explore page in several versions", "Built with Bootstrap 5 and SCSS"] },
  { path: "nftocean-nft-marketplace-react-next-js-template/38582870", slug: "nftocean-nextjs", title: "NFTOcean", niche: "NFT marketplace", tech: "nextjs", accent: C.nft,
    desc: "The React / Next.js version of NFTOcean — a complete NFT marketplace front end for digital art and collectibles.",
    features: ["3 home pages plus inner pages", "Complete marketplace flow", "Explore page in several versions"] },
  { path: "atrik-multipurpose-html-template-for-saas-startup/40784060", slug: "atrik-html", title: "Atrik", niche: "Multipurpose SaaS & agency", tech: "html", accent: C.saas,
    desc: "A trendy multipurpose HTML template for agencies, SaaS and consultants — SEO-optimised and easy to customise.",
    features: ["3 home pages and 3+ header styles", "Working Ajax PHP contact form", "Multiple blog layouts"] },
  { path: "aprt-digital-agency-multipurpose-html-template/44991758", slug: "aprt-html", title: "Aprt", niche: "Digital agency & multipurpose", tech: "html", accent: C.agency,
    desc: "A modern multipurpose template for web design studios, software companies and industrial services, with rich animation.",
    features: ["4 home pages", "Working Ajax PHP contact form", "Unique effects and interactions"] },
  { path: "aprt-digital-agency-multipurpose-react-nextjs-template/46176610", slug: "aprt-nextjs", title: "Aprt", niche: "Digital agency & multipurpose", tech: "nextjs", accent: C.agency,
    desc: "The Next.js version of Aprt for web design, software and industrial businesses, with captivating animation.",
    features: ["4 home pages", "Smooth animation and unique effects", "Well documented"] },
  { path: "arid-travel-tourism-htmltailwind-css-template/47643478", slug: "arid-html", title: "Arid", niche: "Travel & tourism", tech: "html", extra: ["Tailwind CSS"], accent: C.travel,
    desc: "A Tailwind CSS tour and travel agency template that makes planning the next trip easy for visitors.",
    features: ["3 home pages and 15+ inner pages", "Built with Tailwind CSS v3", "A-grade GTmetrix score (97%+)"] },
  { path: "arid-travel-tourism-nextjstailwind-css-template/50449478", slug: "arid-nextjs", title: "Arid", niche: "Travel & tourism", tech: "nextjs", extra: ["Tailwind CSS", "TypeScript"], accent: C.travel,
    desc: "A premium travel and tourism Next.js template with an advanced admin dashboard and dark / light themes.",
    features: ["Next.js 15 App Router", "40+ inner pages and an admin dashboard", "Dark & light theme"] },
  { path: "henry-versatile-responsive-portfolio-theme-for-any-profession-or-small-business/48318505", slug: "henry-html", title: "Henry", niche: "Personal portfolio", tech: "html", accent: C.folio,
    desc: "A versatile portfolio template for freelancers, creators, professionals and small businesses.",
    features: ["Customisable home layouts", "Modern, minimal design", "Quick and easy setup"] },
  { path: "epicurean-food-restaurant-html-template/50056677", slug: "epicurean-html", title: "Epicurean", niche: "Food & restaurant", tech: "html", accent: C.food,
    desc: "A modern, elegant HTML template for restaurants and food businesses, easy to customise.",
    features: ["Tested on real devices", "Bootstrap 5 and Boxicons", "Minimal, clean layout"] },
  { path: "power-ai-artificial-intelligence-multipurpose-website-html-template/50755790", slug: "power-ai-html", title: "Power AI", niche: "AI services multipurpose", tech: "html", accent: C.saas,
    desc: "A modern multipurpose template for businesses offering artificial-intelligence services.",
    features: ["Trendy, AI-focused design", "Tested on real devices", "Bootstrap 5 and Boxicons"] },
  { path: "marketi-seo-digital-marketing-html-template/51000684", slug: "marketi-html", title: "Marketi", niche: "SEO & digital marketing", tech: "html", accent: C.marketing,
    desc: "A niche template for SEO and digital marketing agencies, with layouts for every modern marketing service.",
    features: ["Layouts for marketing services", "Tested on real devices", "Bootstrap 5 and Boxicons"] },
  { path: "marketi-seo-digital-marketing-nextjs-template/54893477", slug: "marketi-nextjs", title: "Marketi", niche: "SEO & digital marketing", tech: "nextjs", accent: C.marketing,
    desc: "The Next.js version of Marketi for SEO and digital marketing agencies.",
    features: ["Next.js 14", "WOW scroll animations", "Tested on real devices"] },
  { path: "agenshark-startup-agency-html-template/52020607", slug: "agenshark-html", title: "Agenshark", niche: "Startup & creative agency", tech: "html", accent: C.agency,
    desc: "A multipurpose template for creative and digital agencies and tech startups.",
    features: ["Layouts for startups and agencies", "Tested on real devices", "Bootstrap 5 and Boxicons"] },
  { path: "agenshark-startup-agency-nextjs-template/54418674", slug: "agenshark-nextjs", title: "Agenshark", niche: "Startup & creative agency", tech: "nextjs", accent: C.agency,
    desc: "The Next.js version of Agenshark for creative and digital agencies and tech startups.",
    features: ["Next.js 14 and React", "Layouts for startups and agencies", "Tested on real devices"] },
  { path: "unikon-multipurpose-agency-html-template/54553101", slug: "unikon-html", title: "Unikon", niche: "Multipurpose agency", tech: "html", accent: C.agency,
    desc: "A versatile agency template for digital, marketing, consulting, legal, architecture, healthcare and finance firms.",
    features: ["Fits many agency types", "Bootstrap 5 and Font Awesome", "Tested on real devices"] },
  { path: "unikon-multipurpose-agency-nextjs-template/60317861", slug: "unikon-nextjs", title: "Unikon", niche: "Multipurpose agency", tech: "nextjs", extra: ["TypeScript"], accent: C.agency,
    desc: "The Next.js version of Unikon, a multipurpose template for all kinds of agencies.",
    features: ["Next.js and React", "Fits many agency types", "Minimal, clean design"] },
  { path: "axole-creative-digital-agency-portfolio-template/54756408", slug: "axole-html", title: "Axole", niche: "Creative agency & portfolio", tech: "html", accent: C.folio,
    desc: "A creative digital agency and portfolio HTML template with clean, modern code.",
    features: ["Responsive design", "Based on Sass", "Bootstrap 5 and Boxicons"] },
  { path: "nicholls-personal-portfoliocv-html-template/55712496", slug: "nicholls-html", title: "Nicholls", niche: "Personal portfolio / CV", tech: "html", accent: C.folio,
    desc: "A sleek portfolio, résumé and CV template for developers, designers, freelancers and writers.",
    features: ["Portfolio, résumé and CV sections", "Bootstrap 5 and Font Awesome", "Tested on real devices"] },
  { path: "nicholls-personal-portfoliocv-nextjs-template/56351358", slug: "nicholls-nextjs", title: "Nicholls", niche: "Personal portfolio / CV", tech: "nextjs", accent: C.folio,
    desc: "The Next.js + React version of Nicholls for showcasing a portfolio, résumé or CV.",
    features: ["4 home pages", "Services and portfolio detail pages", "About-me page"] },
  { path: "feux-creative-digital-agency-html-template/56812598", slug: "feux-html", title: "Feux", niche: "Creative digital agency", tech: "html", accent: C.agency,
    desc: "A clean, trending creative agency template with standout animation.",
    features: ["5+ home pages", "13+ inner pages", "Outstanding animation"] },
  { path: "agenxis-creative-modern-agency-html-template/57380939", slug: "agenxis-html", title: "Agenxis", niche: "Creative modern agency", tech: "html", accent: C.agency,
    desc: "A sleek, professional template for creative agencies with about, services, portfolio and team sections.",
    features: ["GSAP animations and smooth scrolling", "Bootstrap 5 and Font Awesome", "Tested on real devices"] },
  { path: "orvio-creative-agency-and-portfolio-html-template/59062571", slug: "orvio-html", title: "Orvio", niche: "Creative agency & portfolio", tech: "html", accent: C.folio,
    desc: "A versatile template for creative agencies, design studios, digital services and individual portfolios.",
    features: ["Agency and portfolio layouts", "Bootstrap 5 and Font Awesome", "Tested on real devices"] },
  { path: "saaslyn-saas-ai-tech-startup-html-template/60544759", slug: "saaslyn-html", title: "SaasLyn", niche: "SaaS, AI & tech startup", tech: "html", accent: C.saas,
    desc: "A modern, responsive template for SaaS, AI and tech startups to showcase a product, its features and services.",
    features: ["Product, feature and pricing sections", "Bootstrap 5 and Font Awesome", "Tested on real devices"] },
  { path: "saaslyn-saas-ai-tech-startup-nextjs-template/65086798", slug: "saaslyn-nextjs", title: "SaasLyn", niche: "SaaS, AI & tech startup", tech: "nextjs", extra: ["TypeScript"], accent: C.saas,
    desc: "A multi-demo Next.js 16 template for SaaS products, AI startups and tech companies, with reusable sections.",
    features: ["Next.js 16 App Router, React 19", "4 home pages: CRM, finance, AI chatbot, AI site builder", "Reusable pricing, FAQ and CTA sections"] },
  { path: "dinevo-modern-restaurant-cafe-html-template/62977120", slug: "dinevo-html", title: "Dinevo", niche: "Restaurant & cafe", tech: "html", accent: C.food,
    desc: "A multi-concept restaurant template with 10 home concepts, from cloud kitchen and sushi bar to steak house.",
    features: ["10 home page concepts", "Reservation and menu pages", "Chef and gallery pages"] },
  { path: "dinevo-modern-restaurant-cafe-nextjs-template/64655457", slug: "dinevo-nextjs", title: "Dinevo", niche: "Restaurant & cafe", tech: "nextjs", extra: ["TypeScript", "GSAP"], accent: C.food,
    desc: "A multi-concept restaurant Next.js template: 5 demos, 80+ pages, React 19, TypeScript, GSAP and Lenis.",
    features: ["Lenis smooth scroll and GSAP", "Online table booking pages", "BEM-structured SCSS"] },
  { path: "eduflow-education-html-template/63897409", slug: "eduflow-html", title: "Eduflow", niche: "Education & e-learning", tech: "html", accent: C.edu,
    desc: "A multi-concept template for online education, e-learning platforms and schools, with 10 home concepts.",
    features: ["10 home concepts, 50+ pages", "Swiper sliders and video lightbox", "Bootstrap 5 and jQuery"] },
  { path: "eduflow-education-nextjs-template/64219627", slug: "eduflow-nextjs", title: "Eduflow", niche: "Education & e-learning", tech: "nextjs", extra: ["TypeScript"], accent: C.edu,
    desc: "The Next.js 15 (App Router), React 19 and TypeScript version of Eduflow for e-learning and schools.",
    features: ["Next.js 15 App Router, React 19", "10 home concepts", "40+ inner pages"] },
  // ── pixavation ──
  { path: "solafy-ecology-solar-energy-html-template/59097689", slug: "solafy-html", title: "Solafy", niche: "Ecology & solar energy", tech: "html", accent: C.green,
    desc: "A sleek template for solar installers, renewable-energy consultants, EV charging and other green businesses.",
    features: ["2 home layouts", "16 unique pages", "1320px grid system"] },
  { path: "averto-creative-digital-agency-nextjs-template/59342357", slug: "averto-nextjs", title: "Averto", niche: "Creative digital agency", tech: "nextjs", extra: ["TypeScript"], accent: C.agency,
    desc: "A versatile Next.js template for creative agencies, design studios, marketing services and AI startups.",
    features: ["5 home pages", "About, services and portfolio pages for each", "Fully responsive"] },
  { path: "arrox-modern-creative-agency-portfolio-nextjs-template/61099605", slug: "arrox-nextjs", title: "Arrox", niche: "Creative agency & portfolio", tech: "nextjs", extra: ["TypeScript"], accent: C.folio,
    desc: "A Next.js template for creative agencies, design studios and personal portfolios.",
    features: ["Corporate, creative, studio and digital agency homes", "Personal portfolio home", "Fully responsive"] },
  { path: "ambrosia-multiconcept-restaurant-food-cafeteria-nextjs-template/64389431", slug: "ambrosia-nextjs", title: "Ambrosia", niche: "Restaurant, food & cafeteria", tech: "nextjs", extra: ["TypeScript"], accent: C.food,
    desc: "A multi-concept Next.js template for restaurants and cafes: cloud kitchen, bistro, fine dining, sushi bar and patisserie.",
    features: ["Shop, cart and checkout flow", "Online table booking", "Lenis smooth scroll"] },
  { path: "instituteflow-education-online-course-nextjs-template/64724700", slug: "instituteflow-nextjs", title: "InstituteFlow", niche: "Education & online courses", tech: "nextjs", extra: ["TypeScript"], accent: C.edu,
    desc: "A multi-concept Next.js 16 (App Router), React 19 and TypeScript template for e-learning and schools.",
    features: ["Next.js 16 App Router, React 19", "10 home concepts", "40+ inner pages"] },
  // ── gloryui ──
  { path: "ecent-event-conference-meetup-nextjs-template/60985017", slug: "ecent-nextjs", title: "Ecent", niche: "Event, conference & meetup", tech: "nextjs", extra: ["TypeScript"], accent: C.event,
    desc: "A Next.js template for business summits, tech conferences, workshops and festivals, with schedules and speakers.",
    features: ["3 home pages", "Speakers and schedule pages", "Pricing and ticket pages"] },
  { path: "axora-modern-digital-marketing-agency-html-template/61526168", slug: "axora-html", title: "Axora", niche: "Digital marketing agency", tech: "html", accent: C.marketing,
    desc: "A fast, responsive HTML5 template for digital marketing agencies and startups, built with Bootstrap 5.",
    features: ["Multiple home pages", "Bootstrap 5 and Font Awesome", "Tested on real devices"] },
  // ── bugfixx ──
  { path: "zorax-modern-creative-agency-portfolio-nextjs-template/61429640", slug: "zorax-nextjs", title: "Zorax", niche: "Creative agency & portfolio", tech: "nextjs", extra: ["TypeScript"], accent: C.folio,
    desc: "A high-performance Next.js and TypeScript template for creative agencies, studios, freelancers and startups.",
    features: ["7+ demos and sliders", "Services and portfolio pages", "React Icons and Font Awesome"] },
];

/** Preview image of each item (its og:image, under https://s3.envato.com/files/), keyed by item id. */
const IMAGES: Record<string, string> = {
  36771251: "385394172/theme_preview.__large_preview.png",
  37120550: "477331214/preview.__large_preview.png",
  37318487: "390077240/01_preview.__large_preview.png",
  37440892: "638349001/preview.__large_preview.png",
  38156332: "395508354/01_preview.__large_preview.png",
  38582870: "398409921/01_preview.__large_preview.png",
  40784060: "420089365/Theme_Preview.__large_preview.png",
  44991758: "444329727/preview-image/peview_image.__large_preview.png",
  46176610: "452886427/preview_01.__large_preview.png",
  47105292: "459561467/01_preview.__large_preview.png",
  47643478: "476337746/01_preview.__large_preview.png",
  48318505: "469684443/preview-henry.__large_preview.png",
  50056677: "490008538/peview_image.__large_preview.png",
  50449478: "490808094/01_preview.__large_preview.png",
  50755790: "489016381/preview.__large_preview.png",
  51000684: "638229151/preview.__large_preview.png",
  52020607: "497654983/preview.__large_preview.png",
  54418674: "516879746/preview.__large_preview.jpg",
  54553101: "522772967/preview.__large_preview.png",
  54756408: "525948654/preview_image.__large_preview.png",
  54893477: "526713577/preview-marketi.__large_preview.png",
  55712496: "560490429/01_preview.__large_preview.png",
  56351358: "570728494/01_preview.__large_preview.png",
  56812598: "589812801/preview.__large_preview.png",
  57380939: "618147472/01_preview.__large_preview.png",
  59062571: "647339534/01_preview.__large_preview.png",
  60317861: "655893434/preview.__large_preview.png",
  60544759: "663573930/preview.__large_preview.png",
  62977120: "905282749/preview.__large_preview.png",
  63897409: "814900832/preview.__large_preview.png",
  64219627: "818800276/preview.__large_preview.png",
  64655457: "822283496/preview.__large_preview.png",
  65086798: "826396827/preview.__large_preview.png",
  59097689: "643903825/01_preview.__large_preview.png",
  59342357: "656415959/preview.__large_preview.png",
  60985017: "661264721/preview.__large_preview.png",
  61099605: "693295375/preview.__large_preview.png",
  61429640: "677176380/01_Preview.__large_preview.png",
  61526168: "729101888/preview.__large_preview.png",
  64389431: "820163253/preview.__large_preview.png",
  64724700: "822865185/preview.__large_preview.png",
};

/** The real demo site of each item (the page ThemeForest's live preview shows in its frame), keyed by item id. */
const DEMOS: Record<string, string> = {
  36771251: "https://themeforest.wprealizer.com/agencico-preview/",
  37120550: "https://saasto-html.vercel.app/",
  37318487: "https://themeforest.wprealizer.com/html-educoda-preview/",
  37440892: "https://agencico-demo.netlify.app/",
  38156332: "https://themeforest.wprealizer.com/nft/",
  38582870: "https://nftreact.wprealizer.com/",
  40784060: "https://themeforest.wprealizer.com/atrik/index.html",
  44991758: "https://themeforest.wprealizer.com/html-aprt-preview-agency/",
  46176610: "https://aprt-next-preview.vercel.app/",
  47105292: "https://saasto-nextjs.vercel.app/",
  47643478: "https://arid-html.vercel.app/",
  48318505: "https://portfolio-html-chi.vercel.app/",
  50056677: "https://epicurean.netlify.app/",
  50449478: "https://arid-next-preview.vercel.app/",
  50755790: "https://powerai-html.vercel.app/",
  51000684: "https://marketi-html.vercel.app/",
  52020607: "https://main--agenshart-landing.netlify.app/",
  54418674: "https://agenshark-next-landing.vercel.app/",
  54553101: "https://unikon-html.vercel.app/",
  54756408: "https://themeforest.wprealizer.com/axole-html-template/",
  54893477: "https://marketi-nextjs-live.vercel.app/",
  55712496: "https://nicholls-html.netlify.app/",
  56351358: "https://nicholls-next-documentation.vercel.app/",
  56812598: "https://feux-landing-html.netlify.app/",
  57380939: "https://agenxis-html.netlify.app/",
  59062571: "https://orvio-html.netlify.app/",
  60317861: "https://unikon-next-landing.vercel.app/",
  60544759: "https://saaslyn-leanding.netlify.app/",
  62977120: "https://dinevo-landing.netlify.app/",
  63897409: "https://wpr-eduflow-landing.netlify.app/",
  64219627: "https://eduflow-next-landing.vercel.app/",
  64655457: "https://dinevo-next-landing.vercel.app/",
  65086798: "https://saaslyn-next-leanding.vercel.app/",
  59097689: "https://solafy-html.netlify.app/",
  59342357: "https://averto-leanding.vercel.app/",
  60985017: "https://ecent-next.vercel.app/",
  61099605: "https://arrox-lending.vercel.app/",
  61429640: "https://zorax-next.vercel.app/",
  61526168: "https://axora-html.netlify.app/",
  64389431: "https://ambrosia-next-landing.vercel.app/",
  64724700: "https://instituteflow-nextjs-landing.vercel.app/",
};

/** Sales shown on each item page (the item header's sales count), read 2026-11-23, keyed by item id. Update and re-run with --apply to refresh. */
const SALES: Record<string, number> = {
  36771251: 25,
  37440892: 55,
  37120550: 23,
  47105292: 10,
  37318487: 12,
  38156332: 19,
  38582870: 22,
  40784060: 5,
  44991758: 7,
  46176610: 6,
  47643478: 55,
  50449478: 37,
  48318505: 10,
  50056677: 39,
  50755790: 40,
  51000684: 25,
  54893477: 20,
  52020607: 32,
  54418674: 14,
  54553101: 10,
  60317861: 3,
  54756408: 9,
  55712496: 5,
  56351358: 15,
  56812598: 43,
  57380939: 9,
  59062571: 21,
  60544759: 52,
  65086798: 0,
  62977120: 22,
  64655457: 4,
  63897409: 7,
  64219627: 2,
  59097689: 8,
  59342357: 69,
  61099605: 7,
  64389431: 4,
  64724700: 3,
  60985017: 2,
  61526168: 2,
  61429640: 3,
};

function stackOf(i: Item) {
  const tw = i.extra?.includes("Tailwind CSS");
  const ts = i.extra?.includes("TypeScript");
  const rest = (i.extra ?? []).filter((x) => x !== "Tailwind CSS" && x !== "TypeScript");
  return i.tech === "nextjs"
    ? ["Next.js", "React", ...(ts ? ["TypeScript"] : []), tw ? "Tailwind CSS" : "Bootstrap 5", ...(tw ? [] : ["SCSS"]), ...rest]
    : ["HTML5", tw ? "Tailwind CSS" : "Bootstrap 5", ...(tw ? [] : ["SCSS"]), "JavaScript", ...rest];
}

/** Preview image and live demo of an item. */
function assetsOf(path: string) {
  const id = path.split("/")[1];
  const file = IMAGES[id];
  const demo = DEMOS[id];
  if (!file || !demo) throw new Error(`no preview image or demo URL recorded for item ${id}`);
  return { image: `https://s3.envato.com/files/${file}`, preview: demo };
}

async function main() {
  const { db, schema } = await import("../src/db");
  const { uploadRemote } = await import("../src/lib/cloudinary");
  const { eq } = await import("drizzle-orm");
  if (!db) throw new Error("DATABASE_URL is not set");

  const slugs = new Set(ITEMS.map((i) => i.slug));
  if (slugs.size !== ITEMS.length) throw new Error("duplicate slug in ITEMS");
  ITEMS.forEach((i) => assetsOf(i.path)); // every item has its image recorded

  const existing = await db
    .select({ slug: schema.projects.slug, sortOrder: schema.projects.sortOrder, previewUrl: schema.projects.previewUrl, sales: schema.projects.sales })
    .from(schema.projects);
  // Rows from an earlier run that link ThemeForest's preview frame instead of the demo itself.
  const framed = ITEMS.filter((i) => existing.some((r) => r.slug === i.slug && r.previewUrl.startsWith("https://preview.themeforest.net/")));
  const have = new Set(existing.map((r) => r.slug));
  // Existing rows whose sales count differs from the snapshot above.
  const salesOf = (i: Item) => SALES[i.path.split("/")[1]] ?? 0;
  const resales = ITEMS.filter((i) => existing.some((r) => r.slug === i.slug && r.sales !== salesOf(i)));
  const todo = ITEMS.filter((i) => !have.has(i.slug));
  // Templates come after the existing projects, newest ThemeForest item first.
  const base = Math.max(99, ...existing.map((r) => r.sortOrder)) + 1;
  const ordered = [...ITEMS].sort((a, b) => Number(b.path.split("/")[1]) - Number(a.path.split("/")[1]));

  console.log(`${ITEMS.length} templates (${ITEMS.filter((i) => i.tech === "html").length} HTML, ${ITEMS.filter((i) => i.tech === "nextjs").length} Next.js) · ${todo.length} new · ${ITEMS.length - todo.length} already there\n`);
  for (const i of ordered) {
    const tag = have.has(i.slug) ? "skip" : APPLY ? "add " : "new ";
    console.log(`  ${tag} ${i.slug.padEnd(22)} ${i.title} — ${i.niche} · ${i.tech === "html" ? "HTML" : "Next.js"} · ${stackOf(i).join(", ")}`);
  }
  if (framed.length) console.log(`\n${framed.length} existing row(s) link ThemeForest's preview frame — ${APPLY ? "switching" : "would switch"} them to the real demo URL.`);
  if (resales.length) console.log(`${resales.length} existing row(s) have an outdated sales count — ${APPLY ? "updating" : "would update"} them.`);
  if (!APPLY) {
    console.log(`\nDry run — nothing changed. Run with --apply to add the ${todo.length} new one(s).`);
    process.exit(0);
  }
  for (const i of resales) {
    await db.update(schema.projects).set({ sales: salesOf(i) }).where(eq(schema.projects.slug, i.slug));
    console.log(`  # ${i.slug} → ${salesOf(i)} sales`);
  }
  for (const i of framed) {
    const demo = assetsOf(i.path).preview;
    await db.update(schema.projects).set({ previewUrl: demo, updatedAt: new Date() }).where(eq(schema.projects.slug, i.slug));
    console.log(`  ↻ ${i.slug} → ${demo}`);
  }

  let added = 0;
  const failed: string[] = [];
  for (const i of ordered) {
    if (have.has(i.slug)) continue;
    try {
      const { image, preview } = assetsOf(i.path);
      const imageUrl = await uploadRemote(image, "projects", `themeforest-${i.slug}`);
      await db.insert(schema.projects).values({
        slug: i.slug,
        title: i.title,
        tag: `${i.niche} · ThemeForest template`,
        role: i.tech === "html" ? "HTML template" : "Next.js template",
        description: i.desc,
        features: i.features,
        stack: stackOf(i),
        imageUrl,
        liveUrl: `https://themeforest.net/item/${i.path}`,
        previewUrl: preview,
        sales: salesOf(i),
        accent: i.accent,
        sortOrder: base + ordered.indexOf(i),
        visible: true,
        featured: false,
      });
      added++;
      console.log(`  ✓ ${i.slug} → ${imageUrl}`);
    } catch (err) {
      failed.push(i.slug);
      console.error(`  ✗ ${i.slug}: ${(err as Error).message}`);
    }
  }
  console.log(`\nAdded ${added}.${failed.length ? ` Failed: ${failed.join(", ")} (run again to retry).` : ""}`);
  console.log("The live site's project cache refreshes within a few hours, or right away on the next deploy / project save in the admin.");
  process.exit(failed.length ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
