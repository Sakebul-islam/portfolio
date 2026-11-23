## The problem

Agency buyers rarely want "an agency template". A design studio, a marketing agency and an AI start-up each want a home page that speaks to their niche — and then an about page, services, portfolio, blog and contact page that match it. Most templates give one set of inner pages and five home pages that don't fit together.

Averto set out to be a Next.js template where every concept is a complete site, not just a different hero section.

## My role

Front-end development of the Next.js template: the project structure, the shared component library, the concept variations, the GSAP animation layer and the documentation. It's my best-selling Next.js template on ThemeForest.

## Constraints

- **Many concepts, one codebase.** Creative, design and marketing agencies, an AI agency, a financial advisor and more — without copying the same page five times.
- **Buyers need it to just work.** The audience ranges from developers to people who only change text and images.
- **Premium feel, still fast.** Agencies buy on first impression, so the motion has to feel polished without making the site heavy.

## Key decisions

### 1. Every concept gets its own route group

Each concept lives under its own path — `/creative-agency/…`, `/design-agency/…`, `/marketing-agency/…` — with its own about, services, service details, portfolio (grid, slider, details), team, FAQ, blog (standard, grid, details) and contact pages. The live demo links more than 60 pages. A buyer can keep one concept and delete the rest without breaking navigation.

### 2. Shared sections, concept-level styling

Pages are assembled from shared section components, with styling per concept. That keeps around 60 pages maintainable: fixing a bug in a section fixes it everywhere, and a new concept is mostly new styling plus a few unique sections.

### 3. Next.js 15 and React 19 with the App Router

The App Router gives each page proper metadata through Next.js's metadata API (important for buyers who care about SEO) and keeps routing for many concepts organised.

### 4. GSAP for motion, Bootstrap for structure

GSAP drives the scroll-based reveals and transitions; Bootstrap's grid handles responsive layout, with the custom design in SCSS. Swiper powers the sliders. Each library has one clear job, so the motion stays consistent across concepts.

## Results

- My best-selling Next.js template (69 sales on ThemeForest as of November 2026).
- A multi-concept product with complete page sets per niche, which buyers can trim down to exactly the site they need.

## What I'd do differently

- **Move content into typed data files from the start** — as I later did in Dinevo — so buyers edit text without opening components.
- **Ship a "starter" concept**: a minimal version with only the shared sections, for buyers who want to build their own design on the same foundation.
