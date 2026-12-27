// Buildings you recognise from the expressway. Footprints and angles come from OpenStreetMap; shapes are simplified by hand.
import * as THREE from 'three';
const std = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: .8, ...o });
// B collects facade boxes: [layer, seed, height, tint index]; tints live in the facade shader
export function landmarks(scene, B, NIGHT, conc) {
  const rad = d => d * Math.PI / 180;
  const site = (x, y, deg) => { const a = rad(deg), c = Math.cos(a), s = Math.sin(a), G = new THREE.Group(); G.position.set(x, 0, -y); G.rotation.y = a; scene.add(G);
    return { G, box(u, v, z, w, h, l, layer, tint = 0, seed = .37) { B.push({ x: x + u * c - v * s, y: y + u * s + v * c, z, a, s: [w, h, l], i: [layer, seed, h, tint] }); },
      add(g, m, u, z, v, r) { const o = new THREE.Mesh(g, m); o.position.set(u, z, -v); if (r) o.rotation.set(...r); o.castShadow = o.receiveShadow = true; G.add(o); return o; } }; };
  const gold = std(0xc79a3e, { metalness: .75, roughness: .3 }), white = std(0xdedbd2, { roughness: .55 }), steel = std(0xaab0b2, { metalness: .6, roughness: .4 }), dark = std(0x20262b, { metalness: .5, roughness: .15 });
  const cyl = (a, b, h, n = 24) => new THREE.CylinderGeometry(a, b, h, n), bx = (w, h, d) => new THREE.BoxGeometry(w, h, d);

  { // Baiyoke Tower II, 304 m: stepped shaft, gold crown, revolving roof deck
    const S = site(900, 2900, 15); S.box(0, 0, 0, 78, 46, 60, 14, 5); S.box(0, 0, 46, 46, 128, 38, 11, 5); S.box(0, 0, 46, 54, 104, 26, 11, 5, .2); S.box(0, 0, 174, 38, 46, 32, 11, 5); S.box(0, 0, 220, 30, 32, 26, 11, 5);
    for (const e of [-1, 1]) S.add(bx(5, 176, 1.2), dark, 0, 134, e * 19.6);
    S.add(cyl(15, 18, 10), gold, 0, 257, 0); S.add(cyl(17, 15, 8), gold, 0, 266, 0); S.add(cyl(14, 17, 14), gold, 0, 277, 0); S.add(cyl(10, 13, 12), gold, 0, 290, 0); S.add(cyl(5, 9, 8), gold, 0, 300, 0); S.add(cyl(.35, 1, 26, 8), steel, 0, 317, 0); }
  { // Elephant Building, 102 m: three towers, a joined back, trunk, ear, eye and tusk
    const S = site(3933, 10773, 2), pk = std(0xb9aea6, { roughness: .7 }), yel = std(0xc9a24a, { roughness: .6 });
    S.box(-68, 0, 0, 38, 62, 28, 6, 1); S.box(-6, 0, 0, 42, 62, 28, 6, 1); S.box(52, 0, 0, 34, 62, 28, 6, 1); S.box(-14, 0, 62, 146, 26, 30, 6, 1); S.box(-2, 0, 88, 112, 14, 28, 6, 1); S.box(86, 0, 0, 16, 78, 22, 6, 1); S.box(70, 0, 62, 24, 34, 28, 6, 1);
    for (const e of [-1, 1]) { S.add(cyl(5, 5, 1.6, 28), dark, 70, 84, e * 15.4, [Math.PI / 2, 0, 0]); S.add(cyl(6.4, 6.4, 1, 28), white, 70, 84, e * 15.1, [Math.PI / 2, 0, 0]); S.add(bx(30, 34, 3), yel, 30, 74, e * 16.2); S.add(cyl(.5, 3, 22, 12), white, 96, 52, e * 8, [0, 0, -.9]); } S.add(bx(150, 2, 31), pk, -14, 103, 0); }
  { // State Tower, 247 m, with the golden dome
    const S = site(-1619, -713, 71); S.box(-22, 0, 0, 80, 60, 84, 14, 3); S.box(-26, 0, 60, 38, 150, 66, 11, 3); S.box(10, -10, 60, 44, 132, 34, 11, 3); S.box(-26, 0, 210, 30, 14, 40, 10, 3);
    for (const v of [-17, 17]) for (const u of [-39, -13]) S.add(cyl(1.6, 1.6, 20, 12), white, u, 224, v); S.add(cyl(11, 12, 12), white, -26, 230, 0); S.add(new THREE.SphereGeometry(12.5, 32, 20, 0, 6.3, 0, 1.7), gold, -26, 236, 0); S.add(cyl(.3, 1.4, 10, 8), gold, -26, 252, 0); }
  { // Jewelry Trade Center, 221 m
    const S = site(-1286, -576, 100); S.box(0, 0, 0, 92, 34, 48, 14, 2); S.box(0, 0, 34, 52, 140, 34, 13, 2); S.box(0, 0, 174, 40, 24, 26, 13, 2); S.add(new THREE.ConeGeometry(20, 24, 4), std(0x7d9a98, { metalness: .4, roughness: .3 }), 0, 210, 0, [0, Math.PI / 4, 0]); }
  { // Sathorn Unique, the unfinished tower beside the Sathon ramps
    const S = site(-1817, -1182, 160); S.box(0, 0, 0, 74, 34, 46, 14, 4); S.box(0, 0, 34, 50, 118, 34, 12, 4); S.box(0, 0, 152, 40, 18, 28, 12, 4); for (let i = 0; i < 6; i++) S.add(cyl(1.7, 1.7, 26, 12), conc, -30 + i * 12, 13, 25); S.add(new THREE.SphereGeometry(10, 16, 8, 0, 6.3, 0, 1.57), conc, 0, 170, 0); }
  { // CentralWorld: the office tower and the mall
    const S = site(685, 1989, 172); S.box(0, 0, 0, 60, 192, 40, 7, 0); S.box(-12, 0, 192, 34, 12, 38, 7, 0); const Z = site(761, 2051, 171); Z.box(20, 30, 0, 170, 35, 250, 9, 2); }
  { const S = site(592, -3338, 40); S.box(0, 6, 0, 190, 30, 92, 14, 2); S.box(0, 26, 30, 90, 60, 26, 9, 0); }        // Central Rama 3
  { const S = site(3126, 9784, 40); S.box(0, 0, 0, 320, 30, 125, 9, 2); S.box(-90, 0, 30, 60, 62, 30, 10, 2); }           // Central Ladprao and its hotel
  { const S = site(-411, 19438, 2); S.box(0, 0, 0, 170, 40, 155, 9, 2); S.box(50, 40, 40, 60, 62, 34, 7, 0); }            // Central Chaengwattana
  // Energy Complex, two curved glass towers
  for (const [x, y, h] of [[2722, 10069, 158], [2790, 10190, 116]]) { const S = site(x, y, 152), g = std(0x6f9698, { metalness: .75, roughness: .08 }); const m = S.add(cyl(30, 34, h, 48), g, 0, h / 2, 0); m.scale.z = .72; for (let i = 1; i < h / 3.9; i++) { const r = S.add(new THREE.TorusGeometry(34.2 - 4 * i * 3.9 / h, .28, 4, 48), steel, 0, i * 3.9, 0, [Math.PI / 2, 0, 0]); r.scale.y = .72; r.castShadow = false; } S.box(0, 0, 0, 92, 14, 76, 14, 2); }
  { const S = site(3518, 10934, 152); S.box(0, 0, 0, 230, 22, 120, 14, 2); S.box(-20, 0, 22, 66, 105, 50, 9, 3); S.box(-82, 10, 22, 44, 68, 42, 9, 3); S.box(52, 10, 22, 44, 68, 42, 9, 3); S.add(cyl(20, 26, 12, 6), gold, -20, 133, 0); }   // SCB Park Plaza
  { const S = site(1701, 7860, 3); S.box(0, 0, 0, 72, 26, 125, 9, 0); S.box(0, -20, 26, 40, 84, 30, 8, 0); }              // Bangsue Junction

  { // Krung Thep Aphiwat Central Terminal: 540 x 148 m vault 43 m high, clock on the south gable, 400 x 48 m wing on the expressway side
    const S = site(1040, 8401, 68), L = 540, Wd = 148, eave = 21, peak = 43, N = 40, roofP = [], roofI = [], uv = [];
    S.box(0, 0, 0, L - 26, eave, 118, 9, 2); S.box(0, 0, 0, L - 6, 7, 136, 14, 2); S.box(0, 0, eave, L - 40, 9, 88, 9, 2); S.box(70, -98, 0, 398, 17, 47, 9, 2);
    const arch = t => [(t - .5) * Wd * 1.04, eave + 3 + (peak - eave - 3) * Math.pow(Math.sin(Math.PI * t), .72)];
    const strip = (a, b, m, lift = 0) => { const P = [], I = []; for (let i = 0; i <= N; i++) { const t = a + (b - a) * i / N, [v, z] = arch(t); for (const u of [-L / 2 - 10, L / 2 + 10]) P.push(u, z + lift, -v); if (i) { const q = i * 2; I.push(q - 2, q - 1, q, q - 1, q + 1, q); } } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true; S.G.add(o); };
    const roof = std(0xe6e6e1, { roughness: .38, metalness: .2, side: THREE.DoubleSide }), sky = std(0x4c6d7c, { roughness: .1, metalness: .6, side: THREE.DoubleSide });
    strip(0, 1, roof); strip(.43, .57, sky, .35); strip(.2, .24, sky, .3); strip(.76, .8, sky, .3);
    for (let i = 0; i <= 18; i++) { const u = -L / 2 + i * L / 18, pts = []; for (let k = 0; k <= 24; k++) { const [v, z] = arch(k / 24); pts.push(new THREE.Vector3(u, z + .5, -v)); } const r = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 36, .7, 5), white); S.G.add(r); for (const e of [-1, 1]) S.add(cyl(1.1, 1.4, eave + 3, 10), white, u, (eave + 3) / 2, e * Wd * .5); }
    const lit = std(0xf6f1e4, { emissive: 0xfff0d0, emissiveIntensity: 0, roughness: .5 });
    for (const e of [-1, 1]) { const sh = new THREE.Shape(); sh.moveTo(-Wd * .49, 0); for (let k = 0; k <= 30; k++) { const [v, z] = arch(.01 + .98 * k / 30); sh.lineTo(v * .98, z - 1); } sh.lineTo(Wd * .49, 0); const f = new THREE.Mesh(new THREE.ShapeGeometry(sh), sky); f.position.set(e * L / 2, 0, 0); f.rotation.y = Math.PI / 2; S.G.add(f);
      for (let k = -9; k <= 9; k++) { const z = arch(.5 + k / 9 * .47)[1] - 1.2; S.add(bx(.6, z, .6), white, e * (L / 2 + .3), z / 2, k * 7.6); } for (const z of [8, 16, 24, 32]) S.add(bx(.5, .5, Wd * (z < 24 ? .94 : z < 30 ? .84 : .6)), white, e * (L / 2 + .3), z, 0);
      S.add(cyl(6.2, 6.2, 1.2, 48), steel, e * (L / 2 + 1), 27, 0, [0, 0, Math.PI / 2]); S.add(cyl(5.6, 5.6, 1.4, 48), lit, e * (L / 2 + 1.1), 27, 0, [0, 0, Math.PI / 2]);
      for (let k = 0; k < 12; k++) { const a = k * Math.PI / 6; S.add(bx(.3, k % 3 ? .7 : 1.4, .3), dark, e * (L / 2 + 1.9), 27 + Math.cos(a) * 4.6, Math.sin(a) * 4.6, [a * -1, 0, 0]); } S.add(bx(.3, 3.4, .35), dark, e * (L / 2 + 1.95), 28.3, .8, [-.55, 0, 0]); S.add(bx(.3, 4.6, .25), dark, e * (L / 2 + 1.95), 28.2, -1.8, [.95, 0, 0]); }
    NIGHT.push(n => { lit.emissiveIntensity = n ? 1.6 : 0; }); }
  { // IMPACT Muang Thong Thani halls: long white vaults
    const hall = (x, y, w, l, deg, h, n) => { const S = site(x, y, deg); S.box(0, 0, 0, w, h * .62, l, 14, 2); for (let i = 0; i < n; i++) { const m = S.add(new THREE.CylinderGeometry(1, 1, w + 4, 24, 1, false, 0, Math.PI), std(0xe3e3de, { roughness: .4, metalness: .15, side: THREE.DoubleSide }), 0, h * .62, (i + .5 - n / 2) * l / n, [0, 0, Math.PI / 2]); m.scale.set(h * .38, 1, l / n / 2); } };
    hall(1578, 20455, 455, 236, 69, 27, 3); hall(1822, 20489, 245, 172, 70, 22, 4); hall(1917, 20708, 228, 190, 69, 22, 4); hall(1773, 20304, 134, 122, 69, 34, 1); hall(1652, 20794, 220, 116, 160, 24, 2);
    for (const [x, y] of [[2055, 20022], [2114, 20195]]) { const S = site(x, y, 159); S.box(0, 0, 0, 122, 50, 45, 7, 0); }
    const D = site(1775, 21028, 80), seat = std(0x9c3a30, { roughness: .8, side: THREE.DoubleSide }); const r = D.add(cyl(62, 46, 16, 40), conc, 0, 8, 0); r.scale.z = .8; const i = D.add(new THREE.CylinderGeometry(58, 40, 14, 40, 1, true), seat, 0, 10, 0); i.scale.z = .8; for (const u of [-52, 52]) for (const v of [-40, 40]) D.add(cyl(.5, .8, 38, 8), steel, u, 19, v); }
}

