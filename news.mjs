// BollywoodEdge Shorts: entertainment news cards.
// Reads public RSS feeds (headline + snippet only), asks Claude Haiku to rewrite each
// item in its own words, and keeps a link to the original article on every card.
// Writes news/data.json, news.html (static, swipe cards) and the homepage news strip.
// No images are copied from publishers. Cards use branded gradients.
//
// Usage: node news.mjs            (normal run, needs ANTHROPIC_API_KEY)
//        node news.mjs --offline  (no network: rebuilds pages from news/data.json)
//        node news.mjs --fixture f.json  (test: use items from a JSON file instead of feeds)

import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ROOT = path.dirname(new URL(import.meta.url).pathname);
const SITE = "https://imraankhan.in";
const DATA_FILE = path.join(ROOT, "news", "data.json");
const MODEL = "claude-haiku-4-5-20251001"; // same cheap model publish.js already uses
const MAX_NEW_PER_RUN = 45;
const MAX_PER_FEED = 3;
const KEEP_ITEMS = 200;
const MAX_AGE_HOURS = 48;

const args = process.argv.slice(2);
const OFFLINE = args.includes("--offline");
const FIXTURE = args.includes("--fixture") ? args[args.indexOf("--fixture") + 1] : null;

// Public RSS feeds. Any feed that fails is skipped and logged; the run carries on.
const FEEDS = [
  // Hollywood
  { name: "Variety", url: "https://variety.com/feed/", hint: "Hollywood" },
  { name: "The Hollywood Reporter", url: "https://www.hollywoodreporter.com/feed/", hint: "Hollywood" },
  { name: "Deadline", url: "https://deadline.com/feed/", hint: "Hollywood" },
  { name: "Collider", url: "https://collider.com/feed/", hint: "Hollywood" },
  { name: "Screen Rant", url: "https://screenrant.com/feed/", hint: "Hollywood" },
  // Bollywood and Indian cinema
  { name: "Bollywood Hungama", url: "https://www.bollywoodhungama.com/rss/news.xml", hint: "Bollywood" },
  { name: "Koimoi", url: "https://www.koimoi.com/feed/", hint: "Bollywood" },
  { name: "Filmfare", url: "https://www.filmfare.com/feed", hint: "Bollywood" },
  { name: "Indian Express", url: "https://indianexpress.com/section/entertainment/feed/", hint: "Bollywood" },
  { name: "Hindustan Times", url: "https://www.hindustantimes.com/feeds/rss/entertainment/rssfeed.xml", hint: "Bollywood" },
  { name: "The Hindu Cinema", url: "https://www.thehindu.com/entertainment/movies/feeder/default.rss", hint: "Regional Cinema" },
  { name: "Cinema Express", url: "https://www.cinemaexpress.com/rss", hint: "Regional Cinema" },
  // Box office (dedicated box-office feeds are blocked or dead; these carry daily collection reports and the rewrite step files them under Box Office)
  { name: "Filmibeat Bollywood", url: "https://www.filmibeat.com/rss/feeds/bollywood-fb.xml", hint: "Box Office" },
  { name: "Filmibeat Telugu", url: "https://www.filmibeat.com/rss/feeds/telugu-fb.xml", hint: "Box Office" },
  { name: "Filmibeat Tamil", url: "https://www.filmibeat.com/rss/feeds/tamil-fb.xml", hint: "Box Office" },
  // Trade and announcements (new films, registrations, casting, upcoming releases)
  { name: "Deadline Film", url: "https://deadline.com/v/film/feed/", hint: "Upcoming" },
  { name: "Variety Film", url: "https://variety.com/v/film/feed/", hint: "Upcoming" },
  // World cinema: Africa and Nollywood, Korea, Japan, China, Middle East
  { name: "BellaNaija Nollywood", url: "https://www.bellanaija.com/nollywood/feed/", hint: "World Cinema" },
  { name: "Bizcommunity Film", url: "https://www.bizcommunity.com/rss/196/482.html", hint: "World Cinema" },
  { name: "SCMP Asian Film", url: "https://www.scmp.com/rss/320716/feed", hint: "World Cinema" },
  { name: "SCMP Japanese Film", url: "https://www.scmp.com/rss/325523/feed", hint: "World Cinema" },
  { name: "Filmibeat Korean", url: "https://www.filmibeat.com/rss/feeds/korean-fb.xml", hint: "World Cinema" },
  { name: "Soompi", url: "https://www.soompi.com/feed", hint: "World Cinema" },
  // Streaming, TV, music
  { name: "IGN Movies & TV", url: "https://feeds.feedburner.com/ign/movies-articles", hint: "Streaming & TV" },
  { name: "Deadline TV", url: "https://deadline.com/v/tv/feed/", hint: "Streaming & TV" },
  { name: "Billboard", url: "https://www.billboard.com/feed/", hint: "Music" },
  { name: "Rolling Stone", url: "https://www.rollingstone.com/feed/", hint: "Music" },
];

