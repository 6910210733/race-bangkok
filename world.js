// Bangkok expressway loop, 1 unit = 1 metre. World axes: x = east, y = up, z = south.
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { WET } from './look.js';
import * as THREE from 'three';
import { landmarks, tollPlaza, solid } from './landmarks.js';
import { restArea } from './restarea.js';
const M = window.MAP;
const i16 = s => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return new Int16Array(u.buffer); };
const rows = (s, n) => { const a = i16(s), o = []; for (let i = 0; i < a.length; i += n) o.push(a.subarray(i, i + n)); return o; };
const X = v => v / 2, Y = v => v / 2 + 8000;   // map.js stores half-metres around a datum 8 km north of the origin
const pts = s => rows(s, 2).map(r => [X(r[0]), Y(r[1])]);
const rnd = (seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647)(4242);

export const U = { night: { value: 0 }, time: { value: 0 } };
export const NIGHT = [];              // callbacks run when day/night flips

// ---------------------------------------------------------------- textures
const T2 = {}, NF = 17; let faceC, faceN;
const img = async n => createImageBitmap(await (await fetch('tex/' + n)).blob(), { colorSpaceConversion: 'none' });
export async function loadTextures(onProgress) {
  const flat = ['road_c.jpg', 'road_n.jpg', 'wear.jpg', 'conc_c.jpg', 'conc_n.jpg', 'dirt_c.jpg', 'dirt_n.jpg', 'grass_c.jpg', 'tin_c.jpg', 'tin_n.jpg', 'leaf0.png', 'leaf1.png', 'sky.jpg', ...['slab', 'hedge', 'soffit', 'alu', 'render', 'tile', 'shops', 'signs', 'small'].map(n => `ra_${n}.jpg`), 'ra_palm.png', ...['dindaeng', 'bangna', 'sathu', 'rama9', 'bndd', 'mtt', 'led', 'arrow'].map(n => `sg_${n}.jpg`), ...[0, 1, 2, 3, 4, 5, 6].map(n => `bb${n}.jpg`)], total = flat.length + NF * 2; let done = 0; const tick = () => onProgress?.(++done / total);
  const jobs = flat.map(async n => { const t = new THREE.Texture(await img(n)); t.flipY = false; t.wrapS = t.wrapT = THREE.RepeatWrapping; const ph = /^(sg|bb)/.test(n); t.anisotropy = 12; if (ph) { t.repeat.set(1, -1); t.offset.set(0, 1); } if (ph || /_c|leaf|ra_/.test(n)) t.colorSpace = THREE.SRGBColorSpace; if (n === 'sky.jpg') { t.wrapT = THREE.ClampToEdgeWrapping; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; } t.needsUpdate = true; T2[n.split('.')[0]] = t; tick(); });
  const mk = k => { const d = new Uint8Array(1024 * 1024 * 4 * NF), c = document.createElement('canvas'); c.width = c.height = 1024; const x = c.getContext('2d', { willReadFrequently: true });
    for (let i = 0; i < NF; i++) jobs.push(img(`f${String(i).padStart(2, '0')}_${k}.jpg`).then(b => { x.drawImage(b, 0, 0); d.set(x.getImageData(0, 0, 1024, 1024).data, i * 4194304); b.close(); tick(); }));
    const t = new THREE.DataArrayTexture(d, 1024, 1024, NF); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 12; if (k === 'c') t.colorSpace = THREE.SRGBColorSpace; return t; };
  faceC = mk('c'); faceN = mk('n'); await Promise.all(jobs); faceC.needsUpdate = faceN.needsUpdate = true;
}

// ---------------------------------------------------------------- stations
const W = M.sw, NM = M.nm;
const line = (raw, o, n, loop, main) => {
  const S = [];
  for (let i = 0; i < n; i++) {
    const r = (o + i) * W;
    S.push({ x: X(raw[r]) + raw[r + 8] / 100, y: Y(raw[r + 1]) + raw[r + 9] / 100, h: raw[r + 2] / 100, l: raw[r + 3] / 100, r: raw[r + 4] / 100, f: raw[r + 5], lamp: raw[r + 6] / 10, n: raw[r + 7] / 100 });
  }
  let s = 0;
  S.forEach((p, i) => {
    const a = S[loop ? (i - 1 + n) % n : Math.max(0, i - 1)], b = S[loop ? (i + 1) % n : Math.min(n - 1, i + 1)];
    const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1; p.tx = dx / d; p.ty = dy / d; p.g = (b.h - a.h) / d;
    if (i) s += Math.hypot(p.x - S[i - 1].x, p.y - S[i - 1].y); p.s = s;
  });
  return { S, loop, main, len: loop ? s + Math.hypot(S[0].x - S[n - 1].x, S[0].y - S[n - 1].y) : s };
};
const raw = i16(M.st);
export const network = M.off.slice(0, -1).map((o, k) => line(raw, o, M.off[k + 1] - o, k < 2, k < NM));
export const decks = [...network, ...M.tours.map(t => { const a = i16(t); return line(a, 0, a.length / W, true, true); })];
for (const [i, [a, b, seg]] of M.laps.entries()) {   // the same circuits with a lap of the rest area spliced in
  const t = i16(M.tours[i]), q = i16(seg), z = new Int16Array(t.length - (b - a) * W + q.length); z.set(t.subarray(0, a * W)); z.set(q, a * W); z.set(t.subarray(b * W), a * W + q.length); decks.push(line(z, 0, z.length / W, true, true)); }
export const TOUR = network.length;        // decks[TOUR] and decks[TOUR + 1]: inner loop plus the run to Muang Thong
export function at(k, s, lat = 0) {     // position on a carriageway: s metres along, lat metres to the left
  const D = decks[k], n = D.S.length; s = ((s % D.len) + D.len) % D.len;
  let i = Math.min(n - 1, Math.floor(s / D.len * n)); while (i > 0 && D.S[i].s > s) i--; while (i < n - 1 && D.S[i + 1].s <= s) i++;
  const a = D.S[i], b = D.S[(i + 1) % n], t = (s - a.s) / ((i + 1 < n ? b.s : D.len) - a.s), m = (p, q) => p + (q - p) * t;
  let tx = m(a.tx, b.tx), ty = m(a.ty, b.ty); const d = Math.hypot(tx, ty); tx /= d; ty /= d;
  return { pos: new THREE.Vector3(m(a.x, b.x) - ty * lat, m(a.h, b.h), -(m(a.y, b.y) + tx * lat)), dir: new THREE.Vector3(tx, m(a.g, b.g), -ty), l: m(a.l, b.l), r: m(a.r, b.r), n: a.n, f: a.f, x: m(a.x, b.x), y: m(a.y, b.y) };
}
export function nearest(k, x, y) { let b = 1e9, s = 0; for (const p of decks[k].S) { const d = (p.x - x) ** 2 + (p.y - y) ** 2; if (d < b) { b = d; s = p.s; } } return s; }

// ---------------------------------------------------------------- shader helpers
const NOISE = `
float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float hm(vec2 i){return h21(mod(i,611.));}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hm(i),hm(i+vec2(1,0)),f.x),mix(hm(i+vec2(0,1)),hm(i+vec2(1,1)),f.x),f.y);}
float cell(float p,float size,float lo,float hi){float f=fract(p/size),w=max(fwidth(p)/size,1e-4);float m=smoothstep(lo-w,lo+w,f)-smoothstep(hi-w,hi+w,f);return mix(m,hi-lo,clamp(w*2.-.6,0.,1.));}
float bar(float x,float c,float w){float a=fwidth(x)+1e-4;return clamp((w*.5-abs(x-c))/a+.5,0.,1.)*min(1.,w/a);}
uniform float uNight,uWet;
vec2 gUv=vec2(0.);vec3 gNm=vec3(0.,0.,1.);float gMetal=0.;
vec3 bump(vec3 p,vec3 n){vec3 q0=dFdx(p),q1=dFdy(p);vec2 s0=dFdx(gUv),s1=dFdy(gUv);vec3 a=cross(q1,n),b=cross(n,q0);vec3 T=a*s0.x+b*s1.x,B=a*s0.y+b*s1.y;float d=max(dot(T,T),dot(B,B));if(d<1e-20)return n;float k=inversesqrt(d);return normalize(T*k*gNm.x+B*k*gNm.y+n*gNm.z);}
vec3 nrm(vec4 t,float k){return normalize(vec3((t.xy*2.-1.)*vec2(k,-k),1.));}`;
function patch(mat, attrs, vert, color, extra = {}) {
  mat.onBeforeCompile = sh => {
    sh.uniforms.uNight = U.night; for (const k in WET) sh.uniforms[k] = WET[k]; for (const [k, f] of Object.entries(extra.tex || {})) sh.uniforms[k] = { value: f() };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + attrs.a + '\n' + attrs.v).replace('#include <begin_vertex>', '#include <begin_vertex>\n' + vert);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + Object.keys(extra.tex || {}).map(k => `uniform sampler2D${k[0] === 'a' ? 'Array' : ''} ${k};`).join('') + attrs.v + NOISE + (extra.road ? '\nuniform float uTime,uMirOn;uniform mat4 uMir;uniform sampler2D tMir;uniform vec4 uPlane;uniform vec3 uSky;' : '') + '\nvec3 gEmit=vec3(0.);float gRough=.9;')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal=bump(-vViewPosition,normal);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor=gMetal;')
      .replace('#include <opaque_fragment>', '#include <opaque_fragment>\nif(any(isnan(gl_FragColor))||any(isinf(gl_FragColor)))gl_FragColor=vec4(0.,0.,0.,1.);gl_FragColor.rgb=min(gl_FragColor.rgb,vec3(80.));')
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + color + (extra.road ? '' : 'diffuseColor.rgb*=mix(1.,.66,uWet);gRough*=mix(1.,.72,uWet);'))
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=gRough;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=gEmit;');
  };
  mat.customProgramCacheKey = () => color.length + vert + (extra.key || '');
  return mat;
}
const LAMP = `vec3 lampC=vec3(1.,.66,.31);`;

