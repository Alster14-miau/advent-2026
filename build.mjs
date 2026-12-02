// Verkleinert die Fotos aus private/photos/, verschlüsselt sie zusammen mit den
// Texten aus private/content.mjs und schreibt das Ergebnis nach data/.
//
// Passwort kommt aus der Umgebungsvariable ADVENT_PASSWORD oder private/password.txt.
// Aufruf: node build.mjs

import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";

const PRIVATE = "private";
const OUT = "data";
const ITERATIONS = 250_000;
const MAX_SIZE = 1600; // längste Bildkante in Pixeln

async function loadPassword() {
  if (process.env.ADVENT_PASSWORD) return process.env.ADVENT_PASSWORD;
  const file = join(PRIVATE, "password.txt");
  if (!existsSync(file)) {
    console.error(`Kein Passwort gefunden. Lege ${file} an (eine Zeile, nur das Passwort).`);
    process.exit(1);
  }
  return (await readFile(file, "utf8")).trim();
}

async function deriveKey(password, salt) {
  const base = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations: ITERATIONS, hash: "SHA-256" },
    base, { name: "AES-GCM", length: 256 }, false, ["encrypt"],
  );
}

// Format: 12 Byte IV + AES-GCM-Ciphertext
async function encrypt(key, bytes) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, bytes));
  const out = new Uint8Array(iv.length + cipher.length);
  out.set(iv);
  out.set(cipher, iv.length);
  return out;
}

// GIFs bleiben unverändert (Animation), alles andere wird per macOS-`sips` zu JPEG verkleinert
function prepareImage(src, tmp) {
  if (extname(src).toLowerCase() === ".gif") return { path: src, mime: "image/gif" };
  const out = join(tmp, "out.jpg");
  execFileSync("sips", [
    "-Z", String(MAX_SIZE), "-s", "format", "jpeg", "-s", "formatOptions", "80", src, "--out", out,
  ], { stdio: "ignore" });
  return { path: out, mime: "image/jpeg" };
}

const password = await loadPassword();
const { default: days } = await import(`./${PRIVATE}/content.mjs?t=${Date.now()}`);
const salt = crypto.getRandomValues(new Uint8Array(16));
const key = await deriveKey(password, salt);
const tmp = await mkdtemp(join(tmpdir(), "advent-"));

await rm(OUT, { recursive: true, force: true });
await mkdir(OUT);

const manifest = {};
for (let day = 1; day <= 24; day++) {
  const d = days[day] || {};
  const entry = { emoji: d.emoji || "🎁", text: d.text || "", image: false };

  if (d.image) {
    const src = join(PRIVATE, "photos", d.image);
    if (!existsSync(src)) {
      console.error(`Tag ${day}: Bild ${src} nicht gefunden.`);
      process.exit(1);
    }
    const { path, mime } = prepareImage(src, tmp);
    const bytes = await readFile(path);
    await writeFile(join(OUT, `${String(day).padStart(2, "0")}.bin`), await encrypt(key, bytes));
    entry.image = true;
    entry.mime = mime;
    console.log(`Tag ${String(day).padStart(2)}: ${d.image} (${Math.round(bytes.length / 1024)} KB)`);
  }
  manifest[day] = entry;
}

await writeFile(
  join(OUT, "content.bin"),
  await encrypt(key, new TextEncoder().encode(JSON.stringify(manifest))),
);
await writeFile(
  join(OUT, "meta.json"),
  JSON.stringify({ salt: Buffer.from(salt).toString("base64"), iterations: ITERATIONS }),
);
await rm(tmp, { recursive: true, force: true });

const withImage = Object.values(manifest).filter((e) => e.image).length;
console.log(`\nFertig: ${withImage}/24 Tage mit Bild, verschlüsselt in ${OUT}/`);
