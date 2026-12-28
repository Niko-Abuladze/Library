#!/usr/bin/env node
/* Run before a push: node scripts/check-data.mjs [backup.json]
   Checks the library data for duplicate ids and missing fields. Exits 1 on errors. */
import fs from "node:fs";
let data;
const arg = process.argv[2];
if (arg) data = JSON.parse(fs.readFileSync(arg, "utf8"));
else { const w = {}; new Function("window", fs.readFileSync(new URL("../assets/data.js", import.meta.url), "utf8"))(w); data = w.LIB_SNAPSHOT; }
let errors = 0, warns = 0;
const err = m => { errors++; console.log("ERROR", m); }, warn = m => { warns++; console.log("warn ", m); };
const lists = { books: data.books || [], wishlist: data.wishlist || [], elsewhere: data.elsewhere || [], "penguin.classic": (data.penguin || {}).classic || [], "penguin.modern": (data.penguin || {}).modern || [] };
const uids = new Set();
for (const [name, list] of Object.entries(lists)){
  const ids = new Set();
  list.forEach((b, i) => {
    const where = `${name}[${i}] "${b.title || ""}"`;
    if (!b.title || !String(b.title).trim()) err(`${where}: no title`);
    if (b.id != null){ if (ids.has(b.id)) err(`${where}: id ${b.id} used twice in ${name}`); ids.add(b.id); }
    if (b.uid){ if (uids.has(b.uid)) err(`${where}: uid ${b.uid} used twice`); uids.add(b.uid); }
    if (!name.startsWith("penguin")){
      if (!b.author || /^(ავტორი უცნობია|ანონიმური)$/.test(String(b.author).trim())) warn(`${where}: no real author`);
      if (name === "books" && !b.country) warn(`${where}: no country`);
      if (name === "books" && !["მხატვრული", "არამხატვრული", "საბავშვო", "პოეზია / ლექსები"].includes(b.category) && !String(b.category || "").startsWith("Penguin")) warn(`${where}: section "${b.category}" is not one of the four`);
      if (b.isbn && !/^(97[89])?\d{9}[\dX]$/i.test(String(b.isbn).replace(/[-\s]/g, ""))) warn(`${where}: ISBN ${b.isbn} looks wrong`);
    }
  });
}
console.log(`\n${errors} errors, ${warns} warnings`);
process.exit(errors ? 1 : 0);