const CATEGORIES = ["Box Office", "Upcoming Films", "Bollywood", "Hollywood", "Regional Cinema", "World Cinema", "Streaming & TV", "Music", "Celebrity", "Fashion & Events"];

const CAT_STYLE = {
  "Bollywood": ["#E91E8C", "#6B0050"],
  "Hollywood": ["#2B5CE6", "#0F1B4D"],
  "Regional Cinema": ["#E67E22", "#6A2C00"],
  "Streaming & TV": ["#7B2FF7", "#2A0A5E"],
  "Music": ["#12A37F", "#05342A"],
  "Celebrity": ["#D4308C", "#3D0030"],
  "Box Office": ["#C0392B", "#3B0A05"],
  "Upcoming Films": ["#0E8F9E", "#06323A"],
  "World Cinema": ["#B8860B", "#3A2A00"],
  "Fashion & Events": ["#C2185B", "#3A0020"],
};

// Items we never rewrite: rumours, legal trouble, deaths, crime, personal-life gossip.
const BLOCKED = /\b(arrest(ed)?|jail|bail|lawsuit|sued|sues|court|police|fir\b|accus(ed|es|ation)|allegation|alleged|assault|rape|harass|abuse|molest|suicide|dies|died|dead|death|passes away|passed away|funeral|obituary|divorce|affair|cheat(ed|ing)|breakup|break-up|split|dating|rumou?r|leak(ed)?|nude|sex tape|scandal|overdose|rehab|trolled|slammed|feud)\b/i;

