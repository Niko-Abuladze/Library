/* ================================================================
   Niko's Library: 3D street and lobby (three.js, self-hosted)
   Exposes window.LibScene = { showStreet, showLobby, pause, enter }
   Falls back to the flat SVG street if WebGL is not available.
   ================================================================ */
import * as THREE from "./vendor/three.module.min.js";
import { EffectComposer } from "./vendor/EffectComposer.js";
import { RenderPass } from "./vendor/RenderPass.js";
import { UnrealBloomPass } from "./vendor/UnrealBloomPass.js";
import { OutputPass } from "./vendor/OutputPass.js";
import { ShaderPass } from "./vendor/ShaderPass.js";
import { RoomEnvironment } from "./vendor/RoomEnvironment.js";

const canvas = document.getElementById("gl");
const phone = Math.min(innerWidth, innerHeight) < 700;
const lowPower = phone || (navigator.hardwareConcurrency || 4) <= 4;

let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: !lowPower, powerPreference: "high-performance" });
} catch (e) { fail(e); }

function fail(e){
  console.warn("3D unavailable, using flat street", e);
  document.documentElement.classList.add("no-gl");
  window.dispatchEvent(new Event("scene-failed"));
  throw e || new Error("no webgl");
}
if (!renderer || !renderer.getContext()) fail();

renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = .92;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = !lowPower;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const pmrem = new THREE.PMREMGenerator(renderer);
const envTex = pmrem.fromScene(new RoomEnvironment(), .04).texture;

/* ---------------- helpers ---------------- */
const rand = (() => { let s = 1234567; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
function canvasTex(w, h, draw, repeat){
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  draw(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  if (repeat){ t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
  return t;
}
function noise(g, w, h, a, dark){
  const img = g.getImageData(0, 0, w, h), d = img.data;
  for (let i = 0; i < d.length; i += 4){ const n = (rand() - .5) * a; d[i] += n; d[i+1] += n; d[i+2] += n * (dark ? 1 : .9); }
  g.putImageData(img, 0, 0);
}
const box = (w, h, d, mat, x, y, z, parent) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; (parent || this_).add(m); return m; };
let this_;
const ease = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const lerp = (a, b, t) => a + (b - a) * t;

/* ---------------- textures ---------------- */
const stoneTex = canvasTex(1024, 1024, (g, w, h) => {
  g.fillStyle = "#d8cbac"; g.fillRect(0, 0, w, h);
  // soft mottling instead of per-pixel speckle, so the stone reads smooth up close
  for (let i = 0; i < 260; i++){ const x = rand() * w, y = rand() * h, r = 20 + rand() * 90; const gr = g.createRadialGradient(x, y, 0, x, y, r); const a = rand() * .07; gr.addColorStop(0, rand() < .5 ? `rgba(120,96,60,${a})` : `rgba(255,248,230,${a})`); gr.addColorStop(1, "rgba(0,0,0,0)"); g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2); }
  noise(g, w, h, 7);
  for (let y = 0; y <= h; y += 128){
    const off = (y / 128) % 2 ? 0 : 128;
    g.strokeStyle = "rgba(90,72,44,.30)"; g.lineWidth = 3; g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke();
    g.strokeStyle = "rgba(255,250,235,.25)"; g.lineWidth = 1.5; g.beginPath(); g.moveTo(0, y + 3); g.lineTo(w, y + 3); g.stroke();
    for (let x = off; x <= w; x += 256){ g.strokeStyle = "rgba(90,72,44,.30)"; g.lineWidth = 3; g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + 128); g.stroke(); } }
}, [4, 4]);
const smoothStone = canvasTex(512, 512, (g, w, h) => { g.fillStyle = "#e2d6ba"; g.fillRect(0, 0, w, h); for (let i = 0; i < 90; i++){ const x = rand() * w, y = rand() * h, r = 20 + rand() * 60; const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, `rgba(120,100,70,${rand() * .05})`); gr.addColorStop(1, "rgba(0,0,0,0)"); g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2); } noise(g, w, h, 5); }, [2, 2]);
const asphalt = canvasTex(512, 512, (g, w, h) => { g.fillStyle = "#1c1d22"; g.fillRect(0, 0, w, h); noise(g, w, h, 14, true);
  for (let i = 0; i < 18; i++){ g.fillStyle = `rgba(0,0,0,${.15 + rand() * .2})`; g.beginPath(); g.ellipse(rand() * w, rand() * h, 20 + rand() * 60, 6 + rand() * 20, rand() * 3, 0, 7); g.fill(); } }, [14, 2]);
const pavers = canvasTex(512, 512, (g, w, h) => { g.fillStyle = "#6d6558"; g.fillRect(0, 0, w, h); noise(g, w, h, 12);
  g.strokeStyle = "rgba(30,26,20,.55)"; g.lineWidth = 3;
  for (let i = 0; i <= 8; i++){ g.beginPath(); g.moveTo(i * 64, 0); g.lineTo(i * 64, h); g.stroke(); g.beginPath(); g.moveTo(0, i * 64); g.lineTo(w, i * 64); g.stroke(); } }, [6, 3]);
const grass = canvasTex(256, 256, (g, w, h) => { g.fillStyle = "#18241a"; g.fillRect(0, 0, w, h); noise(g, w, h, 16, true); }, [20, 20]);
const glowTex = canvasTex(128, 128, (g, w, h) => { const r = g.createRadialGradient(64, 64, 0, 64, 64, 64); r.addColorStop(0, "rgba(255,214,150,1)"); r.addColorStop(.25, "rgba(255,180,90,.45)"); r.addColorStop(1, "rgba(255,160,60,0)"); g.fillStyle = r; g.fillRect(0, 0, w, h); });
function windowTex(seed){
  return canvasTex(256, 512, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, "#ffe2a6"); gr.addColorStop(.6, "#ffb85a"); gr.addColorStop(1, "#e08a35");
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    const cols = ["#5a2418", "#2b3a52", "#2e4a33", "#6e4a1e", "#4a2a5a", "#7a5a30", "#3b2a1a"];
    for (let y = 70; y < h; y += 78){
      let x = 6;
      while (x < w - 8){ const bw = 6 + rand() * 12, bh = 40 + rand() * 26; g.fillStyle = cols[(rand() * cols.length) | 0]; g.globalAlpha = .55 + rand() * .3; g.fillRect(x, y - bh, bw, bh); x += bw + 1 + (rand() < .08 ? 10 : 0); }
      g.globalAlpha = .8; g.fillStyle = "#3a200c"; g.fillRect(0, y, w, 6); g.globalAlpha = 1;
    }
    const v = g.createRadialGradient(w / 2, h * .45, 20, w / 2, h * .45, h * .7); v.addColorStop(0, "rgba(255,240,200,.25)"); v.addColorStop(1, "rgba(60,30,10,.35)"); g.fillStyle = v; g.fillRect(0, 0, w, h);
  });
}
const winTexA = windowTex(1), winTexB = windowTex(2);

/* ---------------- shared materials ---------------- */
const M = {
  stone: new THREE.MeshStandardMaterial({ color: 0xffffff, map: stoneTex, bumpMap: stoneTex, bumpScale: .6, roughness: .88 }),
  trim: new THREE.MeshStandardMaterial({ color: 0xfff6e6, map: smoothStone, roughness: .7 }),
  stepStone: new THREE.MeshStandardMaterial({ color: 0xcfc2a4, map: smoothStone, roughness: .8 }),
  dark: new THREE.MeshStandardMaterial({ color: 0x1a120b, roughness: .9 }),
  wood: new THREE.MeshStandardMaterial({ color: 0x5a3219, roughness: .55 }),
  brass: new THREE.MeshStandardMaterial({ color: 0xd4ad62, metalness: .9, roughness: .28 }),
  iron: new THREE.MeshStandardMaterial({ color: 0x14161a, metalness: .6, roughness: .45 }),
  copper: new THREE.MeshStandardMaterial({ color: 0x4f8a76, metalness: .45, roughness: .45 }),
  leaf: new THREE.MeshStandardMaterial({ color: 0x23402a, roughness: 1, flatShading: true }),
  leaf2: new THREE.MeshStandardMaterial({ color: 0x2c4d30, roughness: 1, flatShading: true }),
  bark: new THREE.MeshStandardMaterial({ color: 0x2e2117, roughness: 1 }),
  glassWarm: new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xffc777, emissiveIntensity: 2.2 }),
  hedge: new THREE.MeshStandardMaterial({ color: 0x1d3322, roughness: 1, flatShading: true }),
};

/* ================================================================
   STREET
   ================================================================ */
const street = new THREE.Scene();
this_ = street;
street.fog = new THREE.FogExp2(0x0c1328, .011);
street.environment = envTex;
street.environmentIntensity = .25;

