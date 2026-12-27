// Farbmixer-Engine: sRGB -> Reflexionsspektrum -> Kubelka-Munk -> sRGB
// Exakte Portierung von _work/model.py (fit14-Basis) + Rezept-Optimierer aus _work/suite.py.
// Hex ist nur Ein-/Ausgabeformat; gemischt wird spektral (K/S), Rezepte in % / Teilen.
"use strict";

const R_MIN = 0.01;
const M_XYZ2RGB = [
  [3.2404548360, -1.5371388501, -0.4985315469],
  [-0.9692663899, 1.8760109288, 0.0415560823],
  [0.0556434196, -0.2040258543, 1.0572251625],
];

// ---------- sRGB ----------
function srgbLin1(c) {
  c = Math.min(1, Math.max(0, c));
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}
function srgbEnc1(c) {
  c = Math.min(1, Math.max(0, c));
  return c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
}
function srgbLin(rgb) { return rgb.map(srgbLin1); }   // hex255/255 -> linear
function srgbEnc(rgb) { return rgb.map(srgbEnc1); }   // linear -> 0..1

function hexToRgb255(hex) {
  const h = hex.replace("#", "");
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}
function rgb255ToHex(r, g, b) {
  const f = (x) => Math.round(Math.min(255, Math.max(0, x))).toString(16).padStart(2, "0");
  return ("#" + f(r) + f(g) + f(b)).toUpperCase();
}
function rgb01ToHex(rgbLin) {
  const e = srgbEnc(rgbLin);
  return rgb255ToHex(e[0] * 255, e[1] * 255, e[2] * 255);
}

// ---------- Spektren (WL 400..700, 10 nm) ----------
const WL = Array.from({ length: 31 }, (_, i) => 400 + i * 10);
const NWL = 31;

// Die drei Basis-Spektren summieren sich pro Wellenlänge auf 1.2507. Für v=(1,1,1)
// (Weiß) wäre R also 1.2507 > 1 — physikalisch unmöglich. ksOfSpec klemmt R auf 1,
// WHITE_XYZ käme aber aus dem UNGEKLEMMTEN Spektrum (1.2507): reines Weiß erreichte
// im KM-Modell nur L≈91.7 / #E7E7E7 statt L=100 / #FFFFFF (Review-Befund 1, v11).
// Normierung der Basis auf Summe 1 macht Weiß exakt R=1, KS=0 — WHITE_XYZ passt
// damit zur KM-Inverse, und labOfHex bleibt unverändert (Zähler und Bezugsweiß
// skalieren gemeinsam).
const BASIS_SUM = Math.max(
  ...Array.from({ length: NWL }, (_, j) => BASIS_S[0][j] + BASIS_S[1][j] + BASIS_S[2][j])
);
const BASIS_SCALE = 1 / BASIS_SUM;

function spectraOfRgb(rgbLin) {
  const v = rgbLin.map((x) => Math.min(1, Math.max(0, x)));
  const spec = new Array(NWL).fill(0);
  for (let j = 0; j < NWL; j++) spec[j] = (v[0] * BASIS_S[0][j] + v[1] * BASIS_S[1][j] + v[2] * BASIS_S[2][j]) * BASIS_SCALE;
  return spec;
}

function ksOfSpec(spec) {
  const ks = new Array(NWL);
  for (let j = 0; j < NWL; j++) {
    const R = Math.min(1, Math.max(R_MIN, spec[j]));
    ks[j] = ((1 - R) * (1 - R)) / (2 * R);
  }
  return ks;
}
function specOfKs(ks) {
  const out = new Array(NWL);
  for (let j = 0; j < NWL; j++) out[j] = 1 + ks[j] - Math.sqrt(ks[j] * ks[j] + 2 * ks[j]);
  return out;
}

// ---------- XYZ / Lab / sRGB ----------
const WHITE_XYZ = (() => {
  const whiteSpec = spectraOfRgb([1, 1, 1]);
  const w = [0, 0, 0];
  for (let j = 0; j < NWL; j++) { w[0] += CMF10[j][1] * whiteSpec[j]; w[1] += CMF10[j][2] * whiteSpec[j]; w[2] += CMF10[j][3] * whiteSpec[j]; }
  return w;
})();

function specToXyz(spec) {
  const xyz = [0, 0, 0];
  for (let j = 0; j < NWL; j++) { xyz[0] += CMF10[j][1] * spec[j]; xyz[1] += CMF10[j][2] * spec[j]; xyz[2] += CMF10[j][3] * spec[j]; }
  return xyz;
}

