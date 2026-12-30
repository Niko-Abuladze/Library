/* ================================================================
   Niko's Library: app
   Views: #street -> #reception (search + directory) -> #room/<id>
   Data: embedded snapshot (assets/data.js), replaced by the live
   Firestore copy (library/main). Only the owner can write.
   ================================================================ */
{
const $ = (q, r = document) => r.querySelector(q);
const $$ = (q, r = document) => Array.from(r.querySelectorAll(q));
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[c]));
const store = {
  get(k, d){ try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch(e){ return d; } },
  set(k, v){ try { localStorage.setItem(k, JSON.stringify(v)); } catch(e){} }
};

/* ---------------- Data ---------------- */
/* start from the last live copy this device saw; the built-in snapshot is only the fallback */
const LAST = (() => { try { const v = JSON.parse(localStorage.getItem("lib-last") || "null"); return v && Array.isArray(v.books) && v.books.length ? v : null; } catch(e){ return null; } })();
const SNAP = LAST || window.LIB_SNAPSHOT || {};
const DATA = {
  books: SNAP.books || [], wishlist: SNAP.wishlist || [], elsewhere: SNAP.elsewhere || [],
  penguin: SNAP.penguin || { classic: [], modern: [] }
};
const isRead = b => b.read === "yes" || b.read === true;
// shelf key: one card per work, but two editions with different ISBNs stay separate cards
const bookKey = b => (b.title || "").trim().toLowerCase() + "|" + (b.author || "").trim().toLowerCase() + (b.isbn ? "|" + String(b.isbn).replace(/[^0-9X]/gi, "") : "");
/* every item gets a stable id of its own, so Remove, Mark as read and editions act on that one copy */
function ensureUids(){
  const lists = [["b", DATA.books], ["w", DATA.wishlist], ["e", DATA.elsewhere], ["pc", (DATA.penguin || {}).classic || []], ["pm", (DATA.penguin || {}).modern || []]];
  for (const [pre, list] of lists){
    const seen = new Set();
    list.forEach((b, i) => {
      let u = b.uid || (pre + "-" + (b.id != null ? b.id : i));
      if (seen.has(u)) u = pre + "-" + (b.id != null ? b.id : "x") + "-" + i;
      seen.add(u); b.uid = u;
    });
  }
}
ensureUids();
const findByUid = uid => { for (const k of ["books", "wishlist", "elsewhere"]){ const i = DATA[k].findIndex(b => b.uid === uid); if (i >= 0) return { list: k, i, b: DATA[k][i] }; } return null; };
/* surname for sorting: the owner's own field if set, else the last word of the first author */
const NO_AUTHOR = /^(ავტორი უცნობია|ანონიმური|უცნობი|anonymous|unknown)$/i;
function surnameOf(b){
  if (b.surname) return b.surname;
  const first = String(b.author || "").split(/[;,&]| და | and /)[0].trim();
  if (!first || NO_AUTHOR.test(first)) return "\uffff";
  const w = first.replace(/\(.*?\)/g, "").trim().split(/\s+/);
  return w[w.length - 1] || first;
}
const byAuthor = (x, y) => toLatin(surnameOf(x)).localeCompare(toLatin(surnameOf(y)), "en") || (x.author || "").localeCompare(y.author || "", ["ka", "en"]) || (x.title || "").localeCompare(y.title || "", ["ka", "en"]);
function hashStr(s){ let h = 2166136261; for (let i = 0; i < s.length; i++){ h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }

/* Collapse rows that share title+author: series rows = one work, otherwise ×N copies */
function dedup(list){
  const m = new Map();
  for (const b of list){
    const k = bookKey(b);
    if (!m.has(k)) m.set(k, { ...b, dup: 1, _s: !!b.series, _uids: [b.uid] });
    else { const e = m.get(k); e.dup++; e._uids.push(b.uid); if (b.series){ e._s = true; if (!e.series) e.series = b.series; }
      if (isRead(b)) e.read = "yes"; if (b.notes && !e.notes) e.notes = b.notes; }
  }
  for (const b of m.values()){ if (b._s) b.dup = 1; delete b._s; }
  return Array.from(m.values());
}

/* ---------------- Flags & language ---------------- */
const CC = {"აშშ":"US","ამერიკა":"US","დიდი ბრიტანეთი":"GB","ინგლისი":"GB","შოტლანდია":"GB","ირლანდია":"IE","საფრანგეთი":"FR","გერმანია":"DE","იტალია":"IT","რუსეთი":"RU","იაპონია":"JP","საქართველო":"GE","საბერძნეთი":"GR","ავსტრია":"AT","ესპანეთი":"ES","პორტუგალია":"PT","ნიდერლანდები":"NL","ჰოლანდია":"NL","ბელგია":"BE","შვეიცარია":"CH","შვედეთი":"SE","ნორვეგია":"NO","დანია":"DK","ფინეთი":"FI","ისლანდია":"IS","პოლონეთი":"PL","ჩეხეთი":"CZ","უნგრეთი":"HU","რუმინეთი":"RO","ბულგარეთი":"BG","სერბია":"RS","სერბეთი":"RS","ხორვატია":"HR","ალბანეთი":"AL","უკრაინა":"UA","ბელორუსია":"BY","ბელარუსი":"BY","ლიტვა":"LT","ლატვია":"LV","ესტონეთი":"EE","თურქეთი":"TR","ისრაელი":"IL","ირანი":"IR","ერაყი":"IQ","სირია":"SY","ლიბანი":"LB","ეგვიპტე":"EG","მაროკო":"MA","ნიგერია":"NG","კენია":"KE","სამხრეთ აფრიკა":"ZA","ინდოეთი":"IN","პაკისტანი":"PK","ნეპალი":"NP","ავღანეთი":"AF","ჩინეთი":"CN","სამხრეთ კორეა":"KR","კორეა":"KR","ვიეტნამი":"VN","ფილიპინები":"PH","ავსტრალია":"AU","ახალი ზელანდია":"NZ","კანადა":"CA","მექსიკა":"MX","ბრაზილია":"BR","არგენტინა":"AR","ჩილე":"CL","კოლუმბია":"CO","პერუ":"PE","კუბა":"CU","სომხეთი":"AM","აზერბაიჯანი":"AZ"};
const flag = c => { const cc = CC[(c || "").trim()]; return cc ? cc.replace(/./g, x => String.fromCodePoint(127397 + x.charCodeAt(0))) : ""; };
const LANG_NAME = { ka:"ქართული", en:"English", es:"Español", ru:"Русский", fr:"Français", de:"Deutsch", it:"Italiano" };
function looksLatin(s){ const c = (s || "").replace(/[—–'"…•·’‘“”]/g, ""); return /[A-Za-z]/.test(c) && !/[\u0400-\u052F\u10A0-\u10FF\u4E00-\u9FFF\u3040-\u30FF\u0590-\u06FF]/.test(c); }
/* search across alphabets: Georgian is spelled out in Latin letters and both sides are
   squashed to a loose sound key, so "zweig" finds ცვაიგი and "hemingway" finds ჰემინგუეი */
const KA_LAT = {"ა":"a","ბ":"b","გ":"g","დ":"d","ე":"e","ვ":"v","ზ":"z","თ":"t","ი":"i","კ":"k","ლ":"l","მ":"m","ნ":"n","ო":"o","პ":"p","ჟ":"zh","რ":"r","ს":"s","ტ":"t","უ":"u","ფ":"p","ქ":"k","ღ":"gh","ყ":"q","შ":"sh","ჩ":"ch","ც":"ts","ძ":"dz","წ":"ts","ჭ":"ch","ხ":"kh","ჯ":"j","ჰ":"h"};
const RU_LAT = {"а":"a","б":"b","в":"v","г":"g","д":"d","е":"e","ё":"e","ж":"zh","з":"z","и":"i","й":"i","к":"k","л":"l","м":"m","н":"n","о":"o","п":"p","р":"r","с":"s","т":"t","у":"u","ф":"f","х":"kh","ц":"ts","ч":"ch","ш":"sh","щ":"sh","ъ":"","ы":"i","ь":"","э":"e","ю":"iu","я":"ia"};
const fold = s => String(s || "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const toLatin = s => fold(s).replace(/[\u10D0-\u10F0\u0430-\u044F\u0451]/g, c => KA_LAT[c] ?? RU_LAT[c] ?? c);
function loose(s){
  return toLatin(s)
    .replace(/\bgeo/g, "jo").replace(/rge\b/g, "rj").replace(/chr/g, "kr").replace(/ie\b/g, "i").replace(/ph(?=e)/g, "v").replace(/sch/g, "sh").replace(/ph/g, "p").replace(/th/g, "t").replace(/ck/g, "k").replace(/x/g, "ks")
    .replace(/kh/g, "k").replace(/gh/g, "g").replace(/dz|tz|ts/g, "s").replace(/z/g, "s")
    .replace(/c(?=[eiy])/g, "s").replace(/c(?!h)/g, "k").replace(/q/g, "k").replace(/f/g, "p")
    .replace(/[wv]/g, "u").replace(/y/g, "i").replace(/ei|ey|ay/g, "ai").replace(/oo|ou/g, "u").replace(/iu/g, "u")
    .replace(/([^scz])h/g, "$1").replace(/^h/, "").replace(/(.)\1+/g, "$1").replace(/[^a-z0-9 ]+/g, " ");
}
const langOf = b => (b.lang ? b.lang : (looksLatin(b.title) ? "en" : "ka"));

/* ---------------- The building ---------------- */
const ICON = {
  fiction:'<path d="M3 5c3-1 6-1 9 1 3-2 6-2 9-1v14c-3-1-6-1-9 1-3-2-6-2-9-1z"/><path d="M12 6v14"/>',
  nonfiction:'<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/>',
  kids:'<path d="M12 3l3 6 6 1-4.5 4 1 6-5.5-3-5.5 3 1-6L3 10l6-1z"/>',
  poetry:'<path d="M20 4C10 6 6 12 5 20"/><path d="M20 4c-1 6-5 10-11 11"/><path d="M5 20l3-3"/>',
  penguin:'<rect x="4" y="4" width="4" height="16" rx="1"/><rect x="10" y="4" width="4" height="16" rx="1"/><path d="M16.5 5.5l3.5-1 3 15-3.5 1z"/>',
  read:'<path d="M8 21h8M12 17v4"/><path d="M6 10h12l-2-6H8z"/><path d="M12 10v7"/>',
  wishlist:'<path d="M3 7h18l-2 12H5z"/><path d="M8 7V5a4 4 0 0 1 8 0v2"/>',
  reception:'<path d="M3 20h18M5 20V10h14v10M12 4v3"/><circle cx="12" cy="4" r="1"/>'
};
const PAL = {
  fiction:[["#7a1f2b","#4f1019"],["#26344d","#162238"],["#2f4a33","#1c2f20"],["#5a2140","#3a1228"],["#7a4a1e","#4f2e10"],["#3b3f22","#252814"],["#6b2f22","#451c12"],["#1f3f45","#12282c"]],
  nonfiction:[["#24365a","#142240"],["#5c4630","#3a2b1b"],["#8d6b3f","#5e4526"],["#2d3b44","#1b252b"],["#3f2f4f","#271c33"]],
  kids:[["#1f6f68","#124a45"],["#c08a22","#8a5f10"],["#9a3b2e","#6a251b"],["#2f5f8f","#1d3f61"],["#5f8a2f","#3e5f1a"]],
  poetry:[["#4e2a5e","#321a3d"],["#6a3557","#45203a"],["#3a2a5e","#241a3d"]],
  wishlist:[["#8a5a2b","#5e3b18"],["#5e5a4a","#3d3a2e"]],
};
const ROOMS = [
  { id:"fiction", name:"Fiction Hall", ka:"მხატვრული", floor:1, cat:"მხატვრული", by:"country", c:"#7a1f2b", blurb:"Novels and stories, shelved by country" },
  { id:"nonfiction", name:"Non-fiction Study", ka:"არამხატვრული", floor:1, cat:"არამხატვრული", by:"subcategory", c:"#1f3557", blurb:"History, ideas and lives, shelved by subject" },
  { id:"kids", name:"Children's Room", ka:"საბავშვო", floor:2, cat:"საბავშვო", by:"country", c:"#1f6f68", blurb:"Where the reading started" },
  { id:"poetry", name:"Poetry Corner", ka:"პოეზია / ლექსები", floor:2, cat:"პოეზია / ლექსები", by:"country", c:"#4e2a5e", blurb:"Verse, by country" },
  { id:"read", name:"Reading Room", ka:"წაკითხული", floor:2, kind:"read", c:"#2f6b3f", blurb:"Every book finished, here or borrowed elsewhere" },
  { id:"penguin", name:"Penguin Hall", ka:"Penguin", floor:0, kind:"penguin", c:"#c9561a", blurb:"Little Black Classics and Modern Classics" },
  { id:"wishlist", name:"Acquisitions", ka:"საყიდელი", floor:0, kind:"wish", c:"#8a5a2b", blurb:"Books on the list for the next shelf trip" }
];
const ROOM = Object.fromEntries(ROOMS.map(r => [r.id, r]));
const CAT_ROOM = { "მხატვრული":"fiction", "არამხატვრული":"nonfiction", "საბავშვო":"kids", "პოეზია / ლექსები":"poetry" };
const FLOORS = [
  { n:2, label:"Second floor", rooms:["kids", "poetry", "read"] },
  { n:1, label:"First floor", rooms:["fiction", "nonfiction"] },
  { n:0, label:"Ground floor", rooms:["reception", "penguin", "wishlist"] }
];
const KNOWN = Object.keys(CAT_ROOM);
// a book with no known section is shelved in Fiction, so nothing ever waits on a trolley in public
const isStray = b => !KNOWN.includes(b.category) && !String(b.category || "").startsWith("Penguin");

function totals(){
  const cat = {};
  for (const b of DATA.books){ if (String(b.category).startsWith("Penguin")) continue; cat[b.category] = (cat[b.category] || 0) + 1; }
  const works = Object.values(cat).reduce((a, b) => a + b, 0) + DATA.penguin.classic.length + DATA.penguin.modern.length;
  const readOwned = DATA.books.filter(isRead).length;
  return { works, read: readOwned + DATA.elsewhere.length, wishlist: DATA.wishlist.length, cat };
}
/* every count on the site counts copies on the shelves: a book you own twice counts twice,
   a three-volume set counts three times, and the read and wish lists count their entries */
const copiesOf = x => (x.b && x.b._uids ? x.b._uids.length : 1);
function roomCount(id){
  const r = ROOM[id];
  if (r.kind === "read") return DATA.books.filter(isRead).length + DATA.elsewhere.length;
  if (r.kind === "wish") return DATA.wishlist.length;
  if (r.kind === "penguin") return DATA.penguin.classic.length + DATA.penguin.modern.length;
  return DATA.books.filter(b => b.category === r.cat || (r.id === "fiction" && isStray(b))).length;
}

/* ---------------- Spines ---------------- */
function spineHTML(b, opt = {}){
  const k = bookKey(b), h = hashStr(k + (opt.salt || ""));
  const phone = innerWidth < 600;
  const pal = PAL[opt.pal] || PAL.fiction;
  let [c1, c2] = pal[h % pal.length];
  if (opt.cls && opt.cls.includes("peng-b")) [c1, c2] = ["#262626", "#121212"];
  else if (opt.cls && opt.cls.includes("peng")) [c1, c2] = ["#ef7424", "#c95a12"];
  const t = b.title || "";
  let w = Math.round(Math.min(40, Math.max(20, 17 + t.length * .42 + (h % 7))));
  let ht = Math.round(128 + ((h >>> 7) % 46));
  if (phone){ w = Math.round(w * .86); ht = Math.round(ht * .84); }
  if (opt.cls && opt.cls.includes("peng")){ w = 24; ht = phone ? 118 : 140; }
  // long titles get a slightly wider spine and wrap onto two lines, so more of the title shows
  let two = "";
  if (t.length > 14 && !(opt.cls && opt.cls.includes("peng"))){ w = Math.max(w, phone ? 28 : 32); two = " two"; }
  const flat = ((h >>> 3) % 5) === 0 ? " flat" : "";
  const ini = (b.author || "").replace(/[^\p{L}\s.]/gu, "").split(/\s+/).filter(Boolean).map(x => x[0]).slice(-2).join("");
  const rib = opt.ribbon !== false && isRead(b) ? '<i class="rib"></i>' : "";
  return { w: w + 2, html: `<button type="button" class="spine${flat}${two} ${opt.cls || ""}" style="--w:${w}px;--h:${ht}px;--c1:${c1};--c2:${c2}" data-k="${esc(k)}" data-src="${opt.src || "books"}" data-t="${esc(t)}" data-a="${esc(b.author || "")}" aria-label="${esc(t)}${b.author ? ", " + esc(b.author) : ""}"><span class="t">${esc(t)}</span><span class="a">${esc(ini)}</span>${rib}</button>` };
}
/* the same books as a plain list: title, author, read */
function listHTML(items){
  return `<ol class="blist">${items.map(x => {
    const b = x.b, k = bookKey(b), n = copiesOf(x);
    return `<li><button type="button" class="li spine-like" data-k="${esc(k)}" data-src="${x.src}" data-open="${esc(k + "@" + x.src)}"><b>${esc(b.title)}</b><span>${esc(b.author || "Author unknown")}${n > 1 && !b.series ? " · ×" + n : ""}${b.series ? " · vol. " + esc(b.series) : ""}</span>${x.src === "elsewhere" ? '<em class="away">read elsewhere</em>' : x.src === "wishlist" ? '<em class="want">wanted</em>' : isRead(b) ? '<em class="ok">read</em>' : ""}</button></li>`;
  }).join("")}</ol>`;
}
/* Lay spines into shelf rows that fit the bookcase width */
function shelvesHTML(spines, width){
  let rows = [], row = "", used = 0;
  for (const s of spines){
    if (used + s.w > width && row){ rows.push(row); row = ""; used = 0; }
    row += s.html; used += s.w;
  }
  if (row) rows.push(row);
  if (!rows.length) rows.push("");
  return rows.map(r => `<div class="shelfrow">${r}</div><div class="plank"></div>`).join("");
}

/* ---------------- State & routing ---------------- */
const state = { route: "street", room: null, rq: "", rf: "all", lastRoute: "", view: store.get("lib-view", "shelf") };
let VIEW_LOOKUP = new Map();   // key -> book info for the sheet
function go(r){ if (location.hash.slice(1) === r) route(); else location.hash = r; }
function route(){
  const r = location.hash.slice(1) || "street";
  if (r === "enter"){ openDoors(); return; }
  if (r === "directory"){ showView("reception"); setTimeout(() => $("#dirTitle").scrollIntoView({ behavior:"smooth" }), 60); return; }
  if (r.startsWith("room/")){ const id = r.split("/")[1]; if (ROOM[id]){ scene("pause"); openRoom(id); return; } }
  if (r === "reception"){ scene("showLobby"); showView("reception"); renderReception(); return; }
  scene("showStreet"); showView("street"); $("#street").classList.remove("opening", "walking");
}
function showView(id){
  if (document.startViewTransition && state.route && state.route !== id && id !== "street" && state.route !== "street" && !matchMedia("(prefers-reduced-motion: reduce)").matches){
    document.startViewTransition(() => swapView(id)); return;
  }
  swapView(id);
}
function swapView(id){
  $$(".view").forEach(v => v.classList.toggle("on", v.id === id));
  state.route = id;
  const tc = $('meta[name="theme-color"]'); if (tc) tc.content = id === "street" ? "#0a1020" : id === "room" ? "#0b0d0c" : "#0f2b25";
  closeSheet(); hideTip();
  if (id !== state.lastRoute) scrollTo(0, 0);
  state.lastRoute = id;
}
/* talk to the 3D layer if it loaded; otherwise everything still works flat */
function scene(fn, arg){ const S = window.LibScene; if (S && S[fn]) { try { S[fn](arg); } catch(e){ console.warn(e); } return true; } return false; }
function openDoors(){
  showView("street");
  const s = $("#street");
  if (window.LibScene && !document.documentElement.classList.contains("no-gl")){
    s.classList.add("walking");
    window.LibScene.enter(() => {
      history.replaceState(null, "", "#reception"); route();
      const f = $("#fade"); f.classList.add("out");
      requestAnimationFrame(() => document.documentElement.style.setProperty("--fadeIn", "0"));
      setTimeout(() => f.classList.remove("out"), 1200);
    });
    return;
  }
  if (matchMedia("(prefers-reduced-motion: reduce)").matches){ history.replaceState(null, "", "#reception"); route(); return; }
  s.classList.add("opening");
  setTimeout(() => { history.replaceState(null, "", "#reception"); route(); s.classList.remove("opening"); }, 1900);
}

/* ---------------- Street ---------------- */
function fitScene(){
  const svg = $("#street svg.scene"); if (!svg) return;
  svg.setAttribute("viewBox", innerWidth / innerHeight < .8 ? "80 200 840 690" : "0 0 1000 890");
}
addEventListener("resize", fitScene);
function paintStars(){
  const el = $("#stars"); if (!el || el.childElementCount) return;
  let html = "";
  for (let i = 0; i < 70; i++){
    const h = hashStr("star" + i);
    html += `<i style="left:${h % 1000 / 10}%;top:${(h >>> 10) % 1000 / 10}%;animation-delay:${(h % 40) / 10}s;transform:scale(${.5 + (h >>> 20) % 10 / 10})"></i>`;
  }
  el.innerHTML = html;
}

/* ---------------- Reception ---------------- */
function renderStats(){
  const t = totals();
  $$('[data-stat="works"]').forEach(n => n.textContent = t.works);
  $$('[data-stat="read"]').forEach(n => n.textContent = t.read);
  $$('[data-stat="wishlist"]').forEach(n => n.textContent = t.wishlist);
}
function renderReception(){
  renderStats();
  const svg = k => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${ICON[k]}</svg>`;
  const h = new Date().getHours();
  const hello = $("#reception .hall-head h2"); if (hello) hello.innerHTML = `<span>Good</span> <span>${h >= 5 && h < 12 ? "morning" : h >= 12 && h < 18 ? "afternoon" : "evening"}</span>`;
  $("#quick").innerHTML = ROOMS.map(r => `<a href="#room/${r.id}" style="--c:${r.c}"><i></i>${esc(r.name)} <b>${roomCount(r.id)}</b></a>`).join("");
  $("#directory").innerHTML = [...FLOORS].reverse().map(f => `
    <div class="fl"><div class="flh"><span class="fn">0${f.n}</span><span>${f.label}</span></div>${
      f.rooms.filter(id => id !== "reception").map(id => {
        const r = ROOM[id];
        return `<a class="rm" href="#room/${id}" style="--c:${r.c}"><span class="ic">${svg(id)}</span><span class="nm"><b>${esc(r.name)}</b><small>${esc(r.ka)} · ${esc(r.blurb)}</small></span><span class="ct">${roomCount(id)}</span><span class="ar"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg></span></a>`;
      }).join("")}</div>`).join("");
  const other = DATA.books.filter(isStray);
  $("#trolley").hidden = true;
  renderPickList();
  if (other.length) console.info("Books with no section, shelved in Fiction:", other.map(b => b.title));
  doSearch();
}
/* Owner only: books that still wait for an edition pick, first thing in Reception */
/* the edition options a book still waits on: the hand-checked list, or the ones found when it was added */
function choicesFor(b){
  if (!b || b.edPick || b.cover) return null;
  const C = window.LIB_EDITION_CHOICES || {};
  if (C[b.uid] && (b.edWait || !["publisher", "year", "translator", "isbn"].some(f => b[f]))) return C[b.uid];
  const F = (window.LIB_FOUND || {})[b.uid], list = (Array.isArray(b.edChoices) ? b.edChoices : []).concat(F && Array.isArray(F.options) ? F.options : []);
  const seen = new Set(), out = list.filter(c => c && c.cover && !seen.has(c.isbn || c.cover) && seen.add(c.isbn || c.cover));
  return out.length ? out : null;
}
/* covers found in Georgian shops by the GitHub job (scripts/shop-covers.mjs), kept on the covers-data branch */
window.LIB_FOUND = {};
fetch("https://raw.githubusercontent.com/Niko-Abuladze/library/covers-data/found-covers.json?t=" + Math.floor(Date.now() / 60000))
  .then(r => r.ok ? r.json() : {}).then(j => { if (j && typeof j === "object"){ window.LIB_FOUND = j; refresh(); if (state.route === "reception") renderPickList(); } }).catch(() => {});
function pendingPicks(){
  const no = store.get("lib-nopick", {});
  return dedup(DATA.books.concat(DATA.wishlist)).filter(b => !no[b.uid] && choicesFor(b));
}
function renderPickList(){
  const box = $("#picklist"); if (!box) return;
  const list = ownerOk ? pendingPicks() : [];
  if (!list.length){ box.hidden = true; box.innerHTML = ""; return; }
  list.sort((a, b) => (ROOMS.findIndex(r => r.cat === a.category) - ROOMS.findIndex(r => r.cat === b.category)) || String(a.title).localeCompare(String(b.title)));
  box.innerHTML = `<div class="pq-head"><h3>Pick your edition</h3><span class="pq-n">${list.length} ${list.length === 1 ? "book" : "books"}</span></div>
    <p class="pq-sub">Tap <b>This is mine</b> under your cover, or <b>None of these</b>. Each tap saves at once and the book leaves this list.</p>
    ${list.map(b => {
      const k = bookKey(b), uids = (b._uids || [b.uid]).filter(Boolean), r = ROOM[CAT_ROOM[b.category] || "fiction"];
      VIEW_LOOKUP.set(k + "@books", { b, src:"books", room: CAT_ROOM[b.category] || "fiction" });
      return `<div class="pick pq-book"><h5>${esc(b.title)} <small>${esc(b.author || "")} · ${esc(r ? r.name : "")}</small></h5><div class="picks">${choicesFor(b).map((c, i) => `
        <div class="pc">${c.cover ? `<img src="${esc(c.cover)}" alt="" loading="lazy" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'nocov'}))">` : `<span class="nocov"></span>`}<div><b>${esc([c.publisher, c.year].filter(Boolean).join(", ") || "Edition")}</b>${c.translator ? `<small>Translated by ${esc(c.translator)}</small>` : ""}${c.isbn ? `<small>ISBN ${esc(c.isbn)}</small>` : ""}
        <button class="btn" type="button" data-pick="${i}" data-uids="${esc(uids.join(","))}" data-cu="${esc(b.uid)}">This is mine</button></div></div>`).join("")}</div>
        <div class="pq-acts"><button class="linkish" type="button" data-edpick="none" data-uids="${esc(uids.join(","))}">None of these (gets our own cover)</button></div></div>`;
    }).join("")}`;
  box.hidden = false;
}
function locate(b, src){
  if (src === "wishlist") return { room:"wishlist", label:"Acquisitions" };
  if (src === "elsewhere") return { room:"read", label:"Reading Room" };
  if (src === "penguin") return { room:"penguin", label:"Penguin Hall" };
  const id = CAT_ROOM[b.category] || (isStray(b) ? "fiction" : null);
  if (!id) return { room:null, label:"Penguin Hall" };
  const r = ROOM[id];
  const shelf = r.by === "subcategory" ? (b.subcategory || "General") : (b.country || "Unknown");
  return { room:id, label:`${r.name} · ${shelf}` };
}
function hl(s, q){
  s = String(s || ""); if (!q) return esc(s);
  const i = s.toLowerCase().indexOf(q); if (i < 0) return esc(s);
  return esc(s.slice(0, i)) + "<mark>" + esc(s.slice(i, i + q.length)) + "</mark>" + esc(s.slice(i + q.length));
}
const hayRaw = b => `${b.title || ""} ${b.origTitle || ""} ${b.author || ""} ${b.authorLatin || ""} ${b.country || ""} ${b.subcategory || ""} ${b.translator || ""} ${b.publisher || ""} ${b.notes || ""}`;
const HAY = new WeakMap();
function hayOf(b){ let h = HAY.get(b); if (!h){ const raw = hayRaw(b); h = { f: fold(raw), l: " " + loose(raw).replace(/\s+/g, " ") }; HAY.set(b, h); } return h; }
/* does book b match query q (already trimmed)? exact text first, then the loose cross-alphabet key */
function matches(b, q){
  const h = hayOf(b), fq = fold(q);
  if (h.f.includes(fq)) return true;
  // several words: each must match on its own ("george martin" finds ჯორჯ ჯ.ჯ. მარტინი)
  const words = fq.split(/\s+/).filter(w => w.length >= 3);
  if (words.length > 1) return words.every(w => matchWord(h, w));
  return matchWord(h, fq);
}
function matchWord(h, q){
  if (h.f.includes(q)) return true;
  const lq = loose(q).trim();
  if (lq.length < 3) return false;
  if (h.l.includes(lq)) return true;
  // silent endings in French and other names: "dumas" is დიუმა
  const cut = lq.replace(/[sxte]$/, "");
  return cut !== lq && cut.length >= 3 && h.l.includes(cut);
}
const hay = b => hayOf(b).f;
function doSearch(){
  const q = ($("#askq").value || "").trim().toLowerCase();
  const out = $("#results");
  if (!q){ out.innerHTML = ""; return; }
  const all = [];
  dedup(DATA.books).forEach(b => all.push([b, "books"]));
  DATA.wishlist.forEach(b => all.push([b, "wishlist"]));
  DATA.elsewhere.forEach(b => all.push([b, "elsewhere"]));
  DATA.penguin.classic.forEach(b => all.push([{ ...b, _set:"Little Black Classics" }, "penguin"]));
  DATA.penguin.modern.forEach(b => all.push([{ ...b, _set:"Modern Classics" }, "penguin"]));
  const fq0 = fold(q), rank = b => { const t = fold(b.title || ""), a = fold((b.author || "") + " " + (b.authorLatin || "")); return t === fq0 ? 0 : t.startsWith(fq0) ? 1 : t.includes(fq0) ? 2 : a.includes(fq0) ? 3 : hayOf(b).f.includes(fq0) ? 4 : 5; };
  const hits = all.filter(([b]) => matches(b, q)).map((x, i) => [x, rank(x[0]), i]).sort((p, q2) => p[1] - q2[1] || p[2] - q2[2]).map(x => x[0]);
  if (!hits.length){ out.innerHTML = `<div class="none">Nothing on the shelves matches “${esc(q)}”.</div>`; return; }
  out.innerHTML = hits.slice(0, 40).map(([b, src]) => {
    const loc = locate(b, src);
    const pal = src === "penguin" ? [["#ef7424", "#c95a12"]] : PAL[loc.room === "nonfiction" ? "nonfiction" : loc.room === "kids" ? "kids" : loc.room === "poetry" ? "poetry" : src === "wishlist" ? "wishlist" : "fiction"];
    const [c1] = pal[hashStr(bookKey(b)) % pal.length];
    const k = bookKey(b);
    VIEW_LOOKUP.set(k + "@" + src, { b, src, room: loc.room });
    const status = src === "wishlist" ? " · want to buy" : (src === "elsewhere" ? " · read elsewhere" : (isRead(b) ? " · read" : ""));
    return `<button type="button" class="res" data-open="${esc(k + "@" + src)}"><span class="mini" style="background:${c1}"></span>
      <span><b>${hl(b.title, q)}</b><span>${hl(b.author || "", q)}${status}</span></span><span class="loc">${esc(loc.label)}</span></button>`;
  }).join("") + (hits.length > 40 ? `<div class="none">${hits.length - 40} more. Keep typing to narrow it down.</div>` : "");
}

/* ---------------- Rooms ---------------- */
function roomBooks(r){
  if (r.kind === "read") return [
    ...dedup(DATA.books.filter(isRead)).map(b => ({ b, src:"books" })),
    ...DATA.elsewhere.map(b => ({ b, src:"elsewhere" }))
  ];
  if (r.kind === "wish") return DATA.wishlist.map(b => ({ b, src:"wishlist" }));
  return dedup(DATA.books.filter(b => b.category === r.cat || (r.id === "fiction" && isStray(b)))).map(b => ({ b, src:"books" }));
}
function openRoom(id){
  const r = ROOM[id];
  const changed = state.room !== id;
  if (changed){ state.room = id; state.rq = ""; state.rf = "all"; $("#roomq").value = ""; }
  showView("room");
  if (changed && !flashKey) scrollTo(0, 0);
  const sec = $("#room"); sec.style.setProperty("--c", r.c);
  const fl = r.floor === 0 ? "GROUND FLOOR" : r.floor === 1 ? "FIRST FLOOR" : "SECOND FLOOR";
  $("#roomWhere").textContent = `${fl} · ${r.name.toUpperCase()}`;
  $("#roomEyebrow").textContent = r.ka.toUpperCase() === r.ka ? r.ka : r.ka;
  $("#roomTitle").textContent = r.name;
  $("#roomSub").textContent = `${roomCount(id)} ${r.kind === "wish" ? "wanted" : "volumes"} · ${r.blurb}`;
  $("#readSeg").style.display = (r.kind === "read" || r.kind === "wish" || r.kind === "penguin") ? "none" : "";
  $$("#readSeg button").forEach(b => b.setAttribute("aria-pressed", b.dataset.rf === state.rf ? "true" : "false"));
  $$("#viewSeg button").forEach(b => b.setAttribute("aria-pressed", b.dataset.view === state.view ? "true" : "false"));
  renderRoom();
  runFlash();
}
let _bayW = 0;
function renderRoom(){
  const r = ROOM[state.room]; if (!r) return;
  const bays = $("#bays");
  const width = Math.max(200, (bays.clientWidth || innerWidth - 32) - (innerWidth < 600 ? 30 : 48));
  _bayW = bays.clientWidth;
  let groups = [];
  if (r.kind === "penguin"){
    groups = [
      { name:"Little Black Classics", items: DATA.penguin.classic.map(b => ({ b, src:"penguin" })), cls:"peng-b" },
      { name:"Modern Classics", items: DATA.penguin.modern.map(b => ({ b, src:"penguin" })), cls:"peng" }
    ];
  } else {
    const list = roomBooks(r);
    const keyOf = r.kind === "read" || r.kind === "wish"
      ? (x => ROOM[CAT_ROOM[x.b.category]]?.name || "Other")
      : (x => r.by === "subcategory" ? (x.b.subcategory || "General") : (x.b.country || "Unknown"));
    const m = new Map();
    for (const x of list){ const k = keyOf(x); if (!m.has(k)) m.set(k, []); m.get(k).push(x); }
    groups = Array.from(m, ([name, items]) => ({ name, items }))
      .sort((a, b) => b.items.length - a.items.length || a.name.localeCompare(b.name, ["ka", "en"]));
    groups.forEach(g => g.items.sort((x, y) => byAuthor(x.b, y.b)));
  }
  const isCountry = r.by === "country" && !r.kind;
  groups.forEach(g => g.n = g.items.reduce((a, x) => a + copiesOf(x), 0));
  $("#chips").innerHTML = groups.map((g, i) => `<button type="button" class="chip" data-bay="bay${i}">${isCountry ? flag(g.name) + " " : ""}${esc(g.name)} <i>${g.n}</i></button>`).join("");
  const palFor = x => r.kind === "wish" ? "wishlist" : (r.kind === "read" ? (CAT_ROOM[x.b.category] || "fiction") : r.id);
  bays.innerHTML = groups.length ? groups.map((g, i) => {
    const spines = g.items.map(x => {
      VIEW_LOOKUP.set(bookKey(x.b) + "@" + x.src, { b: x.b, src: x.src, room: r.id });
      return spineHTML(x.b, { pal: palFor(x), src: x.src, cls: (g.cls || "") + (x.src === "wishlist" ? " wish" : "") + (x.src === "elsewhere" ? " away" : ""), ribbon: r.kind !== "read" });
    });
    return `<section class="bay" id="bay${i}"><div class="plate">${isCountry && flag(g.name) ? `<span>${flag(g.name)}</span>` : ""}<span>${esc(g.name)}</span><i>${g.n}</i></div>${state.view === "list" ? listHTML(g.items) : shelvesHTML(spines, width)}</section>`;
  }).join("") : `<div class="empty">This room is empty for now.</div>`;
  applyRoomFilter();
  if (state.view !== "list") requestAnimationFrame(fitShelves);
}
/* never let a shelf run past its end: move any spines that don't fit onto a new shelf below */
function fitShelves(){
  $$("#bays .shelfrow").forEach(fitRow);
  // no book left alone on a shelf: borrow one from the shelf above
  $$("#bays .bay").forEach(bay => {
    const rows = bay.querySelectorAll(".shelfrow"); if (rows.length < 2) return;
    const last = rows[rows.length - 1], prev = rows[rows.length - 2];
    if (last.children.length === 1 && prev.children.length >= 4) last.prepend(prev.lastElementChild);
  });
}
function fitRow(row){
  let spill = null, guard = 0;
  while (row.scrollWidth > row.clientWidth + 1 && row.children.length > 1 && guard++ < 400){
    if (!spill){
      const plank = document.createElement("div"); plank.className = "plank";
      spill = document.createElement("div"); spill.className = "shelfrow";
      row.nextElementSibling.after(spill, plank);
    }
    spill.prepend(row.lastElementChild);
  }
  if (spill) fitRow(spill);
}
function applyRoomFilter(){
  const q = state.rq.trim().toLowerCase(), rf = state.rf;
  let first = null;
  $$("#bays .spine, #bays .li").forEach(s => {
    const info = VIEW_LOOKUP.get(s.dataset.k + "@" + s.dataset.src);
    const b = info ? info.b : {};
    let ok = true;
    if (rf === "read") ok = isRead(b);
    if (rf === "unread") ok = !isRead(b);
    const qm = q && matches(b, q);
    if (q && !qm) ok = false;
    s.classList.toggle("dim", !ok);
    s.classList.toggle("hit", !!(q && qm));
    if (q && qm && !first) first = s;
  });
  if (first) first.closest(".bay").scrollIntoView({ behavior:"smooth", block:"start" });
  $$("#bays li").forEach(li => li.hidden = !!(q && li.firstElementChild.classList.contains("dim")));
}

/* ---------------- Book sheet ---------------- */
let sheetReturn = null;
/* Our own edition: a designed cover for every book with no real cover photo */
const OWN = [["#6e1f2b","#e2c27a"],["#1f3557","#e2c27a"],["#1f5a45","#ecd291"],["#b07a24","#2a1d12","#2a1d12"],["#1f6f68","#f5ead2"],["#4e2a5e","#e2c27a"],["#a4462a","#f5ead2"],["#26262b","#e2c27a"]];
function ownCoverHTML(b){
  const [c, g, fg] = OWN[hashStr(bookKey(b)) % OWN.length];
  const au = b.author && !/უცნობია|^unknown$/i.test(b.author) ? b.author : "";
  return `<div class="cover own" style="--oc:${c};--og:${g};${fg ? "--ofg:" + fg : ""}"><svg class="orn" viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M20 6v28M8 14c6 0 12 2 12 6 0-4 6-6 12-6M8 22c6 0 12 2 12 6 0-4 6-6 12-6"/><circle cx="20" cy="6" r="2"/></svg><div class="mid"><div class="t">${esc(b.title)}</div>${au ? `<div class="rl"></div><div class="a">${esc(au)}</div>` : ""}</div><svg class="nl" viewBox="0 0 26 26" fill="none" stroke="currentColor" stroke-width="1.3" aria-label="Niko's Library edition"><circle cx="13" cy="13" r="11.5"/><text x="13" y="17" text-anchor="middle" font-family="Georgia,serif" font-size="11" font-weight="700" fill="currentColor" stroke="none">NL</text></svg></div>`;
}
function fitOwn(root){
  (root || document).querySelectorAll(".cover.own .mid").forEach(m => {
    const t = m.querySelector(".t"), a = m.querySelector(".a");
    const over = () => { const r = t.getBoundingClientRect(), g = document.createRange(); g.selectNodeContents(t); for (const q of g.getClientRects()) if (q.left < r.left - .5 || q.right > r.right + .5) return true; const k = [...m.children]; return k[k.length - 1].getBoundingClientRect().bottom - k[0].getBoundingClientRect().top > m.getBoundingClientRect().height - 4; };
    let f = 15; t.style.overflowWrap = "normal"; t.style.fontSize = f + "px"; if (a) a.style.fontSize = "10.5px";
    while (over() && f > 8){ f -= .5; t.style.fontSize = f + "px"; if (a) a.style.fontSize = Math.max(8, Math.min(10.5, f * .7)) + "px"; }
    if (over()) t.style.overflowWrap = "anywhere";
  });
}
function openSheet(html){
  const sh = $("#sheet");
  if (!sh.classList.contains("on")) sheetReturn = document.activeElement;
  sh.innerHTML = `<div class="grab" aria-hidden="true"></div><button type="button" class="x" aria-label="Close" data-close><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg></button>` + html;
  sh.inert = false; sh.removeAttribute("aria-hidden");
  $("#scrim").classList.add("on"); sh.classList.add("on");
  const h = sh.querySelector("h3,h4"); if (h){ h.id = "sheetTitle"; sh.setAttribute("aria-labelledby", "sheetTitle"); }
  sh.tabIndex = -1;
  fitOwn(sh); if (document.fonts) document.fonts.ready.then(() => fitOwn(sh));
  setTimeout(() => { const f = sh.querySelector("input,select"); (f && !matchMedia("(hover: none)").matches ? f : sh).focus({ preventScroll: true }); }, 60);
}
function closeSheet(){
  const sh = $("#sheet"), was = sh.classList.contains("on");
  $("#scrim").classList.remove("on"); sh.classList.remove("on"); sh.style.transform = "";
  sh.inert = true; sh.setAttribute("aria-hidden", "true");
  if (was && sheetReturn && document.contains(sheetReturn)) sheetReturn.focus({ preventScroll: true });
  sheetReturn = null;
}
/* drag the card down by its top to close it, on touch screens */
(() => {
  const sh = $("#sheet"); let y0 = null, dy = 0;
  sh.addEventListener("touchstart", e => { if (innerWidth >= 760) return; if (sh.scrollTop > 0 && !e.target.closest(".grab")) return; y0 = e.touches[0].clientY; dy = 0; sh.style.transition = "none"; }, { passive: true });
  sh.addEventListener("touchmove", e => { if (y0 == null) return; dy = Math.max(0, e.touches[0].clientY - y0); if (dy > 0) sh.style.transform = `translate(-50%, ${dy}px)`; }, { passive: true });
  sh.addEventListener("touchend", () => { if (y0 == null) return; sh.style.transition = ""; y0 = null; if (dy > 110) closeSheet(); else sh.style.transform = ""; });
})();
function bookSheet(id){
  const info = VIEW_LOOKUP.get(id) || VIEW_LOOKUP.get(id.split("@")[0]); if (!info) return;
  const { b, src } = info;
  const loc = locate(b, src);
  const palKey = src === "wishlist" ? "wishlist" : (CAT_ROOM[b.category] || "fiction");
  let [c1, c2] = (PAL[palKey] || PAL.fiction)[hashStr(bookKey(b)) % (PAL[palKey] || PAL.fiction).length];
  let fg = "#f7e2b0";
  if (src === "penguin"){ const black = b._set === "Little Black Classics" || DATA.penguin.classic.some(x => bookKey(x) === bookKey(b)); [c1, c2] = black ? ["#262626", "#111"] : ["#ef7424", "#c95a12"]; fg = black ? "#f2efe8" : "#1c120a"; }
  const status = src === "wishlist" ? '<span class="tag want">Want to buy</span>' : src === "elsewhere" ? '<span class="tag ok">Read elsewhere</span>' : src === "penguin" ? "" : (isRead(b) ? '<span class="tag ok">Read</span>' : '<span class="tag">Not read yet</span>');
  const rows = [
    b.country ? ["Country", `${flag(b.country)} ${esc(b.country)}`] : null,
    b.category && !String(b.category).startsWith("Penguin") ? ["Section", esc(b.category) + (b.subcategory ? " · " + esc(b.subcategory) : "")] : null,
    src === "penguin" ? ["Set", DATA.penguin.classic.some(x => bookKey(x) === bookKey(b)) ? "Penguin Little Black Classics" : "Penguin Modern Classics"] : null,
    b.series ? ["Volumes", esc(b.series)] : null,
    b.dup > 1 ? ["Copies", "×" + b.dup] : null,
    b.lang ? ["Language", esc(LANG_NAME[b.lang] || String(b.lang).toUpperCase())] : null,
    b.origTitle ? ["Original title", esc(b.origTitle)] : null,
    b.dateRead ? ["Read on", esc(b.dateRead)] : null,
    b.notes ? ["Note", esc(b.notes)] : null,
    ["Shelf", esc(loc.label)]
  ].filter(Boolean);
  // the exact copy on the shelf, where it has been identified
  const EDS = window.LIB_EDITIONS || {}, T = String(b.title || "").trim();
  const edFile = EDS[b.uid] || (src === "penguin" ? EDS["penguin:" + T] : null) || EDS[T];
  const own = { publisher: b.publisher, year: b.year, translator: b.translator, isbn: b.isbn, pages: b.pages, binding: b.binding, series: b.edSeries, cover: b.cover, buy: b.buyUrl ? { name: b.buyName || "Shop", url: b.buyUrl } : null };
  const hasOwn = ["publisher", "year", "translator", "isbn"].some(f => b[f]);
  const ed = hasOwn ? Object.assign({}, edFile || {}, Object.fromEntries(Object.entries(own).filter(([, v]) => v))) : edFile;
  if (ed){
    const edRows = [
      ed.publisher || ed.year ? ["Edition", esc([ed.publisher, ed.year].filter(Boolean).join(", ")) + (ed.set ? " · set" : "")] : null,
      ed.series ? ["Series", esc(ed.series)] : null,
      ed.translator ? ["Translator", esc(ed.translator)] : null,
      ed.pages ? ["Pages", esc(String(ed.pages)) + (ed.binding ? " · " + esc(ed.binding) : "")] : null,
      ed.isbn ? ["ISBN", esc(ed.isbn)] : null,
      ed.buy ? ["Find it", `<a href="${esc(ed.buy.url)}" target="_blank" rel="noopener">${esc(ed.buy.name)} ↗</a>`] : null
    ].filter(Boolean);
    rows.splice(rows.length - 1, 0, ...edRows);
  }
  const k = bookKey(b);
  const uids = (b._uids || [b.uid]).filter(Boolean);
  const isSet = !!b.series && uids.length > 1;
  const delUids = isSet ? uids : uids.slice(-1);
  const canToggle = src === "books";
  const acts = `<div class="acts">
    ${loc.room && state.route !== "room" || (loc.room && state.room !== loc.room) ? `<button class="btn main" type="button" data-shelf="${esc(k)}" data-room="${loc.room}">Show on its shelf</button>` : ""}
    ${canToggle ? `<button class="btn owner" type="button" data-toggle="${esc(uids.join(","))}">${isRead(b) ? "Mark as not read" : "Mark as read"}</button>` : ""}
    ${src !== "penguin" ? `<button class="btn owner" type="button" data-edit="${esc(uids.join(","))}">Edit details</button>` : ""}
    ${src !== "penguin" ? `<button class="btn danger owner" type="button" data-del="${esc(delUids.join(","))}">${!isSet && b.dup > 1 ? "Remove one copy" : "Remove"}</button>` : ""}
  </div>`;
  const coverHTML = ed && ed.cover
    ? `<div class="cover photo" style="--c1:${c1};--c2:${c2};--fg:${fg}"${src !== "penguin" ? ` data-own="${esc(ownCoverHTML(b))}"` : ""}><b>${esc(b.title)}</b><span>${esc(b.author || "")}</span><img src="${esc(ed.cover)}" alt="Cover of ${esc(b.title)}" loading="lazy" onerror="ownSwap(this)"></div>`
    : src !== "penguin" ? ownCoverHTML(b)
    : `<div class="cover" style="--c1:${c1};--c2:${c2};--fg:${fg}"><b>${esc(b.title)}</b><span>${esc(b.author || "")}</span></div>`;
  // books with more than one possible edition: the owner picks his on the card
  const choices = src !== "penguin" && !(ed && ed.cover) ? choicesFor(b) : null;
  const pickHTML = choices && !store.get("lib-nopick", {})[b.uid] ? `<div class="pick owner"><h5>${choices.length > 1 ? "Which edition is yours?" : "Is this your edition?"}</h5><div class="picks">${choices.map((c, i) => `
    <div class="pc">${c.cover ? `<img src="${esc(c.cover)}" alt="" loading="lazy" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'nocov'}))">` : `<span class="nocov"></span>`}<div><b>${esc([c.publisher, c.year].filter(Boolean).join(", ") || "Edition")}</b>${c.translator ? `<small>Translated by ${esc(c.translator)}</small>` : ""}${c.isbn ? `<small>ISBN ${esc(c.isbn)}</small>` : ""}
      <button class="btn" type="button" data-pick="${i}" data-uids="${esc(uids.join(","))}" data-cu="${esc(b.uid)}">This is mine</button></div></div>`).join("")}</div>
    <button class="linkish" type="button" data-edpick="none" data-uids="${esc(uids.join(","))}">${choices.length > 1 ? "None of these (keeps our cover)" : "No, keep our cover"}</button></div>`
    : b.edWait && !b.edPick && !(ed && ed.cover) && src !== "penguin" ? `<p class="edwait owner">${(window.LIB_FOUND || {})[b.uid] ? "No real cover found in the shops for this edition. Our cover stays." : "Real cover: searching the shops for your edition, usually within 15 minutes. Our cover stays until you pick one."}</p>` : "";
  openSheet(`<div class="bk">${coverHTML}
    <div><h4>${esc(b.title)}</h4><div class="by">${esc(b.author || "Author unknown")}</div>${status}
    <dl class="facts">${rows.map(([a, v]) => `<dt>${a}</dt><dd>${v}</dd>`).join("")}</dl></div></div>${pickHTML}${acts}`);
}
/* the book slides off the shelf, turns and opens into the card */
function pullOut(sp){
  const id = sp.dataset.k + "@" + sp.dataset.src;
  if (matchMedia("(prefers-reduced-motion: reduce)").matches){ bookSheet(id); return; }
  const r = sp.getBoundingClientRect(), cs = getComputedStyle(sp);
  const ghost = document.createElement("div");
  ghost.className = "ghost";
  ghost.style.cssText = `left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;--c1:${cs.getPropertyValue("--c1")};--c2:${cs.getPropertyValue("--c2")}`;
  document.body.appendChild(ghost);
  sp.style.visibility = "hidden";
  const tx = innerWidth / 2 - (r.left + r.width / 2), ty = innerHeight * .42 - (r.top + r.height / 2);
  ghost.animate([
    { transform: "translate(0,0) rotateY(0deg)", offset: 0 },
    { transform: `translate(0,-${Math.min(60, r.height * .4)}px) rotateY(0deg)`, offset: .28 },
    { transform: `translate(${tx}px,${ty}px) rotateY(-80deg) scale(1.6)`, opacity: 1, offset: .8 },
    { transform: `translate(${tx}px,${ty}px) rotateY(-90deg) scale(1.7)`, opacity: 0 }
  ], { duration: 620, easing: "cubic-bezier(.3,.7,.2,1)" }).onfinish = () => { ghost.remove(); };
  setTimeout(() => { bookSheet(id); }, 430);
  const back = () => { sp.style.visibility = ""; };
  setTimeout(back, 700);
}
function confirmSheet(msg, yes, onYes){
  openSheet(`<h3>${esc(msg)}</h3><p class="lead">This can't be undone.</p><div class="acts"><button class="btn danger" type="button" id="cYes">${esc(yes)}</button><button class="btn" type="button" id="cNo">Keep it</button></div>`);
  $("#cYes").onclick = () => { closeSheet(); onYes(); };
  $("#cNo").onclick = closeSheet;
}

/* ---------------- Add a book (owner) ---------------- */
const COUNTRIES = ["აშშ","დიდი ბრიტანეთი","საფრანგეთი","გერმანია","იტალია","რუსეთი","იაპონია","საქართველო","საბერძნეთი","ავსტრია","ესპანეთი","პორტუგალია","ირლანდია","ნორვეგია","შვედეთი","კოლუმბია","არგენტინა","ჩილე","ბრაზილია","კანადა","ინდოეთი","ჩინეთი","თურქეთი","ისრაელი","ეგვიპტე","ნიგერია"];
const SUBCATS = ["ისტორიული","ფილოსოფიური","ავტობიოგრაფია / მემუარები","დოკუმენტური","შემეცნებითი / სამეცნიერო","სასწავლი","ბიზნესი / ეკონომიკა"];
function addSheet(preset){
  const subs = new Set(SUBCATS); DATA.books.concat(DATA.wishlist).forEach(b => b.subcategory && subs.add(b.subcategory));
  const r = ROOM[preset] || {};
  const cat = r.cat || "მხატვრული";
  openSheet(`<h3>Add a book</h3><p class="lead">It goes straight into the cloud and onto its shelf.</p>
  <form class="form" id="addForm">
    <label class="full">Title<input id="f-title" required placeholder="e.g. დიდი გეტსბი"></label>
    <label class="full">Author<input id="f-author" required placeholder="e.g. ფ. სკოტ ფიცჯერალდი"></label>
    <label>Country<input id="f-country" list="f-countries" placeholder="e.g. აშშ"><datalist id="f-countries">${COUNTRIES.map(c => `<option>${c}</option>`).join("")}</datalist></label>
    <label>Room<select id="f-cat">${KNOWN.map(c => `<option${c === cat ? " selected" : ""}>${c}</option>`).join("")}</select></label>
    <label id="f-subwrap">Subject<input id="f-sub" list="f-subs" placeholder="e.g. ისტორიული"><datalist id="f-subs">${Array.from(subs).map(s => `<option>${esc(s)}</option>`).join("")}</datalist></label>
    <label>Language<select id="f-lang"><option value="ka">ქართული</option><option value="en">English</option><option value="es">Español</option><option value="ru">Русский</option></select></label>
    <label>Volumes<input id="f-vol" type="number" min="1" step="1" value="1" inputmode="numeric"></label>
    <details class="full edf"><summary>Edition details (optional)</summary><div class="form">
      <label>Translator<input id="f-tr" placeholder="e.g. ივანე მაჭავარიანი"></label>
      <label>Publisher<input id="f-pub" placeholder="e.g. პალიტრა L"></label>
      <label>Year<input id="f-year" inputmode="numeric" placeholder="e.g. 2019"></label>
      <label>ISBN<input id="f-isbn" inputmode="numeric" placeholder="978..."></label>
    </div></details>
    <div class="checks"><label><input type="checkbox" id="f-want"${preset === "wishlist" ? " checked" : ""}> Want to buy (not owned yet)</label><label><input type="checkbox" id="f-read"> Already read</label></div>
    <div class="acts full" style="grid-column:1/-1;margin-top:4px"><button class="btn main" type="submit" id="f-go">${cloudReady ? "Add to the library" : "Connecting to the cloud…"}</button><button class="btn" type="button" id="f-cancel">Cancel</button></div>
  </form>`);
  if (!cloudReady) $("#f-go").disabled = true;
  const syncSub = () => { $("#f-subwrap").style.display = $("#f-cat").value === "არამხატვრული" ? "" : "none"; };
  const syncWant = () => { const w = $("#f-want").checked; $("#f-read").disabled = w; if (w) $("#f-read").checked = false; };
  $("#f-cat").onchange = syncSub; $("#f-want").onchange = syncWant; syncSub(); syncWant();
  $("#f-cancel").onclick = closeSheet;
  $("#addForm").onsubmit = e => { e.preventDefault(); addBook(); };
  setTimeout(() => $("#f-title").focus(), 350);
}
/* edit the edition of one card: translator, publisher, year, ISBN, language */
function editSheet(ids){
  const items = DATA.books.concat(DATA.wishlist, DATA.elsewhere).filter(b => ids.includes(b.uid)); if (!items.length) return;
  const b = items[0], v = f => esc(b[f] || "");
  openSheet(`<h3>Edit details</h3><p class="lead">${esc(b.title)} · ${esc(b.author || "")}</p>
  <form class="form" id="edForm">
    <label>Translator<input id="e-tr" value="${v("translator")}"></label>
    <label>Publisher<input id="e-pub" value="${v("publisher")}"></label>
    <label>Year<input id="e-year" inputmode="numeric" value="${v("year")}"></label>
    <label>ISBN<input id="e-isbn" inputmode="numeric" value="${v("isbn")}"></label>
    <label>Language<select id="e-lang"><option value="">Not set</option>${["ka", "en", "ru", "es", "fr", "de", "it"].map(l => `<option value="${l}"${b.lang === l ? " selected" : ""}>${esc(LANG_NAME[l] || l)}</option>`).join("")}</select></label>
    <label>Original title<input id="e-orig" value="${v("origTitle")}" placeholder="e.g. Les Trois Mousquetaires"></label>
    <label>Author in Latin letters<input id="e-alat" value="${v("authorLatin")}" placeholder="e.g. Alexandre Dumas"></label>
    <label>Surname for sorting<input id="e-sur" value="${v("surname")}" placeholder="${esc(surnameOf(b) === "\uffff" ? "" : surnameOf(b))}"></label>
    <label>Date read<input id="e-dread" type="date" value="${v("dateRead")}"></label>
    <label class="full">Note<input id="e-notes" value="${v("notes")}"></label>
    <div class="acts full" style="grid-column:1/-1"><button class="btn main" type="submit">Save</button><button class="btn" type="button" id="e-cancel">Cancel</button></div>
  </form>`);
  $("#e-cancel").onclick = closeSheet;
  $("#edForm").onsubmit = ev => {
    ev.preventDefault();
    const val = { translator: $("#e-tr").value.trim(), publisher: $("#e-pub").value.trim(), year: $("#e-year").value.trim(), isbn: $("#e-isbn").value.trim(), lang: $("#e-lang").value, notes: $("#e-notes").value.trim(),
      origTitle: $("#e-orig").value.trim(), authorLatin: $("#e-alat").value.trim(), surname: $("#e-sur").value.trim(), dateRead: $("#e-dread").value };
    const old = items.map(x => ({ ...x }));
    items.forEach(x => { for (const [f, w] of Object.entries(val)){ if (w) x[f] = w; else delete x[f]; } });
    cloudSave(() => { closeSheet(); refresh(); }, () => items.forEach((x, i) => { for (const f of Object.keys(x)) delete x[f]; Object.assign(x, old[i]); }));
  };
}
function addBook(){
  if (!cloudReady){ toast("Still connecting to the cloud. Try again in a moment.", true); return; }
  const title = $("#f-title").value.trim(), author = $("#f-author").value.trim();
  if (!title || !author) return;
  const want = $("#f-want").checked, cat = $("#f-cat").value;
  const vol = Math.max(1, parseInt($("#f-vol").value, 10) || 1);
  const book = { id: Date.now(), title, author, country: $("#f-country").value.trim(), category: cat,
    subcategory: cat === "არამხატვრული" ? $("#f-sub").value.trim() : "", series: vol > 1 ? `1-${vol}` : "", notes: "",
    lang: $("#f-lang").value, read: (!want && $("#f-read").checked) ? "yes" : "",
    translator: $("#f-tr").value.trim(), publisher: $("#f-pub").value.trim(), year: $("#f-year").value.trim(), isbn: $("#f-isbn").value.trim() };
  book.uid = (want ? "w-" : "b-") + book.id;
  for (const f of ["translator", "publisher", "year", "isbn"]) if (!book[f]) delete book[f];
  book.edWait = true; // shows our designed cover until a real edition is picked or refused
  const list = want ? DATA.wishlist : DATA.books;
  list.push(book);
  renderStats();
  if (!cloudSave(null, () => { const i = list.indexOf(book); if (i >= 0) list.splice(i, 1); refresh(); })) return;
  closeSheet();
  const id = want ? "wishlist" : CAT_ROOM[cat];
  flashKey = bookKey(book);
  go("room/" + id);
  if (location.hash.slice(1) === "room/" + id) openRoom(id);
  lookForEditions(book);
}
let flashKey = "";

/* Real covers for a new book, found in the background after it is saved.
   Open Library and Google Books answer pages from any site. Georgian shops don't,
   so a book with nothing found here keeps edWait and Claude searches them. */
function fetchJSON(url){
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 9000);
  return fetch(url, { signal: ctl.signal }).then(r => r.ok ? r.json() : null).catch(() => null).finally(() => clearTimeout(t));
}
const yearOf = d => (String(d || "").match(/\b(1[5-9]|20)\d\d\b/) || [""])[0];
const norm = x => String(x || "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
const OL_LANG = { en:"eng", ru:"rus", es:"spa", ka:"geo", fr:"fre", de:"ger", it:"ita" };
async function findEditions(b){
  const out = [], seen = new Set(), isbn = String(b.isbn || "").replace(/[^0-9X]/gi, "");
  const add = c => { if (!c.cover || seen.has(c.cover) || (c.isbn && seen.has(c.isbn))) return; seen.add(c.cover); if (c.isbn) seen.add(c.isbn); for (const k of Object.keys(c)) if (!c[k]) delete c[k]; out.push(c); };
  const fromOL = e => ({ publisher: (e.publishers || [])[0], year: yearOf(e.publish_date), translator: (e.translated_by || [])[0], isbn: (e.isbn_13 || e.isbn_10 || [])[0],
    cover: e.covers && e.covers[0] > 0 ? `https://covers.openlibrary.org/b/id/${e.covers[0]}-L.jpg` : "", url: e.key ? "https://openlibrary.org" + e.key : "" });
  const pubFirst = (a, z) => { const p = String(b.publisher || "").toLowerCase().split(/\s+/)[0]; const m = x => p && String(x.publisher || "").toLowerCase().includes(p) ? 0 : 1; return m(a) - m(z) || (+z.year || 0) - (+a.year || 0); };
  // 1. the exact ISBN he typed
  if (isbn){
    const e = await fetchJSON(`https://openlibrary.org/isbn/${isbn}.json`);
    if (e) add(fromOL(e));
  }
  // 2. editions of the same work, in the book's language
  const T = b.origTitle || b.title, A = b.authorLatin || b.author;
  const s = await fetchJSON(`https://openlibrary.org/search.json?title=${encodeURIComponent(T)}&author=${encodeURIComponent(A)}&limit=1&fields=key`);
  const w = s && s.docs && s.docs[0] && s.docs[0].key;
  if (w){
    const eds = await fetchJSON(`https://openlibrary.org${w}/editions.json?limit=200`);
    const L = OL_LANG[b.lang];
    ((eds && eds.entries) || []).filter(e => e.covers && e.covers[0] > 0 && (!L || (e.languages || []).some(l => l.key === "/languages/" + L)))
      .map(fromOL).sort(pubFirst).slice(0, 4).forEach(add);
  }
  // 3. Google Books, when it answers
  if (out.length < 4){
    const q = isbn ? "isbn:" + isbn : `intitle:${T} inauthor:${A}`;
    const g = await fetchJSON(`https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(q)}&maxResults=8&printType=books${b.lang ? "&langRestrict=" + b.lang : ""}`);
    ((g && g.items) || []).map(it => { const v = it.volumeInfo || {}, img = (v.imageLinks || {}).thumbnail || "";
      return { t: v.title, publisher: v.publisher, year: yearOf(v.publishedDate), isbn: ((v.industryIdentifiers || []).find(x => x.type === "ISBN_13") || {}).identifier,
        cover: img.replace(/^http:/, "https:").replace(/&edge=curl/, ""), url: v.infoLink ? v.infoLink.replace(/^http:/, "https:") : "" }; })
      .filter(c => c.t && (norm(c.t).includes(norm(T).slice(0, 8)) || norm(T).includes(norm(c.t).slice(0, 8)))).map(c => (delete c.t, c))
      .sort(pubFirst).forEach(c => out.length < 5 && add(c));
  }
  return out.slice(0, 5);
}
async function lookForEditions(book){
  if (!ownerOk) return;
  const r0 = cloudRev; // the add itself is still saving
  const list = await findEditions(book).catch(() => []);
  if (!list.length) return;
  for (let i = 0; i < 30 && cloudRev <= r0; i++) await new Promise(r => setTimeout(r, 500));
  const live = DATA.books.concat(DATA.wishlist).find(x => x.uid === book.uid);
  if (!live || live.edPick || live.cover || cloudRev <= r0) return;
  live.edChoices = list;
  cloudSave(() => renderPickList(), () => { delete live.edChoices; }, `Found ${list.length} real ${list.length === 1 ? "cover" : "covers"} for ${live.title}. Open the book to pick yours.`);
}
/* a cover photo that fails to load turns into our designed cover */
window.ownSwap = img => { const box = img.closest(".cover"), own = box && box.dataset.own; if (own){ box.outerHTML = own; fitOwn($("#sheet")); } else img.remove(); };

/* ---------------- Cloud (Firebase) ---------------- */
const FIREBASE_CONFIG = {
  apiKey: "AIzaSyD5PqoK4YNK5sykfWNLDFfjOfuaUhVINm8",
  authDomain: "library-120306.firebaseapp.com",
  projectId: "library-120306",
  storageBucket: "library-120306.firebasestorage.app",
  messagingSenderId: "299762248575",
  appId: "1:299762248575:web:d0b0f0427fca54c9e8084a"
};
/* the owner is recognised by a fingerprint (SHA-256) of the account address, so the address
   itself is not in the public page code. The database rules do the real check. */
const OWNER_HASH = "b89ff8c4d6553edafeacf8f38047403ea439298b00f0d88bea48b7107a295106";
let ownerOk = false;
async function isOwner(user){
  if (!user || !user.email || !crypto.subtle) return false;
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(user.email.trim().toLowerCase()));
  return Array.from(new Uint8Array(buf)).map(x => x.toString(16).padStart(2, "0")).join("") === OWNER_HASH;
}
let db = null, auth = null, docRef = null, cloudReady = false, cloudAvailable = false;
function payload(){ return { books: DATA.books, wishlist: DATA.wishlist, elsewhere: DATA.elsewhere, penguin: DATA.penguin, updatedAt: Date.now() }; }
/* The library is one document. A save from a page that hasn't received the
   live copy yet would overwrite newer books, so saves wait for it. */
/* Saves never overwrite a newer copy: each save checks the revision it started from
   inside a transaction. If another device saved first, this save is refused and the
   page reloads the latest library instead of wiping the other change. */
let cloudRev = 0;
function cloudSave(onOk, onFail, okMsg){
  if (!docRef || !cloudReady){ toast("Still connecting to the cloud. Try again in a moment.", true); onFail && onFail(); return false; }
  ensureUids();
  const base = cloudRev, body = payload();
  db.runTransaction(async t => {
    const snap = await t.get(docRef);
    const cur = snap.exists ? (snap.data().rev || 0) : 0;
    if (cur !== base) throw { code: "stale" };
    t.set(docRef, Object.assign(body, { rev: base + 1 }));
  }).then(() => { cloudRev = base + 1; toast(okMsg || "Saved to the cloud"); })
    .catch(e => {
      onFail && onFail(); refresh();
      toast(e && e.code === "stale" ? "The library changed on another device. I loaded the latest copy, so please try again." : "Couldn't save (" + ((e && e.code) || "error") + ")", true);
    });
  if (onOk) onOk(); // update the page at once; undone above if the save is refused
  return true;
}
function applyCloud(d, fromServer){
  if (fromServer) store.set("lib-last", { books: d.books, wishlist: d.wishlist, elsewhere: d.elsewhere, penguin: d.penguin, rev: d.rev || 0, at: Date.now() });
  DATA.books = d.books || []; DATA.wishlist = d.wishlist || []; DATA.elsewhere = d.elsewhere || [];
  DATA.penguin = d.penguin || { classic: [], modern: [] };
  ensureUids();
  if (fromServer){ cloudReady = true; cloudRev = d.rev || 0; }
  $("#syncNote").textContent = (fromServer ? "Live from the cloud" : "Showing the saved copy") + " · version 21";
  $$(".dot").forEach(x => x.classList.toggle("live", fromServer || cloudReady));
  const fb = $("#f-go"); if (fb && cloudReady){ fb.disabled = false; fb.textContent = "Add to the library"; }
  refresh();
}
function refresh(){
  renderStats();
  if (state.route === "reception") renderReception();
  if (state.route === "room") { renderRoom(); runFlash(); }
}
function runFlash(){
  if (!flashKey) return;
  const key = flashKey; flashKey = "";
  // wait for the room to finish appearing, then glide to the shelf and light the book up
  setTimeout(() => {
    const s = $(`#bays .spine[data-k="${CSS.escape(key)}"], #bays .li[data-k="${CSS.escape(key)}"]`);
    if (!s) return;
    $$("#bays .spine.found").forEach(x => x.classList.remove("found"));
    const bay = s.closest(".bay");
    const plaque = bay && bay.querySelector(".plate span:last-of-type");
    if (bay) bay.classList.add("finding-bay");
    setTimeout(() => bay && bay.classList.remove("finding-bay"), 3200);
    document.body.classList.add("finding");
    s.scrollIntoView({ behavior:"smooth", block:"center", inline:"center" });
    s.classList.add("found");
    const tag = document.createElement("span"); tag.className = "found-tag"; tag.textContent = "Here it is";
    s.appendChild(tag);
    if (plaque) toast(`On the ${plaque.textContent.trim()} shelf`);
    setTimeout(() => { document.body.classList.remove("finding"); }, 3200);
    setTimeout(() => { s.classList.remove("found"); tag.remove(); }, 6500);
  }, 650);
}
async function updateAuth(user){
  const owner = await isOwner(user); ownerOk = owner;
  document.body.classList.toggle("can-edit", owner);
  $$(".authlbl").forEach(l => l.textContent = owner ? "Signed in" : user ? "Wrong account" : "Sign in");
  if (state.route === "reception") renderPickList();
}
function initFirebase(){
  if (typeof firebase === "undefined" || !firebase.initializeApp){
    $$(".authlbl").forEach(l => l.textContent = "Read only");
    return;
  }
  try {
    firebase.initializeApp(FIREBASE_CONFIG);
    db = firebase.firestore();
    try { db.enablePersistence({ synchronizeTabs: true }).catch(() => {}); } catch(e){}
    auth = firebase.auth();
    docRef = db.collection("library").doc("main");
    cloudAvailable = true;
    docRef.onSnapshot({ includeMetadataChanges: true },
      snap => { if (snap.exists) applyCloud(snap.data(), !snap.metadata.fromCache); },
      err => console.warn("cloud:", err && err.message));
    auth.onAuthStateChanged(updateAuth);
    auth.getRedirectResult().catch(() => {});
  } catch(e){ console.warn("firebase init failed", e); }
}
function signInOut(){
  if (!auth){ toast("Sign-in works on the live site", true); return; }
  // a Home Screen app on iPhone can't open the Google window; Safari itself can
  if (!auth.currentUser && navigator.standalone){ toast("To sign in, open the library in Safari once, sign in there, then come back.", true); }
  if (auth.currentUser){ auth.signOut(); toast("Signed out"); return; }
  const prov = new firebase.auth.GoogleAuthProvider();
  prov.setCustomParameters({ prompt: "select_account" });
  auth.signInWithPopup(prov).catch(e => {
    const code = (e && e.code) || "";
    if (/popup-blocked|operation-not-supported|web-storage-unsupported/.test(code)) return auth.signInWithRedirect(prov);
    if (/popup-closed|cancelled-popup/.test(code)) return;
    toast("Sign-in failed (" + code + "). Try opening the site in Safari or Chrome.", true);
  });
}

/* ---------------- Toast & tooltip ---------------- */
let tt = 0;
function toast(msg, bad){ const t = $("#toast"); t.textContent = msg; t.classList.toggle("bad", !!bad); t.classList.add("on"); clearTimeout(tt); tt = setTimeout(() => t.classList.remove("on"), 2800); }
function showTip(s){
  if (matchMedia("(hover: none)").matches) return;
  const r = s.getBoundingClientRect(), tip = $("#tip");
  tip.innerHTML = `<b>${esc(s.dataset.t)}</b>${esc(s.dataset.a || "")}`;
  tip.style.left = Math.min(innerWidth - 160, Math.max(160, r.left + r.width / 2)) + "px"; tip.style.top = r.top + "px"; tip.classList.add("on");
}
function hideTip(){ $("#tip").classList.remove("on"); }

/* ---------------- Events ---------------- */
document.addEventListener("click", e => {
  const g = e.target.closest("[data-go]"); if (g){ e.preventDefault(); go(g.dataset.go); return; }
  const sp = e.target.closest(".spine"); if (sp){ hideTip(); pullOut(sp); return; }
  const op = e.target.closest("[data-open]"); if (op){ bookSheet(op.dataset.open); return; }
  const chip = e.target.closest("[data-bay]"); if (chip){ const el = document.getElementById(chip.dataset.bay); if (el) el.scrollIntoView({ behavior:"smooth", block:"start" }); return; }
  const vw = e.target.closest("[data-view]"); if (vw){ state.view = vw.dataset.view; store.set("lib-view", state.view); $$("#viewSeg button").forEach(b => b.setAttribute("aria-pressed", b.dataset.view === state.view ? "true" : "false")); renderRoom(); return; }
  const rf = e.target.closest("[data-rf]"); if (rf){ state.rf = rf.dataset.rf; $$("#readSeg button").forEach(b => b.setAttribute("aria-pressed", b === rf ? "true" : "false")); applyRoomFilter(); return; }
  const sh = e.target.closest("[data-shelf]"); if (sh){ flashKey = sh.dataset.shelf; closeSheet(); const id = sh.dataset.room; if (location.hash.slice(1) === "room/" + id){ renderRoom(); runFlash(); } else go("room/" + id); return; }
  const tg = e.target.closest("[data-toggle]"); if (tg){
    if (!document.body.classList.contains("can-edit")) return;
    const ids = tg.dataset.toggle.split(","); const mine = DATA.books.filter(b => ids.includes(b.uid));
    const cur = mine.some(isRead); const old = mine.map(b => b.read);
    mine.forEach(b => b.read = cur ? "" : "yes");
    cloudSave(() => { closeSheet(); refresh(); }, () => mine.forEach((b, i) => b.read = old[i]));
    return;
  }
  const del = e.target.closest("[data-del]"); if (del){
    if (!document.body.classList.contains("can-edit")) return;
    const ids = del.dataset.del.split(",");
    confirmSheet(ids.length > 1 ? "Remove this set from the library?" : "Remove this copy from the library?", "Remove", () => {
      const before = { books: DATA.books, wishlist: DATA.wishlist, elsewhere: DATA.elsewhere };
      for (const k of ["books", "wishlist", "elsewhere"]) DATA[k] = DATA[k].filter(b => !ids.includes(b.uid));
      cloudSave(() => refresh(), () => Object.assign(DATA, before));
    });
    return;
  }
  const pk = e.target.closest("[data-pick]"); if (pk){
    if (!document.body.classList.contains("can-edit")) return;
    const all = DATA.books.concat(DATA.wishlist, DATA.elsewhere);
    const c = (choicesFor(all.find(x => x.uid === pk.dataset.cu)) || [])[+pk.dataset.pick]; if (!c) return;
    const ids = pk.dataset.uids.split(","), items = all.filter(x => ids.includes(x.uid));
    const old = items.map(x => ({ ...x }));
    items.forEach(x => { for (const k of ["publisher", "year", "translator", "isbn", "cover", "pages", "binding"]) if (c[k]) x[k] = c[k]; if (c.url){ x.buyUrl = c.url; x.buyName = /penguin/.test(c.url) ? "Penguin" : /akti/.test(c.url) ? "Akti" : /palitral/.test(c.url) ? "Palitra L" : /agorabooks/.test(c.url) ? "Agora Books" : /openlibrary/.test(c.url) ? "Open Library" : /google/.test(c.url) ? "Google Books" : "Biblusi"; } delete x.edWait; delete x.edChoices; });
    cloudSave(() => { toast("Edition saved"); closeSheet(); refresh(); }, () => items.forEach((x, i) => { for (const f of Object.keys(x)) delete x[f]; Object.assign(x, old[i]); }));
    return;
  }
  const ep = e.target.closest("[data-edpick]"); if (ep){
    if (!document.body.classList.contains("can-edit")) return;
    const ids = ep.dataset.uids.split(","), items = DATA.books.concat(DATA.wishlist).filter(x => ids.includes(x.uid)), v = ep.dataset.edpick;
    const old = items.map(x => ({ ...x }));
    items.forEach(x => { x.edPick = v; delete x.edWait; delete x.edChoices; });
    cloudSave(() => { toast("Saved: this one keeps our own cover"); const p = ep.closest("#sheet .pick"); if (p) p.remove(); renderPickList(); }, () => items.forEach((x, i) => { for (const f of Object.keys(x)) delete x[f]; Object.assign(x, old[i]); }));
    return;
  }
  const np = e.target.closest("[data-nopick]"); if (np){ const m = store.get("lib-nopick", {}); m[np.dataset.nopick] = 1; store.set("lib-nopick", m); np.closest(".pick").remove(); toast("Got it. Use Edit details to type yours in."); return; }
  if (e.target.closest("[data-pqall]")){ const box = $("#picklist"); box.dataset.all = box.dataset.all === "1" ? "" : "1"; renderPickList(); return; }
  const ed = e.target.closest("[data-edit]"); if (ed){ if (document.body.classList.contains("can-edit")) editSheet(ed.dataset.edit.split(",")); return; }
  if (e.target.closest(".auth")){ signInOut(); return; }
  if (e.target.closest("#fab")){ addSheet(state.route === "room" ? state.room : null); return; }
  if (e.target === $("#scrim") || e.target.closest("[data-close]")) closeSheet();
});
document.addEventListener("mouseover", e => { const s = e.target.closest(".spine"); if (s) showTip(s); });
document.addEventListener("mouseout", e => { if (e.target.closest(".spine")) hideTip(); });
addEventListener("scroll", hideTip, { passive: true });
// no pinch or double-tap zoom on phones and iPads (it showed a half-black page)
["gesturestart", "gesturechange"].forEach(ev => document.addEventListener(ev, e => e.preventDefault(), { passive: false }));
document.addEventListener("touchmove", e => { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });
// one fixed shade over the 3D hall that deepens as you scroll, so nothing tints in bands
const shadeEl = $("#hallshade");
function setShade(){ if (!shadeEl) return; const k = Math.min(1, scrollY / (innerHeight * .9)); shadeEl.style.opacity = String(.32 + k * .6); }
addEventListener("scroll", setShade, { passive: true }); setShade();
const setScrolled = () => document.body.classList.toggle("scrolled", scrollY > 24);
addEventListener("scroll", setScrolled, { passive: true }); setScrolled();
document.addEventListener("keydown", e => {
  if (e.key === "Escape"){ closeSheet(); return; }
  if (e.key === "/" && !/input|textarea|select/i.test(document.activeElement.tagName)){
    e.preventDefault();
    if (state.route === "room") $("#roomq").focus(); else { go("reception"); setTimeout(() => $("#askq").focus(), 80); }
  }
});
$("#askq").addEventListener("input", doSearch);
$("#roomq").addEventListener("input", e => { state.rq = e.target.value; applyRoomFilter(); });
$(".door-hit").addEventListener("keydown", e => { if (e.key === "Enter") openDoors(); });
let rz = 0;
const ro = new ResizeObserver(() => { clearTimeout(rz); rz = setTimeout(() => { if (state.route === "room" && Math.abs($("#bays").clientWidth - _bayW) > 30) renderRoom(); }, 150); });
ro.observe(document.body);
addEventListener("hashchange", route);

/* ---------------- Boot ---------------- */
paintStars();
fitScene();
/* loader: the page shows as soon as the first view is drawn. Only the street waits a
   moment for the 3D scene (never more than 2.5 s); the drawn street shows meanwhile. */
const loaded = () => document.documentElement.classList.add("loaded");
addEventListener("scene-ready", () => { route(); setTimeout(loaded, 150); });
addEventListener("scene-failed", () => { document.documentElement.classList.add("no-gl"); loaded(); });
requestAnimationFrame(() => { if ((location.hash.slice(1) || "street") !== "street") loaded(); });
setTimeout(loaded, 2500);
setTimeout(() => { if (!window.LibScene) document.documentElement.classList.add("no-gl"); }, 12000);
/* swipe up or scroll on the street to walk in */
let ty = null;
addEventListener("wheel", e => { if (state.route === "street" && e.deltaY > 30 && !$("#street").classList.contains("walking")) openDoors(); }, { passive: true });
addEventListener("touchstart", e => { ty = e.touches[0].clientY; }, { passive: true });
addEventListener("touchend", e => { if (state.route === "street" && ty != null && ty - e.changedTouches[0].clientY > 60 && !$("#street").classList.contains("walking")) openDoors(); ty = null; }, { passive: true });
renderStats();
route();
addEventListener("load", initFirebase, { once: true });
if ("serviceWorker" in navigator && location.protocol === "https:" && !/claude|claudeusercontent/.test(location.hostname)){
  addEventListener("load", () => navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).then(r => r.update()).catch(() => {}));
  // when a new version of the site arrives, reload once so it shows straight away
  let reloaded = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => { if (reloaded || !navigator.serviceWorker.controller) return; reloaded = true; location.reload(); });
}
}