// sky dome with gradient + stars
{
  const sky = new THREE.Mesh(new THREE.SphereGeometry(400, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: new THREE.Color(0x050914) }, mid: { value: new THREE.Color(0x101a3a) }, hor: { value: new THREE.Color(0x3a2a4a) } },
    vertexShader: "varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }",
    fragmentShader: "uniform vec3 top; uniform vec3 mid; uniform vec3 hor; varying vec3 vP; void main(){ float h = vP.y; vec3 c = mix(hor, mid, smoothstep(-.02,.18,h)); c = mix(c, top, smoothstep(.18,.7,h)); gl_FragColor = vec4(c,1.); }"
  }));
  street.add(sky);
  const n = 1400, pos = new Float32Array(n * 3), sz = new Float32Array(n);
  for (let i = 0; i < n; i++){ const th = rand() * Math.PI * 2, ph = Math.acos(rand() * .92), r = 380; pos[i*3] = r * Math.sin(ph) * Math.cos(th); pos[i*3+1] = r * Math.cos(ph) + 10; pos[i*3+2] = r * Math.sin(ph) * Math.sin(th); sz[i] = .6 + rand() * 1.8; }
  const sg = new THREE.BufferGeometry(); sg.setAttribute("position", new THREE.BufferAttribute(pos, 3)); sg.setAttribute("size", new THREE.BufferAttribute(sz, 1));
  const stars = new THREE.Points(sg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, fog: false, uniforms: { t: { value: 0 } },
    vertexShader: "attribute float size; uniform float t; varying float a; void main(){ vec4 mv = modelViewMatrix*vec4(position,1.); a = .55+.45*sin(t*1.5+position.x*.37+position.z*.11); gl_PointSize = size*(1.+.0*a); gl_Position = projectionMatrix*mv; }",
    fragmentShader: "varying float a; void main(){ float d = length(gl_PointCoord-.5); if(d>.5) discard; gl_FragColor = vec4(vec3(1.,.97,.9), (1.-d*2.)*a); }" }));
  street.add(stars); street.userData.stars = stars;
  // moon
  const moon = new THREE.Mesh(new THREE.CircleGeometry(9, 48), new THREE.MeshBasicMaterial({ color: 0xfff4d8, fog: false }));
  moon.position.set(120, 120, -260); moon.lookAt(0, 0, 0); street.add(moon);
  const mg = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xcfd8ff, transparent: true, opacity: .55, depthWrite: false, fog: false }));
  mg.scale.set(55, 55, 1); mg.position.copy(moon.position); street.add(mg);
}

// lights
street.add(new THREE.HemisphereLight(0x7d93d6, 0x241a12, .8));
const moonLight = new THREE.DirectionalLight(0xb9c6ff, 1.0);
moonLight.position.set(-40, 60, 40); moonLight.castShadow = true;
moonLight.shadow.mapSize.set(2048, 2048);
Object.assign(moonLight.shadow.camera, { left: -40, right: 40, top: 40, bottom: -20, near: 1, far: 200 });
moonLight.shadow.bias = -.0004;
street.add(moonLight);

// ground, plaza, road
{
  const g = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshStandardMaterial({ map: grass, roughness: 1 }));
  g.rotation.x = -Math.PI / 2; g.receiveShadow = true; street.add(g);
  const plaza = new THREE.Mesh(new THREE.PlaneGeometry(36, 12), new THREE.MeshStandardMaterial({ map: pavers, roughness: .85, color: 0xb8ad9a }));
  plaza.rotation.x = -Math.PI / 2; plaza.position.set(0, .02, 16); plaza.receiveShadow = true; street.add(plaza);
  const walk = new THREE.Mesh(new THREE.PlaneGeometry(400, 2.4), new THREE.MeshStandardMaterial({ map: pavers, roughness: .9, color: 0x8f877a }));
  walk.rotation.x = -Math.PI / 2; walk.position.set(0, .05, 23.2); walk.receiveShadow = true; street.add(walk);
  const walk2 = walk.clone(); walk2.position.z = 34.8; street.add(walk2);
  const road = new THREE.Mesh(new THREE.PlaneGeometry(400, 9.2), new THREE.MeshStandardMaterial({ map: asphalt, roughness: .38, metalness: .15 }));
  road.rotation.x = -Math.PI / 2; road.position.set(0, .03, 29); road.receiveShadow = true; street.add(road);
  const curb = new THREE.MeshStandardMaterial({ color: 0x9a9184, roughness: .8 });
  box(400, .18, .25, curb, 0, .09, 24.45); box(400, .18, .25, curb, 0, .09, 33.55);
  const lineM = new THREE.MeshStandardMaterial({ color: 0xd9d2bd, roughness: .6, emissive: 0x2a2618 });
  for (let x = -200; x < 200; x += 6){ if (Math.abs(x) < 6) continue; const l = new THREE.Mesh(new THREE.PlaneGeometry(3, .16), lineM); l.rotation.x = -Math.PI / 2; l.position.set(x, .045, 29); street.add(l); }
  for (let i = -4; i <= 4; i++){ const z = new THREE.Mesh(new THREE.PlaneGeometry(.55, 8.4), lineM); z.rotation.x = -Math.PI / 2; z.position.set(i * 1.1, .046, 29); street.add(z); }
  // plaza flower beds / hedges
  for (const s of [-1, 1]){
    const hg = new THREE.Mesh(new THREE.BoxGeometry(9, .9, 1.2, 6, 2, 2), M.hedge); hg.position.set(s * 13.5, .45, 21); hg.castShadow = true; street.add(hg);
    const hg2 = hg.clone(); hg2.scale.set(.5, 1, 1); hg2.rotation.y = Math.PI / 2; hg2.position.set(s * 17.4, .45, 17); street.add(hg2);
  }
}