const roadMat = patch(new THREE.MeshStandardMaterial({ color: 0xffffff }), {
  a: 'attribute vec4 aA;attribute vec4 aB;', v: 'varying vec4 vA;varying vec4 vB;varying vec3 vW;'
}, 'vA=aA;vB=aB;vW=(modelMatrix*vec4(position,1.)).xyz;', `{
  float lat=vA.x,s=vA.y,W=vA.z,n=floor(vA.w+.35);           // lat = metres from the right-hand edge
  float ls=vB.y>.5?2.:1.5,rs=1.;                             // shoulders: main line, ramp
  vec2 q=mat2(.921,.389,-.389,.921)*vW.xz;vec4 t1=texture2D(tRc,vW.xz/1.25),t2=texture2D(tRc,q/5.3),n1=texture2D(tRn,vW.xz/1.25);
  vec3 wr=texture2D(tW,vec2(s/64.,lat/16.+floor(s/640.)*.37)).rgb,wr2=texture2D(tW,vec2(s/113.+.3,lat/23.+.41)).rgb;
  vec3 c=t1.rgb*(.70+t2.g*3.)*vec3(.95,.99,1.05);gUv=vW.xz/1.25;gNm=nrm(n1,mix(.75,.12,smoothstep(3.,40.,length(vW-cameraPosition))));
  float big=vn(vW.xz*.05),fine=vn(mat2(.6,.8,-.8,.6)*vW.xz*7.);
  c*=.84+.32*big;
  float lane=(lat-rs)/3.5,wear=exp(-pow((abs(fract(lane)-.5)-.24)*9.,2.));
  c*=1.-.13*wear*step(0.,lane)*step(lane,n);                 // tyre tracks
  float seg=floor(s/36.);c=mix(c,vec3(.018,.018,.019),clamp(wr.r*1.2,0.,1.)*.72);c*=1.-.50*max(wr.g*.9,wr2.g*.6);c=mix(c,vec3(.02),clamp(wr.b*.8,0.,1.)*.6);
  float pt=step(.86,h21(vec2(seg,floor(lane))))*step(0.,lane)*step(lane,n);c*=1.-.22*pt;
  float j=bar(mod(s,36.),18.,.28);c=mix(c,vec3(.035),j*.85);  // expansion joints between spans
  float dash=step(mod(s,12.),3.),wd=0.;
  for(float k=1.;k<6.;k++){if(k>=n)break;wd+=bar(lat,rs+3.5*k,.13)*dash;}
  float gapL=step(.5,vB.z),gapR=step(.5,vB.w),d2=step(mod(s,6.),3.);
  float el=bar(lat,W-ls,mix(.17,.28,gapL))*mix(1.,d2,gapL),er=bar(lat,rs-.12,mix(.17,.28,gapR))*mix(1.,d2,gapR);
  float worn=(.80+.2*vn(vW.xz*3.))*(1.-.4*wr2.g);float chip=smoothstep(.10,.42,t1.g*1.6+vn(vW.xz*1.3)*.32-.02);wd*=mix(.45,1.,chip);el*=mix(.6,1.,chip);er*=mix(.6,1.,chip);
  c=mix(c,vec3(.74,.74,.71)*worn,clamp(wd+el,0.,1.)*.92);
  c=mix(c,vec3(.80,.56,.08)*worn,er*.92*step(.5,vB.y));c=mix(c,vec3(.74)*worn,er*.92*step(vB.y,.5));
  float g=smoothstep(.55,0.,min(lat,W-lat));c=mix(c,vec3(.16,.145,.12),g*.6);
  diffuseColor.rgb=c;float pm=clamp(wd+el+er,0.,1.);gRough=clamp(mix(.74+.24*n1.b-.13*wear-.30*wr.r-.22*wr.g,.55,pm),.28,1.);
  ${LAMP}float lp=exp(-vB.x*vB.x/190.);gEmit=c*lampC*uNight*(.10+2.3*lp)*mix(1.,.24,uWet);
  // rain: a dark film over the stones, standing water where the surface dips, along the edges and in the wheel tracks
  float edge=smoothstep(2.4,.2,min(lat,W-lat)),dip=vn(vW.xz*.085)*.55+vn(vW.xz*vec2(.31,.27)+7.)*.33+vn(vW.xz*1.3)*.12+edge*.13+.05*wear;float far=length(vW-cameraPosition);
  float pud=smoothstep(.565,.60+.0006*far,dip-(t1.g-.12)*.30)*uWet;float wet=uWet*(1.-.25*smoothstep(.55,.2,dip));float gl=smoothstep(.06,.26,t1.g)*(1.-pud);c*=mix(1.,mix(.50+.45*gl,.20,pud),wet);diffuseColor.rgb=c;
  vec2 rip=vec2(0.);if(uWet>0.&&far<30.){for(int k=0;k<2;k++){vec2 g=vW.xz*(k==0?2.3:3.7)+float(k)*5.3,id=floor(g);float tt=uTime*1.3+h21(id)*9.,ag=fract(tt);vec2 ce=vec2(h21(id+floor(tt)),h21(id+floor(tt)+4.7))*.5+.25,dd=fract(g)-ce;float D=length(dd)+1e-4,q=(D-ag*.42)*34.;rip+=dd/D*sin(q)*exp(-q*q*.05)*(1.-ag)*(1.-ag);}rip*=smoothstep(30.,8.,far);}
  vec3 V=(cameraPosition-vW)/far;float F=.02+.98*pow(1.-clamp(V.y,0.,1.),5.);
  if(uWet>0.){vec3 rf=uSky;if(uMirOn>.5){vec4 m=uMir*vec4(vW,1.);vec2 uv=m.xy/m.w+rip*.05*pud*min(1.,6./far)+(n1.xy-.5)*mix(.045,.002,pud)*min(1.,9./far);float off=1.-smoothstep(.5,2.6,abs(dot(uPlane,vec4(vW,1.))));vec3 z=textureLod(tMir,uv,.4).rgb;if(pud<.98){vec3 y=vec3(0.);for(int k=0;k<7;k++){float e=float(k)-3.;y+=min(textureLod(tMir,uv+vec2(0.,e*.019),2.6).rgb,vec3(9.))*exp(-e*e*.16);}z=mix(y/4.0,z,pud);}rf=mix(uSky*.55,z,off);}
    gEmit+=rf*wet*mix(min(F*.8+.010+.030*gl,.52),min(F*1.5+.035,.95),pud)*mix(1.,uMirOn,.6);}
  gRough=mix(gRough,uMirOn>.5?.8:mix(.36,.10,pud),wet);if(uWet>.5)gNm=normalize(mix(gNm,vec3(rip*.4,1.),pud));
}`, { road: 1, tex: { tRc: () => T2.road_c, tRn: () => T2.road_n, tW: () => T2.wear } });
const CT = { tex: { tCc: () => T2.conc_c, tCn: () => T2.conc_n } };
const concMat = patch(new THREE.MeshStandardMaterial({ color: 0xffffff, side: THREE.DoubleSide }), {
  a: 'attribute vec3 aC;', v: 'varying vec3 vC;varying vec3 vW;varying float vNy;'
}, 'vC=aC;vW=(modelMatrix*vec4(position,1.)).xyz;vNy=normal.y;', `{
  float up=step(.6,abs(vNy));gUv=mix(vec2(vC.x,-vC.y)/2.6,vW.xz/2.6,up);vec4 t=texture2D(tCc,gUv),n=texture2D(tCn,gUv);gNm=nrm(n,.9);
  float big=vn(vec2(vC.x*.045,vW.y*.2)),st=texture2D(tCc,vec2(vC.x*.21,vC.y*.05+.3)).g*2.2;
  vec3 c=t.rgb*(.72+.42*big);float wall=step(.5,vC.z)*(1.-up);
  c*=1.-.42*smoothstep(.62,.95,st)*(1.-up)*smoothstep(-2.,.95,vC.y);           // rain streaks from the coping
  c=mix(c,vec3(.035),.55*wall*smoothstep(.55,.8,vn(vec2(vC.x*.09,3.)))*bar(vC.y,.38+.12*vn(vec2(vC.x*.3,8.)),.16)*vn(vec2(vC.x*2.,vC.y*30.)));   // tyre scuffs
  c*=mix(1.,.55,wall*smoothstep(.22,.0,vC.y));c*=1.-.6*bar(mod(vC.x,12.),6.,.035);c=mix(c,c*1.25,wall*smoothstep(.86,.95,vC.y));
  diffuseColor.rgb=c;gRough=.55+.42*n.b;
  ${LAMP}gEmit=c*lampC*uNight*(.05+.75*step(.5,vC.z)*exp(-vC.y*vC.y));
}`, CT);
// free-standing parts, mapped in metres from their own box
const LOCAL = { a: '', v: 'varying vec3 vL;varying vec3 vN2;' }, LOCALV = 'vN2=normal;vL=position*vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));';
const pierMat = patch(new THREE.MeshStandardMaterial({ color: 0xffffff }), LOCAL, LOCALV, `{gUv=(abs(vN2.y)>.6?vL.xz:vec2(abs(vN2.x)>.5?vL.z:vL.x,-vL.y))/2.6;vec4 t=texture2D(tCc,gUv),n=texture2D(tCn,gUv);gNm=nrm(n,.9);vec3 c=t.rgb*(.78+.3*vn(vL.xy*.4));c*=mix(.55,1.,smoothstep(0.,1.6,vL.y));diffuseColor.rgb=c;gRough=.55+.42*n.b;gEmit=c*vec3(1.,.62,.3)*uNight*.10;}`, CT);
const tinMat = patch(new THREE.MeshStandardMaterial({ color: 0xffffff }), LOCAL, LOCALV, `{gUv=vec2(vL.x/1.15,length(vL.yz)/1.15);vec4 t=texture2D(tTc,gUv),n=texture2D(tTn,gUv);gNm=nrm(n,1.);float l=dot(t.rgb,vec3(.33));float rust=smoothstep(.04,.18,t.r-t.b);vec3 c=mix(diffuseColor.rgb*l*2.4,t.rgb,rust);c*=.7+.5*vn(vL.xz*.35);c=mix(c,vec3(.20,.09,.04),smoothstep(.62,.9,vn(vL.xz*.22+diffuseColor.r*90.))*.5);diffuseColor.rgb=c;gRough=.42+.4*n.b;gMetal=.15*(1.-rust);gEmit=c*vec3(1.,.62,.3)*uNight*.10;}`, { tex: { tTc: () => T2.tin_c, tTn: () => T2.tin_n } });