// Everything a car could hit that is not a deck wall: { t: tag, x, y, z0, z1, a, w, l } with w along heading a. Read by audit.js; the car step will collide with it.
export const SOLID = [];
export const solid = (t, x, y, z0, z1, a, w, l) => SOLID.push({ t, x, y, z0, z1, a, w, l });

// Prachachuen toll plaza: one skewed canopy over both directions, on its surveyed outline. Lanes are 4.8 m centre to centre: 3.5 m clear between 1.3 m islands.
export function tollPlaza(scene, booth, NIGHT, arrow) {
  const cube = new THREE.BoxGeometry(1, 1, 1); cube.translate(0, .5, 0); const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0);
  const led = std(0xffffff, { emissive: 0xfff1d6, emissiveIntensity: .3 }); NIGHT.push(n => { led.emissiveIntensity = n ? 4 : .3; });
  const white = [], yel = [], blk = [], glass = [], lamp = [], sign = [], back = [];
  const add = (L, p, u, v, z, w, h, l, tag) => { const c = Math.cos(p.a), s = Math.sin(p.a), x = p.x + u * c - v * s, y = p.y + u * s + v * c; L.push([x, y, p.h + z, p.a, w, h, l]); if (tag) solid(tag, x, y, p.h + z, p.h + z + h, p.a, w, l); };
  for (const p of booth) {
    if (p.k === 3) { add(sign, p, -8, 0, 5.05, .06, 1.3, 1.3); add(back, p, -7.93, 0, 5, .06, 1.4, 1.4); add(lamp, p, 0, 0, 5.5, 13, .06, .5); continue; }
    const v = p.k === 1 ? -.2 : p.k === 2 ? .2 : 0, w = p.k ? .9 : 1.3;                                       // edge islands keep back against the wall
    add(white, p, 0, v, 0, 21, .22, w, 'island'); for (const e of [-1, 1]) { add(yel, p, e * 9.9, v, 0, 1.3, .95, Math.min(w, .8), 'island nose'); for (const u of [9.45, 10.1]) add(blk, p, e * u, v, .35, .22, .45, Math.min(w, .8) + .02); add(white, p, e * 5.2, v, .2, .42, 5.6, .42, 'column'); }
    if (!p.k) { add(white, p, 0, 0, .2, 2.6, 2.45, 1.16, 'booth'); add(glass, p, 0, 0, 1.15, 2.1, 1, 1.2); add(blk, p, 0, 0, 2.62, 3, .12, 1.28); add(yel, p, 3.1, 0, .2, .35, 1, .35, 'gate'); add(white, p, 3.1, 0, 1.1, .08, 3, .08); } }
  const put = (mat, L, cast = true) => { const m = new THREE.InstancedMesh(cube, mat, L.length); L.forEach(([x, y, z, a, w, h, l], i) => m.setMatrixAt(i, M4.compose(new THREE.Vector3(x, z, -y), Q.setFromAxisAngle(UP, a), new THREE.Vector3(w, h, l)))); m.castShadow = cast; m.receiveShadow = true; m.computeBoundingSphere(); scene.add(m); };
  put(std(0xd8d6ce, { roughness: .6 }), white); put(std(0xe0a81c, { roughness: .6 }), yel); put(std(0x1c1e20, { roughness: .6 }), blk); put(std(0x31424a, { metalness: .5, roughness: .1 }), glass, false); put(led, lamp, false); put(std(0x50565a), back, false);
  for (const [x, y, z, a, , h, l] of sign) { const o = new THREE.Mesh(new THREE.PlaneGeometry(l, h), arrow); o.position.set(x, z + h / 2, -y); o.rotation.y = a - Math.PI / 2; scene.add(o); }
  const roof = std(0xdcdad2, { roughness: .5, side: THREE.DoubleSide }), blue = std(0x1d4f8c, { roughness: .5 }), z = booth[0].h + 5.7;
  for (const P of [[[472, 12256.2], [478.1, 12247.5], [473.6, 12238.4], [457.7, 12206.1], [445.1, 12180.6], [438.9, 12189.2], [451.7, 12215.1], [467.7, 12247.5]], [[438.9, 12189.2], [446.8, 12178.4], [438.9, 12162.1], [421.3, 12126.7], [414.1, 12133.2], [420.4, 12145.7], [432.8, 12170.4], [431, 12172.9]], [[414.1, 12133.2], [407.6, 12139], [415, 12155], [420.4, 12145.7]]]) {
    const c = P.reduce((s, p) => [s[0] + p[0] / P.length, s[1] + p[1] / P.length], [0, 0]), slab = (k, y, h, m) => { const g = new THREE.ExtrudeGeometry(new THREE.Shape(P.map(p => new THREE.Vector2(c[0] + (p[0] - c[0]) * k, c[1] + (p[1] - c[1]) * k))), { depth: h, bevelEnabled: false }); g.rotateX(-Math.PI / 2); const o = new THREE.Mesh(g, m); o.position.y = y; o.castShadow = o.receiveShadow = true; scene.add(o); };
    slab(1, z, 1.3, roof); slab(1.004, z + .25, .5, blue); }
}
