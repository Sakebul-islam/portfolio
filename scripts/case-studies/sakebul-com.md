## The problem

A portfolio usually ends up as a static page that's out of date a month after launch. I wanted the opposite: a site I could keep current in minutes, that search engines and AI assistants understand, and that shows the kind of full-stack work I want to do next — not just the front end.

So the goal was a portfolio that behaves like a small product: its own CMS, its own content pipeline, and a public site that stays fast while everything behind it is dynamic.

## My role

Everything: product decisions, design, front end, back end, database, deployment and SEO. It runs in production at sakebul.com, deployed from GitHub to Netlify.

## Constraints

- **One person, low cost.** Serverless hosting, a serverless Postgres database and a media CDN — nothing that needs a server I have to babysit.
- **Fast public pages.** A portfolio is judged in seconds, so the public site has to feel instant even though all of its content lives in a database.
- **Safe admin.** The admin panel holds API keys and private messages, so it has to be locked down properly, not just hidden.

## Key decisions

### 1. Next.js 16 with Cache Components instead of a separate CMS

Every public reader (projects, posts, work history) is a cached server function tagged by content type. When I save something in the admin, the server action calls `updateTag()` for that tag, so the change appears right away — without rebuilding the site and without hitting the database on every visit. The result is a static-fast site with CMS-style editing, and no third-party CMS to pay for or integrate.

### 2. Postgres (Neon) + Drizzle ORM

Projects, posts, jobs, testimonials, messages, newsletter subscribers and settings all live in typed Drizzle tables. Schema changes are a TypeScript edit plus `drizzle-kit push`, and the same types flow from the database to the pages. If the database is ever unreachable, the readers fall back to built-in content so the site never goes blank.

### 3. A real admin panel, built for daily use

Behind a login there's a dashboard for posts (Markdown editor with live preview, scheduling and a calendar), projects (featured top 5, grid/list views, one-click show/hide), experience, testimonials, an inbox and leads board, a newsletter, a media library, analytics, backups and settings. Images upload straight from the browser to Cloudinary with signed uploads, so large files never pass through my server.

### 4. Security as a feature, not an afterthought

- The password is stored as a bcrypt hash, and secret settings (API keys) are AES-256-GCM encrypted in the database.
- Sessions are HMAC-signed cookies with a "session epoch": changing the password signs out every other device immediately.
- Logins are rate-limited with database-backed counters shared across serverless instances, and every login attempt goes to an audit log.
- Every admin page and server action checks the session itself instead of trusting the route middleware alone.

### 5. Built to be found — by search engines and by AI

- Structured data (schema.org Person, WebSite, Blog, CollectionPage, BreadcrumbList) on every page.
- `llms.txt` and `llms-full.txt` describe me, my work and every post for AI assistants.
- When content changes, the site announces it immediately through IndexNow (Bing, Yandex and others), Bing's URL Submission API and a Google sitemap resubmit — plus a daily refresh for anything that changed.

### 6. An AI assistant that only knows the truth

The "Ask my AI" chat answers questions about my work using a system prompt built from the same database content that renders the site, plus notes I manage in the admin. Unanswered questions are logged so I can see what visitors actually want to know and add it.

## Results

- One codebase replaces a portfolio, a blog platform, a CMS, a newsletter tool and a contact-form service.
- Content edits go live in seconds, while public pages are served from cache.
- New pages are submitted to search engines automatically the moment they're published.

## What I'd do differently

- **Write tests earlier.** The admin grew quickly; a small suite of end-to-end tests for the main flows (login, save, publish) would have caught regressions sooner than manual checks.
- **Start with a content model on paper.** Some fields (like case studies) were added later; sketching the content model first would have saved a few migrations.
