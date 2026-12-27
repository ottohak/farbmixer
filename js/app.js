// Farbmixer — App-Logik (Zustand, Bild-Picker, Farbrad, Rezepte, Paletten)
"use strict";

/* ---------------- Zustand ---------------- */
const STORE_KEY = "farbmixer.v1";
const state = {
  palettes: [],
  activePaletteId: null,
  colors: [],          // Hex-Strings der aufgenommenen Farben
  unitAmount: 100,     // ml-Gesamtmenge für die Teile-Anzeige
  includeWB: true,     // Weiß + Schwarz universell in Rezepten
};
function loadState() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) Object.assign(state, JSON.parse(raw));
  } catch (e) { /* frisch starten */ }
  if (!state.palettes || state.palettes.length === 0) {
    state.palettes = JSON.parse(JSON.stringify(DEFAULT_PALETTES));
    state.activePaletteId = state.palettes[2] ? state.palettes[2].id : state.palettes[0].id;
  }
  // Migration: neue Standard-Palette "Marabu 5er Basic" für Bestandsinstallationen nachziehen
  if (!state.palettes.find((p) => p.id === "marabu5")) {
    const def5 = DEFAULT_PALETTES.find((p) => p.id === "marabu5");
    if (def5) state.palettes.push(JSON.parse(JSON.stringify(def5)));
  }
  if (!state.colors) state.colors = [];
  // Migration: "Magnete"-Palette um Magenta/Weiß/Schwarz erweitern (falls noch die alte 2-Farb-Version gespeichert ist)
  const mag = state.palettes.find((p) => p.id === "magnete");
  if (mag) {
    const NEW_MAGNET_COLORS = [
      { name: "Magenta", hex: "#EC008C" },
      { name: "Weiß", hex: "#F6F3EC" },
      { name: "Schwarz", hex: "#232323" },
    ];
    let changed = false;
    for (const c of NEW_MAGNET_COLORS) {
      if (!mag.colors.some((x) => x.hex.toUpperCase() === c.hex.toUpperCase())) {
        mag.colors.push(c);
        changed = true;
      }
    }
    if (changed) mag.name = "Magnete (Blau + Gelb + Magenta)";
  }
}
function saveState() {
  localStorage.setItem(STORE_KEY, JSON.stringify({
    palettes: state.palettes, activePaletteId: state.activePaletteId,
    colors: state.colors, unitAmount: state.unitAmount, includeWB: state.includeWB,
  }));
}
function activePalette() {
  return state.palettes.find((p) => p.id === state.activePaletteId) || state.palettes[0];
}

/* ---------------- Hilfen ---------------- */
const $ = (sel) => document.querySelector(sel);
function toast(msg, ms = 1800) {
  const t = $("#toast");
  t.textContent = msg; t.hidden = false;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => { t.hidden = true; }, ms);
}
function normHex(s) {
  s = (s || "").trim().replace(/^#?/, "");
  if (!/^[0-9a-fA-F]{6}$/.test(s)) return null;
  return "#" + s.toUpperCase();
}
function dEBadgeClass(d) {
  return d <= 3 ? "" : d <= 8 ? "warn" : "bad";
}
function de(x, nd = 1) { return x.toFixed(nd).replace(".", ","); }

/* ---------------- Tabs ---------------- */
document.querySelectorAll(".tab").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach((b) => b.classList.toggle("active", b === btn));
    document.querySelectorAll(".view").forEach((v) => { v.hidden = v.id !== "view-" + btn.dataset.view; });
    if (btn.dataset.view === "paletten") renderPalettes();
    if (btn.dataset.view === "farben") renderColors();
  });
});