// the building
const doors = { l: null, r: null };
const portal = { rt: new THREE.WebGLRenderTarget(560, 1000, { type: THREE.HalfFloatType }), cam: new THREE.PerspectiveCamera(56, 2.8 / 5, .1, 200), mesh: null, ready: false };
portal.cam.position.set(0, 3.0, 21.6); portal.cam.lookAt(0, 3.2, -8);
function renderPortal(){
  if (!lobby) return;
  portal.cam.position.x = THREE.MathUtils.clamp(cam.position.x * .04, -.6, .6);
  portal.cam.lookAt(0, 3.2, -8);
  renderer.setRenderTarget(portal.rt); renderer.render(lobby, portal.cam); renderer.setRenderTarget(null);
  portal.ready = true;
}
{
  const B = new THREE.Group(); street.add(B); this_ = B;
  // podium & steps
  box(32, 1.5, 17.5, M.stepStone, 0, .75, 1.75);
  for (let i = 0; i < 6; i++) box(21 - i * .2, .25, .45, M.stepStone, 0, .125 + i * .25, 13.1 - i * .45);
  for (const s of [-1, 1]) box(1.6, 1.9, 3.2, M.trim, s * 11.2, .95, 11.6);
  // main block
  box(28, 10.5, 12, M.stone, 0, 6.75, 0);
  box(28.8, .7, 12.8, M.trim, 0, 12.35, 0);            // cornice
  box(28.2, .3, 12.2, M.trim, 0, 1.65, 0);             // base band
  box(28.2, .25, 12.2, M.trim, 0, 7.05, 0);            // string course between floors
  box(27.6, 1, 11.6, M.stone, 0, 13.2, 0);            // attic parapet
  box(28.2, .25, 12, M.trim, 0, 13.8, 0);
  // windows: [x, y, w, h]
  const wins = [[-11.6, 2.4, 2.3, 4.2], [11.6, 2.4, 2.3, 4.2], [-11.6, 8, 2.3, 3.6], [11.6, 8, 2.3, 3.6],
                [-5.9, 2.4, 1.9, 4], [5.9, 2.4, 1.9, 4], [-5.9, 8, 1.9, 2.4], [5.9, 8, 1.9, 2.4]];
  wins.forEach(([x, y, w, h], i) => {
    const r = w / 2;
    const sh = new THREE.Shape(); sh.moveTo(-r, 0); sh.lineTo(-r, h - r); sh.absarc(0, h - r, r, Math.PI, 0, true); sh.lineTo(r, 0); sh.lineTo(-r, 0);
    const mat = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xffffff, emissiveMap: i % 2 ? winTexA : winTexB, emissiveIntensity: 1.25 + rand() * .4 });
    const geo = new THREE.ShapeGeometry(sh, 24);
    const uv = geo.attributes.uv; for (let k = 0; k < uv.count; k++){ uv.setXY(k, (uv.getX(k) + r) / w, uv.getY(k) / h); }
    const glass = new THREE.Mesh(geo, mat); glass.position.set(x, y, 6.02); B.add(glass);
    // surround
    const outer = new THREE.Shape(); const R = r + .28; outer.moveTo(-R, -.2); outer.lineTo(-R, h - r); outer.absarc(0, h - r, R, Math.PI, 0, true); outer.lineTo(R, -.2); outer.lineTo(-R, -.2);
    outer.holes.push(sh);
    const fr = new THREE.Mesh(new THREE.ExtrudeGeometry(outer, { depth: .22, bevelEnabled: false, curveSegments: 24 }), M.trim); fr.position.set(x, y, 5.95); fr.castShadow = true; B.add(fr);
    // mullions
    box(.08, h - .1, .06, M.dark, x, y + (h - .1) / 2, 6.06, B);
    for (let k = 1; k < 3; k++) box(w - .05, .07, .06, M.dark, x, y + (h - r) * k / 3, 6.06, B);
    box(w + .9, .2, .55, M.trim, x, y - .2, 6.2, B);
    // a little warm light spilling out of each lower window
    if (y < 3 && i < 2){ const pl = new THREE.PointLight(0xffb866, 6, 9, 2); pl.position.set(x, y + 1.6, 7.2); B.add(pl); }
  });
  // doorway
  {
    const w = 2.8, h = 5, r = w / 2;
    const sh = new THREE.Shape(); sh.moveTo(-r, 0); sh.lineTo(-r, h - r); sh.absarc(0, h - r, r, Math.PI, 0, true); sh.lineTo(r, 0); sh.lineTo(-r, 0);
    const ig = new THREE.ShapeGeometry(sh, 24);
    { const pa = ig.attributes.position, uv = ig.attributes.uv; for (let i = 0; i < pa.count; i++) uv.setXY(i, (pa.getX(i) + r) / w, pa.getY(i) / h); uv.needsUpdate = true; }
    portal.mesh = new THREE.Mesh(ig, new THREE.MeshBasicMaterial({ color: 0xffd9a8, map: portal.rt.texture }));
    portal.mesh.position.set(0, 1.8, 6.02); B.add(portal.mesh);
    const R = r + .45; const outer = new THREE.Shape(); outer.moveTo(-R, 0); outer.lineTo(-R, h - r); outer.absarc(0, h - r, R, Math.PI, 0, true); outer.lineTo(R, 0); outer.lineTo(-R, 0); outer.holes.push(sh);
    const fr = new THREE.Mesh(new THREE.ExtrudeGeometry(outer, { depth: .5, bevelEnabled: false, curveSegments: 24 }), M.trim); fr.position.set(0, 1.8, 5.7); B.add(fr);
    const fan = new THREE.Mesh(new THREE.CircleGeometry(r - .05, 32, 0, Math.PI), new THREE.MeshStandardMaterial({ color: 0, emissive: 0xffc777, emissiveIntensity: 2.6 }));
    fan.position.set(0, 1.8 + h - r, 6.0); B.add(fan);
    for (let k = -2; k <= 2; k++){ const bar = box(.05, r - .05, .04, M.dark, 0, 0, 6.03, B); bar.position.set(Math.sin(k * .55) * (r / 2), 1.8 + h - r + Math.cos(k * .55) * (r / 2), 6.03); bar.rotation.z = -k * .55; }
    const leafGeo = new THREE.BoxGeometry(r - .04, h - r - .05, .16);
    const leafMat = M.wood;
    for (const s of [-1, 1]){
      const pivot = new THREE.Group(); pivot.position.set(s * r, 1.8, 6.0); B.add(pivot);
      const leaf = new THREE.Mesh(leafGeo, leafMat); leaf.position.set(-s * (r - .04) / 2, (h - r - .05) / 2, 0); leaf.castShadow = true; pivot.add(leaf);
      for (const yy of [.9, 2.4]){ const p = new THREE.Mesh(new THREE.BoxGeometry(r - .5, 1.1, .04), new THREE.MeshStandardMaterial({ color: 0x3f2310, roughness: .6 })); p.position.set(-s * (r - .04) / 2, yy, .09); pivot.add(p); }
      const knob = new THREE.Mesh(new THREE.SphereGeometry(.07, 12, 8), M.brass); knob.position.set(-s * (r - .25), 1.8, .14); pivot.add(knob);
      doors[s < 0 ? "l" : "r"] = pivot;
    }
    const doorLight = new THREE.PointLight(0xffc27a, 14, 14, 2); doorLight.position.set(0, 3.2, 8.2); B.add(doorLight);
  }
  // portico: floor, columns, entablature, pediment
  box(20, .3, 5, M.stepStone, 0, 1.65, 8.3);
  const colGeo = new THREE.CylinderGeometry(.46, .55, 8.6, 28, 1);
  const flute = canvasTex(256, 64, (g, w, h) => { g.fillStyle = "#e7dcc2"; g.fillRect(0, 0, w, h); for (let x = 0; x < w; x += 12){ const gr = g.createLinearGradient(x, 0, x + 12, 0); gr.addColorStop(0, "rgba(60,45,25,.28)"); gr.addColorStop(.5, "rgba(255,255,255,0)"); gr.addColorStop(1, "rgba(60,45,25,.28)"); g.fillStyle = gr; g.fillRect(x, 0, 12, h); } noise(g, w, h, 14); });
  const colMat = new THREE.MeshStandardMaterial({ map: flute, bumpMap: flute, bumpScale: 1.2, roughness: .75 });
  [-7.5, -4.5, -1.5, 1.5, 4.5, 7.5].forEach(x => {
    if (Math.abs(x) < 2){ /* keep the centre clear for the doors */ }
    const c = new THREE.Mesh(colGeo, colMat); c.position.set(x, 1.8 + 4.3, 9.6); c.castShadow = c.receiveShadow = true; B.add(c);
    box(1.4, .35, 1.4, M.trim, x, 1.98, 9.6); box(1.25, .2, 1.25, M.trim, x, 2.25, 9.6);
    box(1.5, .3, 1.5, M.trim, x, 10.25, 9.6); box(1.25, .2, 1.25, M.trim, x, 10.0, 9.6);
  });
  box(20, 1.7, 5.4, M.trim, 0, 11.25, 8.4);
  box(20.6, .35, 5.8, M.trim, 0, 12.25, 8.5);
  // frieze inscription
  const ins = canvasTex(2048, 160, (g, w, h) => {
    g.fillStyle = "#e4d8bc"; g.fillRect(0, 0, w, h); noise(g, w, h, 12);
    g.font = "600 96px Cinzel, 'Cormorant Garamond', Georgia, serif"; g.textAlign = "center"; g.textBaseline = "middle";
    if (g.letterSpacing !== undefined) g.letterSpacing = "26px";
    g.fillStyle = "rgba(255,255,255,.55)"; g.fillText("NIKO'S LIBRARY", w / 2 + 2, h / 2 + 3);
    g.fillStyle = "#4a3a22"; g.fillText("NIKO'S LIBRARY", w / 2, h / 2);
  });
  const frieze = new THREE.Mesh(new THREE.PlaneGeometry(19.6, 1.5), new THREE.MeshStandardMaterial({ map: ins, roughness: .8 }));
  frieze.position.set(0, 11.25, 11.11); B.add(frieze); street.userData.frieze = { mesh: frieze, tex: ins };
  const tri = new THREE.Shape(); tri.moveTo(-10.3, 0); tri.lineTo(10.3, 0); tri.lineTo(0, 3.4); tri.lineTo(-10.3, 0);
  const ped = new THREE.Mesh(new THREE.ExtrudeGeometry(tri, { depth: 5.8, bevelEnabled: false }), M.trim); ped.position.set(0, 12.42, 5.6); ped.castShadow = true; B.add(ped);
  const tri2 = new THREE.Shape(); tri2.moveTo(-8.8, .45); tri2.lineTo(8.8, .45); tri2.lineTo(0, 2.85); tri2.lineTo(-8.8, .45);
  const tym = new THREE.Mesh(new THREE.ShapeGeometry(tri2), new THREE.MeshStandardMaterial({ color: 0xb9a985, map: smoothStone, roughness: .9 })); tym.position.set(0, 12.42, 11.42); B.add(tym);
  // dome
  const drum = new THREE.Mesh(new THREE.CylinderGeometry(3.7, 3.9, 2.6, 40), M.stone); drum.position.set(0, 15.1, -1.2); drum.castShadow = true; B.add(drum);
  for (let k = 0; k < 10; k++){ const a = k / 10 * Math.PI * 2; const wdw = new THREE.Mesh(new THREE.PlaneGeometry(.5, 1.3), M.glassWarm); wdw.position.set(Math.sin(a) * 3.92, 15.1, -1.2 + Math.cos(a) * 3.92); wdw.rotation.y = a; B.add(wdw); }
  box(8.4, .3, 8.4, M.trim, 0, 16.5, -1.2);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(3.9, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2), M.copper); dome.position.set(0, 16.6, -1.2); dome.castShadow = true; B.add(dome);
  for (let k = 0; k < 12; k++){ const rib = new THREE.Mesh(new THREE.TorusGeometry(3.92, .05, 6, 40, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x77b39c, metalness: .5, roughness: .4 })); rib.position.set(0, 16.6, -1.2); rib.rotation.set(0, k / 12 * Math.PI * 2, Math.PI / 2); B.add(rib); }
  const lantern = new THREE.Mesh(new THREE.CylinderGeometry(.55, .6, 1.2, 16), M.glassWarm); lantern.position.set(0, 20.9, -1.2); B.add(lantern);
  const cap = new THREE.Mesh(new THREE.ConeGeometry(.75, .9, 16), M.copper); cap.position.set(0, 21.95, -1.2); B.add(cap);
  const lg = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, transparent: true, opacity: .8, depthWrite: false })); lg.scale.set(6, 6, 1); lg.position.set(0, 20.9, -1.2); B.add(lg);
  // facade uplights hidden in the planters
  for (const x of [-12, -5, 5, 12]){
    const sp = new THREE.SpotLight(0xffd2a0, 95, 40, .38, 1, 1.6); sp.position.set(x * 1.1, .3, 19); sp.target.position.set(x, 8.5, 6); B.add(sp); B.add(sp.target);
  }
  // soft warm fill on the whole facade, like light from the square
  const fill = new THREE.DirectionalLight(0xffc48a, .55); fill.position.set(0, 6, 40); fill.target.position.set(0, 6, 0); B.add(fill); B.add(fill.target);
}
this_ = street;

// street lamps
const lampSpots = [];
function lamp(x, z, withLight){
  const g = new THREE.Group(); g.position.set(x, 0, z); street.add(g);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(.07, .11, 4.6, 10), M.iron); pole.position.y = 2.3; pole.castShadow = true; g.add(pole);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(.22, .3, .5, 10), M.iron); base.position.y = .25; g.add(base);
  const cage = new THREE.Mesh(new THREE.CylinderGeometry(.32, .2, .65, 6, 1, true), new THREE.MeshStandardMaterial({ color: 0, emissive: 0xffcf86, emissiveIntensity: 3, side: THREE.DoubleSide }));
  cage.position.y = 4.95; g.add(cage);
  const top = new THREE.Mesh(new THREE.ConeGeometry(.42, .38, 6), M.iron); top.position.y = 5.45; g.add(top);
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, transparent: true, opacity: .75, depthWrite: false, blending: THREE.AdditiveBlending })); glow.scale.set(3.4, 3.4, 1); glow.position.y = 4.95; g.add(glow);
  if (withLight){ const pl = new THREE.PointLight(0xffbf6e, 26, 18, 2); pl.position.y = 4.8; pl.castShadow = !lowPower; pl.shadow.mapSize.set(512, 512); g.add(pl); }
  lampSpots.push(glow);
}
lamp(-10.5, 22.6, true); lamp(10.5, 22.6, true); lamp(-24, 22.6, false); lamp(24, 22.6, false); lamp(-40, 22.6, false); lamp(40, 22.6, false);
lamp(-17, 35.4, false); lamp(17, 35.4, false);

