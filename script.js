const cfg = window.ADVENT;
const params = new URLSearchParams(location.search);

// Zum Testen: ?date=2026-12-24 tut so, als wäre heute dieser Tag; ?theme=winter wechselt das Theme
const today = params.get("date") ? new Date(params.get("date") + "T12:00") : new Date();
const THEMES = {
  classic: { icon: "🎄", label: "Klassisch" },
  winter: { icon: "❄️", label: "Winter" },
  cozy: { icon: "☕", label: "Gemütlich" },
  minimal: { icon: "◻️", label: "Minimal" },
  kitsch: { icon: "💖", label: "Kitsch" },
};
const THEME_KEY = "advent-theme";

function savedTheme() {
  try {
    return localStorage.getItem(THEME_KEY);
  } catch {
    return null;
  }
}

document.documentElement.dataset.theme = params.get("theme") || savedTheme() || cfg.theme;
document.title = cfg.title;
document.getElementById("title").textContent = cfg.title;
document.getElementById("subtitle").textContent = cfg.subtitle;

const STORAGE_KEY = `advent-${cfg.year}-opened`;

function loadOpened() {
  try {
    return new Set(JSON.parse(localStorage.getItem(STORAGE_KEY)) || []);
  } catch {
    return new Set();
  }
}

function saveOpened() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify([...opened]));
  } catch {}
}

const opened = loadOpened();

const unlockDate = (day) => new Date(cfg.year, 11, day);
const isUnlocked = (day) => today >= unlockDate(day);
const daysUntil = (day) => Math.ceil((unlockDate(day) - today) / 86400000);
const isToday = (day) =>
  today.getFullYear() === cfg.year && today.getMonth() === 11 && today.getDate() === day;

// ---------- Entschlüsselung ----------
// Bilder & Texte liegen AES-verschlüsselt in data/ (erzeugt von build.mjs)

const PASSWORD_KEY = "advent-password";
let key;
let content; // { [day]: { emoji, text, image, mime } }
const imageUrls = new Map();

const fromBase64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function decryptFile(path) {
  const res = await fetch(path, { cache: "no-cache" });
  if (!res.ok) throw new Error(`${path}: ${res.status}`);
  const buf = new Uint8Array(await res.arrayBuffer());
  return crypto.subtle.decrypt({ name: "AES-GCM", iv: buf.slice(0, 12) }, key, buf.slice(12));
}

async function unlock(password) {
  const meta = await (await fetch("data/meta.json", { cache: "no-cache" })).json();
  const base = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveKey"],
  );
  key = await crypto.subtle.deriveKey(
    { name: "PBKDF2", salt: fromBase64(meta.salt), iterations: meta.iterations, hash: "SHA-256" },
    base, { name: "AES-GCM", length: 256 }, false, ["decrypt"],
  );
  // Falsches Passwort → decrypt wirft
  content = JSON.parse(new TextDecoder().decode(await decryptFile("data/content.bin")));
}

function imageUrl(day) {
  if (!imageUrls.has(day)) {
    const file = `data/${String(day).padStart(2, "0")}.bin`;
    imageUrls.set(day, decryptFile(file).then(
      (bytes) => URL.createObjectURL(new Blob([bytes], { type: content[day].mime })),
    ));
  }
  return imageUrls.get(day);
}

async function renderContent(day, container) {
  const d = content[day];
  container.replaceChildren();
  if (d.image) {
    const img = document.createElement("img");
    img.alt = `Tag ${day}`;
    container.append(img);
    img.src = await imageUrl(day);
  } else {
    const ph = document.createElement("div");
    ph.className = "placeholder";
    ph.textContent = d.emoji || "🎁";
    container.append(ph);
  }
}

// Seeded Shuffle, damit die Anordnung bei jedem Laden gleich bleibt
function seededShuffle(arr, seed) {
  const rand = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// ---------- Kalender ----------

const calendar = document.getElementById("calendar");

function buildCalendar() {
  let days = Array.from({ length: 24 }, (_, i) => i + 1);
  if (cfg.shuffle) days = seededShuffle(days, cfg.year);
  for (const day of days) buildCell(day);
}

function buildCell(day) {
  const cell = document.createElement("div");
  cell.className = "cell";
  if (day === 24) cell.classList.add("big");
  if (!isUnlocked(day)) cell.classList.add("locked");
  if (isToday(day) && !opened.has(day)) cell.classList.add("today");
  if (opened.has(day) && isUnlocked(day)) cell.classList.add("open");

  const inside = document.createElement("div");
  inside.className = "inside";
  if (isUnlocked(day)) renderContent(day, inside);
  inside.addEventListener("click", () => showViewer(day));

  const door = document.createElement("button");
  door.className = "door";
  door.textContent = day;
  door.setAttribute("aria-label", `Türchen ${day}`);
  door.addEventListener("click", () => openDoor(day, cell));

  cell.append(inside, door);
  calendar.append(cell);
}

function openDoor(day, cell) {
  if (!isUnlocked(day)) {
    cell.classList.remove("wiggle");
    void cell.offsetWidth; // Animation neu starten
    cell.classList.add("wiggle");
    const n = daysUntil(day);
    toast(n === 1 ? "Nur noch 1 Tag! 🤫" : `Noch ${n} Tage geduldig sein 🤫`);
    return;
  }
  cell.classList.add("open");
  cell.classList.remove("today");
  opened.add(day);
  saveOpened();
  setTimeout(() => showViewer(day), 750);
}

// ---------- Großansicht ----------

const viewer = document.getElementById("viewer");
viewer.querySelector(".close").addEventListener("click", () => viewer.close());
viewer.addEventListener("click", (e) => {
  if (e.target === viewer) viewer.close(); // Klick neben das Bild schließt
});

function showViewer(day) {
  viewer.querySelector(".viewer-day").textContent = `${day}. Dezember`;
  renderContent(day, viewer.querySelector(".viewer-content"));
  viewer.querySelector(".viewer-text").textContent = content[day].text;
  viewer.showModal();
}

// ---------- Toast ----------

let toastTimer;
function toast(msg) {
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 2200);
}

