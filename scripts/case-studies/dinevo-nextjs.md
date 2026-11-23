## The problem

Restaurants are not one market. A cloud kitchen, a café, a fine-dining restaurant, a sushi bar and a patisserie need different layouts, menus and booking flows — and the people who buy a template want to launch fast, usually without being React experts.

Dinevo for Next.js had to cover all five concepts in one product, feel premium (smooth scrolling, scroll-driven animation), and still be easy for a buyer to edit and ship.

## My role

Front-end development of the Next.js edition, sold on ThemeForest: the project structure, the shared components, the five demos, the animation layer, the content model and the documentation. It followed the HTML edition of Dinevo.

## Constraints

- **Buyers edit, developers extend.** Content has to be easy to change without touching components, but the code still has to be clean for developers who customise it.
- **Five demos, one codebase.** About 80 pages across five concepts can't turn into five copies of the same code.
- **Marketplace review and real devices.** It has to work across browsers and screen sizes, with sharp images on high-density screens, and pass the marketplace's quality review.
- **Front end only.** There's no backend in a template, so the shop, cart and booking flows have to work on their own and be ready to connect to a buyer's backend later.

## Key decisions

### 1. Content lives in typed data files

All text, lists, prices and links for each demo live in TypeScript files under `src/content/<demo>/`. Components only render what they're given. A buyer changes a menu or a price in one place without reading JSX, and TypeScript catches a missing field before the site breaks.

### 2. Shared, component-driven pages

The five home pages and their inner pages (about, team, menu, gallery, reservations, shop, cart, checkout, blog, contact, FAQ, 404) are built from shared sections with per-demo styling. Shop and blog details use dynamic slug routes (`/shop/[slug]`, `/blog/[slug]`) generated from the same typed data, so adding a product or a post is a data change, not a new page.

### 3. Next.js App Router with React 19 and TypeScript

The App Router gives each page proper metadata through Next.js's metadata API, which matters to buyers who care about SEO, and keeps the routing for five demos organised. The template targets Next.js 16 (Node 20.9+).

### 4. Animation that feels premium but stays out of the way

GSAP with ScrollTrigger drives the scroll-triggered reveals and parallax, and Lenis provides smooth scrolling across every page. Swiper's React components handle the carousels. Each library does one job, so the motion feels consistent across demos.

### 5. A styling system people can actually customise

Bootstrap 5 (through React Bootstrap) provides the mobile-first grid and accessible base components. The custom design is SCSS with BEM naming, split into modules, so a buyer can restyle one section without side effects elsewhere.

### 6. Working front-end flows, honest about the backend

The shop has working filters, price sorting, quantities and totals through cart and checkout, and the booking and contact forms validate input. The documentation states clearly that payments and form submissions need the buyer's own backend or email service.

## Results

- Five complete restaurant concepts with about 80 pages, shipped as one maintainable Next.js codebase.
- Live on ThemeForest alongside the HTML edition, with a live demo for every concept.

## What I'd do differently

- **Plan the Next.js edition from day one.** The HTML edition came first; designing the component and content structure up front would have made building the Next.js version faster.
- **Ship optional integrations.** A ready-made example for one email service and one payment provider would save buyers the most common next step.