// trees
const trees = [];
function tree(x, z, s){
  const g = new THREE.Group(); g.position.set(x, 0, z); g.scale.setScalar(s); street.add(g);
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(.18, .32, 3.2, 8), M.bark); trunk.position.y = 1.6; trunk.castShadow = true; g.add(trunk);
  const crown = new THREE.Group(); crown.position.y = 3.4; g.add(crown);
  const n = 6 + ((rand() * 4) | 0);
  for (let i = 0; i < n; i++){
    const r = .9 + rand() * 1.0;
    const m = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), rand() < .5 ? M.leaf : M.leaf2);
    m.position.set((rand() - .5) * 2.4, rand() * 2.2, (rand() - .5) * 2.4); m.castShadow = true; m.receiveShadow = true; crown.add(m);
  }
  trees.push({ crown, ph: rand() * 6 });
}
[[-19, 15, 1.2], [19, 15, 1.15], [-22, 8, 1.35], [22, 7, 1.3], [-21, 1, 1.5], [21, 0, 1.45], [-26, 18, 1.1], [26, 18, 1.2],
 [-30, 9, 1.4], [30, 10, 1.35], [-34, 2, 1.6], [34, 1, 1.5], [-15, 38, 1.2], [15, 38, 1.25], [-32, 38, 1.4], [32, 38, 1.3]].forEach(t => tree(...t));
// distant tree line
{
  const geo = new THREE.ConeGeometry(2.2, 7, 7), mat = new THREE.MeshStandardMaterial({ color: 0x0e1a14, roughness: 1, flatShading: true });
  const inst = new THREE.InstancedMesh(geo, mat, 90), d = new THREE.Object3D();
  for (let i = 0; i < 90; i++){ const a = (i / 90) * Math.PI - Math.PI; const r = 70 + rand() * 30; d.position.set(Math.cos(a) * r * 1.3, 3, Math.sin(a) * r - 10); d.scale.setScalar(.8 + rand() * 1.2); d.updateMatrix(); inst.setMatrixAt(i, d.matrix); }
  street.add(inst);
}

// a car that drives past now and then
const cars = [];
{
  const glassM = new THREE.MeshStandardMaterial({ color: 0x0c0f14, metalness: .8, roughness: .15 });
  const head = new THREE.MeshStandardMaterial({ color: 0, emissive: 0xfff2d0, emissiveIntensity: 4 });
  const tail = new THREE.MeshStandardMaterial({ color: 0, emissive: 0xff2a1a, emissiveIntensity: 3 });
  const wheel = new THREE.CylinderGeometry(.34, .34, .25, 16); wheel.rotateX(Math.PI / 2);
  const paints = [0x5b1620, 0x1d3f6e, 0xe9e4d8, 0x2f5a3a, 0xd9a441];
  paints.forEach((paint, i) => {
    const car = new THREE.Group(); street.add(car);
    const body = new THREE.MeshStandardMaterial({ color: paint, metalness: .6, roughness: .32 });
    const long = i % 2 ? 4.6 : 4.2;
    box(long, .7, 1.8, body, 0, .65, 0, car); box(long * .55, .6, 1.6, glassM, -.2, 1.25, 0, car);
    for (const [x, z] of [[-1.35, .85], [1.35, .85], [-1.35, -.85], [1.35, -.85]]){ const w = new THREE.Mesh(wheel, M.iron); w.position.set(x, .34, z); car.add(w); }
    for (const z of [-.6, .6]){ box(.08, .18, .32, head, long / 2 + .02, .72, z, car); box(.08, .14, .3, tail, -long / 2 - .02, .75, z, car); }
    if (i === 0){ const beam = new THREE.SpotLight(0xfff0d0, 60, 22, .5, .6, 1.5); beam.position.set(2.2, .8, 0); beam.target.position.set(10, 0, 0); car.add(beam); car.add(beam.target); }
    const dir = i % 2 ? -1 : 1;
    car.rotation.y = dir > 0 ? 0 : Math.PI;
    car.position.set(-200, 0, dir > 0 ? 28.4 : 25.6);
    cars.push({ car, dir, period: 13 + i * 2.3, offset: i * 4.1 });
  });
}

// fireflies
const flies = (() => {
  const n = 60, pos = new Float32Array(n * 3), base = [];
  for (let i = 0; i < n; i++){ const x = (rand() - .5) * 50, y = .6 + rand() * 4, z = 4 + rand() * 18; base.push([x, y, z, rand() * 6]); pos.set([x, y, z], i * 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  const p = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffd98a, size: .12, transparent: true, opacity: .85, depthWrite: false, blending: THREE.AdditiveBlending }));
  street.add(p); return { p, base };
})();


/* ---------------- detail pass: architecture ---------------- */
{
  const B = new THREE.Group(); street.add(B);
  // dentils under the main cornice and the portico cornice (instanced)
  const den = new THREE.InstancedMesh(new THREE.BoxGeometry(.22, .26, .22), M.trim, 400); let di = 0; const o = new THREE.Object3D();
  for (let x = -14.1; x <= 14.1 && di < 400; x += .5){ o.position.set(x, 11.92, 6.18); o.updateMatrix(); den.setMatrixAt(di++, o.matrix); }
  for (let x = -10; x <= 10 && di < 400; x += .5){ o.position.set(x, 12.02, 11.18); o.updateMatrix(); den.setMatrixAt(di++, o.matrix); }
  den.count = di; den.castShadow = true; B.add(den);
  // balustrade on the attic
  const bal = new THREE.InstancedMesh(new THREE.CylinderGeometry(.09, .13, .75, 8), M.trim, 220); let bi = 0;
  for (let x = -13.6; x <= 13.6 && bi < 220; x += .42){ if (Math.abs(x) < 10.6) continue; o.position.set(x, 14.3, 5.75); o.updateMatrix(); bal.setMatrixAt(bi++, o.matrix); }
  bal.count = bi; B.add(bal);
  box(6.4, .18, .4, M.trim, -11.2, 14.75, 5.75, B); box(6.4, .18, .4, M.trim, 11.2, 14.75, 5.75, B);
  // urns on the parapet corners
  const urnGeo = new THREE.LatheGeometry([[0, 0], [.32, .05], [.18, .3], [.42, .7], [.3, 1.05], [.1, 1.15], [0, 1.2]].map(([x, y]) => new THREE.Vector2(x, y)), 16);
  for (const x of [-14, -8.2, 8.2, 14]){ const u = new THREE.Mesh(urnGeo, M.trim); u.position.set(x, 13.95, 5.8); u.castShadow = true; B.add(u); }
  // acroteria on the pediment
  for (const [x, y] of [[0, 15.95], [-10.1, 12.6], [10.1, 12.6]]){ const a = new THREE.Mesh(new THREE.OctahedronGeometry(.42, 0), M.trim); a.position.set(x, y + .3, 11.2); a.scale.set(1, 1.5, .5); B.add(a); }
  // little triangular hoods over the lower windows
  for (const x of [-11.6, 11.6, -5.9, 5.9]){
    const t = new THREE.Shape(); const w = x * x > 100 ? 1.75 : 1.5; t.moveTo(-w, 0); t.lineTo(w, 0); t.lineTo(0, .7); t.lineTo(-w, 0);
    const h = new THREE.Mesh(new THREE.ExtrudeGeometry(t, { depth: .35, bevelEnabled: false }), M.trim); h.position.set(x, x * x > 100 ? 7.0 : 6.75, 6.0); h.castShadow = true; B.add(h);
  }
  // windows on the side walls, so the building reads as solid from an angle
  for (const sx of [-1, 1]) for (const z of [-3.6, 0, 3.6]) for (const [y, h] of [[2.4, 3.6], [8, 3]]){
    const g = new THREE.Mesh(new THREE.PlaneGeometry(1.8, h), new THREE.MeshStandardMaterial({ color: 0, emissive: 0xffffff, emissiveMap: rand() < .5 ? winTexA : winTexB, emissiveIntensity: rand() < .3 ? .25 : 1.4 }));
    g.position.set(sx * 14.02, y + h / 2, z); g.rotation.y = sx * Math.PI / 2; B.add(g);
    box(.25, .2, 2.4, M.trim, sx * 14.1, y - .1, z, B);
  }
  // rusticated base courses
  for (let k = 0; k < 3; k++) box(28.3, .06, 12.3, new THREE.MeshStandardMaterial({ color: 0x7a6a4c, roughness: 1 }), 0, 2.3 + k * 1.3, 0, B);
  // brass lettering plaque by the door
  const plq = canvasTex(512, 256, (g, w, h) => { const gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, "#8a6a2e"); gr.addColorStop(.5, "#f0d696"); gr.addColorStop(1, "#8a6a2e"); g.fillStyle = gr; g.fillRect(0, 0, w, h); g.strokeStyle = "#5a4218"; g.lineWidth = 8; g.strokeRect(12, 12, w - 24, h - 24); g.fillStyle = "#3a2a10"; g.font = "600 54px Cinzel, Georgia, serif"; g.textAlign = "center"; g.fillText("LIBRARY", w / 2, 120); g.font = "italic 500 40px 'Cormorant Garamond', Georgia, serif"; g.fillText("open every night", w / 2, 185); });
  const plaque = new THREE.Mesh(new THREE.PlaneGeometry(1.2, .6), new THREE.MeshStandardMaterial({ map: plq, metalness: .8, roughness: .3 }));
  plaque.position.set(2.75, 3.5, 6.05); B.add(plaque);
}