/* ---------------- Rezept-Engine ---------------- */
let engine = null;
function refreshEngine() {
  const p = activePalette();
  const cols = p.colors.map((c) => ({ name: c.name, hex: c.hex }));
  // Universelle Farben: Weiß + Schwarz gehören zu jeder echten Mischung dazu —
  // aber nur, wenn die Palette nicht schon ein eigenes Weiß/Schwarz mitbringt
  // (Dedupe über Namen UND Hex, sonst stehen zwei fast gleiche Weiß im Rezept)
  if (state.includeWB) {
    const hasWhite = cols.some((c) => /wei[sß]e?r?|white/i.test(c.name) || c.hex.toUpperCase() === "#F6F3EC");
    const hasBlack = cols.some((c) => /schwarz|black/i.test(c.name) || c.hex.toUpperCase() === "#232323");
    if (!hasWhite) cols.push({ name: "Weiß", hex: "#F6F3EC" });
    if (!hasBlack) cols.push({ name: "Schwarz", hex: "#232323" });
  }
  engine = new RecipeEngine(cols);
  $("#activePaletteName").textContent = "Palette: " + p.name;
}
function recipeFor(hex) {
  if (!engine) refreshEngine();
  return engine.optimize(hex);
}
function fracsList(r) { return r.parts.map((p) => p.frac); }

/* ---------------- Farben-Verwaltung ---------------- */
function addColor(hex) {
  const h = normHex(hex);
  if (!h) { toast("Ungültiger Hexwert"); return false; }
  if (state.colors.includes(h)) { toast("Farbe ist schon in der Liste"); return false; }
  state.colors.push(h);
  saveState(); renderColors();
  toast("Farbe aufgenommen: " + h);
  return true;
}
function removeColor(hex) {
  state.colors = state.colors.filter((c) => c !== hex);
  saveState(); renderColors();
}

function renderColors() {
  const list = $("#colorList");
  $("#colorCount").textContent = state.colors.length;
  $("#colorEmpty").hidden = state.colors.length > 0;
  list.innerHTML = "";
  state.colors.forEach((hex) => {
    let r = null;
    try { r = recipeFor(hex); } catch (e) { r = null; }
    const card = document.createElement("div");
    card.className = "color-card";
    if (!r) {
      card.innerHTML = `<div class="head"><div class="swatch" style="background:${hex}"></div>
        <div class="meta"><div class="name">Zielfarbe</div><div class="hex">${hex}</div></div>
        <span class="de-badge bad">Rezept fehlgeschlagen</span>
        <button class="del-btn" title="Entfernen" aria-label="Entfernen">✕</button></div>`;
      card.querySelector(".del-btn").addEventListener("click", (ev) => {
        ev.stopPropagation();
        state.colors = state.colors.filter((h) => h !== hex);
        saveState(); renderColors();
      });
      list.appendChild(card);
      return;
    }
    const head = document.createElement("div");
    head.className = "head";
    head.innerHTML = `
      <div class="swatch" style="background:${hex}"></div>
      <div class="meta">
        <div class="name">Zielfarbe</div>
        <div class="hex">${hex}</div>
      </div>
      <button class="del-btn" title="Entfernen" aria-label="Entfernen">✕</button>`;
    // Naechste Palettenfarbe als Hinweis
    try {
      const labT = labOfHex(hex);
      let bi = 0, bdNear = Infinity;
      engine.LAB.forEach((l, i) => { const d = de2000(labT, l); if (d < bdNear) { bdNear = d; bi = i; } });
      if (bdNear < 15) {
        const hexEl = head.querySelector(".meta");
        hexEl.insertAdjacentHTML("beforeend",
          `<div class="hex">ähnlich: ${escapeHtml(engine.colors[bi].name)} (ΔE ${de(bdNear)})</div>`);
      }
    } catch (e) { /* ignorieren */ }
    const recipe = document.createElement("div");
    recipe.className = "recipe";
    recipe.hidden = true;

    // Rezeptinhalt — angezeigte Anteile renormalisieren (Summe = 100 % / Menge)
    const total = state.unitAmount;
    const rawFr = r.parts.map((p) => p.frac);
    const rawSum = rawFr.reduce((a, b) => a + b, 0) || 1;
    const fr = rawFr.map((f) => f / rawSum);
    const partsRatio = fracsToParts(fr);
    let rowsHtml = "";
    const barSegs = [];
    r.parts.forEach((p, k) => {
      const c = engine.colors[p.i];
      const pct = fr[k] * 100;
      const ml = de(fr[k] * total);
      const colorSwatch = (r.identity && p.frac === 1) ? c.hex : rgb01ToHex(engine.mixRgb([p.i], [1]));
      rowsHtml += `<div class="row">
        <div class="swatch" style="background:${colorSwatch}"></div>
        <div class="name">${escapeHtml(c.name)}</div>
        <div class="pct">${de(pct)} %</div>
        <div class="parts">${partsRatio[k]} ${partsRatio[k] === 1 ? "Teil" : "Teile"}</div>
        <div class="ml">${ml} ml</div>
      </div>`;
      barSegs.push(`<span style="width:${pct}%;background:${c.hex}"></span>`);
    });
    const dEClass = dEBadgeClass(r.dE);
    const badges = (r.identity ? `<span class="identity-badge">Palette</span>` : "")
      + `<span class="de-badge ${dEClass}" title="Farbabweichung ΔE2000 (Modellraum)">ΔE ${de(r.dE)}</span>`;
    recipe.innerHTML = `
      <div class="bar">${barSegs.join("")}</div>
      ${rowsHtml}
      <div class="recipe-foot">
        <span>Mischung ergibt: <span class="swatch mini" style="background:${r.rgb};display:inline-block;vertical-align:-6px"></span> <strong style="color:var(--text)">${r.rgb}</strong></span>
        <span>${badges}</span>
      </div>`;

    head.querySelector(".del-btn").addEventListener("click", (e) => { e.stopPropagation(); removeColor(hex); });
    head.addEventListener("click", () => { recipe.hidden = !recipe.hidden; });
    card.appendChild(head);
    card.appendChild(recipe);
    list.appendChild(card);
  });
}
function escapeHtml(s) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
$("#unitAmount").addEventListener("change", (e) => {
  state.unitAmount = parseInt(e.target.value, 10);
  saveState(); renderColors();
});
$("#chkWB").addEventListener("change", (e) => {
  state.includeWB = e.target.checked;
  saveState(); refreshEngine(); renderColors();
  toast(state.includeWB ? "Weiß + Schwarz dabei" : "Nur die Palette selbst");
});

