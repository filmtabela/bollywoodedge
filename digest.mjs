// BollywoodEdge weekly digest. Zero AI tokens: reuses the card summaries news.mjs already wrote
// and the newest style guides listed on articles.html. Sends through Buttondown's API.
// Email links point to bollywoodedge pages and original publishers only. No affiliate links
// are placed in the email (Amazon Associates rules); the site carries those.
//
// Usage: node digest.mjs --dry     (print the email, send nothing)
//        BUTTONDOWN_API_KEY=... DIGEST_STATUS=draft node digest.mjs   (save as draft in Buttondown)
//        BUTTONDOWN_API_KEY=... node digest.mjs                       (send now)
import fs from "node:fs";
import path from "node:path";

const ROOT = path.dirname(new URL(import.meta.url).pathname);
const SITE = "https://imraankhan.in";
const DRY = process.argv.includes("--dry");
const KEY = process.env.BUTTONDOWN_API_KEY;
const STATUS = process.env.DIGEST_STATUS === "draft" ? "draft" : "about_to_send";
const DAYS = 7;
const PER_CATEGORY = 3;
const ORDER = ["Bollywood", "Hollywood", "Box Office", "Upcoming Films", "Regional Cinema", "World Cinema", "Celebrity", "OTT"];

const data = JSON.parse(fs.readFileSync(path.join(ROOT, "news", "data.json"), "utf8"));
const cutoff = Date.now() - DAYS * 86400000;
const items = (data.items || []).filter((i) => i.ts >= cutoff);

const byCat = {};
for (const it of items) (byCat[it.category] = byCat[it.category] || []).push(it);
const cats = [...ORDER.filter((c) => byCat[c]), ...Object.keys(byCat).filter((c) => !ORDER.includes(c))];

// Newest three style guides from articles.html (listed newest first)
const html = fs.readFileSync(path.join(ROOT, "articles.html"), "utf8");
const guides = [];
const re = /<h3><a href="(\/articles\/[^"]+\.html)">([^<]+)<\/a><\/h3>/g;
let m;
while ((m = re.exec(html)) && guides.length < 3) guides.push({ url: SITE + m[1], title: m[2].replace(/&amp;/g, "&").trim() });

if (items.length < 5) {
  console.log(`Only ${items.length} stories in the last ${DAYS} days; not sending.`);
  process.exit(0);
}

let body = `Your week in entertainment, in short.\n\n`;
for (const c of cats) {
  body += `## ${c}\n\n`;
  for (const it of byCat[c].slice(0, PER_CATEGORY)) {
    body += `**${it.headline}**  \n${it.summary}  \n[Read at ${it.source}](${it.link})\n\n`;
  }
}
body += `## More on BollywoodEdge\n\n[Swipe all the latest entertainment news](${SITE}/news.html)\n\n`;
if (guides.length) {
  body += `## New style guides\n\n` + guides.map((g) => `- [${g.title}](${g.url})`).join("\n") + `\n\n`;
}
body += `You are getting this because you subscribed at imraankhan.in. Summaries are written by BollywoodEdge; every story links to its original source.\n`;

const d = new Date();
const subject = `The BollywoodEdge Weekly: ${d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" })}`;

if (DRY || !KEY) {
  console.log(`SUBJECT: ${subject}\nSTATUS: ${STATUS}\n\n${body}`);
  if (!DRY) console.log("BUTTONDOWN_API_KEY not set: nothing sent.");
  process.exit(0);
}

const res = await fetch("https://api.buttondown.com/v1/emails", {
  method: "POST",
  headers: { Authorization: `Token ${KEY}`, "Content-Type": "application/json", "X-Buttondown-Live-Dangerously": "true" },
  body: JSON.stringify({ subject, body, status: STATUS }),
});
const text = await res.text();
console.log(res.status, text.slice(0, 300));
if (!res.ok) process.exit(1);
