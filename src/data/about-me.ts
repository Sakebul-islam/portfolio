/**
 * Things about Sakebul the AI should know that aren't on GitHub or elsewhere on the site.
 * Write in plain sentences. Paste from LinkedIn (About, Education, Certifications, Skills),
 * ThemeForest, etc. Only write things that are TRUE — the assistant will repeat them to visitors.
 *
 * Lines starting with "TODO" are ignored until you fill them in.
 */
export const aboutMe = `
Birthday: 5 September 2000 (happy to share it; work out my age from today's date if asked).
Hometown: I'm from Dinajpur Sadar, Dinajpur, Bangladesh — that's my hometown and where I grew up. I currently live in Dhaka for my job.
Role: Full-stack developer (React, Next.js, TypeScript; Node.js, Express, PostgreSQL, Prisma, Stripe).
Work: Mid-level Frontend Developer at Unlocklive IT Limited (Mirpur, Dhaka; on-site, full-time) since April 2024. Work includes client web interfaces and premium website templates sold on ThemeForest (Envato Market).

TODO LinkedIn "About" section — paste it here.
TODO Education — degree, institution, years.
TODO Certifications or courses (e.g. Programming Hero, etc.) — name, issuer, year.
TODO ThemeForest — template names or author page link you're allowed to share.
TODO Languages spoken (e.g. Bangla, English).
TODO Anything else: awards, open-source contributions, hobbies you're happy to share.
`;

/** The filled-in lines only (TODO placeholders removed). */
export function aboutMeFacts() {
  return aboutMe
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("TODO"))
    .join("\n");
}