// ---------- Theme-Wechsel ----------

const picker = document.getElementById("theme-picker");
const themeButton = document.getElementById("theme-switch");
const themeOptions = picker.querySelector(".theme-options");
picker.hidden = !cfg.themeSwitcher;

function setPickerOpen(open) {
  picker.classList.toggle("open", open);
  themeButton.setAttribute("aria-expanded", open);
}

function markActiveTheme() {
  for (const opt of themeOptions.children) {
    opt.classList.toggle("active", opt.dataset.theme === document.documentElement.dataset.theme);
  }
}

// Jede Bubble trägt ihr eigenes data-theme und zeigt dadurch die Farben ihres Themes
Object.entries(THEMES).forEach(([name, { icon, label }], i) => {
  const opt = document.createElement("button");
  opt.className = "theme-option";
  opt.dataset.theme = name;
  opt.style.setProperty("--i", Object.keys(THEMES).length - 1 - i);
  opt.setAttribute("aria-label", label);
  opt.innerHTML = `<span class="theme-label">${label}</span>${icon}`;
  opt.addEventListener("click", () => {
    document.documentElement.dataset.theme = name;
    try {
      localStorage.setItem(THEME_KEY, name);
    } catch {}
    markActiveTheme();
    makeSnow();
    setPickerOpen(false);
  });
  themeOptions.append(opt);
});
markActiveTheme();

themeButton.addEventListener("click", () => setPickerOpen(!picker.classList.contains("open")));
document.addEventListener("click", (e) => {
  if (!picker.contains(e.target)) setPickerOpen(false);
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") setPickerOpen(false);
});

// ---------- Schnee ----------

function makeSnow() {
  if (!cfg.snow) return;
  const snow = document.getElementById("snow");
  snow.replaceChildren();
  const symbols =
    document.documentElement.dataset.theme === "kitsch" ? ["💖", "✨", "💕", "❄", "🌸"] : ["❄"];
  for (let i = 0; i < 40; i++) {
    const f = document.createElement("span");
    f.className = "flake";
    f.textContent = symbols[i % symbols.length];
    f.style.left = `${Math.random() * 100}vw`;
    f.style.fontSize = `${0.5 + Math.random() * 1}rem`;
    f.style.animationDuration = `${8 + Math.random() * 10}s`;
    f.style.animationDelay = `${-Math.random() * 18}s`;
    f.style.setProperty("--drift", `${(Math.random() - 0.5) * 80}px`);
    snow.append(f);
  }
}

makeSnow();

// ---------- Passwort-Screen ----------

const lock = document.getElementById("lock");
const lockInput = lock.querySelector("input");
const lockError = lock.querySelector(".lock-error");
lock.querySelector(".lock-hint").textContent = cfg.passwordHint;

function showCalendar() {
  lock.hidden = true;
  calendar.hidden = false;
  buildCalendar();
}

lock.addEventListener("submit", async (e) => {
  e.preventDefault();
  lockError.textContent = "";
  try {
    await unlock(lockInput.value);
  } catch {
    lockError.textContent = "Leider falsch, versuch's nochmal 🙈";
    lock.classList.remove("shake");
    void lock.offsetWidth;
    lock.classList.add("shake");
    return;
  }
  try {
    localStorage.setItem(PASSWORD_KEY, lockInput.value);
  } catch {}
  lock.classList.add("unlocked");
  setTimeout(showCalendar, 500);
});

(async () => {
  let stored = null;
  try {
    stored = localStorage.getItem(PASSWORD_KEY);
  } catch {}
  if (stored) {
    try {
      await unlock(stored);
      return showCalendar();
    } catch {
      // Passwort hat sich geändert → neu abfragen
    }
  }
  lock.hidden = false;
  lockInput.focus();
})();
