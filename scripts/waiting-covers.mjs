// Lists new books that still wait for a real cover: added with the form (edWait),
// no pick yet, nothing found by the site and nothing in assets/editions.js.
// Run: node scripts/waiting-covers.mjs   (reads the public cloud copy, writes nothing)
import fs from "node:fs";
const URL = "https://firestore.googleapis.com/v1/projects/library-120306/databases/(default)/documents/library/main";
const conv = v => v.mapValue ? Object.fromEntries(Object.entries(v.mapValue.fields || {}).map(([k, x]) => [k, conv(x)]))
  : v.arrayValue ? (v.arrayValue.values || []).map(conv) : v.stringValue ?? v.integerValue ?? v.booleanValue ?? v.doubleValue ?? null;
const doc = await (await fetch(URL)).json();
const f = doc.fields, books = conv(f.books).concat(conv(f.wishlist));
const window = {}; new Function("window", fs.readFileSync(new globalThis.URL("../assets/editions.js", import.meta.url), "utf8"))(window);
const C = window.LIB_EDITION_CHOICES || {};
const wait = books.filter(b => b.edWait && !b.edPick && !b.cover && !(b.edChoices || []).length && !C[b.uid]);
console.log(`cloud version ${conv(f.rev)}: ${wait.length} new ${wait.length === 1 ? "book waits" : "books wait"} for a cover search`);
for (const b of wait) console.log([b.uid, b.title, b.author, b.lang, b.publisher, b.translator, b.year, b.isbn].filter(Boolean).join(" | "));