/* ---------------- detail pass: square & street furniture ---------------- */
{
  const G = new THREE.Group(); street.add(G);
  // benches
  const benchWood = new THREE.MeshStandardMaterial({ color: 0x4a2c16, roughness: .7 });
  for (const x of [-8, 8]) for (const z of [19.6]){
    const b = new THREE.Group(); b.position.set(x, 0, z); G.add(b);
    for (let k = 0; k < 4; k++){ const sl = new THREE.Mesh(new THREE.BoxGeometry(2.2, .06, .12), benchWood); sl.position.set(0, .48, -.2 + k * .14); sl.castShadow = true; b.add(sl); }
    for (let k = 0; k < 3; k++){ const sl = new THREE.Mesh(new THREE.BoxGeometry(2.2, .1, .05), benchWood); sl.position.set(0, .65 + k * .14, -.3); sl.rotation.x = -.15; b.add(sl); }
    for (const lx of [-.95, .95]){ const lg = new THREE.Mesh(new THREE.BoxGeometry(.08, .5, .5), M.iron); lg.position.set(lx, .25, -.05); b.add(lg); }
  }
  // bollards along the kerb
  const bol = new THREE.CylinderGeometry(.12, .14, .9, 12);
  for (let x = -16; x <= 16; x += 2.6){ if (Math.abs(x) < 5) continue; const m = new THREE.Mesh(bol, M.iron); m.position.set(x, .45, 22.3); m.castShadow = true; G.add(m); const c = new THREE.Mesh(new THREE.SphereGeometry(.13, 12, 8), M.brass); c.position.set(x, .92, 22.3); G.add(c); }
  // planters with winter flowers either side of the steps
  for (const x of [-12.6, 12.6]){
    const p = new THREE.Mesh(new THREE.CylinderGeometry(1, .8, .9, 24), M.trim); p.position.set(x, .45, 15.2); p.castShadow = true; G.add(p);
    const bush = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1), M.leaf2); bush.position.set(x, 1.35, 15.2); bush.scale.set(1, .7, 1); G.add(bush);
    for (let k = 0; k < 14; k++){ const f = new THREE.Mesh(new THREE.SphereGeometry(.09, 6, 4), new THREE.MeshStandardMaterial({ color: k % 2 ? 0xb3263a : 0xe8d9c0, roughness: .8 })); const a = rand() * 6.28, rr = .3 + rand() * .7; f.position.set(x + Math.cos(a) * rr, 1.4 + rand() * .5, 15.2 + Math.sin(a) * rr); G.add(f); }
  }
  // fountain in the middle of the square
  const basin = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.8, .7, 48, 1, true), M.trim); basin.position.set(0, .35, 18.4); G.add(basin);
  const water = new THREE.Mesh(new THREE.CircleGeometry(2.55, 48), new THREE.MeshStandardMaterial({ color: 0x0d1b2a, metalness: .9, roughness: .08 })); water.rotation.x = -Math.PI / 2; water.position.set(0, .6, 18.4); G.add(water);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(2.7, .14, 8, 48), M.trim); rim.rotation.x = Math.PI / 2; rim.position.set(0, .72, 18.4); G.add(rim);
  const ped = new THREE.Mesh(new THREE.LatheGeometry([[0, 0], [.5, 0], [.25, .4], [.22, 1.4], [.9, 1.6], [.85, 1.75], [.18, 1.8], [.14, 2.4], [0, 2.5]].map(([x, y]) => new THREE.Vector2(x, y)), 24), M.trim);
  ped.position.set(0, .6, 18.4); ped.castShadow = true; G.add(ped);
  const fl = new THREE.PointLight(0x9fc4ff, 4, 6, 2); fl.position.set(0, .9, 18.4); G.add(fl);
  street.userData.water = water;
}

/* ---------------- light beams under the lamps ---------------- */
const beamMat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  uniforms: { c: { value: new THREE.Color(0xffc077) } },
  vertexShader: "varying float vY; varying vec3 vN; varying vec3 vV; void main(){ vY = uv.y; vec4 mv = modelViewMatrix*vec4(position,1.); vN = normalize(normalMatrix*normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }",
  fragmentShader: "uniform vec3 c; varying float vY; varying vec3 vN; varying vec3 vV; void main(){ float f = pow(abs(dot(vN, vV)), 2.); gl_FragColor = vec4(c, f * vY * vY * .16); }"
});
for (const [x, z] of [[-10.5, 22.6], [10.5, 22.6], [-24, 22.6], [24, 22.6], [-40, 22.6], [40, 22.6], [-17, 35.4], [17, 35.4]]){
  const cone = new THREE.Mesh(new THREE.CylinderGeometry(.25, 2.6, 4.8, 32, 1, true), beamMat); cone.position.set(x, 2.45, z); street.add(cone);
  const pool = new THREE.Mesh(new THREE.CircleGeometry(3.2, 32), new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, opacity: .35, depthWrite: false, blending: THREE.AdditiveBlending }));
  pool.rotation.x = -Math.PI / 2; pool.position.set(x, .07, z); street.add(pool);
}

/* ---------------- snow ---------------- */
const snow = (() => {
  const n = lowPower ? 900 : 2200, pos = new Float32Array(n * 3), spd = new Float32Array(n);
  for (let i = 0; i < n; i++){ pos[i*3] = (rand() - .5) * 90; pos[i*3+1] = rand() * 30; pos[i*3+2] = -10 + rand() * 70; spd[i] = .5 + rand(); }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  const flake = canvasTex(32, 32, (c, w, h) => { const r = c.createRadialGradient(16, 16, 0, 16, 16, 16); r.addColorStop(0, "rgba(255,255,255,1)"); r.addColorStop(1, "rgba(255,255,255,0)"); c.fillStyle = r; c.fillRect(0, 0, w, h); });
  const p = new THREE.Points(g, new THREE.PointsMaterial({ map: flake, size: .16, transparent: true, opacity: .85, depthWrite: false, color: 0xf2f4ff }));
  street.add(p); return { p, spd, n };
})();
// a dusting of snow on the ground and steps
{
  const dust = canvasTex(512, 512, (g, w, h) => { for (let i = 0; i < 2600; i++){ g.fillStyle = `rgba(240,244,255,${rand() * .5})`; const x = rand() * w, y = rand() * h, r = rand() * 2.2; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); } }, [40, 40]);
  const d = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshStandardMaterial({ map: dust, transparent: true, roughness: 1, depthWrite: false }));
  d.rotation.x = -Math.PI / 2; d.position.y = .08; d.receiveShadow = true; street.add(d);
}
/* ================================================================
   LOBBY
   ================================================================ */