// ---------------------------------------------------------------- decks
function meshFrom(pos, nor, idx, attrs, mat, cast = true) {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); if (nor) g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  for (const [k, [a, n]] of Object.entries(attrs)) g.setAttribute(k, new THREE.Float32BufferAttribute(a, n));
  g.setIndex(idx); if (!nor) g.computeVertexNormals(); const m = new THREE.Mesh(g, mat); m.castShadow = cast; m.receiveShadow = true; return m;
}
const guard = [];                       // posts of the steel guard rail along ground-level ramps
const WALL = 0.95, railMat = new THREE.MeshStandardMaterial({ color: 0xb4b8b8, metalness: .55, roughness: .45, side: THREE.DoubleSide });
export const roads = [];   // left out of the mirror picture
function buildDeck(D, k, scene) {
  const n = D.S.length, C = 110;
  for (let c0 = 0; c0 < (D.loop ? n : n - 1); c0 += C) {
    const c1 = Math.min(D.loop ? n : n - 1, c0 + C);
    const P = [], N = [], I = [], A = [], B = [], bp = [], bi = [], bc = [], rp = [], ri = [];
    for (let i = c0; i <= c1; i++) {
      const p = D.S[i % n], s = i >= n ? D.len : p.s, nx = -p.ty, ny = p.tx, z = p.h - (D.main ? 0 : .035), w = p.l + p.r;
      const L = 1 / Math.hypot(1, p.g);
      for (let q = 0; q < 5; q++) { const lat = -p.r + w * q / 4; P.push(p.x + nx * lat, z, -(p.y + ny * lat)); N.push(-p.g * p.tx * L, L, p.g * p.ty * L); A.push(lat + p.r, s, w, p.n); B.push(p.lamp, D.main ? 1 : 0, p.f & 1, p.f & 2 ? 1 : 0); }
      if (i < c1) for (let q = 0; q < 4; q++) { const a = (i - c0) * 5 + q; I.push(a, a + 5, a + 1, a + 1, a + 5, a + 6); }
      // underside and walls: one strip of 12 profile points, duplicated for flat shading
      const low = z < 3.6, flat = !D.main && z < .75, wl = p.f & 37 || flat ? -.02 : WALL, wr = p.f & 10 || flat ? -.02 : WALL, th = low ? z + .3 : .32, bx = low ? w / 2 : w * .27, by = low ? z + .3 : 1.9, mid = (p.l - p.r) / 2;
      const prof = [[p.l, 0], [p.l + .12, wl], [p.l + .34, wl], [p.l + .42, -th], [mid + bx + (low ? .42 : .5), -Math.max(th, .5)], [mid + bx, -by], [mid - bx, -by], [mid - bx - (low ? .42 : .5), -Math.max(th, .5)], [-p.r - .42, -th], [-p.r - .34, wr], [-p.r - .12, wr], [-p.r, 0]];
      for (let q = 0; q < 11; q++) for (const e of [prof[q], prof[q + 1]]) { bp.push(p.x + nx * e[0], z + e[1], -(p.y + ny * e[0])); bc.push(s, e[1], (q === 0 || q === 10) ? 1 : 0); }
      for (const [e, f, bare, low] of [[p.l + .23, wl, p.f & 5, flat || p.f & 32], [-p.r - .23, wr, p.f & 10, flat]]) for (const y of low ? [.43, .76] : [1.18, 1.27]) { rp.push(p.x + nx * e, z + (f > 0 || low && !bare ? y : -.2), -(p.y + ny * e)); if (low && !bare && y > .5 && i % 1 === 0) guard.push({ x: p.x + nx * (e + Math.sign(e) * .1), y: p.y + ny * (e + Math.sign(e) * .1), z: z - .1, s: [.12, .8, .12] }); }
      if (i < c1) for (const q of [0, 2]) { const a = (i - c0) * 4 + q; ri.push(a, a + 1, a + 4, a + 1, a + 5, a + 4); }
      if (i < c1) for (let q = 0; q < 11; q++) { const a = (i - c0) * 22 + q * 2; bi.push(a, a + 1, a + 22, a + 1, a + 23, a + 22); }
    }
    const road = meshFrom(P, N, I, { aA: [A, 4], aB: [B, 4] }, roadMat, false); roads.push(road); scene.add(road, meshFrom(bp, null, bi, { aC: [bc, 3] }, concMat), meshFrom(rp, null, ri, {}, railMat, false));
  }
}
function ribbon(P, w, y, mat, scene, close) {
  const pos = [], idx = [], nor = [], c = []; let s = 0;
  P.forEach((p, i) => { const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)], d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / d, ny = (b[0] - a[0]) / d; if (i) s += Math.hypot(p[0] - P[i - 1][0], p[1] - P[i - 1][1]);
    for (const e of [w / 2, -w / 2]) { pos.push(p[0] + nx * e, y, -(p[1] + ny * e)); nor.push(0, 1, 0); c.push(e, s, w); }
    if (i) { const q = i * 2; idx.push(q - 2, q - 1, q, q - 1, q + 1, q); } });
  const m = meshFrom(pos, nor, idx, { aC: [c, 3] }, mat, false); scene.add(m); return m;
}
function polygon(P, y, mat, scene) { const g = new THREE.ShapeGeometry(new THREE.Shape(P.map(p => new THREE.Vector2(...p)))); g.rotateX(-Math.PI / 2); g.translate(0, y, 0); const m = new THREE.Mesh(g, mat); m.receiveShadow = true; scene.add(m); }