function decode(s) {
  return String(s || "")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&nbsp;/g, " ")
    .replace(/&#8217;|&rsquo;/g, "'").replace(/&#8216;|&lsquo;/g, "'")
    .replace(/&#8220;|&#8221;|&ldquo;|&rdquo;/g, '"').replace(/&#8211;|&ndash;/g, "-").replace(/&#8212;|&mdash;/g, "-")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n));
}
const stripTags = (s) => decode(decode(s).replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const norm = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

function tag(block, name) {
  const m = block.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`, "i"));
  return m ? m[1] : "";
}

export function parseFeed(xml) {
  const items = [];
  const blocks = xml.match(/<item[\s>][\s\S]*?<\/item>|<entry[\s>][\s\S]*?<\/entry>/gi) || [];
  for (const b of blocks) {
    const title = stripTags(tag(b, "title"));
    let link = stripTags(tag(b, "link"));
    if (!link) {
      const m = b.match(/<link[^>]*href=["']([^"']+)["']/i);
      if (m) link = decode(m[1]);
    }
    const date = stripTags(tag(b, "pubDate") || tag(b, "published") || tag(b, "updated") || tag(b, "dc:date"));
    const snippet = stripTags(tag(b, "description") || tag(b, "summary") || tag(b, "content:encoded")).slice(0, 600);
    const t = Date.parse(date);
    if (title && /^https?:\/\//.test(link)) items.push({ title, link, snippet, ts: isNaN(t) ? Date.now() : t });
  }
  return items;
}

async function fetchFeed(feed) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 20000);
  try {
    const res = await fetch(feed.url, {
      signal: ctrl.signal,
      headers: { "User-Agent": "Mozilla/5.0 (compatible; BollywoodEdgeBot/1.0; +https://imraankhan.in)", Accept: "application/rss+xml, application/xml, text/xml, */*" },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const items = parseFeed(await res.text());
    console.log(`feed ok   ${feed.name}: ${items.length} items`);
    return items.map((i) => ({ ...i, source: feed.name, hint: feed.hint }));
  } catch (e) {
    console.log(`feed FAIL ${feed.name}: ${e.message}`);
    return [];
  } finally {
    clearTimeout(timer);
  }
}

function loadData() {
  try { return JSON.parse(fs.readFileSync(DATA_FILE, "utf8")); } catch { return { updated: null, items: [] }; }
}

function idFor(link) {
  let h = 5381;
  for (const c of link) h = ((h << 5) + h + c.charCodeAt(0)) >>> 0;
  return "n" + h.toString(36);
}

async function rewrite(batch) {
  const Anthropic = require("@anthropic-ai/sdk");
  const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  const list = batch.map((b, i) => ({ n: i, source: b.source, hint: b.hint, title: b.title, snippet: b.snippet }));
  const prompt = `You write short entertainment news cards for BollywoodEdge, a film and entertainment site.
For each source item below, write ONE card in your own words.

Rules:
- Use only facts present in the item's title and snippet. Never add facts, quotes, numbers or dates you were not given.
- Do not copy the source's wording. Do not quote it. Rephrase fully.
- "headline": max 85 characters, plain, factual, not clickbait.
- "summary": 30 to 45 words, 2 sentences, neutral tone. If the snippet is thin, write a shorter summary from the title alone. Never pad.
- No opinions, no judgments about any person or company, no speculation.
- "category": exactly one of: ${CATEGORIES.join(", ")}.
- Set "skip": true (and leave headline and summary empty) if the item is about: a death, arrest, lawsuit, crime, abuse or harassment allegation, divorce or relationship gossip, a rumour, a leak, a feud, or anything that could harm a named person's reputation; or if it is not entertainment news (shopping deals, listicles, opinion pieces, quizzes).
- "Box Office": collections, openings, weekend and lifetime totals. Keep the exact figures and currency that appear in the snippet or title, and name the film. If a figure is not in the text you were given, do not mention one.
- "Upcoming Films": new film announcements, title registrations, casting, shoots starting, trailers, release dates, festival selections. Say clearly what is announced and what is not yet confirmed.
- "World Cinema": films and industries outside India and Hollywood (Nollywood and wider African cinema, Korea, Japan, China, the Middle East, Europe, Latin America).
- Prefer box office, upcoming films, releases, casting, trailers, release dates, OTT and streaming arrivals, box office, music releases, awards, festivals, and production news.

Return ONLY a JSON array, no markdown, one object per item: {"n": <number>, "skip": <bool>, "headline": "...", "summary": "...", "category": "..."}

Items:
${JSON.stringify(list)}`;
  const res = await client.messages.create({ model: MODEL, max_tokens: 8000, messages: [{ role: "user", content: prompt }] });
  const text = res.content.map((c) => c.text || "").join("");
  const m = text.match(/\[[\s\S]*\]/);
  if (!m) throw new Error("No JSON array in model reply");
  return JSON.parse(m[0]);
}

function timeAgo(ts, now = Date.now()) {
  const h = Math.max(0, Math.round((now - ts) / 3600000));
  if (h < 1) return "Just now";
  if (h < 24) return `${h}h ago`;
  return `${Math.round(h / 24)}d ago`;
}

const FONTS = `<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link href="https://fonts.googleapis.com/css2?family=Playfair+Display:ital,wght@0,700;1,400&family=DM+Sans:wght@400;500;600;700&display=swap" rel="stylesheet">`;

// Weekly box office scoreboard. Filled once a week into news/boxoffice.json; hidden after 8 days.
function scoreboard(now = Date.now()) {
  let d;
  try { d = JSON.parse(fs.readFileSync(path.join(ROOT, "news", "boxoffice.json"), "utf8")); } catch { return ""; }
  const age = now - Date.parse(d.updated);
  if (!d.films?.length || !(age < 8 * 86400000)) return "";
  const [a, b] = CAT_STYLE["Box Office"];
  const rows = d.films.slice(0, 5).map((f) => `      <li style="margin-bottom:14px"><strong>${esc(f.title)}</strong><br>${esc(f.collected)}<br><span style="opacity:.85;font-size:14px">${esc(f.status)} &middot; <a href="${esc(f.link)}" target="_blank" rel="nofollow noopener noreferrer" style="color:#fff">${esc(f.source)}</a></span></li>`).join("\n");
  return `<article class="card" id="scoreboard" data-cat="Box Office" style="--a:${a};--b:${b}">
  <div class="card-inner">
    <div class="meta"><span class="chip">Box Office</span><span>Weekly scoreboard</span></div>
    <h2>${esc(d.heading)}</h2>
    <ol style="padding-left:20px;line-height:1.5">
${rows}
    </ol>
    <div class="src">Figures are trade estimates reported by the sources named and may be revised.</div>
  </div>
</article>`;
}

function buildPage(items, updated) {
  const board = scoreboard();
  const used = [...new Set([...(board ? ["Box Office"] : []), ...items.map((i) => i.category)])].filter((c) => CATEGORIES.includes(c));
  const cats = CATEGORIES.filter((c) => used.includes(c));
  const now = Date.now();
  const cards = items.map((it) => {
    const [a, b] = CAT_STYLE[it.category] || CAT_STYLE["Celebrity"];
    return `<article class="card" id="${it.id}" data-cat="${esc(it.category)}" style="--a:${a};--b:${b}">
  <div class="card-inner">
    <div class="meta"><span class="chip">${esc(it.category)}</span><span class="ago" data-ts="${it.ts}">${timeAgo(it.ts, now)}</span></div>
    <h2>${esc(it.headline)}</h2>
    <p>${esc(it.summary)}</p>
    <div class="actions">
      <a class="orig" href="${esc(it.link)}" target="_blank" rel="nofollow noopener noreferrer">Read the original at ${esc(it.source)} &rarr;</a>
      <button class="share" type="button" data-id="${it.id}" data-title="${esc(it.headline)}">Share this story</button>
    </div>
    <div class="src">Summary by BollywoodEdge. Source: ${esc(it.source)}</div>
  </div>
</article>`;
  }).join("\n");

  const ld = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    itemListElement: items.slice(0, 20).map((it, i) => ({ "@type": "ListItem", position: i + 1, url: `${SITE}/news.html#${it.id}`, name: it.headline })),
  };

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<link rel="manifest" href="/manifest.webmanifest"><link rel="apple-touch-icon" href="/apple-touch-icon.png"><meta name="theme-color" content="#111111"><meta name="mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-title" content="BollywoodEdge">
<title>Entertainment News in Shorts – Bollywood, Hollywood, OTT & Music | BollywoodEdge</title>
<meta name="description" content="Swipe through today's entertainment news in short cards: Bollywood, Hollywood, OTT releases, music and box office. Each card links to the original story.">
<link rel="canonical" href="${SITE}/news.html">
<meta property="og:title" content="Entertainment News in Shorts | BollywoodEdge">
<meta property="og:description" content="Bollywood, Hollywood, OTT, music and box office news as quick swipe cards.">
<meta property="og:type" content="website">
<meta property="og:url" content="${SITE}/news.html">
${FONTS}
<script type="application/ld+json">${JSON.stringify(ld)}</script>
<style>
*{margin:0;padding:0;box-sizing:border-box}
:root{--pink:#E91E8C;--dark:#1A0010;--text:#2D0020;--muted:#8B4570;--h:64px}
html{scroll-behavior:smooth}
body{font-family:'DM Sans',sans-serif;background:#FFF5FA;color:var(--text)}
header{background:#FAF8F5;border-bottom:1px solid #E7E2DA;position:sticky;top:0;z-index:100}
.menu{position:relative}.menu summary{list-style:none;cursor:pointer;background:var(--pink);color:#fff;font-size:13px;font-weight:600;padding:8px 18px;border-radius:24px}.menu summary::-webkit-details-marker{display:none}.menu nav{position:absolute;right:0;top:44px;background:#fff;border:1px solid #E7E2DA;border-radius:12px;min-width:170px;padding:8px 0;box-shadow:0 12px 32px rgba(0,0,0,.08);z-index:200}.menu nav a{display:block;padding:10px 20px;color:#111;text-decoration:none;font-size:14px;font-weight:500}.menu nav a:hover{background:#F3EFE8}

.header-inner{max-width:1200px;margin:0 auto;padding:0 16px;display:flex;align-items:center;justify-content:space-between;height:var(--h)}
.logo{font-family:'Playfair Display',serif;font-size:26px;font-weight:700;color:#111;text-decoration:none;letter-spacing:-.5px}
.logo span{color:#111;font-style:italic}
.header-nav{display:flex;gap:16px;align-items:center}
.header-nav a{color:var(--muted);font-size:13px;font-weight:600;text-decoration:none}
.header-nav a.on{color:var(--pink)}
.tabs{background:#fff;border-bottom:1px solid #F0D0E8;padding:10px 16px;overflow-x:auto;position:sticky;top:var(--h);z-index:90;-webkit-overflow-scrolling:touch}
.tabs-inner{display:flex;gap:8px;max-width:1200px;margin:0 auto;min-width:max-content}
.tab{padding:7px 14px;border-radius:24px;border:1.5px solid var(--pink);background:#fff;color:var(--pink);font:600 13px 'DM Sans',sans-serif;cursor:pointer;white-space:nowrap}
.tab.on{background:var(--pink);color:#fff}
.intro{max-width:1200px;margin:0 auto;padding:20px 16px 4px}
.intro h1{font-family:'Playfair Display',serif;font-size:28px;color:var(--dark)}
.intro p{font-size:14px;color:var(--muted);margin-top:4px}
.feed{max-width:1200px;margin:0 auto;padding:16px;display:grid;grid-template-columns:repeat(auto-fill,minmax(320px,1fr));gap:18px}
.card{border-radius:20px;overflow:hidden;color:#fff;background:linear-gradient(150deg,var(--a),var(--b));display:flex}
.card.hide{display:none}
.card-inner{padding:26px 22px;display:flex;flex-direction:column;gap:14px;width:100%}
.meta{display:flex;justify-content:space-between;align-items:center;font-size:12px}
.chip{background:rgba(255,255,255,.18);padding:4px 12px;border-radius:14px;font-weight:700;letter-spacing:.4px;text-transform:uppercase;font-size:11px}
.ago{opacity:.8}
.card h2{font-family:'Playfair Display',serif;font-size:24px;line-height:1.25}
.card p{font-size:16px;line-height:1.55;opacity:.95}
.actions{display:flex;flex-direction:column;gap:22px;margin-top:auto}
.orig{display:block;color:#fff;font-weight:700;font-size:16px;text-decoration:underline;text-underline-offset:4px;padding:14px 0;min-height:48px}
.share{border:0;background:#fff;color:var(--pink);font:700 15px 'DM Sans',sans-serif;padding:13px;border-radius:30px;cursor:pointer;width:100%}
.src{font-size:11px;opacity:.7}
.foot{max-width:1200px;margin:0 auto;padding:10px 16px 40px;font-size:12px;color:var(--muted)}
.foot a{color:var(--pink)}
.empty{padding:60px 16px;text-align:center;color:var(--muted)}
@media(max-width:700px){
  html{scroll-snap-type:y mandatory}
  .intro,.foot{display:none}
  .feed{display:block;padding:0}
  .card{border-radius:0;min-height:calc(100dvh - var(--h) - 80px);scroll-snap-align:start;scroll-margin-top:calc(var(--h) + 80px);opacity:0;transform:translateY(40px);transition:opacity .45s ease,transform .45s ease}
  .card.in{opacity:1;transform:none}
  .card-inner{padding:30px 22px 34px;justify-content:center}
  .card h2{font-size:28px}
  .card p{font-size:18px}
}
</style>
</head>
<body>
<header><div class="header-inner">
  <a href="/" class="logo">Bollywood<span>Edge</span></a>
  <details class="menu"><summary>Menu</summary><nav><a href="/">Home</a><a href="/articles.html">Style Guides</a><a href="/news.html">News</a><a href="/#be-newsletter">Newsletter</a><a href="/#fashion">Shop</a></nav></details>
</div></header>
<div class="tabs"><div class="tabs-inner">
  <button class="tab on" data-cat="all">All</button>
${cats.map((c) => `  <button class="tab" data-cat="${esc(c)}">${esc(c)}</button>`).join("\n")}
</div></div>
<div class="intro"><h1>Entertainment in Shorts</h1><p>Bollywood, Hollywood, OTT, music and box office. Updated ${esc(new Date(updated).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }))} IST.</p></div>
<main class="feed" id="feed">
${board}
${cards || '<div class="empty">New stories are on the way. Check back soon.</div>'}
</main>
<div class="foot">Summaries are written by BollywoodEdge from publicly available headlines. All credit to the original publishers; every card links to the full story. <a href="/privacy.html">Privacy</a></div>
<script>
(function(){
  var cards=[].slice.call(document.querySelectorAll('.card'));
  if('IntersectionObserver' in window){
    var io=new IntersectionObserver(function(es){es.forEach(function(e){if(e.isIntersecting)e.target.classList.add('in')})},{threshold:.25});
    cards.forEach(function(c){io.observe(c)});
  }else{cards.forEach(function(c){c.classList.add('in')})}
  [].forEach.call(document.querySelectorAll('.tab'),function(t){
    t.addEventListener('click',function(){
      [].forEach.call(document.querySelectorAll('.tab'),function(x){x.classList.remove('on')});
      t.classList.add('on');
      var cat=t.getAttribute('data-cat');
      cards.forEach(function(c){c.classList.toggle('hide',cat!=='all'&&c.getAttribute('data-cat')!==cat)});
      window.scrollTo(0,0);
    });
  });
  [].forEach.call(document.querySelectorAll('.ago'),function(el){
    var h=Math.max(0,Math.round((Date.now()-Number(el.getAttribute('data-ts')))/3600000));
    el.textContent=h<1?'Just now':h<24?h+'h ago':Math.round(h/24)+'d ago';
  });
  [].forEach.call(document.querySelectorAll('.share'),function(b){
    b.addEventListener('click',function(){
      var url=location.origin+'/news.html#'+b.getAttribute('data-id');
      var title=b.getAttribute('data-title');
      if(navigator.share){navigator.share({title:title,text:title,url:url}).catch(function(){})}
      else if(navigator.clipboard){navigator.clipboard.writeText(url);b.textContent='Link copied';setTimeout(function(){b.textContent='Share this story'},1800)}
      else{prompt('Copy this link',url)}
    });
  });
})();
</script>
<footer style="background:#111;color:#bbb;text-align:center;padding:32px 16px;font-size:13px;line-height:1.8;scroll-snap-align:end"><p style="font-family:'Playfair Display',serif;font-size:18px;color:#fff;margin-bottom:6px">BollywoodEdge</p><p><a href="/" style="color:#ddd">Home</a> &middot; <a href="/articles.html" style="color:#ddd">Style Guides</a> &middot; <a href="/privacy.html" style="color:#ddd">Privacy</a></p></footer>
<script src="/newsletter.js" defer></script>
<script src="/totop.js" defer></script>
</body>
</html>
`;
}

function updateHomepageStrip(items) {
  const file = path.join(ROOT, "index.html");
  let html = fs.readFileSync(file, "utf8");
  const top = items.slice(0, 6);
  const strip = `<!--NEWS_START-->
<section id="news" style="max-width:1200px;margin:0 auto;padding:32px 16px 0">
  <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:14px;padding-bottom:12px;border-bottom:2px solid #FFF0F7">
    <h2 style="font-family:'Playfair Display',serif;font-size:24px;color:#1A0010">Entertainment in Shorts</h2>
    <a href="/news.html" style="color:#E91E8C;font-size:14px;font-weight:700;text-decoration:none;border:1.5px solid #E91E8C;padding:6px 16px;border-radius:20px">Swipe all &rarr;</a>
  </div>
  <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:12px">
${top.map((it) => `    <a href="/news.html#${it.id}" style="display:block;background:#fff;border:1px solid #F0D0E8;border-radius:14px;padding:14px 16px;text-decoration:none;color:#2D0020"><span style="font-size:11px;font-weight:700;color:#E91E8C;text-transform:uppercase;letter-spacing:.4px">${esc(it.category)}</span><div style="font-weight:600;margin-top:6px;line-height:1.35">${esc(it.headline)}</div></a>`).join("\n")}
  </div>
</section>
<!--NEWS_END-->`;
  if (html.includes("<!--NEWS_START-->")) {
    html = html.replace(/<!--NEWS_START-->[\s\S]*?<!--NEWS_END-->/, strip);
  } else {
    html = html.replace('<div class="disclosure">', strip + '\n\n<div class="disclosure">');
  }
  fs.writeFileSync(file, html);
}

async function main() {
  const data = loadData();
  let items = data.items || [];

  if (!OFFLINE) {
    let fresh;
    if (FIXTURE) {
      fresh = JSON.parse(fs.readFileSync(FIXTURE, "utf8"));
    } else {
      const results = await Promise.all(FEEDS.map(fetchFeed));
      fresh = results.flat();
    }
    const seenLinks = new Set(items.map((i) => i.link));
    const seenTitles = new Set(items.map((i) => norm(i.srcTitle || i.headline)));
    const cutoff = Date.now() - MAX_AGE_HOURS * 3600000;
    const perFeed = {};
    const candidates = [];
    fresh.sort((a, b) => b.ts - a.ts);
    for (const f of fresh) {
      if (f.ts < cutoff) continue;
      if (seenLinks.has(f.link) || seenTitles.has(norm(f.title))) continue;
      if (BLOCKED.test(f.title)) continue;
      perFeed[f.source] = (perFeed[f.source] || 0) + 1;
      if (perFeed[f.source] > MAX_PER_FEED) continue;
      seenLinks.add(f.link); seenTitles.add(norm(f.title));
      candidates.push(f);
      if (candidates.length >= MAX_NEW_PER_RUN) break;
    }
    console.log(`candidates after filters: ${candidates.length}`);

    if (candidates.length) {
      let out = [];
      try { out = await rewrite(candidates); } catch (e) { console.log("rewrite FAIL: " + e.message); }
      const added = [];
      for (const o of out) {
        const c = candidates[o.n];
        if (!c || o.skip || !o.headline || !o.summary) continue;
        if (BLOCKED.test(o.headline) || BLOCKED.test(o.summary)) continue;
        const category = CATEGORIES.includes(o.category) ? o.category : (CATEGORIES.includes(c.hint) ? c.hint : c.hint === "Upcoming" ? "Upcoming Films" : "Celebrity");
        added.push({ id: idFor(c.link), headline: o.headline.trim(), summary: o.summary.trim(), category, source: c.source, link: c.link, srcTitle: c.title, ts: c.ts });
      }
      console.log(`cards added: ${added.length}`);
      items = [...added, ...items];
    }
    items.sort((a, b) => b.ts - a.ts);
    items = items.slice(0, KEEP_ITEMS);
    data.updated = new Date().toISOString();
  }

  fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
  fs.writeFileSync(DATA_FILE, JSON.stringify({ updated: data.updated || new Date().toISOString(), items }, null, 1));
  fs.writeFileSync(path.join(ROOT, "news.html"), buildPage(items, data.updated || new Date().toISOString()));
  if (items.length) updateHomepageStrip(items);
  console.log(`news.html built with ${items.length} cards`);

  if (process.env.GITHUB_ACTIONS && !OFFLINE && !FIXTURE) {
    execSync(`git config user.email "filmtabela@gmail.com"`, { stdio: "inherit" });
    execSync(`git config user.name "BollywoodEdge Bot"`, { stdio: "inherit" });
    execSync(`git add news news.html index.html`, { stdio: "inherit" });
    try { execSync(`git diff --cached --quiet`); console.log("nothing to commit"); return; } catch {}
    execSync(`git commit -m "Auto-update: entertainment Shorts"`, { stdio: "inherit" });
    execSync(`git pull --rebase origin main`, { stdio: "inherit" });
    execSync(`git push origin main`, { stdio: "inherit" });
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) {
  main().catch((e) => { console.error(e); process.exit(1); });
}