let lobby = null, lobbyCam = null;
function buildLobby(){
  const S = new THREE.Scene(); this_ = S;
  S.background = new THREE.Color(0x140d07);
  S.environment = envTex; S.environmentIntensity = .16;
  const rugT = canvasTex(512, 1024, (g, w, h) => { g.fillStyle = "#5a1620"; g.fillRect(0, 0, w, h); g.strokeStyle = "#c9a45c"; g.lineWidth = 10; g.strokeRect(24, 24, w - 48, h - 48); g.lineWidth = 3; g.strokeRect(48, 48, w - 96, h - 96);
    g.fillStyle = "rgba(201,164,92,.35)"; for (let y = 120; y < h - 100; y += 90){ g.beginPath(); g.moveTo(w / 2, y - 30); g.lineTo(w / 2 + 40, y); g.lineTo(w / 2, y + 30); g.lineTo(w / 2 - 40, y); g.fill(); } noise(g, w, h, 20, true); });
  const rug = new THREE.Mesh(new THREE.PlaneGeometry(5, 16), new THREE.MeshStandardMaterial({ map: rugT, roughness: 1 })); rug.rotation.x = -Math.PI / 2; rug.position.set(0, .015, 6); rug.receiveShadow = true; S.add(rug);
  S.fog = new THREE.Fog(0x140d07, 22, 62);
  // honey oak planks
  const marble = canvasTex(1024, 1024, (g, w, h) => {
    const tones = ["#6e4024", "#5e351d", "#7a4829", "#52301a", "#684024"];
    for (let x = 0; x < w; x += 64){ let y = -rand() * 400; while (y < h){ const L = 260 + rand() * 300; g.fillStyle = tones[(rand() * tones.length) | 0]; g.fillRect(x, y, 64, L);
      for (let k = 0; k < 6; k++){ g.strokeStyle = `rgba(80,45,20,${.05 + rand() * .08})`; g.lineWidth = 1 + rand() * 2; g.beginPath(); const xx = x + 6 + rand() * 52; g.moveTo(xx, y); g.bezierCurveTo(xx + (rand() - .5) * 10, y + L / 3, xx + (rand() - .5) * 10, y + L * .66, xx, y + L); g.stroke(); }
      g.fillStyle = "rgba(60,32,14,.55)"; g.fillRect(x, y, 64, 2); y += L; }
      g.fillStyle = "rgba(60,32,14,.5)"; g.fillRect(x, 0, 2, h); }
    noise(g, w, h, 6);
  }, [3, 5]);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(24, 44), new THREE.MeshStandardMaterial({ map: marble, roughness: .32, metalness: 0 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; S.add(floor);
  const wallM = new THREE.MeshStandardMaterial({ color: 0x4a1d15, roughness: .85 });
  const panel = new THREE.MeshStandardMaterial({ color: 0x0f2b24, roughness: .7 });
  box(.4, 14, 44, wallM, -12, 7, 0); box(.4, 14, 44, wallM, 12, 7, 0); box(24, 14, .4, wallM, 0, 7, -22);
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(24, 44), new THREE.MeshStandardMaterial({ color: 0x6e5539, roughness: .9 })); ceil.rotation.x = Math.PI / 2; ceil.position.y = 14; S.add(ceil);
  // coffers
  for (let z = -20; z <= 20; z += 4) box(24, .4, .3, new THREE.MeshStandardMaterial({ color: 0x8a6a2e, metalness: .7, roughness: .4 }), 0, 13.8, z);
  // skylight
  const sky = new THREE.Mesh(new THREE.PlaneGeometry(6, 18), new THREE.MeshStandardMaterial({ color: 0, emissive: 0xffe6c0, emissiveIntensity: .32 })); sky.rotation.x = Math.PI / 2; sky.position.set(0, 13.7, -4); S.add(sky);
  // bookcases with books, two levels (ground + gallery)
  const caseM = new THREE.MeshStandardMaterial({ color: 0x5e3119, roughness: .42, metalness: .05 });
  const bookGeo = new THREE.BoxGeometry(1, 1, 1);
  const bookMat = new THREE.MeshStandardMaterial({ roughness: .7 });
  const N = 2600, books = new THREE.InstancedMesh(bookGeo, bookMat, N); let bi = 0;
  const d = new THREE.Object3D(), col = new THREE.Color();
  const palette = [0x6e2a22, 0x26344d, 0x2f4a33, 0x5a2140, 0x7a4a1e, 0x3b3f22, 0x1f3f45, 0x8d6b3f, 0x24365a, 0x4e2a5e, 0xb0781e];
  function shelfUnit(side, z0, y0){
    const x = side * 11.55;
    box(.5, 5.2, 3.6, caseM, x, y0 + 2.6, z0);
    for (let k = 0; k < 5; k++) box(.55, .08, 3.6, caseM, side * 11.5, y0 + .3 + k * 1.15, z0);
    for (let k = 0; k < 4; k++){
      let z = z0 - 1.7;
      while (z < z0 + 1.7 && bi < N){
        const w = .07 + rand() * .09, h = .65 + rand() * .32;
        d.position.set(side * 11.2, y0 + .34 + k * 1.15 + h / 2, z + w / 2); d.scale.set(.38, h, w); d.rotation.set(0, 0, rand() < .05 ? side * .2 : 0); d.updateMatrix();
        books.setMatrixAt(bi, d.matrix); books.setColorAt(bi, col.setHex(palette[(rand() * palette.length) | 0]).multiplyScalar(.7 + rand() * .5)); bi++;
        z += w + .01;
      }
    }
    box(.62, .18, 3.8, M.brass, side * 11.4, y0 + 5.15, z0);
  }
  for (const side of [-1, 1]) for (let z = -18; z <= 14; z += 4){ shelfUnit(side, z, 0); shelfUnit(side, z, 6.4); }
  books.count = bi; books.instanceMatrix.needsUpdate = true; if (books.instanceColor) books.instanceColor.needsUpdate = true; S.add(books);
  // gallery (first floor) balconies with brass rail
  for (const side of [-1, 1]){
    box(3.2, .5, 40, caseM, side * 10.2, 6.15, -2);
    box(.08, .08, 40, M.brass, side * 8.65, 7.3, -2);
    for (let z = -21; z <= 18; z += 1.2) box(.05, 1.1, .05, M.brass, side * 8.65, 6.8, z);
  }
  // columns
  const colM = new THREE.MeshStandardMaterial({ color: 0xe9e1cf, roughness: .35, map: smoothStone });
  for (const side of [-1, 1]) for (let z = -16; z <= 16; z += 8){ const c = new THREE.Mesh(new THREE.CylinderGeometry(.4, .45, 14, 24), colM); c.position.set(side * 8.4, 7, z); c.castShadow = true; S.add(c); }
  // grand staircase at the back
  for (let i = 0; i < 16; i++) box(8 - i * .05, .4, .9, new THREE.MeshStandardMaterial({ color: 0xd8d0be, roughness: .4 }), 0, .2 + i * .4, -12 - i * .6);
  box(.12, .12, 11, M.brass, -4, 4.2, -16.5).rotation.x = .58;
  const r2 = box(.12, .12, 11, M.brass, 4, 4.2, -16.5); r2.rotation.x = .58;
  const runner = box(3, .02, 13, new THREE.MeshStandardMaterial({ color: 0x6e1c24, roughness: .9 }), 0, 3.3, -16.5); runner.rotation.x = .58;
  // landing at the top of the stairs, joined to both galleries by a bridge along the back wall
  const bridgeM = caseM;
  box(24, .35, 3, bridgeM, 0, 6.2, -20.5);
  box(6.6, .08, .08, M.brass, -7.7, 7.3, -19); box(6.6, .08, .08, M.brass, 7.7, 7.3, -19);
  for (let x = -11; x <= 11; x += 1.1) if (Math.abs(x) > 4.3) box(.05, 1.1, .05, M.brass, x, 6.8, -19);
  // arched doorway to the upper floors, warm light behind it
  {
    const w = 3.4, h = 5.2, r = w / 2;
    const sh = new THREE.Shape(); sh.moveTo(-r, 0); sh.lineTo(-r, h - r); sh.absarc(0, h - r, r, Math.PI, 0, true); sh.lineTo(r, 0); sh.lineTo(-r, 0);
    const glow = new THREE.Mesh(new THREE.ShapeGeometry(sh, 24), new THREE.MeshStandardMaterial({ color: 0, emissive: 0xffc982, emissiveIntensity: 1.6 }));
    glow.position.set(0, 6.38, -21.78); S.add(glow);
    const R = r + .4, o = new THREE.Shape(); o.moveTo(-R, 0); o.lineTo(-R, h - r); o.absarc(0, h - r, R, Math.PI, 0, true); o.lineTo(R, 0); o.lineTo(-R, 0); o.holes.push(sh);
    const fr = new THREE.Mesh(new THREE.ExtrudeGeometry(o, { depth: .3, bevelEnabled: false, curveSegments: 24 }), colM); fr.position.set(0, 6.38, -21.8); S.add(fr);
    const up = new THREE.PointLight(0xffc982, 18, 12, 2); up.position.set(0, 9, -20); S.add(up);
    const signT = canvasTex(1024, 128, (g, w2, h2) => { g.fillStyle = "#1d130a"; g.fillRect(0, 0, w2, h2); g.fillStyle = "#e7c98a"; g.font = "600 64px Cinzel, Georgia, serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("UPPER  FLOORS", w2 / 2, h2 / 2 + 4); });
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(4.4, .55), new THREE.MeshStandardMaterial({ map: signT, roughness: .5, metalness: .3, emissive: 0x3a2a10, emissiveIntensity: .4 })); sign.position.set(0, 12.25, -21.75); S.add(sign);
  }
  // bookcases beside the stairs on the back wall
  for (const side of [-1, 1]) for (let i = 0; i < 2; i++){
    const x = side * (6.2 + i * 2.6);
    box(2.4, 5.6, .6, caseM, x, 2.8, -21.6);
    for (let k = 0; k < 4; k++){ let xx = x - 1.1; while (xx < x + 1.1 && bi < N){ const w = .07 + rand() * .09, h = .65 + rand() * .32; d.position.set(xx + w / 2, .4 + k * 1.3 + h / 2, -21.2); d.scale.set(w, h, .38); d.rotation.set(0, 0, 0); d.updateMatrix(); books.setMatrixAt(bi, d.matrix); books.setColorAt(bi, col.setHex(palette[(rand() * palette.length) | 0]).multiplyScalar(.7 + rand() * .5)); bi++; xx += w + .01; } box(2.4, .08, .6, caseM, x, .32 + k * 1.3, -21.6); }
  }
  books.count = bi; books.instanceMatrix.needsUpdate = true; if (books.instanceColor) books.instanceColor.needsUpdate = true;
  // entrance wall with the inner doors you walk through, and a small warm vestibule behind
  {
    const ew = wallM;
    box(9.6, 14, .4, ew, -7.2, 7, 22); box(9.6, 14, .4, ew, 7.2, 7, 22); box(4.8, 7.4, .4, ew, 0, 10.3, 22);
    const dfr = M.brass;
    box(.25, 6.6, .5, dfr, -2.4, 3.3, 22); box(.25, 6.6, .5, dfr, 2.4, 3.3, 22); box(5.05, .25, .5, dfr, 0, 6.6, 22);
    for (const sgn of [-1, 1]){ const leaf = box(2.3, 6.4, .12, new THREE.MeshStandardMaterial({ color: 0x2a170b, roughness: .4 }), sgn * 3.55, 3.2, 21.0); leaf.rotation.y = sgn * -1.25; }
    box(4.8, 7, .4, new THREE.MeshStandardMaterial({ color: 0x2a1a10, roughness: .9 }), 0, 3.5, 26.5);
    box(.4, 7, 4.5, ew, -2.4, 3.5, 24.3); box(.4, 7, 4.5, ew, 2.4, 3.5, 24.3);
    const vl = new THREE.PointLight(0xffc982, 14, 8, 2); vl.position.set(0, 5.5, 24); S.add(vl);
  }
  // reception desk
  const desk = new THREE.Group(); desk.position.set(0, 0, -3); S.add(desk); this_ = desk;
  box(7, 1.15, 1.6, M.wood, 0, .58, 0); box(7.2, .1, 1.8, new THREE.MeshStandardMaterial({ color: 0x2a170b, roughness: .3 }), 0, 1.2, 0); box(7.24, .05, .06, M.brass, 0, 1.1, .91);
  for (let x = -3; x <= 3; x += 1.5) box(1.2, .8, .04, new THREE.MeshStandardMaterial({ color: 0x3f2310, roughness: .5 }), x, .6, .81);
  const shade = new THREE.Mesh(new THREE.CylinderGeometry(.12, .32, .22, 20, 1, true), new THREE.MeshStandardMaterial({ color: 0x1f5e3e, emissive: 0x2a7a50, emissiveIntensity: .6, side: THREE.DoubleSide }));
  shade.position.set(2.2, 1.75, 0); desk.add(shade);
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(.025, .025, .5, 8), M.brass); stem.position.set(2.2, 1.45, 0); desk.add(stem);
  const dl = new THREE.PointLight(0xffd48a, 6, 6, 2); dl.position.set(2.2, 1.6, 0); desk.add(dl);
  this_ = S;
  // chandeliers
  const chand = [];
  for (const z of [-10, 0, 10]){
    const g = new THREE.Group(); g.position.set(0, 10.4, z); S.add(g);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.4, .06, 8, 48), M.brass); ring.rotation.x = Math.PI / 2; g.add(ring);
    const ring2 = ring.clone(); ring2.scale.setScalar(.6); ring2.position.y = .5; g.add(ring2);
    const chain = new THREE.Mesh(new THREE.CylinderGeometry(.02, .02, 3.4, 6), M.brass); chain.position.y = 1.9; g.add(chain);
    for (let k = 0; k < 12; k++){ const a = k / 12 * Math.PI * 2; const b = new THREE.Mesh(new THREE.SphereGeometry(.09, 10, 8), new THREE.MeshStandardMaterial({ color: 0, emissive: 0xffd9a0, emissiveIntensity: 5 })); b.position.set(Math.cos(a) * 1.4, .12, Math.sin(a) * 1.4); g.add(b); }
    const pl = new THREE.PointLight(0xffcf8a, 90, 30, 2); pl.position.y = -.2; g.add(pl);
    const gl = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, transparent: true, opacity: .45, depthWrite: false, blending: THREE.AdditiveBlending })); gl.scale.set(6, 6, 1); g.add(gl);
    chand.push(g);
  }
  S.add(new THREE.HemisphereLight(0xffe8c8, 0x3a2412, .55));
  const sun = new THREE.DirectionalLight(0xffd9a0, .5); sun.position.set(-8, 16, 10); sun.target.position.set(2, 0, -4); S.add(sun); S.add(sun.target);
  // wooden arches receding down the hall
  for (const z of [9, -1.5]){
    const W = 8.3, sp = 7.2, rr = 5.6;
    const sh = new THREE.Shape(); sh.moveTo(-W, 0); sh.lineTo(W, 0); sh.lineTo(W, 13.6); sh.lineTo(-W, 13.6); sh.lineTo(-W, 0);
    const hole = new THREE.Path(); hole.moveTo(-rr, 0); hole.lineTo(-rr, sp); hole.absarc(0, sp, rr, Math.PI, 0, true); hole.lineTo(rr, 0); hole.lineTo(-rr, 0); sh.holes.push(hole);
    const a = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: .9, bevelEnabled: true, bevelSize: .08, bevelThickness: .08, bevelSegments: 2, curveSegments: 32 }), caseM);
    a.position.set(0, 0, z); a.castShadow = a.receiveShadow = true; S.add(a);
    const key = box(.9, 1.1, 1.1, M.brass, 0, sp + rr - .15, z + .45);
  }
  // a cosy corner: leather armchairs, a little round table and two globes
  {
    const leather = new THREE.MeshStandardMaterial({ color: 0x6a2412, roughness: .45, metalness: .05 });
    for (const sx of [-1, 1]){
      const g = new THREE.Group(); g.position.set(sx * 5.4, 0, 15.2); g.rotation.y = sx * -.6; S.add(g); this_ = g;
      box(1.3, .5, 1.2, leather, 0, .45, 0); box(1.3, 1.1, .3, leather, 0, 1.15, -.5);
      for (const ax of [-.62, .62]) box(.26, .75, 1.2, leather, ax, .72, 0);
      for (const qx of [-.55, .55]) for (const qz of [-.5, .5]) box(.08, .2, .08, M.brass, qx, .1, qz);
      this_ = S;
      // globe on a wooden stand
      const gx = sx * 7.6, gz = 12.4;
      const globeT = canvasTex(512, 256, (c, w, h) => { c.fillStyle = "#c9b27a"; c.fillRect(0, 0, w, h); c.fillStyle = "#6f8a5a"; for (let i = 0; i < 14; i++){ c.beginPath(); c.ellipse(rand() * w, 30 + rand() * (h - 60), 20 + rand() * 50, 12 + rand() * 30, rand() * 3, 0, 7); c.fill(); } c.strokeStyle = "rgba(80,50,20,.4)"; for (let x = 0; x < w; x += 32){ c.beginPath(); c.moveTo(x, 0); c.lineTo(x, h); c.stroke(); } for (let y = 0; y < h; y += 32){ c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke(); } noise(c, w, h, 10); });
      const globe = new THREE.Mesh(new THREE.SphereGeometry(.55, 32, 20), new THREE.MeshStandardMaterial({ map: globeT, roughness: .35 })); globe.position.set(gx, 1.55, gz); globe.rotation.z = .4; S.add(globe);
      const mer = new THREE.Mesh(new THREE.TorusGeometry(.62, .025, 8, 48), M.brass); mer.position.copy(globe.position); mer.rotation.y = Math.PI / 2; mer.rotation.x = .4; S.add(mer);
      box(.1, .9, .1, M.wood, gx, .55, gz); box(.8, .06, .8, M.wood, gx, .1, gz);
    }
    const tbl = new THREE.Mesh(new THREE.CylinderGeometry(.7, .7, .08, 32), M.wood); tbl.position.set(-6.9, .9, 16.6); S.add(tbl);
    box(.12, .85, .12, M.wood, -6.9, .45, 16.6);
    const lampS = new THREE.Mesh(new THREE.CylinderGeometry(.16, .3, .3, 20, 1, true), new THREE.MeshStandardMaterial({ color: 0x7a2a18, emissive: 0xffa860, emissiveIntensity: .8, side: THREE.DoubleSide })); lampS.position.set(-6.9, 1.45, 16.6); S.add(lampS);
    const cl = new THREE.PointLight(0xffb066, 8, 7, 2); cl.position.set(-6.9, 1.5, 16.6); S.add(cl);
  }
  // long reading tables with green lamps, like an old reading room
  for (const sx of [-1, 1]) for (const z of [5.2, -8]){
    const tx = sx * 4.6;
    box(2.2, .12, 5.4, M.wood, tx, 1.5, z);
    for (const lx of [-.9, .9]) for (const lz of [-2.4, 2.4]) box(.12, 1.45, .12, M.wood, tx + lx, .73, z + lz);
    for (const lz of [-1.5, 1.5]){
      const sh = new THREE.Mesh(new THREE.CylinderGeometry(.1, .26, .2, 18, 1, true), new THREE.MeshStandardMaterial({ color: 0x1f5e3e, emissive: 0x3a9a64, emissiveIntensity: .9, side: THREE.DoubleSide }));
      sh.position.set(tx, 2.05, z + lz); S.add(sh);
      const st = new THREE.Mesh(new THREE.CylinderGeometry(.02, .02, .45, 8), M.brass); st.position.set(tx, 1.78, z + lz); S.add(st);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(.07, 10, 8), new THREE.MeshStandardMaterial({ color: 0, emissive: 0xffe0a0, emissiveIntensity: 4 })); bulb.position.set(tx, 1.97, z + lz); S.add(bulb);
    }
    for (const cs of [-1, 1]) for (const cz of [-1.6, 0, 1.6]){
      box(.6, .08, .6, new THREE.MeshStandardMaterial({ color: 0x1e3a6e, roughness: .8 }), tx + cs * 1.45, .95, z + cz);
      box(.08, .8, .6, M.wood, tx + cs * 1.75, 1.35, z + cz);
      for (const qx of [-.25, .25]) for (const qz of [-.25, .25]) box(.06, .92, .06, M.wood, tx + cs * 1.45 + qx, .46, z + cz + qz);
    }
    const tl = new THREE.PointLight(0xffd79a, 5, 6, 2); tl.position.set(tx, 2.4, z); S.add(tl);
  }
  // dust in the light
  const n = 300, pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) pos.set([(rand() - .5) * 18, rand() * 12, (rand() - .5) * 36], i * 3);
  const dg = new THREE.BufferGeometry(); dg.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  const dust = new THREE.Points(dg, new THREE.PointsMaterial({ color: 0xffe6b8, size: .035, transparent: true, opacity: .55, depthWrite: false, blending: THREE.AdditiveBlending }));
  S.add(dust);
  S.userData = { chand, dust };
  lobbyCam = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, .1, 200);
  return S;
}