/* ---------------- Bild-Picker ---------------- */
const imgState = { img: null, scale: 1 };
const dropzone = $("#dropzone"), fileInput = $("#fileInput");
dropzone.addEventListener("click", () => fileInput.click());
fileInput.addEventListener("change", () => { if (fileInput.files[0]) loadFile(fileInput.files[0]); });
["dragover", "dragenter"].forEach((ev) => dropzone.addEventListener(ev, (e) => { e.preventDefault(); dropzone.classList.add("drag"); }));
["dragleave", "drop"].forEach((ev) => dropzone.addEventListener(ev, (e) => { e.preventDefault(); dropzone.classList.remove("drag"); }));
dropzone.addEventListener("drop", (e) => {
  const f = e.dataTransfer.files && e.dataTransfer.files[0];
  if (f) loadFile(f);
});
$("#btnNewImg").addEventListener("click", () => fileInput.click());

function loadFile(file) {
  if (!file.type.startsWith("image/")) { toast("Keine Bilddatei"); return; }
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.onload = () => {
    imgState.img = img;
    const maxW = 1600;
    imgState.scale = Math.min(1, maxW / img.naturalWidth);
    const cv = $("#imgCanvas");
    cv.width = Math.round(img.naturalWidth * imgState.scale);
    cv.height = Math.round(img.naturalHeight * imgState.scale);
    cv.getContext("2d").drawImage(img, 0, 0, cv.width, cv.height);
    dropzone.hidden = true;
    $("#imgWrap").hidden = false;
    URL.revokeObjectURL(url);
  };
  img.onerror = () => { toast("Bild konnte nicht geladen werden"); URL.revokeObjectURL(url); };
  img.src = url;
}

const loupe = document.createElement("div");
loupe.id = "loupe";
const loupeCanvas = document.createElement("canvas");
loupeCanvas.width = loupeCanvas.height = 96;
loupe.appendChild(loupeCanvas);
$("#imgWrap").appendChild(loupe);

