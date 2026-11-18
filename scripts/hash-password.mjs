#!/usr/bin/env node
/**
 * Creates an ADMIN_PASSWORD_HASH so your real password never has to sit in .env files.
 *   npm run admin:hash            (prompts, input hidden)
 * Paste the printed line into .env.local (and your host's env vars), then remove ADMIN_PASSWORD.
 */
import { randomBytes, scryptSync } from "node:crypto";
import { createInterface } from "node:readline";

function ask(question) {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl._writeToOutput = (s) => {
      if (s.includes(question)) rl.output.write(s);
      else rl.output.write("*");
    };
    rl.question(question, (answer) => {
      rl.close();
      process.stdout.write("\n");
      resolve(answer);
    });
  });
}

const pw = await ask("New admin password: ");
if (pw.length < 12) {
  console.error("✗ Use at least 12 characters.");
  process.exit(1);
}
const again = await ask("Repeat password: ");
if (pw !== again) {
  console.error("✗ Passwords don't match.");
  process.exit(1);
}
const salt = randomBytes(16);
const key = scryptSync(pw, salt, 64, { N: 16384, r: 8, p: 1 });
const hash = `scrypt$${salt.toString("base64url")}$${key.toString("base64url")}`;
// "$" must be escaped in .env files, or Next.js treats it as a variable reference.
console.log(`\nAdd this line to .env.local:\n\nADMIN_PASSWORD_HASH=${hash.replace(/\$/g, "\\$")}\n`);
console.log("On Vercel/Netlify, paste the value WITHOUT the backslashes.\n");