// ---------------------------------------------------------------- instancing in 700 m tiles
const LOD = [];
let wide = null;   // what normally draws at any distance; phones drop it beyond a couple of kilometres
export function thin(scene) { const had = new Set(LOD.map(l => l[0])); wide = []; scene.updateMatrixWorld(true); scene.traverse(o => { if (!o.isMesh || had.has(o) || o.parent !== scene) return; const g = o.geometry; if (!g.boundingSphere) g.computeBoundingSphere(); const s = (o.isInstancedMesh ? o.boundingSphere : g.boundingSphere).clone().applyMatrix4(o.matrixWorld); if (s.radius < 900) wide.push([o, s.center.x, s.center.z, s.radius + (o.isInstancedMesh ? 3600 : 1800)]); }); }
export function cull(p, far = 1) { if (wide) for (const [m, x, z, d] of wide) m.visible = far >= 1 || (x - p.x) ** 2 + (z - p.z) ** 2 < d * d; for (const [m, x, z, d] of LOD) m.visible = (x - p.x) ** 2 + (z - p.z) ** 2 < (d * far) ** 2; }
function instanced(geo, mat, items, scene, { info, cast = true, size = 700, far = 1e5 } = {}) {
  const T = new Map(); for (const it of items) { const k = Math.floor(it.x / size) + ',' + Math.floor(it.y / size); (T.get(k) || T.set(k, []).get(k)).push(it); }
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), v = new THREE.Vector3(), sc = new THREE.Vector3();
  for (const L of T.values()) {
    const g = info ? geo.clone() : geo, im = new THREE.InstancedMesh(g, mat, L.length), inf = info && new Float32Array(L.length * 4);
    L.forEach((it, i) => { q.setFromAxisAngle(up, it.a || 0); im.setMatrixAt(i, m4.compose(v.set(it.x, it.z || 0, -it.y), q, sc.set(...it.s))); if (info) inf.set(it.i, i * 4); if (it.c) im.setColorAt(i, it.c); });
    if (info) g.setAttribute('aI', new THREE.InstancedBufferAttribute(inf, 4));
    im.castShadow = cast; im.receiveShadow = true; im.computeBoundingSphere(); scene.add(im); if (far < 1e5) LOD.push([im, im.boundingSphere.center.x, im.boundingSphere.center.z, far + 500]);
  }
}
const facade = patch(new THREE.MeshStandardMaterial({ color: 0xffffff }), {
  a: 'attribute vec4 aI;', v: 'varying vec3 vL;varying vec3 vN2;flat varying vec4 vI;flat varying vec3 vD;'
}, 'vI=aI;vN2=normal;vD=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));vL=position*vD;', `{
  // tile width, tile height, bay, storey of each facade layer
  const vec4 LY[17]=vec4[17](vec4(16.8,13.6,4.2,3.4),vec4(16.8,13.6,4.2,3.4),vec4(16.8,13.6,4.2,3.4),vec4(16.8,10.8,4.2,3.6),vec4(12.8,6.2,3.2,3.1),vec4(14.4,12.4,3.6,3.1),vec4(14.4,12.4,3.6,3.1),vec4(18.,23.4,1.5,3.9),vec4(18.,23.4,1.5,3.9),vec4(16.,23.4,2.,3.9),vec4(21.6,19.2,7.2,3.2),vec4(21.6,19.2,7.2,3.2),vec4(21.6,19.2,7.2,3.2),vec4(16.,19.5,3.2,3.9),vec4(18.,15.,6.,3.),vec4(14.,14.,.5,.5),vec4(1.6,1.6,.4,.4));
  int ly=int(vI.x+.5);float seed=vI.y,H=vD.y;float gable=step(.5,abs(vN2.x)),roof=step(.5,vN2.y);
  float wd=gable>.5?vD.z:vD.x,u=(gable>.5?-vL.z*sign(vN2.x):vL.x*sign(vN2.z+.001))+wd*.5,v=vL.y;vec2 p=vec2(u,v),off=vec2(0.);bool low=ly<3;
  if(roof>.5){ly=15;p=vL.xz+vec2(200.);}
  else if(low&&gable>.5){ly=15;}
  else if(low&&v<3.6&&H>5.){ly=3;off=vec2(floor(h21(vec2(seed,1.))*4.)*4.2,floor(h21(vec2(seed,2.))*3.)*3.6);}
  else{if(ly>=10&&ly<=12&&H>45.&&v<15.)ly=14;
    vec4 q=LY[ly];float up=low&&H>5.?3.6:0.,nb=max(1.,floor(wd/q.z+.5)),nf=max(1.,floor((H-up)/q.w+.5));
    p.x*=nb*q.z/wd;p.y=(v-up)*nf*q.w/(H-up);if(ly==14)p.y=v;else off=vec2(floor(h21(vec2(seed,5.+gable))*8.)*q.z,floor(h21(vec2(seed,3.))*6.)*q.w);}
  vec4 q=LY[ly];vec2 k=vec2(1.,-1.)/q.xy,uv=(p+off)*k,b0=roof>.5?vL.xz:vec2(u,v),gx=dFdx(b0)/q.xy,gy=dFdy(b0)/q.xy;
  vec4 t=textureGrad(aFc,vec3(uv,float(ly)),gx,gy),n=textureGrad(aFn,vec3(uv,float(ly)),gx,gy);
  vec3 c=t.rgb;if(ly==15&&roof<.5){vec2 w=vec2(u,-v)/3.1;c=texture2D(tCc,w).rgb*(.72+.9*texture2D(tCc,vec2(u*.05,-v*.02+seed)).g);n.b=.9;n.xy=vec2(.5);}float gl=smoothstep(.34,.14,n.b)*(1.-roof);
  gUv=b0/8.;gNm=normalize(vec3(n.xy*2.-1.,1.));
  float a=h21(vec2(seed,11.)),b=h21(vec2(seed,12.));
  vec3 tint=mix(vec3(1.),a<.18?vec3(1.12,1.,.84):a<.44?vec3(.86,.99,1.10):a<.58?vec3(1.10,.88,.80):a<.72?vec3(.84,1.03,.93):vec3(1.06,1.05,1.04),ly==4||ly==15?1.:.75)*(.74+.42*b);
  if(vI.w>.5)tint=vI.w<1.5?vec3(1.02,.96,.95):vI.w<2.5?vec3(1.22,1.21,1.17):vI.w<3.5?vec3(1.18,1.04,.80):vI.w<4.5?vec3(.52,.51,.49):vec3(.98,.80,.60);
  c*=mix(tint,vec3(1.),gl);if(vI.w>3.5&&vI.w<4.5){c*=mix(1.,.22,gl);gl=0.;}
  c*=.80+.34*vn(vec2(u*.06+seed*40.,v*.03));                                    // uneven weathering
  if(roof<.5){float top=smoothstep(3.2,0.,H-v);c*=1.-.30*(1.-gl)*top*smoothstep(.35,.8,vn(vec2(u*1.7,seed*9.+v*.05)));c*=mix(.62,1.,smoothstep(0.,3.5,v));}
  bool cw=ly>=7&&ly<=9;gMetal=gl*(cw?.62:.40);c=mix(c,cw?c*1.7+.03:c*1.3+vec3(.075,.085,.095),gl);
  diffuseColor.rgb=c;gRough=mix(clamp(n.b,.3,1.),cw?.05:.10,gl);
  // night: lights behind the glass, shop signs, spill from the street
  vec2 id=floor(p/vec2(cw?q.z*2.:q.z*(ly>=10&&ly<=12?.5:1.),q.w));float r1=h21(id+seed*53.),r2=h21(id+seed*31.+7.),r3=h21(id*1.7+seed*11.);
  float on=step(cw?.72:.62,r1)*gl*(cw?.34:1.);vec3 wc=mix(vec3(1.,.60,.27),vec3(.80,.92,1.),step(cw?.45:.80,r3));float lum=dot(t.rgb,vec3(.33));
  float fy=fract(p.y/q.w);gEmit=wc*on*(.10+.75*r2*r2)*(.5+3.*lum)*(cw?mix(.35,1.5,fy*fy):1.);
  if(ly==3){float y=mod(p.y+off.y,3.6);float sg=smoothstep(2.66,2.72,y)*smoothstep(3.54,3.48,y);gEmit=t.rgb*sg*1.5*step(.35,r1)+wc*gl*.5*step(.45,r2);}
  gEmit=(gEmit+c*vec3(.55,.36,.20)*.42*exp(-v*.10))*uNight;
}`, { tex: { aFc: () => faceC, aFn: () => faceN, tCc: () => T2.conc_c } });

const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: .9, ...o });
const box = (() => { const g = new THREE.BoxGeometry(1, 1, 1); g.translate(0, .5, 0); return g; })();
function gable() { const g = new THREE.BufferGeometry(), v = [[-.52, 0, .56], [.52, 0, .56], [.52, 1, 0], [-.52, 1, 0], [.52, 0, -.56], [-.52, 0, -.56]], f = [[0, 1, 2], [0, 2, 3], [4, 5, 3], [4, 3, 2], [1, 4, 2], [5, 0, 3]]; g.setAttribute('position', new THREE.Float32BufferAttribute(f.flat().flatMap(i => v[i]), 3)); g.computeVertexNormals(); return g; }