function canvasPos(evt) {
  const cv = $("#imgCanvas");
  const rect = cv.getBoundingClientRect();
  const cx = (evt.touches ? evt.touches[0].clientX : evt.clientX) - rect.left;
  const cy = (evt.touches ? evt.touches[0].clientY : evt.clientY) - rect.top;
  return { x: Math.max(0, Math.min(cv.width - 1, Math.round(cx * cv.width / rect.width))),
           y: Math.max(0, Math.min(cv.height - 1, Math.round(cy * cv.height / rect.height))) };
}
function pickHexAt(x, y) {
  const cv = $("#imgCanvas");
  const d = cv.getContext("2d").getImageData(x, y, 1, 1).data;
  return rgb255ToHex(d[0], d[1], d[2]);
}
function drawLoupe(x, y) {
  const cv = $("#imgCanvas");
  const lctx = loupeCanvas.getContext("2d");
  const src = 48; // Quell-Ausschnitt (Pixel) um x,y
  lctx.imageSmoothingEnabled = false;
  lctx.fillStyle = "#000";
  lctx.fillRect(0, 0, 96, 96);
  lctx.drawImage(cv, Math.max(0, x - src / 2), Math.max(0, y - src / 2), src, src, 0, 0, 96, 96);
  // Fadenkreuz
  lctx.strokeStyle = "rgba(255,255,255,0.9)";
  lctx.lineWidth = 1.5;
  lctx.beginPath(); lctx.moveTo(48, 40); lctx.lineTo(48, 56); lctx.moveTo(40, 48); lctx.lineTo(56, 48); lctx.stroke();
}

const imgCanvas = $("#imgCanvas");
imgCanvas.addEventListener("mousemove", (e) => {
  const { x, y } = canvasPos(e);
  drawLoupe(x, y);
  const rect = imgCanvas.getBoundingClientRect();
  const wrapRect = $("#imgWrap").getBoundingClientRect();
  loupe.style.display = "block";
  loupe.style.left = (e.clientX - wrapRect.left - 48 + $("#main").scrollLeft * 0) + "px";
  loupe.style.top = (e.clientY - wrapRect.top - 48) + "px";
  loupe.style.borderColor = pickHexAt(x, y);
});
imgCanvas.addEventListener("mouseleave", () => { loupe.style.display = "none"; });
imgCanvas.addEventListener("click", (e) => {
  const { x, y } = canvasPos(e);
  addColor(pickHexAt(x, y));
});
// Touch: Lupe sofort zeigen und dem Finger folgen. Beim Loslassen wird die Farbe
// an der LETZEN Lupen-Position aufgenommen — auch nach langem Suchen/Ziehen.
// (Der alte 12-px-"moved"-Schutz hat das gezielte Verschieben der Lupe als
// Scroll missdeutet und nie aufgenommen — genau das war der Nutzermelder-Bug.)
let touchStart = null; // { x, y, multi } — aktuelle Lupenposition in Canvas-Koordinaten
imgCanvas.addEventListener("touchstart", (e) => {
  e.preventDefault();
  const { x, y } = canvasPos(e);
  const t = e.touches[0];
  const wrapRect = $("#imgWrap").getBoundingClientRect();
  loupe.style.display = "block";
  loupe.style.left = (t.clientX - wrapRect.left - 48) + "px";
  loupe.style.top = (t.clientY - wrapRect.top - 48 - 70) + "px";
  loupe.style.borderColor = pickHexAt(x, y);
  drawLoupe(x, y);
  touchStart = { x, y, multi: e.touches.length > 1 };
}, { passive: false });
imgCanvas.addEventListener("touchmove", (e) => {
  e.preventDefault();
  if (!touchStart) return;
  if (e.touches.length > 1) touchStart.multi = true; // Pinch/Geste: nicht aufnehmen
  const { x, y } = canvasPos(e);
  const t = e.touches[0];
  const wrapRect = $("#imgWrap").getBoundingClientRect();
  loupe.style.left = (t.clientX - wrapRect.left - 48) + "px";
  loupe.style.top = (t.clientY - wrapRect.top - 48 - 70) + "px";
  loupe.style.borderColor = pickHexAt(x, y);
  drawLoupe(x, y);
  touchStart.x = x;
  touchStart.y = y;
}, { passive: false });
const endTouch = (e) => {
  e.preventDefault();
  if (!touchStart) return;
  const { x, y, multi } = touchStart;
  loupe.style.display = "none";
  touchStart = null;
  if (!multi) addColor(pickHexAt(x, y)); // letzte Position der Lupe
};
imgCanvas.addEventListener("touchend", endTouch, { passive: false });
// iOS Safari bricht lange Touch-Sequenzen systemseitig mit touchcancel ab —
// das ist der Moment, in dem der Finger gelöst wird: genauso behandeln wie touchend
imgCanvas.addEventListener("touchcancel", endTouch, { passive: false });
imgCanvas.addEventListener("contextmenu", (e) => e.preventDefault());

