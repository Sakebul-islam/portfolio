## The problem

SEO and digital marketing agencies sell trust: results, pricing, case studies and a clear way to book a call. A generic agency template leaves them to build those pieces themselves.

Marketi started as an HTML template for this niche. The Next.js edition brings the same design to React developers, so agencies can grow it into a real app instead of a static brochure.

## My role

Front-end development of the Next.js edition: converting the HTML design into React components, setting up routing and animations, and writing the documentation.

## Constraints

- **Match the HTML edition** — same design, same pages, so both products feel like one family.
- **Stay familiar for Bootstrap users.** Many buyers know Bootstrap, not Tailwind.
- **Pages agencies actually need**, not just a home page.

## Key decisions

### 1. Pages built around the marketing sales funnel

Besides the home page, the template ships the pages an agency needs to convert visitors: an SEO-marketing service page, services and service details, pricing, team and team details, a book-a-demo page, blog layouts, contact, a dashboard page and a 404 page.

### 2. React Bootstrap and Sass

The layout is built on React Bootstrap, so buyers coming from the HTML edition recognise the grid and components, while the design lives in Sass for easy theming.

### 3. Next.js 14 App Router

Each page is its own route with its own metadata, which helps agencies that rely on search visibility themselves. Icons come from React Icons, and fonts from Google Fonts.

### 4. Lightweight motion

WOW-style reveal animations give the pages movement without a heavy animation library.

## Results

- One design, sold in three editions: HTML, Next.js and WordPress. The Next.js edition has 20 sales on ThemeForest (November 2026).
- A practical conversion path for agencies: from service pages to pricing to booking a demo.

## What I'd do differently

- **Upgrade the animation layer to GSAP**, as in my later templates (Averto, Dinevo), for smoother, scroll-driven motion.
- **Plan the Next.js edition first** and generate the HTML from the same components, instead of converting afterwards.