const nearRoute = (() => { const s = new Set(); for (const D of network.slice(0, NM)) for (const p of D.S) for (let i = -5; i <= 5; i++) for (let j = -5; j <= 5; j++) s.add((Math.floor(p.x / 45) + i) * 1e4 + Math.floor(p.y / 45) + j); return (x, y) => s.has(Math.floor(x / 45) * 1e4 + Math.floor(y / 45)); })();
const card = seed => { const P = [], N = [], V = [], I = [], r = () => (seed = (seed * 16807) % 2147483647) / 2147483647, e = new THREE.Euler(), v = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
    for (let i = 0; i < 13; i++) { const a = r() * 6.283, y = r() * 1.7 - .75, rad = Math.sqrt(Math.max(0, 1 - y * y * .8)) * .62; c.set(Math.cos(a) * rad, y * .62, Math.sin(a) * rad); e.set(r() * 3, r() * 6.3, r() * 3); const s = .62 + r() * .3;
      [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([x, z]) => { v.set(x * s, z * s, 0).applyEuler(e).add(c); P.push(v.x, v.y, v.z); n.copy(v).setY(v.y + .55).normalize(); N.push(n.x, n.y, n.z); V.push((x + 1) / 2, (z + 1) / 2); }); I.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(V, 2)); g.setIndex(I); return g; };
const concMat3 = patch(new THREE.MeshStandardMaterial({ color: 0xffffff }), { a: '', v: 'varying vec3 vW;varying vec3 vN2;' }, 'vN2=normal;vW=(modelMatrix*vec4(position,1.)).xyz;', `{gUv=(abs(vN2.y)>.6?vW.xz:vec2(vW.x+vW.z,-vW.y))/2.6;vec4 t=texture2D(tCc,gUv),n=texture2D(tCn,gUv);gNm=nrm(n,.8);diffuseColor.rgb=t.rgb*(.8+.3*vn(vW.xy*.3));gRough=.55+.42*n.b;gEmit=diffuseColor.rgb*vec3(1.,.62,.3)*uNight*.1;}`, CT);
const lotMat = () => patch(new THREE.MeshStandardMaterial({ color: 0xffffff, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -12 }), { a: 'attribute vec3 aC;', v: 'varying vec3 vW;' }, 'vW=(modelMatrix*vec4(position,1.)).xyz;', `{vec4 a=texture2D(tRc,vW.xz/1.4),b=texture2D(tRc,vW.zx/7.);gUv=vW.xz/1.4;gNm=nrm(texture2D(tRn,gUv),.5);vec3 c=a.rgb*(.85+b.g*2.6)*(.85+.3*vn(vW.xz*.2));c*=1.-.16*smoothstep(.55,.9,vn(vW.xz*.32)*.7+vn(vW.xz*2.1)*.3);diffuseColor.rgb=c;gRough=.85;gEmit=c*vec3(1.,.8,.52)*uNight*.75;}`, { tex: { tRc: () => T2.road_c, tRn: () => T2.road_n } });
function city(scene) {
  const tanks = [], blue = [], boxes = [];
  const B = [], roofs = [], tin = [0x8a4a30, 0x9a5a38, 0x6b7a86, 0x3f6a5a, 0x7d7f80, 0x54708c, 0x9b9a94, 0x7c3f34].map(c => new THREE.Color(c));
  for (const r of rows(M.low, 7)) {
    const x = X(r[0]), y = Y(r[1]), w = r[2] / 20, l = r[3] / 20, a = r[4] * Math.PI / 1800, h = r[5] / 20, t = r[6] >> 3, sd = (r[6] & 7) / 8 + rnd() * .12;
    const ly = t === 0 ? Math.floor(rnd() * 3) : t === 1 ? 4 : t === 2 ? 5 + Math.floor(rnd() * 2) : 16;
    B.push({ x, y, a, s: [w, h, l], i: [ly, rnd(), h, 0] });
    if (t !== 1 && t !== 3 && nearRoute(x, y)) for (let q = 0, c = Math.cos(a), s = Math.sin(a); q < w / 7; q++) { const u = (rnd() - .5) * w * .9, v = (rnd() - .5) * l * .6, px = x + u * c - v * s, py = y + u * s + v * c, k = rnd(); if (k < .5) tanks.push({ x: px, y: py, z: h, a: 0, s: [1.15, 1.9, 1.15] }); else if (k < .7) blue.push({ x: px, y: py, z: h, a: 0, s: [1, 1.5, 1] }); else boxes.push({ x: px, y: py, z: h, a, s: [1.1, .9, .8] }); }
    if (t === 1 || t === 3) roofs.push({ x, y, z: h, a, s: [w, t === 1 ? 2.6 : 3.4, l], c: tin[Math.floor(rnd() * 8)] });
    else if (rnd() < .3) B.push({ x, y, z: h, a, s: [Math.min(w * .3, 6), 2.6, l * .45], i: [15, sd, 3, 0] });
  }
  for (const [x2, y2, w, l, deg, h] of rows(M.tall, 6)) {
    const x = X(x2), y = Y(y2);
    const a = deg * Math.PI / 180, sd = rnd(), t = h > 62 ? (rnd() < .42 ? 7 + Math.floor(rnd() * 3) : 10 + Math.floor(rnd() * 3)) : [5, 6, 13, 13, 9, 11][Math.floor(rnd() * 6)];
    B.push({ x, y, a, s: [w, h, l], i: [t, sd, h, 0] });
    if (h > 40) B.push({ x, y, z: h, a, s: [w * .55, Math.min(9, h * .06), l * .55], i: [t < 10 ? t : 15, sd, 9, 0] });
    if (h > 120) B.push({ x, y, a, s: [w * 1.04, 15, l * 1.04], i: [t < 10 ? t : 14, sd, 15, 0] });
  }
  // King Power MahaNakhon (314 m): glass shaft with the spiral of missing "pixels"
  for (let f = 0; f < 39; f++) { const cut = (f / 39 * 7) % 4; for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { const edge = i === 0 || j === 0 || i === 3 || j === 3; if (edge) { const ang = (Math.atan2(j - 1.5, i - 1.5) / Math.PI * 2 + 4) % 4, d = Math.min(Math.abs(ang - cut), 4 - Math.abs(ang - cut)); if (f > 3 && f < 37 && d < .62 && rnd() < .85) continue; } B.push({ x: -380 + (i - 1.5) * 9.6, y: -520 + (j - 1.5) * 9.6, z: f * 8, a: 0, s: [9.6, 8, 9.6], i: [8, .13, 8, 0] }); } }
  const small = B.filter(b => b.s[1] < 24), big = B.filter(b => b.s[1] >= 24); B.length = 0;
  landmarks(scene, big, NIGHT, concMat3); restArea(scene, { T: T2, NIGHT, U, patch, std, instanced, box, LOD, lot: lotMat, card }, decks[TOUR + 2].S); const arrow = new THREE.MeshStandardMaterial({ map: T2.sg_arrow, roughness: .42, emissive: 0xffffff, emissiveMap: T2.sg_arrow, emissiveIntensity: .55 }); tollPlaza(scene, rows(M.booth, 7).map(r => ({ x: X(r[0]) + r[5] / 100, y: Y(r[1]) + r[6] / 100, h: r[2] / 100, a: r[3] / 1000, k: r[4] })), NIGHT, arrow);
  instanced(box, facade, big, scene, { info: true }); instanced(box, facade, small, scene, { info: true, far: 4200 });
  instanced(gable(), tinMat, roofs, scene, { far: 3600 });
  const cyl = new THREE.CylinderGeometry(.5, .5, 1, 14); cyl.translate(0, .5, 0);
  instanced(cyl, std(0xc9ccce, { metalness: .85, roughness: .28 }), tanks, scene, { far: 1100 }); instanced(cyl, std(0x2c5f9e, { roughness: .5 }), blue, scene, { far: 1100 }); instanced(box, std(0xb9b6ac, { roughness: .6 }), boxes, scene, { far: 900 });
  const add = (g, c, x, y, z, o) => { const m = new THREE.Mesh(g, std(c, o)); m.position.set(x, z, -y); m.castShadow = true; scene.add(m); return m; };
  // Victory Monument: 50 m bayonet obelisk on a round plinth
  add(new THREE.CylinderGeometry(30, 34, 3, 40), 0xb9b2a4, 680, 4080, 1.5); add(new THREE.CylinderGeometry(11, 14, 8, 10), 0xb0a898, 680, 4080, 7);
  for (let i = 0; i < 5; i++) { const a = i * Math.PI * .4, g = new THREE.CylinderGeometry(.5, 3.4, 40, 4); add(g, 0xc9c3b6, 680 + Math.cos(a) * 3, 4080 + Math.sin(a) * 3, 31); add(new THREE.BoxGeometry(2, 6, 2), 0x3d3a34, 680 + Math.cos(a) * 14, 4080 + Math.sin(a) * 14, 9); }
  // river bridges, seen on the horizon
  const bridge = (x, y, ang, span, ph, col, style) => { const G = new THREE.Group(), mk = (g, c) => { const m = new THREE.Mesh(g, std(c, { roughness: .6 })); G.add(m); return m; };
    mk(new THREE.BoxGeometry(span * 2.6, 3, 32), 0x9a968c).position.y = 44;
    for (const s of [-1, 1]) { if (style) for (const e of [-1, 1]) { const m = mk(new THREE.CylinderGeometry(1.6, 4, ph, 4), col); m.position.set(s * span / 2, ph / 2, e * 11); m.rotation.x = -e * .13; } else mk(new THREE.BoxGeometry(5, ph, 4), col).position.set(s * span / 2, ph / 2, 0);
      const v = []; for (let i = 2; i < 16; i++) for (const d of [-1, 1]) v.push(s * span / 2, ph * (.96 - .025 * (16 - i)), 0, s * span / 2 + d * i * span / 32, 45, 0); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); G.add(new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: style ? 0xd9b44a : 0xe8e6e0 }))); }
    G.position.set(x, 0, -y); G.rotation.y = ang; scene.add(G); };
  bridge(-3529, -5066, .75, 450, 87, 0xe9e6dd, 0); bridge(800, -7453, 1.2, 326, 164, 0xd8c48a, 1); bridge(1750, -6850, -.5, 398, 173, 0xd8c48a, 1);
  // trees
  const T = rows(M.trees, 3).map(r => ({ x: X(r[0]), y: Y(r[1]), h: r[2] / 100 }));
  for (const k of [0, 1]) { const m = new THREE.MeshStandardMaterial({ map: T2['leaf' + k], alphaTest: .42, side: THREE.DoubleSide, roughness: .75 });
    m.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal=normalize(vNormal);'); };
    instanced(card(77 + k * 9), m, T.filter((_, i) => i % 5 < 3 === (k === 0)).map(t => { const f = .8 + rnd() * .35; return { x: t.x, y: t.y, z: t.h * .66, a: rnd() * 6, s: [t.h * .5, t.h * .46, t.h * .5], c: new THREE.Color(f, f, f * .9) }; }), scene, { far: 2600 }); }
  instanced(box, std(0x4a3d2e), T.map(t => ({ x: t.x, y: t.y, s: [.3, t.h * .5, .3] })), scene, { far: 1500 });
}