/* ---------------- Farbrad ---------------- */
const wheelCanvas = $("#wheelCanvas");
const wheelCtx = wheelCanvas.getContext("2d");
let wheelHue = 30, wheelSat = 0.75, wheelVal = 0.85;

function drawWheel() {
  const R = wheelCanvas.width / 2;
  const img = wheelCtx.createImageData(wheelCanvas.width, wheelCanvas.height);
  for (let py = 0; py < wheelCanvas.height; py++) {
    for (let px = 0; px < wheelCanvas.width; px++) {
      const dx = px - R, dy = py - R;
      const dist = Math.sqrt(dx * dx + dy * dy) / R;
      let col = [0, 0, 0, 0];
      if (dist <= 1) {
        const ang = ((Math.atan2(dy, dx) * 180 / Math.PI) % 360 + 360) % 360;
        const sat = Math.min(1, dist);
        col = hsvToRgb(ang, sat, 1);
        col.push(255);
      }
      const o = (py * wheelCanvas.width + px) * 4;
      img.data[o] = col[0]; img.data[o + 1] = col[1]; img.data[o + 2] = col[2]; img.data[o + 3] = col[3];
    }
  }
  wheelCtx.putImageData(img, 0, 0);
}
function hsvToRgb(h, s, v) {
  const c = v * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = v - c;
  let r = 0, g = 0, b = 0;
  if (h < 60) { r = c; g = x; } else if (h < 120) { r = x; g = c; }
  else if (h < 180) { g = c; b = x; } else if (h < 240) { g = x; b = c; }
  else if (h < 300) { r = x; b = c; } else { r = c; b = x; }
  return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
}
function updateWheelUI() {
  const rgb = hsvToRgb(wheelHue, wheelSat, wheelVal);
  const hex = rgb255ToHex(rgb[0], rgb[1], rgb[2]);
  $("#wheelHex").value = hex;
  // Marker
  drawWheel();
  const R = wheelCanvas.width / 2;
  const rad = (wheelHue * Math.PI / 180);
  const mx = R + Math.cos(rad) * R * wheelSat;
  const my = R + Math.sin(rad) * R * wheelSat;
  wheelCtx.strokeStyle = "#fff";
  wheelCtx.lineWidth = 2;
  wheelCtx.beginPath(); wheelCtx.arc(mx, my, 8, 0, Math.PI * 2); wheelCtx.stroke();
  wheelCtx.strokeStyle = "#000";
  wheelCtx.lineWidth = 1;
  wheelCtx.beginPath(); wheelCtx.arc(mx, my, 9.5, 0, Math.PI * 2); wheelCtx.stroke();
}
function wheelPick(evt) {
  const rect = wheelCanvas.getBoundingClientRect();
  const cx = (evt.touches ? evt.touches[0].clientX : evt.clientX) - rect.left - wheelCanvas.width / 2 * (rect.width / wheelCanvas.width);
  const cy = (evt.touches ? evt.touches[0].clientY : evt.clientY) - rect.top - wheelCanvas.height / 2 * (rect.height / wheelCanvas.height);
  const scale = rect.width / wheelCanvas.width;
  const dx = cx / scale, dy = cy / scale;
  const R = wheelCanvas.width / 2;
  let dist = Math.sqrt(dx * dx + dy * dy) / R;
  dist = Math.min(1, Math.max(0, dist));
  const ang = ((Math.atan2(dy, dx) * 180 / Math.PI) % 360 + 360) % 360;
  wheelHue = ang; wheelSat = dist;
  updateWheelUI();
}
let wheelDragging = false;
wheelCanvas.addEventListener("pointerdown", (e) => { wheelDragging = true; wheelCanvas.setPointerCapture(e.pointerId); wheelPick(e); });
wheelCanvas.addEventListener("pointermove", (e) => { if (wheelDragging) wheelPick(e); });
wheelCanvas.addEventListener("pointerup", () => { wheelDragging = false; });
$("#wheelVal").addEventListener("input", (e) => { wheelVal = e.target.value / 100; updateWheelUI(); });
$("#wheelHex").addEventListener("change", (e) => {
  const h = normHex(e.target.value);
  if (!h) { toast("Ungültiger Hexwert"); return; }
  const rgb = hexToRgb255(h);
  const [r, g, b] = rgb.map((x) => x / 255);
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  const d = mx - mn;
  wheelVal = mx;
  wheelSat = mx <= 0 ? 0 : d / mx;
  if (d > 0) {
    if (mx === r) wheelHue = (60 * (((g - b) / d) % 6) + 360) % 360;
    else if (mx === g) wheelHue = 60 * ((b - r) / d + 2);
    else wheelHue = 60 * ((r - g) / d + 4);
  }
  $("#wheelVal").value = Math.round(wheelVal * 100);
  updateWheelUI();
});
$("#btnWheelAdd").addEventListener("click", () => addColor($("#wheelHex").value));

