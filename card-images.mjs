// Zero Claude tokens. Fetches one free Pexels photo per homepage product card and
// caches the result in card-images.json (existing entries are never re-fetched).
// Photos are category illustrations, not the exact product; cards say "Shop <category>".
import fs from "fs";
const KEY = process.env.PEXELS_API_KEY;
if (!KEY) { console.log("PEXELS_API_KEY not set - nothing to do"); process.exit(0); }
const CARDS = [
 ["Bollywood-Inspired Anarkali Suit","Shop Anarkali Suits","indian woman anarkali suit"],
 ["Printed Kurta Set","Shop Kurta Sets","indian woman kurta"],
 ["Designer Saree Collection","Shop Sarees","woman saree india"],
 ["Co-ord Set for Women","Shop Co-ord Sets","woman co-ord set fashion"],
 ["Long-Wear Liquid Lipstick Set","Shop Lipsticks","red lipstick makeup"],
 ["Smoky Eye Palette","Shop Eyeshadow Palettes","eyeshadow palette makeup"],
 ["Highlighter & Blush Duo","Shop Blush & Highlighter","blush highlighter makeup"],
 ["Kajal & Eyeliner Combo","Shop Kajal & Eyeliner","eyeliner kajal eyes"],
 ["Statement Oxidised Jewellery Set","Shop Oxidised Jewellery","oxidised silver jewellery india"],
 ["Embroidered Potli Bag","Shop Potli Bags","potli bag embroidered"],
 ["Oversized Cat-Eye Sunglasses","Shop Sunglasses","woman sunglasses fashion"],
 ["Kundan Earrings Set","Shop Kundan Earrings","kundan earrings jewellery"],
 ["Vitamin C Brightening Serum","Shop Face Serums","face serum dropper skincare"],
 ["SPF 50 Tinted Sunscreen","Shop Sunscreens","sunscreen bottle skincare"],
 ["Hyaluronic Acid Moisturiser","Shop Moisturisers","moisturizer cream jar"],
 ["Night Repair Cream","Shop Night Creams","night cream skincare"],
 ["Floral Oriental Eau de Parfum","Shop Women's Perfume","perfume bottle women"],
 ["Oud & Woody Cologne","Shop Men's Cologne","men cologne bottle"],
 ["Perfume Gift Set for Her","Shop Perfume Gift Sets","perfume gift set"],
 ["Body Mist Combo","Shop Body Mists","body mist bottles"],
 ["Banarasi Silk Lehenga","Shop Lehengas","indian lehenga bride"],
 ["Embroidered Salwar Kameez","Shop Salwar Suits","salwar kameez woman"],
 ["Sharara Set for Women","Shop Sharara Sets","sharara indian outfit"],
 ["Chanderi Kurta Set","Shop Chanderi Kurtas","woman kurta ethnic wear"],
 ["High-Waist Yoga Leggings","Shop Yoga Leggings","yoga leggings woman"],
 ["Premium Yoga Mat","Shop Yoga Mats","yoga mat"],
 ["Whey Protein Powder","Shop Protein Powder","protein powder shake"],
 ["Resistance Band Set","Shop Resistance Bands","resistance bands workout"],
 ["Luxury Beauty Gift Hamper","Shop Beauty Gift Hampers","beauty gift hamper"],
 ["Bollywood-Style Jewellery Gift Box","Shop Jewellery Gifts","jewellery gift box"],
 ["Scented Candle Gift Set","Shop Scented Candles","scented candles gift"],
 ["Personalised Jewellery Box","Shop Jewellery Boxes","jewelry box"],
];
const file = "card-images.json";
let data = {}; try { data = JSON.parse(fs.readFileSync(file, "utf8")); } catch {}
const used = new Set(Object.values(data).map(d => d.id));
for (const [title, label, q] of CARDS) {
  if (data[title]) continue;
  try {
    const r = await fetch(`https://api.pexels.com/v1/search?query=${encodeURIComponent(q)}&per_page=8&orientation=landscape`, { headers: { Authorization: KEY } });
    if (!r.ok) { console.log("Pexels", r.status, "for", q); continue; }
    const j = await r.json();
    const p = (j.photos || []).find(x => !used.has(x.id));
    if (!p) { console.log("no photo for", q); continue; }
    used.add(p.id);
    data[title] = { label, id: p.id, src: p.src.medium, photographer: p.photographer, page: p.url };
    console.log("ok", label, "-", p.photographer);
  } catch (e) { console.log("fail", q, e.message); }
}
fs.writeFileSync(file, JSON.stringify(data, null, 1));
console.log("cards with photos:", Object.keys(data).length, "/", CARDS.length);
