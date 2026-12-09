<div align="center">

# sakebul.com

The portfolio of **Sakebul Islam**, a full-stack developer in Dhaka, built like a product rather than a static page.

[**Live site**](https://sakebul.com) · [Case study](https://sakebul.com/work/sakebul-com) · [GitHub profile](https://github.com/Sakebul-islam)

![sakebul.com home page](https://raw.githubusercontent.com/Sakebul-islam/Sakebul-islam/main/images/p-sakebul-com.jpg)

</div>

## What it is

A Next.js 16 site with its own admin panel, so every project, post and page can be edited without a redeploy. A built-in AI assistant answers visitors' questions from the site's real content.

## Features

**Public site**
- Home, about, work case studies, services, experience, blog and contact pages
- "Ask my AI" assistant (Gemini) that answers from a knowledge file built from the site content
- Contact form and newsletter sign-up with email delivery
- SEO built in: generated Open Graph images, sitemap, robots, `llms.txt` and IndexNow submission

**Admin panel**
- CMS for projects, posts, testimonials and settings, with instant cache revalidation
- Media library on Cloudinary
- Inbox, leads and newsletter management
- Analytics and SEO tools
- Scheduled auto-blog (Netlify scheduled function) with optional LinkedIn sharing
- Passkey (WebAuthn) sign-in, encrypted settings and database backups

## Tech stack

| Area | Tools |
| --- | --- |
| Framework | Next.js 16 (App Router), React 19, TypeScript |
| Styling | Tailwind CSS 4, Base UI, Motion, Lenis |
| Data | PostgreSQL on Neon, Drizzle ORM |
| AI | Google Gemini (`@google/genai`) |
| Media and email | Cloudinary, Nodemailer |
| Auth | Passkeys with SimpleWebAuthn, bcrypt |
| Hosting | Netlify (site and scheduled functions) |

## Run it locally

```bash
git clone https://github.com/Sakebul-islam/portfolio.git
cd portfolio
npm install
cp .env.example .env.local   # fill in your own values
npm run db:push              # create the tables
npm run db:seed              # optional sample content
npm run dev
```

Open http://localhost:3000.

### Environment variables

Every variable is listed in [`.env.example`](.env.example): the database URL, admin credentials, a settings encryption key, a Gemini API key, Gmail SMTP credentials and Cloudinary keys. Never commit real values.

### Scripts

| Script | What it does |
| --- | --- |
| `npm run dev` | Start the dev server |
| `npm run build` | Production build |
| `npm run knowledge` | Rebuild the AI assistant's knowledge file |
| `npm run db:push` | Push the Drizzle schema to the database |
| `npm run db:seed` | Seed sample content |
| `npm run db:studio` | Open Drizzle Studio |

## Contact

[sakebul.com](https://sakebul.com) · [LinkedIn](https://www.linkedin.com/in/sakebul-islam/) · sakebul@sakebul.com