/* ---------------- Paletten ---------------- */
function renderPalettes() {
  const list = $("#paletteList");
  list.innerHTML = "";
  state.palettes.forEach((pal) => {
    const card = document.createElement("div");
    card.className = "palette-card" + (pal.id === state.activePaletteId ? " active" : "");
    const isActive = pal.id === state.activePaletteId;
    card.innerHTML = `
      <div class="p-head">
        <div class="p-name">${escapeHtml(pal.name)}${isActive ? " <span class='hint'>(aktiv)</span>" : ""}</div>
        <div class="p-actions">
          <button class="btn use-btn ${isActive ? "active" : ""}" data-act="use">${isActive ? "Aktiv ✓" : "Aktivieren"}</button>
          <button class="btn ghost" data-act="rename">Umbenennen</button>
          <button class="btn ghost" data-act="del" title="Palette löschen">🗑</button>
        </div>
      </div>
      <div class="chip-row"></div>`;
    const row = card.querySelector(".chip-row");
    pal.colors.forEach((c, i) => {
      const chip = document.createElement("button");
      chip.className = "chip";
      chip.style.background = c.hex;
      chip.title = `${c.name} ${c.hex} — tippen zum Bearbeiten`;
      chip.addEventListener("click", () => editColorDialog(pal, i));
      row.appendChild(chip);
    });
    const add = document.createElement("button");
    add.className = "add-chip";
    add.textContent = "+";
    add.title = "Farbe hinzufügen";
    add.addEventListener("click", () => editColorDialog(pal, -1));
    row.appendChild(add);
    card.querySelector('[data-act="use"]').addEventListener("click", () => {
      state.activePaletteId = pal.id; saveState(); refreshEngine(); renderColors(); renderPalettes();
    });
    card.querySelector('[data-act="rename"]').addEventListener("click", () => {
      const name = prompt("Name der Palette:", pal.name);
      if (name && name.trim()) { pal.name = name.trim(); saveState(); refreshEngine(); renderPalettes(); }
    });
    card.querySelector('[data-act="del"]').addEventListener("click", () => {
      if (state.palettes.length <= 1) { toast("Mindestens eine Palette bleibt"); return; }
      if (!confirm(`Palette „${pal.name}" wirklich löschen?`)) return;
      state.palettes = state.palettes.filter((p) => p.id !== pal.id);
      if (state.activePaletteId === pal.id) state.activePaletteId = state.palettes[0].id;
      saveState(); refreshEngine(); renderColors(); renderPalettes();
    });
    list.appendChild(card);
  });
}
$("#btnNewPalette").addEventListener("click", () => {
  const name = prompt("Name der neuen Palette:", "Meine Palette");
  if (!name || !name.trim()) return;
  state.palettes.push({ id: "p" + Date.now().toString(36), name: name.trim(), colors: [] });
  saveState(); renderPalettes();
});

