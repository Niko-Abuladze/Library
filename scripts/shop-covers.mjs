// Finds real edition covers in Georgian shops for books added with the site's form.
// Runs on GitHub (see .github/workflows/shop-covers.yml): reads the public cloud copy,
// takes books marked edWait that have no pick yet, searches the shops, and writes the
// options to found-covers.json on the covers-data branch. The site reads that file and
// shows the options on the book card, where Niko picks one or keeps our cover.
// Usage: node scripts/shop-covers.mjs <found-covers.json>       (normal run)
//        node scripts/shop-covers.mjs --test "<title>" "<author>" (prints, writes nothing)
import fs from "node:fs";

const UA = "Mozilla/5.0 (compatible; NikoLibraryCovers/1.0; +https://niko-abuladze.github.io/Library/)";
const FIRESTORE = "https://firestore.googleapis.com/v1/projects/library-120306/databases/(default)/documents/library/main";
const MAX_BOOKS = 10, MAX_OPTIONS = 5;

const sleep = ms => new Promise(r => setTimeout(r, ms));
async function get(url){
  try {
    const r = await fetch(url, { headers: { "user-agent": UA, "accept-language": "ka,en;q=0.8" }, signal: AbortSignal.timeout(25000) });
    if (!r.ok) return null;
    return await r.text();
  } catch { return null; } finally { await sleep(800); }
}
const decode = s => String(s || "").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/\s+/g, " ").trim();
export const norm = x => String(x || "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
const titleOk = (a, b) => { const x = norm(a), y = norm(b); return !!x && !!y && (x === y || x.startsWith(y) || y.startsWith(x)); };
// author match: any word of 4+ letters in common (surnames), ignoring initials
const words = s => String(s || "").toLowerCase().split(/[^\p{L}]+/u).filter(w => w.length >= 4);
const authorOk = (a, b) => { const A = words(a), B = new Set(words(b)); return A.some(w => B.has(w)); };
const meta = (html, p) => decode((html.match(new RegExp(`property="${p}"[^>]*content="([^"]*)"`)) || html.match(new RegExp(`content="([^"]*)"[^>]*property="${p}"`)) || [])[1]);

/* ---------- Biblusi ---------- */
export function biblusiCards(html){
  const out = [], re = /<a href="\/products\/(\d+)"[^>]*>\s*<div lazy-background="([^"]+)"[\s\S]*?<acronym title="([^"]*)"/g;
  let m; while ((m = re.exec(html))) out.push({ id: m[1], cover: m[2], title: decode(m[3]) });
  return out;
}
export function biblusiProduct(html){
  const t = html.replace(/ data-v-[0-9a-f]+/g, "");
  const field = label => decode((t.match(new RegExp(`<span class="ques"\\s*>${label}</span>\\s*<span[^>]*>([^<]*)</span>`)) || [])[1]);
  return {
    title: meta(t, "og:title"), cover: meta(t, "og:image"),
    author: decode((t.match(/class="author-name[^"]*"\s*>([^<]+)</) || [])[1]),
    isbn: field("ISBN").replace(/[^0-9X]/gi, ""), publisher: field("გამომცემლობა"), year: field("გამოცემის წელი"),
    translator: field("მთარგმნელი"), pages: field("გვერდების რაოდენობა"), binding: field("ყდა")
  };
}
async function biblusi(b){
  const html = await get(`https://biblusi.ge/search-result?q=${encodeURIComponent(b.title)}&page=1`);
  if (!html) return { ok: false, options: [] };
  const cards = biblusiCards(html).filter(c => titleOk(c.title, b.title)).slice(0, 8);
  const options = [];
  for (const c of cards){
    const p = await get(`https://biblusi.ge/products/${c.id}`); if (!p) continue;
    const d = biblusiProduct(p);
    options.push({ publisher: d.publisher, year: d.year, translator: d.translator, isbn: d.isbn, pages: d.pages, binding: d.binding,
      cover: d.cover || c.cover, url: `https://biblusi.ge/products/${c.id}`, _author: d.author, _title: d.title || c.title });
  }
  return { ok: true, options };
}

/* ---------- Palitra L (publisher's own shop) ---------- */
export function palitraLinks(html){
  const out = [], seen = new Set(), re = /href="(?:https:\/\/palitral\.ge)?(\/product\/(\d+)\/[^"#?]*)"/g;
  let m; while ((m = re.exec(html))) if (!seen.has(m[2])){ seen.add(m[2]); out.push("https://palitral.ge" + m[1]); }
  return out;
}
async function palitra(b){
  const html = await get(`https://palitral.ge/search-result?searchQuery=${encodeURIComponent(b.title)}`);
  if (!html) return { ok: false, options: [] };
  const options = [];
  for (const url of palitraLinks(html).slice(0, 10)){
    const p = await get(url); if (!p) continue;
    const title = meta(p, "og:title").replace(/\s*[|–-]\s*პალიტრა.*$/i, "");
    if (!titleOk(title, b.title)) continue;
    const isbn = ((p.match(/97[89][0-9-]{10,14}/) || [""])[0]).replace(/-/g, "").slice(0, 13);
    options.push({ publisher: "პალიტრა L", isbn, cover: meta(p, "og:image"), url, _title: title, _author: "" });
    if (options.length >= 4) break;
  }
  return { ok: true, options };
}

/* ---------- Agora Books (publisher's own shop) ---------- */
const AGORA = "https://agorabooks.ge";
const textOf = html => decode(html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, " ").replace(/<[^>]+>/g, "\n")).replace(/ *\n[\s\n]*/g, "\n");
export function agoraLinks(html){
  const out = [], re = /href="(?:https:\/\/(?:www\.)?agorabooks\.ge)?\/ka\/books\/(\d+)"/g; let m;
  while ((m = re.exec(html))) if (!out.includes(m[1])) out.push(m[1]);
  return out;
}
export function agoraBook(html){
  const h1 = decode(((html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/) || [])[1] || "").replace(/<[^>]+>/g, ""));
  const img = (html.match(/(?:src|href)="((?:https:\/\/agorabooks\.ge)?\/?storage\/images\/[^"]+)"/) || [])[1] || "";
  const t = html.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ");
  const f = re => decode((t.match(re) || [])[1]);
  return { title: h1, cover: img ? encodeURI(decodeURI(img.startsWith("http") ? img : AGORA + "/" + img.replace(/^\//, ""))) : "",
    author: f(/ავტორი:\s*([^:]+?)\s+(?:გამოცემის|მთარგმნ|გვერდ|ენა|ISBN)/), year: f(/გამოცემის წელი:\s*(\d{4})/),
    translator: f(/მთარგმნელი:\s*([^:]+?)\s+(?:გვერდ|ყდის|ენა|კატეგ|ISBN)/), pages: f(/გვერდების რაოდენობა:\s*(\d+)/),
    isbn: f(/ISBN:\s*([0-9X][0-9X -]{8,20}[0-9X])/i).replace(/[^0-9X]/gi, "") };
}
async function agora(b){
  const html = await get(`${AGORA}/ka/search?term=${encodeURIComponent(b.title)}`);
  if (!html) return { ok: false, options: [] };
  const options = [];
  for (const id of agoraLinks(html).slice(0, 6)){
    const p = await get(`${AGORA}/ka/books/${id}`); if (!p) continue;
    const d = agoraBook(p);
    if (!titleOk(d.title, b.title)) continue;
    options.push({ publisher: "აგორა", year: d.year, translator: d.translator, isbn: d.isbn, pages: d.pages, cover: d.cover, url: `${AGORA}/ka/books/${id}`, _title: d.title, _author: d.author });
  }
  return { ok: true, options };
}

const SHOPS = { Biblusi: biblusi, "Agora Books": agora, "Palitra L": palitra };

export async function searchBook(b){
  let all = [];
  const tried = [];
  for (const [name, fn] of Object.entries(SHOPS)){
    const r = await fn(b);
    tried.push(name + (r.ok ? "" : " (no answer)"));
    all = all.concat(r.options);
  }
  // keep the author's own books when the shop names an author
  if (b.author && all.some(o => o._author && authorOk(o._author, b.author))) all = all.filter(o => !o._author || authorOk(o._author, b.author));
  const seen = new Set(), out = [];
  for (const o of all){
    if (!o.cover || !/^https:\/\//.test(o.cover)) continue;
    const k = o.isbn || o.cover; if (seen.has(k)) continue; seen.add(k);
    for (const f of Object.keys(o)) if (!o[f] || f.startsWith("_")) delete o[f];
    out.push(o);
  }
  // the typed publisher first, then newest
  const pub = norm(b.publisher || "").slice(0, 6);
  out.sort((x, y) => ((pub && norm(y.publisher).includes(pub)) - (pub && norm(x.publisher).includes(pub))) || ((+y.year || 0) - (+x.year || 0)));
  return { options: out.slice(0, MAX_OPTIONS), tried };
}

const conv = v => v.mapValue ? Object.fromEntries(Object.entries(v.mapValue.fields || {}).map(([k, x]) => [k, conv(x)]))
  : v.arrayValue ? (v.arrayValue.values || []).map(conv) : v.stringValue ?? v.integerValue ?? v.booleanValue ?? v.doubleValue ?? null;

async function main(){
  const args = process.argv.slice(2);
  if (args[0] === "--test" && /^https:\/\/agorabooks\.ge\//.test(args[1] || "")){ // look at a shop page while building its reader
    const h = await get(args[1]) || ""; console.log("length", h.length);
    for (const re of [/<form[^>]*>/g, /name="[a-z_]*"/g, /href="[^"]*(books|search)[^"]*"/g, /storage\/images\/[^"' )]+/g, /ISBN[^<]{0,40}/g, /<h[1-4][^>]*>[^<]{0,120}/g])
      console.log(re.source, [...new Set(h.match(re) || [])].slice(0, 25));
    const i = h.indexOf("/ka/books/"); console.log(h.slice(Math.max(0, i - 600), i + 900)); return;
  }
  if (args[0] === "--test"){
    const r = await searchBook({ title: args[1], author: args[2] || "", publisher: args[3] || "" });
    console.log(JSON.stringify(r, null, 1)); return;
  }
  const file = args[0] || "found-covers.json";
  const found = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : {};
  const doc = await (await fetch(FIRESTORE)).json();
  const books = conv(doc.fields.books).concat(conv(doc.fields.wishlist || { arrayValue: {} }));
  const shopNames = Object.keys(SHOPS);
  const wait = books.filter(b => b.edWait && !b.edPick && !b.cover && b.uid &&
    (!found[b.uid] || (!found[b.uid].options.length && shopNames.some(n => !(found[b.uid].shops || []).some(x => x.startsWith(n))))));
  console.log(`cloud version ${conv(doc.fields.rev)}: ${wait.length} new ${wait.length === 1 ? "book" : "books"} to search`);
  for (const b of wait.slice(0, MAX_BOOKS)){
    const r = await searchBook(b);
    found[b.uid] = { title: b.title, at: new Date().toISOString().slice(0, 10), shops: r.tried, options: r.options };
    console.log(`${b.uid} ${b.title}: ${r.options.length} options (${r.tried.join(", ")})`);
  }
  fs.writeFileSync(file, JSON.stringify(found, null, 1) + "\n");
}
if (import.meta.url === `file://${process.argv[1]}`) main().catch(e => { console.error(e); process.exit(1); });