function ground(scene) {
  const g = new THREE.PlaneGeometry(70000, 70000); g.rotateX(-Math.PI / 2); g.setAttribute('aC', new THREE.Float32BufferAttribute(new Float32Array(12), 3));
  const GT = { tex: { tDc: () => T2.dirt_c, tDn: () => T2.dirt_n, tGc: () => T2.grass_c, tCc: () => T2.conc_c, tRc: () => T2.road_c } };
  const mk = (col, off, rough = '.95') => patch(new THREE.MeshStandardMaterial({ color: 0xffffff, polygonOffset: true, polygonOffsetFactor: off, polygonOffsetUnits: off * 4 }), { a: 'attribute vec3 aC;', v: 'varying vec3 vC;varying vec3 vW;' }, 'vC=aC;vW=(modelMatrix*vec4(position,1.)).xyz;', `{vec3 c;${col}diffuseColor.rgb=c;gRough=${rough};gEmit=c*vec3(1.,.62,.3)*uNight*.16;}`, GT);
  const m = new THREE.Mesh(g, mk('float a=vn(vW.xz*.02),b=vn(vW.xz*.35);gUv=vW.xz/3.1;vec3 di=texture2D(tDc,gUv).rgb,gr=texture2D(tGc,vW.xz/2.7).rgb*(.55+.6*texture2D(tGc,vW.zx/17.).g*2.),pv=texture2D(tCc,vW.xz/4.3).rgb;gNm=nrm(texture2D(tDn,gUv),.8);float g2=vn(vW.xz*.11+30.);c=mix(di,gr,smoothstep(.42,.62,a*.6+g2*.4));c=mix(c,pv*.62,smoothstep(.60,.66,vn(vW.xz*.035+90.)));c*=.75+.4*b;{float dd=length(vW-cameraPosition);vec2 r=mat2(.92,.39,-.39,.92)*vW.xz;vec2 id=floor(r/vec2(17.,34.)),f=fract(r/vec2(17.,34.));float q=h21(id);vec3 m=q<.5?vec3(.33,.31,.28):q<.66?vec3(.40,.22,.14):q<.74?vec3(.18,.28,.24):q<.84?vec3(.26,.32,.37):q<.93?vec3(.10,.15,.07):vec3(.52,.50,.46);m*=.6+.6*h21(id+7.);m=mix(vec3(.13,.13,.125),m,step(.1,f.x)*step(.06,f.y));float av=smoothstep(2500.,5200.,dd);m=mix(m,vec3(.29,.262,.225)*(.72+.56*vn(vW.xz*.0045)*vn(vW.xz*.02+3.)*1.6),av);c=mix(c,m,smoothstep(500.,1100.,dd));}', 0)); m.position.y = -.12; m.receiveShadow = true; scene.add(m);
  const grass = mk('vec3 g=texture2D(tGc,vW.xz/2.7).rgb;c=g*(.55+1.1*texture2D(tGc,vW.zx/19.).g)*(.75+.5*vn(vW.xz*.05));', -1), wat = std(0x2c3329, { roughness: .08, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8 });
  for (const s of M.parks) polygon(pts(s), -.08, grass, scene); for (const s of M.water) polygon(pts(s), -.04, wat, scene);
  for (const s of M.river) ribbon(pts(s), 240, -.05, wat, scene); for (const s of M.canal) ribbon(pts(s), 14, -.04, wat, scene);
  const road = mk('c=texture2D(tRc,vW.xz/2.3).rgb*(.9+texture2D(tRc,vW.zx/9.).g*2.)*(.8+.3*vn(vW.xz*.4));float w=vC.z,x=vC.x;float d=step(mod(vC.y,9.),3.);float l=bar(abs(x),w*.5-.9,.14);for(float k=1.;k<4.;k++)l+=bar(abs(x),3.3*k,.13)*d*step(3.3*k,w*.5-2.);l+=bar(abs(x),.18,.1);c=mix(c,vec3(.68),clamp(l,0.,1.)*.75);float k=smoothstep(w*.5-.5,w*.5-.3,abs(x));c=mix(c,vec3(.40,.38,.35),k);', -3);
  for (const [w, s] of M.roads) ribbon(pts(s), w, 0, road, scene);
  const bal = mk('c=mix(vec3(.24,.21,.18),vec3(.16,.14,.12),vn(vW.xz*2.));float r=abs(abs(abs(vC.x)-2.4)-.5);c=mix(c,vec3(.30,.24,.2),bar(r,0.,.1));c=mix(c,vec3(.33,.31,.28),cell(vC.y,.6,0.,.35)*step(abs(abs(vC.x)-2.4),1.));', -2);
  for (const s of M.srt) ribbon(pts(s), 12, .02, bal, scene);
}

function rails(scene) {      // BTS and Airport Rail Link viaducts
  const col = [], conc = concMat;
  for (const s of M.rail) { const R = rows(s, 3).map(r => [X(r[0]), Y(r[1]), r[2] / 100]), pos = [], idx = [], c = [];
    const prof = [[4.4, 1.1], [4.4, -.4], [1.6, -2], [-1.6, -2], [-4.4, -.4], [-4.4, 1.1], [-4.1, 1.1], [-4.1, 0], [4.1, 0], [4.1, 1.1], [4.4, 1.1]];
    R.forEach((p, i) => { const a = R[Math.max(0, i - 1)], b = R[Math.min(R.length - 1, i + 1)], d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / d, ny = (b[0] - a[0]) / d;
      for (let q = 0; q < 10; q++) for (const e of [prof[q], prof[q + 1]]) { pos.push(p[0] + nx * e[0], p[2] + e[1], -(p[1] + ny * e[0])); c.push(i * 8, e[1], 0); }
      if (i) for (let q = 0; q < 10; q++) { const k = (i - 1) * 20 + q * 2; idx.push(k, k + 20, k + 1, k + 1, k + 20, k + 21); }
      if (i % 4 === 2) { let hit = false; for (let k = 0; k < network.length && !hit; k++) for (let j = 0; j < network[k].S.length; j += 2) { const S = network[k].S[j]; if ((S.x - p[0]) ** 2 + (S.y - p[1]) ** 2 < (S.l + S.r) ** 2 * .36 + 9) { hit = true; break; } } if (!hit) col.push({ x: p[0], y: p[1], s: [2, p[2] - 1.8, 2] }); } });
    scene.add(meshFrom(pos, null, idx, { aC: [c, 3] }, conc)); }
  instanced(box, pierMat, col, scene);
}