function editColorDialog(pal, index) {
  const dlg = $("#dlgColor");
  const isNew = index < 0;
  $("#dlgColorTitle").textContent = isNew ? "Farbe hinzufügen" : "Farbe bearbeiten";
  $("#dlgName").value = isNew ? "" : pal.colors[index].name;
  $("#dlgHex").value = isNew ? "" : pal.colors[index].hex;
  $("#dlgDelete").hidden = isNew;
  const form = $("#dlgColorForm");
  form.onsubmit = (e) => {
    e.preventDefault();
    const hex = normHex($("#dlgHex").value);
    if (!hex) { toast("Ungültiger Hexwert (z. B. #AABBCC)"); return; }
    const name = $("#dlgName").value.trim() || "Farbe";
    if (isNew) pal.colors.push({ name, hex });
    else { pal.colors[index].name = name; pal.colors[index].hex = hex; }
    saveState(); refreshEngine(); renderColors(); renderPalettes();
    dlg.close();
  };
  $("#dlgCancel").onclick = () => dlg.close();
  $("#dlgDelete").onclick = () => {
    if (!confirm(`„${pal.colors[index].name}" aus der Palette entfernen?`)) return;
    pal.colors.splice(index, 1);
    saveState(); refreshEngine(); renderColors(); renderPalettes();
    dlg.close();
  };
  dlg.showModal();
}

/* ---------------- Service Worker + Update-Erkennung ---------------- */
const EXPECTED_SW_VERSION = "11"; // muss mit APP_VERSION in sw.js übereinstimmen
// Pinch-Zoom in iOS Safari hart unterbinden (user-scalable=no wird in Safari-Tab ignoriert)
["gesturestart", "gesturechange", "gestureend"].forEach((ev) =>
  document.addEventListener(ev, (e) => e.preventDefault(), { passive: false })
);
// Single-File-Notfallversion: festgehangene alte Service-Worker + Caches der Herkunft räumen,
// damit die normale App danach wieder frisch lädt (dieser Block überlebt den Single-File-Build)
if ("serviceWorker" in navigator && location.pathname.endsWith("farbmixer-single.html")) {
  navigator.serviceWorker.getRegistrations()
    .then((rs) => Promise.all(rs.map((r) => r.unregister())))
    .then(() => (window.caches ? caches.keys() : []))
    .then((keys) => (window.caches ? Promise.all(keys.map((k) => caches.delete(k))) : []))
    .catch(() => {});
}
if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
  navigator.serviceWorker.register("./sw.js").catch(() => {});
  // Pruefen, ob die laufende Version hinter der gehosteten herhaengt.
  // Cache-Buster-Query (die SW matchen mit ignoreSearch, der Treffer fehlt eh -> Netz).
  fetch("./sw.js?check=" + Date.now())
    .then((r) => r.text())
    .then((txt) => {
      const m = txt.match(/APP_VERSION\s*=\s*"([^"]+)"/);
      if (m && m[1] !== EXPECTED_SW_VERSION) showUpdateBanner();
    })
    .catch(() => {});
}
function showUpdateBanner() {
  const b = $("#updateBanner");
  if (!b) return;
  // Schutz gegen Reload-Schleifen: hoechstens ein Reload-Nudge pro 60 s
  const last = Number(localStorage.getItem("farbmixer.reloadAt") || 0);
  if (Date.now() - last < 60000) return;
  b.hidden = false;
  b.querySelector("button").addEventListener("click", () => {
    localStorage.setItem("farbmixer.reloadAt", String(Date.now()));
    if (navigator.serviceWorker.controller) {
      navigator.serviceWorker.controller.postMessage("skip");
    }
    setTimeout(() => location.reload(), 150);
  });
}

/* ---------------- Start ---------------- */
loadState();
const verBadge = $("#verBadge");
if (verBadge) verBadge.textContent = "v" + EXPECTED_SW_VERSION;
$("#chkWB").checked = state.includeWB !== false;
$("#unitAmount").value = String(state.unitAmount);
refreshEngine();
renderColors();
drawWheel();
updateWheelUI();