/* ================================================================
   Rendering, cameras, motion
   ================================================================ */
const cam = new THREE.PerspectiveCamera(40, innerWidth / innerHeight, .1, 900);
let composer, bloom, grade, active = "street", running = false, mode = "idle";
/* film finish: split-tone grade, vignette, fine grain */
const GradeShader = {
  uniforms: { tDiffuse: { value: null }, t: { value: 0 }, vig: { value: .9 }, grain: { value: .018 } },
  vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }",
  fragmentShader: `uniform sampler2D tDiffuse; uniform float t; uniform float vig; uniform float grain; varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
    void main(){
      vec4 c = texture2D(tDiffuse, vUv);
      float l = dot(c.rgb, vec3(.299,.587,.114));
      vec3 shadows = vec3(.05,.09,.16), highs = vec3(1.06,.98,.86);
      c.rgb = mix(c.rgb + shadows * (1. - l) * .55, c.rgb * highs, smoothstep(.15,.85,l));
      vec2 d = vUv - .5; c.rgb *= mix(1., smoothstep(.95, .2, length(d * vec2(1.1,1.))), vig);
      c.rgb += (h(gl_FragCoord.xy + t * 61.) - .5) * grain;
      gl_FragColor = c;
    }`
};
function setupComposer(scene, camera){
  // free the old render targets and bloom buffers before making new ones
  if (composer){ try { composer.renderTarget1.dispose(); composer.renderTarget2.dispose(); bloom && bloom.dispose(); } catch(e){} }
  const pr = renderer.getPixelRatio();
  const rt = new THREE.WebGLRenderTarget(innerWidth * pr, innerHeight * pr, { type: THREE.HalfFloatType, samples: lowPower ? 2 : 4 });
  composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), lowPower ? .38 : .5, .5, .86);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  grade = new ShaderPass(GradeShader); composer.addPass(grade);
  composer.setSize(innerWidth, innerHeight);
}
function framing(){
  const a = innerWidth / innerHeight;
  // keep the whole facade in view on tall phone screens
  const portrait = a < .9;
  cam.fov = portrait ? 52 : a < 1.3 ? 46 : 36;
  return portrait ? { pos: new THREE.Vector3(0, 7.5, 72 * Math.max(1, .5 / a)), look: new THREE.Vector3(0, 10.5, 0) } : { pos: new THREE.Vector3(0, 6.5, 70), look: new THREE.Vector3(0, 9.6, 0) };
}
let F = framing();
cam.position.copy(F.pos);
const look = F.look.clone();