function xyzToLab(xyz) {
  const t = [xyz[0] / WHITE_XYZ[0], xyz[1] / WHITE_XYZ[1], xyz[2] / WHITE_XYZ[2]];
  const eps = 216 / 24389, kap = 24389 / 27;
  const f = t.map((v) => (v > eps ? Math.cbrt(v) : (kap * v + 16) / 116));
  return [116 * f[1] - 16, 500 * (f[0] - f[1]), 200 * (f[1] - f[2])];
}

function xyzToRgb01(xyz) {
  const rgb = [
    M_XYZ2RGB[0][0] * xyz[0] + M_XYZ2RGB[0][1] * xyz[1] + M_XYZ2RGB[0][2] * xyz[2],
    M_XYZ2RGB[1][0] * xyz[0] + M_XYZ2RGB[1][1] * xyz[1] + M_XYZ2RGB[1][2] * xyz[2],
    M_XYZ2RGB[2][0] * xyz[0] + M_XYZ2RGB[2][1] * xyz[1] + M_XYZ2RGB[2][2] * xyz[2],
  ];
  if (Math.min(...rgb) < -1e-9 || Math.max(...rgb) > 1 + 1e-9) {
    const Y = 0.2126729 * rgb[0] + 0.7151522 * rgb[1] + 0.0721750 * rgb[2];
    const a = Math.min(1, Math.max(0, Y));
    const anchor = [a, a, a];
    let lo = 0, hi = 1;
    for (let i = 0; i < 30; i++) {
      const mid = (lo + hi) / 2;
      const rr = [anchor[0] + (rgb[0] - anchor[0]) * mid, anchor[1] + (rgb[1] - anchor[1]) * mid, anchor[2] + (rgb[2] - anchor[2]) * mid];
      if (Math.min(...rr) >= -1e-9 && Math.max(...rr) <= 1 + 1e-9) lo = mid; else hi = mid;
    }
    for (let i = 0; i < 3; i++) rgb[i] = anchor[i] + (rgb[i] - anchor[i]) * lo;
  }
  return rgb.map((x) => Math.min(1, Math.max(0, x)));
}

function rgbFromSpec(spec) {
  const xyz = specToXyz(spec);
  return xyzToRgb01([xyz[0] / WHITE_XYZ[0] * 0.95047, xyz[1] / WHITE_XYZ[1] * 1.0, xyz[2] / WHITE_XYZ[2] * 1.08883]);
}

// Lab eines sRGB-Hex IM MODELLRAUM (Referenzweiss = Modellweiss)
function labOfHex(hex) {
  const lin = srgbLin(hexToRgb255(hex).map((x) => x / 255));
  return xyzToLab(specToXyz(spectraOfRgb(lin)));
}

// ---------- CIEDE2000 (verifiziert: 34/34 Sharma-Paare) ----------
function de2000(lab1, lab2) {
  const [L1, a1, b1] = lab1, [L2, a2, b2] = lab2;
  const C1 = Math.hypot(a1, b1), C2 = Math.hypot(a2, b2);
  const Cb = (C1 + C2) / 2;
  const G = Cb > 0 ? 0.5 * (1 - Math.sqrt(Math.pow(Cb, 7) / (Math.pow(Cb, 7) + Math.pow(25, 7)))) : 0;
  const a1p = (1 + G) * a1, a2p = (1 + G) * a2;
  const C1p = Math.hypot(a1p, b1), C2p = Math.hypot(a2p, b2);
  const h1p = (a1p !== 0 || b1 !== 0) ? ((Math.atan2(b1, a1p) * 180 / Math.PI) % 360 + 360) % 360 : 0;
  const h2p = (a2p !== 0 || b2 !== 0) ? ((Math.atan2(b2, a2p) * 180 / Math.PI) % 360 + 360) % 360 : 0;
  const dL = L2 - L1, dC = C2p - C1p;
  let dhp = 0;
  if (C1p * C2p !== 0) {
    dhp = h2p - h1p;
    if (dhp > 180) dhp -= 360; else if (dhp < -180) dhp += 360;
  }
  const dH = 2 * Math.sqrt(C1p * C2p) * Math.sin((dhp * Math.PI / 180) / 2);
  const Lb = (L1 + L2) / 2, Cb2 = (C1p + C2p) / 2;
  let hb;
  if (C1p * C2p === 0) hb = h1p + h2p;
  else {
    hb = (h1p + h2p) / 2;
    if (Math.abs(h1p - h2p) > 180) { if (h1p + h2p < 360) hb += 180; else hb -= 180; }
  }
  const T = 1 - 0.17 * Math.cos((hb - 30) * Math.PI / 180) + 0.24 * Math.cos((2 * hb) * Math.PI / 180)
    + 0.32 * Math.cos((3 * hb + 6) * Math.PI / 180) - 0.20 * Math.cos((4 * hb - 63) * Math.PI / 180);
  const dtheta = 30 * Math.exp(-Math.pow((hb - 275) / 25, 2));
  const Rc = Cb2 > 0 ? 2 * Math.sqrt(Math.pow(Cb2, 7) / (Math.pow(Cb2, 7) + Math.pow(25, 7))) : 0;
  const Sl = 1 + 0.015 * Math.pow(Lb - 50, 2) / Math.sqrt(20 + Math.pow(Lb - 50, 2));
  const Sc = 1 + 0.045 * Cb2;
  const Sh = 1 + 0.015 * Cb2 * T;
  const Rt = -Math.sin((2 * dtheta) * Math.PI / 180) * Rc;
  const val = Math.pow(dL / Sl, 2) + Math.pow(dC / Sc, 2) + Math.pow(dH / Sh, 2) + Rt * (dC / Sc) * (dH / Sh);
  return Math.sqrt(Math.max(val, 0));
}