function furniture(scene) {
  const P = rows(M.piers, 5).map(r => ({ x: X(r[0]), y: Y(r[1]), h: r[2] / 100, a: r[3] / 1000, w: r[4] / 100 }));
  const cm = pierMat;
  instanced(box, cm, P.map(p => ({ x: p.x, y: p.y, a: p.a, s: [1.9, Math.max(.2, p.h - 3), Math.min(3.4, p.w * .24)] })), scene, { far: 5000 });
  const hd = new THREE.BufferGeometry(); { const g = new THREE.BoxGeometry(1, 1, 1, 1, 1, 1), q = g.attributes.position; for (let i = 0; i < q.count; i++) if (q.getY(i) < 0) q.setZ(i, q.getZ(i) * .42); g.computeVertexNormals(); hd.copy(g); }
  for (const p of P) solid('pier', p.x, p.y, 0, p.h - 1.1, p.a, 1.9, Math.min(3.4, p.w * .24));
  instanced(hd, cm, P.map(p => ({ x: p.x, y: p.y, z: p.h - 2.6, a: p.a, s: [2.1, 1.5, p.w * .72] })), scene, { far: 3000 });
  // k: 1 left edge, 4 right edge, 3 right edge with twin arms (all on a corbel outside the wall), 2 on a pedestal that takes both median walls
  const L = rows(M.lamps, 9).map(r => ({ x: X(r[0]) + r[7] / 100, y: Y(r[1]) + r[8] / 100, h: r[2] / 100, a: r[3] / 1000, k: r[4], w: r[5] / 100, d: r[6] / 100 }));
  const steel = std(0x9ea3a5, { metalness: .6, roughness: .45 });
  const pole = new THREE.CylinderGeometry(.07, .13, 1, 6); pole.translate(0, .5, 0);
  const foot = l => l.k === 2 ? 1.36 : .95;
  for (const l of L) { solid('lamp', l.x, l.y, l.h + foot(l), l.h + 10.3, l.a, .26, .26); if (l.k === 2) solid('pedestal', l.x, l.y, l.h - .3 - l.d, l.h + 1.36, l.a, 1.1, l.w); else solid('corbel', l.x, l.y, l.h - .55, l.h + .95, l.a, 1, .7); }
  instanced(pole, steel, L.map(l => ({ x: l.x, y: l.y, z: l.h + foot(l), a: l.a, s: [1, 10.25 - foot(l), 1] })), scene, { far: 2600 });
  instanced(box, cm, L.map(l => l.k === 2 ? { x: l.x, y: l.y, z: l.h - .3 - l.d, a: l.a, s: [1.1, 1.66 + l.d, l.w] } : { x: l.x, y: l.y, z: l.h - .55, a: l.a, s: [1, 1.5, .7] }), scene, { far: 1200 });
  const arms = [], heads = [], glow = [];
  for (const l of L) for (const e of l.k === 2 || l.k === 3 ? [1, -1] : l.k === 4 ? [1] : [-1]) { const nx = -Math.sin(l.a), ny = Math.cos(l.a), z = l.h + 10.2; arms.push({ x: l.x + nx * e * 1.2, y: l.y + ny * e * 1.2, z, a: l.a, s: [.07, .07, 2.5] }); const hx = l.x + nx * e * 2.6, hy = l.y + ny * e * 2.6; heads.push({ x: hx, y: hy, z: z - .05, a: l.a, s: [.34, .14, .9] }); glow.push(hx, z - .1, -hy); }
  instanced(box, steel, arms, scene, { cast: false, far: 1800 }); instanced(box, steel, guard, scene, { far: 700 });
  const hm = new THREE.MeshStandardMaterial({ color: 0xc8c8c4, emissive: 0xffb45e, emissiveIntensity: 0 }); instanced(box, hm, heads, scene, { cast: false, far: 1800 });
  const cv = document.createElement('canvas'); cv.width = cv.height = 64; const x = cv.getContext('2d'), gr = x.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,225,170,1)'); gr.addColorStop(.12, 'rgba(255,190,110,.55)'); gr.addColorStop(1, 'rgba(255,150,60,0)'); x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
  const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.Float32BufferAttribute(glow, 3)); const pt = new THREE.Points(gg, new THREE.PointsMaterial({ map: new THREE.CanvasTexture(cv), size: 5.5, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); pt.visible = false; scene.add(pt);
  NIGHT.push(n => { hm.emissiveIntensity = n ? 5 : 0; pt.visible = !!n; });
}

// ---------------------------------------------------------------- signs: every face is a photograph (see licenses.txt)
// [deck, x, y, panels]; a panel is [texture, width m, height m, centre across the deck (0 left .. 1 right), height above the road]
const GANTRY = [
  [1, 2165, 160, [['sg_dindaeng', 5.2, 3.37, .5, 7.6]]], [1, 1990, 1500, [['sg_dindaeng', 5.2, 3.37, .5, 7.6]]], [1, 1885, 2480, [['sg_dindaeng', 5.2, 3.37, .68, 7.6]]],
  [1, 60, -3720, [['sg_bndd', 4.4, 3.28, .72, 7.5], ['sg_sathu', 6.0, 1.36, .28, 6.6]]], [1, -190, -3790, [['sg_bndd', 4.4, 3.28, .5, 7.5]]],
  [0, 290, -3595, [['sg_rama9', 6.4, 2.8, .3, 7.3]]], [0, 560, -3490, [['sg_rama9', 6.4, 2.8, .5, 7.3]]],
  [0, 1300, 3870, [['sg_bangna', 5.6, 3.24, .5, 7.5]]], [0, 1945, 2230, [['sg_bangna', 5.6, 3.24, .62, 7.5]]], [3, 270, 6030, [['sg_bangna', 5.6, 3.24, .5, 7.5]]], [3, 60, 5215, [['sg_bangna', 5.6, 3.24, .6, 7.5]]], [3, 1640, 8660, [['sg_bangna', 5.6, 3.24, .5, 7.5]]], [3, 135, 14780, [['sg_bangna', 5.6, 3.24, .5, 7.5]]],
  [3, 2240, 21930, [['sg_mtt', 5.0, 3.83, .5, 7.9]]], [3, 1960, 21600, [['sg_mtt', 5.0, 3.83, .4, 7.9]]],
];
const ITS = [[1, 2150, 330], [1, 2190, -560], [0, 2080, 980], [0, 2260, -930], [1, 1500, -2470], [0, 1700, -2310], [2, 1470, 8480], [3, 1960, 9600], [2, 125, 15300], [3, 510, 16700]];   // lane-signal gantries, as on Chaloem Maha Nakhon
function signs(scene) {
  const steel = std(0x9aa1a3, { metalness: .6, roughness: .45 }), back = std(0x7d8486, { metalness: .5, roughness: .5 }), emi = [], leds = [];
  const photo = (n, led) => { const m = new THREE.MeshStandardMaterial({ map: T2[n], roughness: .42, emissive: 0xffffff, emissiveMap: T2[n], emissiveIntensity: 0 }); (led ? leds : emi).push(m); return m; }, cache = {}, ph = (n, led) => cache[n] ||= photo(n, led);
  const bx = (g, w, h, d, x, y, z, m = steel) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); b.castShadow = true; g.add(b); (bars.get(g) || bars.set(g, []).get(g)).push(b); return b; }, bars = new Map();
  // a gantry slides along its road until neither leg stands on another road
  const free = (x, y, z, k) => !network.some((D, j) => j !== k && D.S.some(p => { const dx = x - p.x, dy = y - p.y; return Math.abs(dx) < 40 && Math.abs(dy) < 40 && Math.abs(dx * p.tx + dy * p.ty) < 3.2 && p.h < z + 9 && p.h > z - 4.6 && (v => v > -p.r - 1 && v < p.l + 1)(-dx * p.ty + dy * p.tx); }));
  const legs = q => [q.l + .75, -q.r - .75].every(e => { const d = Math.hypot(q.dir.x, q.dir.z); return free(q.x + q.dir.z / d * e, q.y + q.dir.x / d * e, q.pos.y, q.k); });
  const frame = (k, x, y) => { const s0 = nearest(k, x, y); let q; for (let i = 0; i < 40; i++) { q = at(k, s0 + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 9); q.k = k; if (legs(q)) break; }
    const e = [q.l + .75, q.r + .75].map((o, i) => { const d = Math.hypot(q.dir.x, q.dir.z) * (i ? -1 : 1); while (o < 40 && !free(q.x + q.dir.z / d * o, q.y + q.dir.x / d * o, q.pos.y, k)) o += .75; return o; });   // or spans the road beside it
    const G = new THREE.Group(), h = Math.atan2(-q.dir.z, q.dir.x); for (const o of [e[0], -e[1]]) solid('gantry leg', q.x - Math.sin(h) * o, q.y + Math.cos(h) * o, q.pos.y, q.pos.y + 7.7, h, 1.1, .2); G.position.copy(q.pos); G.rotation.y = Math.atan2(-q.dir.x, -q.dir.z); scene.add(G); return { q, G, L: -e[0], R: e[1] }; };
  const truss = ({ G, L, R }, y, top) => { const W = R - L, c = (L + R) / 2; for (const x of [L, R]) { for (const z of [-.45, .45]) bx(G, .2, y + 1.5, .2, x, (y + 1.5) / 2, z); for (let h = 1; h < y; h += 1.5) bx(G, .08, .08, .9, x, h, 0); }
    for (const z of [-.45, .45]) for (const h of [y, y + 1.3]) bx(G, W, .13, .13, c, h, z); const n = Math.round(W / 1.5); for (let i = 0; i < n; i++) for (const z of [-.45, .45]) { const d = bx(G, Math.hypot(W / n, 1.3), .07, .07, L + (i + .5) * W / n, y + .65, z); d.rotation.z = (i % 2 ? 1 : -1) * Math.atan2(1.3, W / n); } };
  const panel = (G, n, w, h, x, y, z, led) => { const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), ph(n, led)); p.position.set(x, y, z + .06); G.add(p); bx(G, w + .06, h + .06, .09, x, y, z, back); };
  for (const [k, x, y, P] of GANTRY) { const f = frame(k, x, y); truss(f, 6.2); for (const [n, w, h, u, z] of P) panel(f.G, n, w, h, Math.max(f.L + w / 2, Math.min(f.R - w / 2, f.L + (f.R - f.L) * u)), z, .62); }
  for (const [k, x, y] of ITS) { const f = frame(k, x, y); truss(f, 6.1); const n = Math.max(2, Math.floor(f.q.n + .3)), r0 = f.q.r - 1; for (let i = 0; i < n; i++) panel(f.G, 'sg_arrow', 1.35, 1.35, r0 - 3.5 * (i + .5), 6.9, .65, true); panel(f.G, 'sg_led', 5.4, 2.7, r0 - 3.5 * n / 2 + 1.7, 9.1, .65, true); }
  for (const r of rows(M.bill, 5)) { const G = new THREE.Group(), base = Math.max(9, r[2] / 100 + 5), w = r[4] % 3 ? 20 : 28; G.position.set(X(r[0]), 0, -Y(r[1])); G.rotation.y = r[3] / 1000 - Math.PI / 2; solid('billboard post', X(r[0]), Y(r[1]), 0, base, r[3] / 1000, 1.3, 1.3); solid('billboard', X(r[0]), Y(r[1]), base, base + w / 2, r[3] / 1000 - Math.PI / 2, w, .7);
    bx(G, 1.3, base, 1.3, 0, base / 2, 0, back); bx(G, w, w / 2, .7, 0, base + w / 4, 0, back); for (let i = 0; i < 4; i++) for (const e of [1, -1]) { bx(G, .1, .1, 1.8, (i - 1.5) * w / 4.4, base + w / 2 + .3, e * 1.1, back); bx(G, .9, .12, .35, (i - 1.5) * w / 4.4, base + w / 2 + .3, e * 1.95, back); }
    for (const e of [1, -1]) { const p = new THREE.Mesh(new THREE.PlaneGeometry(w - .5, w / 2 - .5), ph('bb' + (r[4] + (e > 0 ? 0 : 3)) % 7)); p.position.set(0, base + w / 4, e * .37); if (e < 0) p.rotation.y = Math.PI; G.add(p); } G.updateMatrixWorld(true); scene.add(G); }
  for (const [G, L] of bars) { for (const mat of [steel, back]) { const P = L.filter(b => b.material === mat); if (!P.length) continue; const m = new THREE.Mesh(mergeGeometries(P.map(b => { b.updateMatrix(); return b.geometry.applyMatrix4(b.matrix); })), mat); m.castShadow = true; G.remove(...P); G.add(m); } LOD.push([G, G.position.x, G.position.z, 4200]); }   // one draw per frame instead of sixty
  NIGHT.push(n => { emi.forEach(m => m.emissiveIntensity = n ? .62 : .17); leds.forEach(m => { m.emissiveIntensity = n ? 1.3 : .55; }); });
}

