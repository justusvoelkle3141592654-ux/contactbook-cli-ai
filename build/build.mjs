// build/build.mjs — inlined src/ zu einer einzigen, offline lauffähigen index.html. Ohne Abhängigkeiten.
// Aufruf: node build/build.mjs
import { readFileSync, writeFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => readFileSync(join(ROOT, rel), "utf8");

// Reihenfolge ist Pflicht: Abhängigkeiten zuerst (WM vor Apps, Kernel vor State).
const CSS = ["src/styles/tokens.css", "src/styles/shell.css", "src/styles/windows.css", "src/styles/apps.css"];
const JS = [
  "src/js/icons.js",
  "src/js/kernel.js",
  "src/js/state.js",
  "src/js/vfs.js",
  "src/js/menus.js",
  "src/js/wallpapers.js",
  "src/js/wm.js",
  "src/js/shell.js",
  "src/js/spotlight.js",
  "src/js/apps/finder.js",
  "src/js/apps/settings.js",
  "src/js/apps/notes.js",
  "src/js/apps/calc.js",
  "src/js/apps/clock.js",
  "src/js/apps/terminal.js",
  "src/js/apps/paint.js",
  "src/js/apps/music.js",
  "src/js/apps/monitor.js",
  "src/js/apps/browser.js",
  "src/js/selftest.js",
  "src/js/main.js"
];

const template = read("src/index.template.html");
const css = CSS.map(read).join("\n");
const js = JS.map((f) => `/* ---- ${f} ---- */\n${read(f)}`).join("\n;\n");

// 1) Syntax des zusammengesetzten Skripts prüfen (vor dem Schreiben)
try {
  new vm.Script(js, { filename: "bundle.js" });
} catch (e) {
  console.error("Syntaxfehler im Bundle:", e.message);
  process.exit(1);
}

// 2) </script> im Code entschärfen, damit das Inline-Skript nicht vorzeitig endet
const jsSafe = js.replace(/<\/script/gi, "<\\/script");

// 3) Platzhalter genau einmal ersetzen (Funktionsform, damit "$" im Code nichts bewirkt)
const count = (s, needle) => s.split(needle).length - 1;
if (count(template, "/*@CSS*/") !== 1 || count(template, "/*@JS*/") !== 1) {
  console.error("Vorlage muss je einen /*@CSS*/- und /*@JS*/-Platzhalter haben.");
  process.exit(1);
}
const out = template.replace("/*@CSS*/", () => css).replace("/*@JS*/", () => jsSafe);

// 4) Offline-Prüfung: keine externen Ressourcen in Attributen oder CSS-Imports
// Nur HTML-Attribute und CSS prüfen; Skript-Strings (z. B. new URL("https://…")) sind keine Ressourcen.
const htmlAndCss = template.replace("/*@CSS*/", () => css).replace("/*@JS*/", "");
const external = htmlAndCss.match(/(src|href)\s*=\s*["']https?:\/\/[^"']+["']|@import\s+url\(\s*["']?https?:|url\(\s*["']?https?:/gi);
if (external) {
  console.error("Externe Ressourcen gefunden:", external.slice(0, 5));
  process.exit(1);
}

writeFileSync(join(ROOT, "index.html"), out);
const bytes = statSync(join(ROOT, "index.html")).size;
const lines = out.split("\n").length;
console.log(`index.html geschrieben: ${(bytes / 1024).toFixed(0)} KB, ${lines} Zeilen`);