// ---------- Rezept-Optimierer ----------
function lchOf(lab) {
  const C = Math.hypot(lab[1], lab[2]);
  const H = ((Math.atan2(lab[2], lab[1]) * 180 / Math.PI) % 360 + 360) % 360;
  return { L: lab[0], C, H };
}
function hueDiff(a, b) {
  const d = Math.abs(a - b) % 360;
  return Math.min(d, 360 - d);
}

class RecipeEngine {
  constructor(colors) {
    // colors: [{name, hex}] — KS + Lab (direkt aus den Spektren, nicht via Roundtrip)
    this.colors = colors;
    this.KS = colors.map((c) => ksOfSpec(spectraOfRgb(srgbLin(hexToRgb255(c.hex).map((x) => x / 255)))));
    this.LAB = colors.map((c) => labOfHex(c.hex));
  }
  mixLab(idx, w) {
    const ks = new Array(NWL).fill(0);
    for (let k = 0; k < idx.length; k++) for (let j = 0; j < NWL; j++) ks[j] += w[k] * this.KS[idx[k]][j];
    return xyzToLab(specToXyz(specOfKs(ks)));
  }
  mixRgb(idx, w) {
    const ks = new Array(NWL).fill(0);
    for (let k = 0; k < idx.length; k++) for (let j = 0; j < NWL; j++) ks[j] += w[k] * this.KS[idx[k]][j];
    return rgbFromSpec(specOfKs(ks));
  }
  candidates(lt, maxN = 5) {
    // Klassisches Subset (wie bisher): Neutrale + Hue-Fenster — bleibt Referenz fuer exakte Klassiker
    const dists = this.LAB.map((lab) => de2000(lt, lab));
    const t = lchOf(lt);
    const idx = [];
    for (let i = 0; i < this.LAB.length; i++) {
      const l = lchOf(this.LAB[i]);
      const neutral = l.C < 18;
      const hueOk = t.C >= 8 && l.C >= 18 && hueDiff(l.H, t.H) <= 100;
      if (neutral || hueOk) idx.push(i);
    }
    idx.sort((a, b) => dists[a] - dists[b]);
    return { idx: idx.slice(0, maxN), dists };
  }
  candidatesWide(lt, maxN = 6) {
    // Erweitertes Subset: naechste Farben + Hue-Klammer (+ Komplement-Klammer bei entsaettigten Zielen).
    // Zweck: Ziel-Hues, die in der Palette nicht vorkommen (Gruen aus Gelb+Blau), und
    // Entsaettigen per Komplementmischung, wenn keine Neutrale da ist.
    const dists = this.LAB.map((lab) => de2000(lt, lab));
    const t = lchOf(lt);
    const set = new Set();
    const byDist = [...Array(this.LAB.length).keys()].sort((a, b) => dists[a] - dists[b]);
    for (let k = 0; k < Math.min(2, byDist.length); k++) set.add(byDist[k]);
    const chrom = [];
    for (let i = 0; i < this.LAB.length; i++) {
      const l = lchOf(this.LAB[i]);
      if (l.C >= 18) chrom.push({ i, H: l.H });
    }
    chrom.sort((a, b) => a.H - b.H);
    const addBracket = (h) => {
      if (chrom.length < 2) return;
      let below = chrom[chrom.length - 1], above = chrom[0];
      for (let k = 0; k < chrom.length; k++) {
        if (chrom[k].H <= h) below = chrom[k];
        if (chrom[k].H > h) { above = chrom[k]; break; }
      }
      set.add(below.i);
      set.add(above.i);
    };
    if (t.C >= 8) addBracket(t.H);
    if (t.C < 25) addBracket((t.H + 180) % 360);
    const idx = [...set].sort((a, b) => dists[a] - dists[b]);
    return { idx: idx.slice(0, maxN), dists };
  }
  _runSubset(idx, lt) {
    // Seeds + Abstieg + Pruning fuer EIN Kandidaten-Subset
    const n = idx.length;
    const seeds = [];
    for (let k = 0; k < n; k++) { const w = new Array(n).fill(0); w[k] = 1; seeds.push(w); }
    for (const r of [2, 3]) {
      const combos = (function* (arr, r) {
        const rec = function* (start, acc) {
          if (acc.length === r) { yield acc.slice(); return; }
          for (let i = start; i < arr.length; i++) { acc.push(arr[i]); yield* rec(i + 1, acc); acc.pop(); }
        };
        yield* rec(0, []);
      })([...Array(n).keys()], r);
      for (const cb of combos) {
        const w = new Array(n).fill(0);
        for (const c of cb) w[c] = 1 / r;
        seeds.push(w);
      }
    }
    seeds.push(new Array(n).fill(1 / n));
    let bw = null, bd = Infinity;
    for (const w0 of seeds) {
      const { w, d } = this.descend(idx, lt, w0);
      if (d < bd) { bw = w.slice(); bd = d; }
    }
    // Drittfarben-Verfeinerung: Wenn das beste Ergebnis 2 Zutaten hat, probiere jede
    // uebrige Kandidatin mit kleinem Anteil dazu — 3 Zutaten gewinnen, wenn sie wirklich naeher kommen
    if (bw) {
      const sup = [];
      for (let k = 0; k < n; k++) if (bw[k] > 0.02) sup.push(k);
      if (sup.length === 2) {
        for (let k = 0; k < n; k++) {
          if (sup.includes(k)) continue;
          const w0 = new Array(n).fill(0);
          w0[sup[0]] = bw[sup[0]] * 0.85;
          w0[sup[1]] = bw[sup[1]] * 0.85;
          w0[k] = 0.15;
          const s0 = w0.reduce((a, b) => a + b, 0);
          for (let j = 0; j < n; j++) w0[j] /= s0;
          const { w, d } = this.descend(idx, lt, w0);
          if (d < bd) { bw = w.slice(); bd = d; }
        }
      }
    }
    // Pruning: Top-3-Kappe (max. 3 Zutaten). Kleine Anteile (<2 %) werden NUR gestrichen,
    // wenn das dE NICHT verschlechtert wird — 1-2 % einer starken Farbe sind eine echte
    // Tinting-Dosis (Rosa = 98 % Weiss + 2 % Rot), die die harte 2%-Kurve vernichtet hat.
    const finish = (keepTiny) => {
      let w = bw.slice();
      if (!keepTiny) for (let k = 0; k < n; k++) if (w[k] < 0.02) w[k] = 0;
      let s = w.reduce((a, b) => a + b, 0);
      if (s <= 0) { for (let k = 0; k < n; k++) w[k] = bw[k]; s = w.reduce((a, b) => a + b, 0) || 1; }
      for (let k = 0; k < n; k++) w[k] /= s;
      const order = w.map((v, i) => [v, i]).sort((a, b) => b[0] - a[0]);
      const w2 = new Array(n).fill(0);
      for (let k = 0; k < Math.min(3, order.length); k++) w2[order[k][1]] = w[order[k][1]];
      let s2 = w2.reduce((a, b) => a + b, 0);
      if (s2 <= 0) { w2[order[0][1]] = 1; s2 = 1; }
      for (let k = 0; k < n; k++) w2[k] /= s2;
      if (!keepTiny) for (let k = 0; k < n; k++) if (w2[k] < 0.02) w2[k] = 0;
      s2 = w2.reduce((a, b) => a + b, 0) || 1;
      for (let k = 0; k < n; k++) w2[k] /= s2;
      return { w: w2, d: de2000(this.mixLab(idx, w2), lt) };
    };
    const hard = finish(false);
    const soft = finish(true);
    if (soft.d < hard.d) { bw = soft.w; bd = soft.d; } else { bw = hard.w; bd = hard.d; }
    // Nachoptimieren nach der Top-3-Kappung: auf den verbliebenen Indizes noch einmal
    // absteigen — korrigiert eine durch die Kappung stehengebliebene schlechtere
    // 3er-Loesung (kann nur besser werden, Review-Fix 6).
    {
      const kk = [];
      for (let k = 0; k < n; k++) if (bw[k] > 0) kk.push(k);
      if (kk.length > 0) {
        const s2 = this.descend(kk.map((k) => idx[k]), lt, kk.map((k) => bw[k]));
        if (s2.d < bd) {
          for (let k = 0; k < n; k++) bw[k] = 0;
          for (let q = 0; q < kk.length; q++) bw[kk[q]] = s2.w[q];
          bd = s2.d;
        }
      }
    }
    // Ausgabe-Vektor: Reste < 1e-4 streichen, neu normieren. Rezept, ΔE und RGB
    // werden aus GENAU diesem Vektor berechnet (Review-Fix 3+5): angezeigte Anteile
    // summieren exakt auf 1, und die ΔE bezieht sich auf die angezeigte (sRGB-
    // geclippte) Mischfarbe — zurueckgerechnet ueber dieselbe Spektralkette.
    const wOut = bw.map((v) => (v > 1e-4 ? v : 0));
    let so = wOut.reduce((a, b) => a + b, 0);
    if (so <= 0) { wOut[bw.indexOf(Math.max(...bw))] = 1; so = 1; }
    for (let k = 0; k < n; k++) wOut[k] /= so;
    const rgbLin = this.mixRgb(idx, wOut);
    const dShown = de2000(xyzToLab(specToXyz(spectraOfRgb(rgbLin))), lt);
    const parts = [];
    for (let k = 0; k < n; k++) if (wOut[k] > 0) parts.push({ i: idx[k], frac: wOut[k] });
    parts.sort((a, b) => b.frac - a.frac);
    return { parts, dE: dShown, identity: false, rgb: rgb01ToHex(rgbLin) };
  }
  optimize(targetHex) {
    if (!this.colors || this.colors.length === 0) return null; // leere Palette (Review-Fix 4)
    const lt = labOfHex(targetHex);
    const dists = this.LAB.map((lab) => de2000(lt, lab));
    const byDist = [...Array(this.LAB.length).keys()].sort((a, b) => dists[a] - dists[b]);
    // Identitaet: die Palette enthaelt die Farbe bereits — der ECHTE Modell-ΔE wird
    // zurueckgegeben (vorher pauschal 0, auch wenn bis ΔE 4 daneben, Review-Fix 2)
    if (dists[byDist[0]] <= 4.0) {
      return { parts: [{ i: byDist[0], frac: 1 }], dE: dists[byDist[0]], identity: true, rgb: this.colors[byDist[0]].hex };
    }
    // Zwei Kandidaten-Subsets optimieren, bestes Ergebnis gewinnt:
    // schmal (klassisch, exakte Klassiker) + breit (Hue-Klammer/Komplement fuer harte Faelle)
    const a = this.candidates(lt).idx;
    const b = this.candidatesWide(lt).idx;
    const subsets = [];
    const seen = new Set();
    for (const s of [a, b]) {
      if (s.length === 0) continue;
      const key = s.join(",");
      if (!seen.has(key)) { seen.add(key); subsets.push(s); }
    }
    let best = null;
    for (const idx of subsets) {
      const r = this._runSubset(idx, lt);
      if (!best || r.dE < best.dE) best = r;
    }
    return best;
  }
  descend(idx, lt, w0) {
    const de = (w) => de2000(this.mixLab(idx, w), lt);
    let w = w0.slice(), d = de(w);
    for (const st of [0.25, 0.08, 0.02]) {
      for (let sweep = 0; sweep < 80; sweep++) {
        let improved = false;
        for (let i = 0; i < idx.length; i++) {
          for (const sgn of [1, -1]) {
            const w2 = w.slice();
            w2[i] = Math.max(0, w2[i] + sgn * st);
            const s = w2.reduce((a, b) => a + b, 0);
            if (s <= 0) continue;
            for (let k = 0; k < w2.length; k++) w2[k] /= s;
            const d2 = de(w2);
            if (d2 < d - 1e-9) { w = w2; d = d2; improved = true; }
          }
        }
        if (!improved) break;
      }
    }
    return { w, d };
  }
}

// Prozent -> Teile (kleinste ganze Ratio, mind. 1)
function fracsToParts(fracs) {
  const pct = fracs.map((f) => f * 100);
  const rounded = pct.map((p) => Math.max(1, Math.round(p)));
  const g = rounded.reduce((a, b) => gcd(a, b));
  return rounded.map((x) => x / g);
}
function gcd(a, b) { return b === 0 ? a : gcd(b, a % b); }