// ---------------------------------------------------------------- sky and light
export function sky(scene, renderer) {
  const az = Math.atan2(-.74, -.52), el = .325, u = { sun: { value: new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)) }, uNight: U.night, uWet: WET.uWet, tS: { value: T2.sky }, off: { value: (37.3 + 180) / 360 - az / (2 * Math.PI) } };
  const dome = new THREE.Mesh(new THREE.SphereGeometry(9000, 32, 20), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: u, vertexShader: 'varying vec3 d;void main(){d=normalize(position);vec4 p=projectionMatrix*vec4(mat3(modelViewMatrix)*position,1.);gl_Position=p.xyww;}', fragmentShader: `varying vec3 d;uniform vec3 sun;uniform sampler2D tS;uniform float off;${NOISE}
    float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*vn(p);p=p*2.03+7.;a*=.5;}return s;}
    void main(){vec3 v=normalize(d);float y=max(v.y,0.),mu=max(dot(v,sun),0.);
    float e=asin(clamp(v.y,-1.,1.));vec2 suv=vec2(fract(atan(v.x,-v.z)/6.2831853+off),clamp((1.5707963-e)/(1.5707963+.0615),0.,.985));vec3 t=textureGrad(tS,suv,vec2(0.),vec2(0.)).rgb;vec3 c=t*t*9.;
    c=mix(c,vec3(0.854,0.895,0.828),smoothstep(.16,-.01,v.y)*.72);c=mix(c,vec3(.30,.27,.235),smoothstep(-.005,-.12,v.y));c+=vec3(1.,.80,.52)*(smoothstep(.99985,.99996,mu)*22.+pow(mu,900.)*2.5);
    vec2 q=v.xz/(y+.14);
    vec3 o=mix(vec3(.78,.81,.84),vec3(.40,.44,.49),smoothstep(0.,.65,y))*(.62+.62*fbm(q*.55+uWet*3.)*mix(.6,1.,smoothstep(0.,.25,y))+.28*smoothstep(.2,0.,y));c=mix(c,o,uWet);c=mix(c,vec3(.34,.35,.36),smoothstep(-.005,-.12,v.y)*uWet);
    vec3 n=mix(vec3(.105,.075,.06),vec3(.012,.016,.032),smoothstep(0.,.5,y));n+=vec3(.05,.035,.025)*smoothstep(.5,.8,fbm(q*.9))*smoothstep(0.,.2,y)*(1.-y);
    gl_FragColor=vec4(mix(c,n,uNight),1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}` }));
  dome.frustumCulled = false; dome.renderOrder = -1; scene.add(dome);
  const sun = new THREE.DirectionalLight(0xffcd9c, 6.4), hemi = new THREE.HemisphereLight(0xbcd0e6, 0x6e6250, .75); sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096); sun.shadow.bias = -.0004; sun.shadow.normalBias = .06; const c = sun.shadow.camera; let ext = 260; c.left = c.bottom = -ext; c.right = c.top = ext; c.near = 10; c.far = 1500; scene.add(sun, sun.target, hemi);
  scene.fog = new THREE.FogExp2(0xcdb497, .00021);
  const pm = new THREE.PMREMGenerator(renderer), es = new THREE.Scene(); const d2 = dome.clone(); d2.scale.setScalar(.01); es.add(d2); const env = {};
  NIGHT.push(n => { const wet = WET.uWet.value > .5, key = n + (wet ? 2 : 0); if (!env[key]) { const tm = renderer.toneMapping; renderer.toneMapping = THREE.NoToneMapping; env[key] = pm.fromScene(es, 0, .1, 200).texture; renderer.toneMapping = tm; } scene.environment = env[key]; scene.environmentIntensity = n ? .8 : .78; sun.intensity = n ? .12 : wet ? .55 : 6.4; sun.color.set(n ? 0x8fa6d8 : wet ? 0xdfe8f2 : 0xffcd9c); hemi.intensity = n ? .16 : 0; n ? scene.fog.color.set(0x1b1512) : wet ? scene.fog.color.setRGB(.60, .63, .66) : scene.fog.color.setRGB(0.854, 0.895, 0.828); WET.uSky.value.setRGB(...(n ? [.05, .04, .034] : [.62, .65, .68])); scene.fog.density = n ? .00026 : .00021; });
  return { dome, dir: u.sun.value, follow(p) { const s = u.sun.value, g = ext * 2 / sun.shadow.mapSize.x * 16; const x = Math.round(p.x / g) * g, z = Math.round(p.z / g) * g; sun.target.position.set(x, p.y, z); sun.position.set(x + s.x * 700, p.y + s.y * 700, z + s.z * 700); dome.position.copy(p); }, shadows(n) { if (sun.shadow.mapSize.x === n) return; sun.shadow.mapSize.set(n, n); sun.shadow.map?.dispose(); sun.shadow.map = null; }, range(r) { ext = r; c.left = c.bottom = -r; c.right = c.top = r; c.far = 1500 + r; c.updateProjectionMatrix(); } };
}
export function setNight(n) { U.night.value = n ? 1 : 0; NIGHT.forEach(f => f(n ? 1 : 0)); }
export const overlay = new THREE.Group();
export function build(scene) { network.forEach((D, k) => buildDeck(D, k, scene)); ground(scene); city(scene); rails(scene); furniture(scene); signs(scene);
  for (const k of [0, TOUR]) { const P = decks[k].S.map(p => [p.x, p.y]); P.push(P[0]); const O = new THREE.Group(); overlay.add(O); for (const [wd, y, c] of k ? [[260, 420, 0xffffff], [170, 430, 0x1f7bff]] : [[86, 420, 0xffffff], [56, 430, 0x1f7bff]]) ribbon(P, wd, y, new THREE.MeshBasicMaterial({ color: c, fog: false, toneMapped: false }), O); } overlay.visible = false; scene.add(overlay); }
