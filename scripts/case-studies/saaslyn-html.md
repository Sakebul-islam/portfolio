## The problem

SaaS and AI start-ups need a marketing site that explains a product clearly: features, pricing, trust and a sign-up path. They also want it to feel modern — the bar for "looks like a real tech company" is high.

SaasLyn is an HTML template for SaaS, AI and tech start-ups, built so a team can launch without a framework or a build step.

## My role

Front-end development: layouts, components, the GSAP animation layer, responsive behaviour and documentation. SaasLyn later got Next.js and WordPress editions too.

## Constraints

- **No build tools required.** Buyers should be able to open the files and edit them.
- **Different SaaS stories.** A CRM, a finance product and an AI chatbot need different home pages.
- **Rich motion without a framework.**

## Key decisions

### 1. Several product-focused home pages

It launched with CRM, finance and AI chatbot home pages, and the demo has since grown to more than a dozen home layouts plus the inner pages a SaaS site needs: about, features, services, team, pricing, FAQ, blog (grid, sidebar, details), sign in, sign up, contact and 404.

### 2. GSAP's full toolkit, in plain HTML

The demo loads GSAP with ScrollTrigger, ScrollSmoother, SplitText and MotionPath. That gives smooth scrolling, scroll-driven reveals and animated text — motion usually found in React sites — in a template that still works as plain HTML.

### 3. Familiar, dependable building blocks

Bootstrap for layout, Swiper for sliders, Chart.js for product charts, Magnific Popup for video and image lightboxes, and a single `main.js` that wires them together. Buyers who know jQuery-era front ends can follow every piece.

## Results

- My best-selling HTML template: 52 sales on ThemeForest (November 2026).
- One design that became a product family: HTML, Next.js and WordPress.

## What I'd do differently

- **Load animation plugins per page.** Every page loads the full GSAP set; loading only what each page uses would cut weight.
- **Ship a small build setup** (for example Vite) as an option, for buyers who want partials and minified assets.