function resize(){
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false);
  cam.aspect = w / h; F = framing(); cam.updateProjectionMatrix();
  if (lobbyCam){ lobbyCam.aspect = w / h; lobbyCam.fov = w / h < .9 ? 62 : 50; lobbyCam.updateProjectionMatrix(); }
  if (composer) composer.setSize(w, h);
}
addEventListener("resize", () => { resize(); if (canvas.classList.contains("on")) start(); });
/* Safari can drop the 3D context when memory is short: show the drawn street meanwhile and rebuild */
canvas.addEventListener("webglcontextlost", e => { e.preventDefault(); running = false; document.documentElement.classList.add("no-gl"); }, false);
canvas.addEventListener("webglcontextrestored", () => {
  document.documentElement.classList.remove("no-gl");
  setupComposer(active === "lobby" && lobby ? lobby : street, active === "lobby" && lobby ? lobbyCam : cam);
  if (canvas.classList.contains("on")) start();
}, false);

let scS = 0; const coarse = matchMedia("(pointer: coarse)").matches;
let arriveT = 0, t0 = performance.now(), enterT = 0, enterCb = null, px = 0, py = 0, introT = 0, introDone = false;
addEventListener("pointermove", e => { px = e.clientX / innerWidth - .5; py = e.clientY / innerHeight - .5; }, { passive: true });
const P0 = new THREE.Vector3(), L0 = new THREE.Vector3();
/* the lobby behind Reception doesn't need 60 frames a second: desktop draws it at 30,
   and touch screens draw it still once the walk-in has finished (saves battery and heat) */
let lastDraw = 0, stillFrames = 0;
function frame(now){
  if (!running) return;
  requestAnimationFrame(frame);
  if (active === "lobby" && mode === "lobby"){
    if (coarse){ if (++stillFrames > 4){ running = false; return; } }
    else if (now - lastDraw < 31) return;
  } else stillFrames = 0;
  lastDraw = now;
  const t = (now - t0) / 1000;
  if (grade) grade.uniforms.t.value = t % 10;
  if (active === "street"){
    street.userData.stars.material.uniforms.t.value = t;
    trees.forEach(tr => { tr.crown.rotation.z = Math.sin(t * .8 + tr.ph) * .02; tr.crown.rotation.x = Math.cos(t * .6 + tr.ph) * .015; });
    lampSpots.forEach((s, i) => s.material.opacity = .7 + Math.sin(t * 2 + i) * .05);
    const fp = flies.p.geometry.attributes.position;
    flies.base.forEach((b, i) => fp.setXYZ(i, b[0] + Math.sin(t * .5 + b[3]) * 1.2, b[1] + Math.sin(t * .9 + b[3] * 2) * .4, b[2] + Math.cos(t * .4 + b[3]) * 1.2));
    fp.needsUpdate = true;
    const sp = snow.p.geometry.attributes.position;
    for (let i = 0; i < snow.n; i++){ let y = sp.getY(i) - snow.spd[i] * .03; if (y < 0) y = 30; sp.setY(i, y); sp.setX(i, sp.getX(i) + Math.sin(t * .6 + i) * .004); }
    sp.needsUpdate = true;
    // car: drives by every ~16 s
    cars.forEach(c => { const ct = ((t + c.offset) % c.period) / c.period; c.car.position.x = c.dir * (-90 + ct * 180); });
    if (mode === "intro"){
      const k = Math.min(1, (now - introT) / 4200), e = 1 - Math.pow(1 - k, 3);
      cam.position.set(lerp(-26, F.pos.x, e), lerp(34, F.pos.y, e), lerp(F.pos.z + 40, F.pos.z, e));
      look.set(lerp(0, F.look.x, e), lerp(14, F.look.y, e), 0); cam.lookAt(look);
      if (k >= 1) mode = "idle";
    } else if (mode === "idle"){
      cam.position.x = lerp(cam.position.x, F.pos.x + Math.sin(t * .12) * 3 + px * 3, .04);
      cam.position.y = lerp(cam.position.y, F.pos.y + Math.sin(t * .2) * .3 - py * 1.2, .04);
      cam.position.z = lerp(cam.position.z, F.pos.z, .04);
      look.lerp(F.look, .05);
      cam.lookAt(look);
    } else if (mode === "enter"){
      const k = Math.min(1, (now - enterT) / 3400);
      // three legs: approach the steps, face the doors, walk through
      const A = P0, B = new THREE.Vector3(0, 3.4, 17), C = new THREE.Vector3(0, 3.2, 10.6), D = new THREE.Vector3(0, 3.1, 3.2);
      let p, l;
      if (k < .5){ const e = ease(k / .5); p = A.clone().lerp(B, e); l = L0.clone().lerp(new THREE.Vector3(0, 4.2, 6), e); }
      else if (k < .72){ const e = ease((k - .5) / .22); p = B.clone().lerp(C, e); l = new THREE.Vector3(0, 4.2, 6).lerp(new THREE.Vector3(0, 3.4, 0), e); }
      else { const e = ease((k - .72) / .28); p = C.clone().lerp(D, e); l = new THREE.Vector3(0, 3.4, 0).lerp(new THREE.Vector3(0, 3.1, -10), e); }
      cam.position.copy(p); cam.lookAt(l);
      if (k > .3) renderPortal();
      const open = Math.min(1, Math.max(0, (k - .42) / .3));
      const ang = ease(open) * 1.75;
      doors.l.rotation.y = ang; doors.r.rotation.y = -ang;
      // at the threshold, step through into the lobby itself
      if (k >= .84){
        if (!lobby){ lobby = buildLobby(); resize(); }
        active = "lobby"; setupComposer(lobby, lobbyCam); mode = "arrive"; arriveT = now; lobbyCam.position.set(0, 3.0, 21.6); lobbyCam.lookAt(0, 3.2, -8);
      }
    }
    composer.render();
  } else if (active === "lobby" && lobby){
    const u = lobby.userData;
    u.chand.forEach((c, i) => c.rotation.y = Math.sin(t * .2 + i) * .05);
    u.dust.rotation.y = t * .01;
    const pt = innerWidth / innerHeight < .9;
    if (mode === "arrive"){
      // walk in from the vestibule, through the inner doors, to the middle of the hall
      const a = Math.min(1, (now - arriveT) / 2100), e = 1 - Math.pow(1 - a, 3);
      lobbyCam.position.set(lerp(0, Math.sin(t * .1) * 1.2, e), lerp(3.0, pt ? 1.9 : 2.4, e), lerp(21.6, pt ? 15 : 13, e));
      lobbyCam.lookAt(lerp(0, Math.sin(t * .07) * .8, e), lerp(3.2, pt ? 2.2 : 3.4, e), -8);
      bloom.strength = (lowPower ? .45 : .55) + (1 - e) * .5;
      if (a >= 1){ mode = "lobby"; const cb = enterCb; enterCb = null; cb && cb(); }
    } else {
      // touch screens keep a still hall while scrolling (smooth and calm); desktop eases toward the scroll
      const target = coarse ? 0 : Math.min(1, scrollY / (innerHeight * 1.2));
      scS += (target - scS) * .08; const sc = scS;
      lobbyCam.position.set(Math.sin(t * .1) * 1.2 + px * 1.5, (pt ? 1.9 : 2.4) + sc * 2.6 - py * .6, (pt ? 15 : 13) - sc * 6);
      lobbyCam.lookAt(Math.sin(t * .07) * .8, (pt ? 2.2 : 3.4) + sc * 2, -8);
    }
    composer.render();
  }
}

function start(){ stillFrames = 0; if (!running){ running = true; if (!t0) t0 = performance.now() - 1000; requestAnimationFrame(frame); } }
function pause(){ running = false; canvas.classList.remove("on"); }
document.addEventListener("visibilitychange", () => { if (document.hidden) running = false; else if (canvas.classList.contains("on")) start(); });

function showStreet(){
  if (active !== "street"){ active = "street"; setupComposer(street, cam); }
  mode = introDone || matchMedia("(prefers-reduced-motion: reduce)").matches ? "idle" : "intro"; introDone = true; introT = performance.now() + 300;
  doors.l.rotation.y = 0; doors.r.rotation.y = 0;
  document.documentElement.style.setProperty("--fadeIn", "0");
  canvas.classList.add("on"); start();
}
function showLobby(){
  if (!lobby){ lobby = buildLobby(); resize(); }
  if (active !== "lobby"){ active = "lobby"; setupComposer(lobby, lobbyCam); }
  if (mode !== "arrive"){ bloom.strength = lowPower ? .5 : .65; bloom.threshold = .8; mode = "lobby"; }
  canvas.classList.add("on"); start();
}
function enter(cb){
  if (active !== "street") showStreet();
  P0.copy(cam.position); L0.copy(look); enterT = performance.now(); enterCb = cb; mode = "enter";
}

resize();
setupComposer(street, cam);
// redraw the inscription once the display font has arrived
if (document.fonts && document.fonts.load){
  document.fonts.load("600 96px Cinzel").then(() => {
    const f = street.userData.frieze; const c = f.tex.image, g = c.getContext("2d");
    g.fillStyle = "#e4d8bc"; g.fillRect(0, 0, c.width, c.height); noise(g, c.width, c.height, 12);
    g.font = "600 96px Cinzel, Georgia, serif"; g.textAlign = "center"; g.textBaseline = "middle"; if (g.letterSpacing !== undefined) g.letterSpacing = "26px";
    g.fillStyle = "rgba(255,255,255,.55)"; g.fillText("NIKO'S LIBRARY", c.width / 2 + 2, c.height / 2 + 3);
    g.fillStyle = "#4a3a22"; g.fillText("NIKO'S LIBRARY", c.width / 2, c.height / 2);
    f.tex.needsUpdate = true;
  }).catch(() => {});
}
// warm up shaders so the first frame doesn't stutter
renderer.compile(street, cam);
// build the lobby quietly in the background so walking in never stutters
setTimeout(() => { try { if (!lobby){ lobby = buildLobby(); resize(); renderer.compile(lobby, lobbyCam); } renderPortal(); } catch (e) { console.warn(e); } }, 2500);

window.LibScene = { showStreet, showLobby, pause, enter, ready: true };
window.dispatchEvent(new Event("scene-ready"));
