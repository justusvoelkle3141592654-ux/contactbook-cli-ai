// tests/ui-matrix.mjs — Browser-Prüfung: Interaktionen (assertiert) + Screenshot-Matrix (1440×900, 1280×800; Dark/Light).
// Aufruf: node tests/ui-matrix.mjs   (SHOT_DIR=/pfad setzt den Ausgabeordner für Screenshots)
// Benötigt das Paket "playwright" (global oder lokal installiert).
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const INDEX = pathToFileURL(join(ROOT, "index.html")).href;
const OUT = process.env.SHOT_DIR || join(ROOT, "tests", "out");
mkdirSync(OUT, { recursive: true });

const APPS = ["finder", "settings", "notes", "calc", "clock", "terminal", "paint", "music", "monitor", "browser"];
const VIEWPORTS = [{ w: 1440, h: 900 }, { w: 1280, h: 800 }, { w: 1024, h: 768 }];
const THEMES = ["dark", "light"];

let failures = 0;
const results = [];
function assert(name, ok, detail = "") {
  results.push({ name, ok, detail });
  if (!ok) failures++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  — " + detail : ""}`);
}

async function unlock(page) {
  await page.waitForFunction(() => document.getElementById("boot").hidden === true, null, { timeout: 8000 });
  await page.waitForFunction(() => !document.getElementById("lock").hidden, null, { timeout: 8000 });
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => document.getElementById("lock").hidden === true, null, { timeout: 4000 });
}

async function openApp(page, id) {
  return page.evaluate((appId) => WM.open(appId).id, id);
}

async function rectOf(page, sel) {
  return page.locator(sel).first().evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { x: r.x, y: r.y, w: r.width, h: r.height };
  });
}

async function main() {
  const browser = await chromium.launch();
  const consoleErrors = [];

  /* 1) Interaktionen bei 1440×900, Dark */
  {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    page.on("pageerror", (e) => consoleErrors.push("pageerror: " + e.message));
    page.on("console", (m) => {
      if (m.type() === "error" || m.type() === "warning") consoleErrors.push(m.type() + ": " + m.text());
    });
    await page.goto(INDEX);
    await unlock(page);
    assert("Boot → Lock → Desktop", await page.evaluate(() => !Kernel.locked));

    // Fenster verschieben
    await openApp(page, "finder");
    await page.waitForTimeout(350);
    const before = await rectOf(page, ".win");
    const bar = page.locator(".win .win-bar").first();
    const bb = await bar.boundingBox();
    await page.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2);
    await page.mouse.down();
    await page.mouse.move(bb.x + bb.width / 2 + 60, bb.y + bb.height / 2 + 40, { steps: 6 });
    await page.mouse.up();
    await page.waitForTimeout(100);
    const afterDrag = await rectOf(page, ".win");
    assert("Fenster verschiebbar (Drag)", Math.abs(afterDrag.x - before.x - 60) < 2 && Math.abs(afterDrag.y - before.y - 40) < 2,
      `dx=${Math.round(afterDrag.x - before.x)} dy=${Math.round(afterDrag.y - before.y)}`);

    // Resize über Südost-Griff
    const se = await page.locator(".win .rz-se").first().boundingBox();
    await page.mouse.move(se.x + se.width / 2, se.y + se.height / 2);
    await page.mouse.down();
    await page.mouse.move(se.x + se.width / 2 + 80, se.y + se.height / 2 + 30, { steps: 5 });
    await page.mouse.up();
    await page.waitForTimeout(80);
    const afterRz = await rectOf(page, ".win");
    assert("Resize über Griff SO", afterRz.w > afterDrag.w + 60 && afterRz.h > afterDrag.h + 20,
      `w ${Math.round(afterDrag.w)}→${Math.round(afterRz.w)}, h ${Math.round(afterDrag.h)}→${Math.round(afterRz.h)}`);

    // Minimieren + Dock-Wiederherstellung
    await page.locator(".win .win-btn-min").first().click();
    await page.waitForTimeout(420);
    const hiddenAfterMin = await page.evaluate(() => WM.windows().every((w) => w.minimized));
    assert("Minimieren blendet Fenster aus", hiddenAfterMin);
    await page.locator('[data-dock="finder"]').click();
    await page.waitForTimeout(420);
    const restored = await page.evaluate(() => WM.windows().some((w) => w.appId === "finder" && !w.minimized));
    assert("Dock-Klick stellt minimiertes Fenster wieder her", restored);

    // Maximieren per Doppelklick auf Titelleiste
    const tb = await page.locator(".win .win-bar").first().boundingBox();
    await page.mouse.dblclick(tb.x + tb.width / 2 + 40, tb.y + tb.height / 2);
    await page.waitForTimeout(300);
    assert("Doppelklick auf Titelleiste maximiert", await page.locator(".win.is-max").count() === 1);
    const tb2 = await page.locator(".win .win-bar").first().boundingBox(); // Position hat sich durch Maximieren geändert
    await page.mouse.dblclick(tb2.x + tb2.width / 2 + 40, tb2.y + tb2.height / 2);
    await page.waitForTimeout(300);
    assert("Erneuter Doppelklick stellt wieder her", await page.locator(".win.is-max").count() === 0);

    // Taschenrechner über Spotlight starten und rechnen
    await page.keyboard.press("Control+k");
    await page.keyboard.type("rechner");
    await page.keyboard.press("Enter");
    await page.waitForTimeout(250);
    assert("Spotlight startet Rechner", await page.evaluate(() => WM.byApp("calc").length === 1));
    const calcIsOnTop = await page.evaluate(() => WM.focused() && WM.focused().appId === "calc");
    assert("Neues Fenster bekommt Fokus", calcIsOnTop);
    for (const k of ["2", "+", "3", "*", "4", "="]) {
      await page.keyboard.press(k === "=" ? "Enter" : k);
    }
    const calcResult = await page.locator(".calc-result").first().textContent();
    assert("Rechner: 2+3*4 = 14 per Tastatur", calcResult.trim() === "14", `Anzeige: ${calcResult}`);

    // Notiz anlegen → VFS
    await openApp(page, "notes");
    await page.waitForTimeout(250);
    await page.locator('.notes .btn-icon[aria-label="Neue Notiz (Strg+N)"]').first().click();
    await page.keyboard.type("Testnotiz");
    await page.waitForTimeout(700);
    const noteSaved = await page.evaluate(() => VFS.ls("/Documents/Notizen").some((n) => /Neue Notiz/.test(n.name) && n.content.indexOf("Testnotiz") >= 0));
    assert("Notiz wird ins VFS autogespeichert", noteSaved);

    // Terminal
    await openApp(page, "terminal");
    await page.waitForTimeout(200);
    await page.keyboard.type("echo hallo welt");
    await page.keyboard.press("Enter");
    await page.keyboard.type("neofetch");
    await page.keyboard.press("Enter");
    const termText = await page.locator(".term-out").last().textContent();
    assert("Terminal: echo + neofetch mit „Hardware: simuliert“", termText.includes("hallo welt") && termText.includes("Hardware") && termText.includes("simuliert"));

    // Desktop wechseln (Ctrl+2)
    await page.keyboard.press("Control+2");
    await page.waitForTimeout(450);
    const track = await page.locator("#desk-track").evaluate((el) => el.style.transform);
    assert("Ctrl+2 wechselt Schreibtisch (Slide)", track.indexOf("-50") >= 0, track);
    await page.keyboard.press("Control+1");
    await page.waitForTimeout(450);

    // Theme über Kontrollzentrum
    await page.locator("#tb-cc").click();
    await page.locator('[data-tile="theme"]').click();
    await page.waitForTimeout(100);
    const theme = await page.evaluate(() => document.documentElement.getAttribute("data-theme"));
    assert("Kontrollzentrum wechselt Theme sofort", theme === "light", `data-theme=${theme}`);
    await page.keyboard.press("Escape"); // schließt das Kontrollzentrum
    await page.locator("#tb-cc").click();
    await page.locator('[data-tile="theme"]').click();
    await page.keyboard.press("Escape");

    // Browser: interne Seite
    await openApp(page, "browser");
    await page.waitForTimeout(200);
    await page.locator(".br-addr").last().click();
    await page.keyboard.type("lgos://info");
    await page.keyboard.press("Enter");
    await page.waitForTimeout(150);
    const infoText = await page.locator(".br-internal").last().textContent();
    assert("Browser: interne Seite lgos://info lädt offline", infoText.includes("Info"));

    // Musik: Wiedergabe startet ohne Fehler
    await openApp(page, "music");
    await page.waitForTimeout(200);
    await page.locator(".music-play").click();
    await page.waitForTimeout(400);
    const musicState = await page.evaluate(() => {
      const f = WM.byApp("music")[0];
      return f ? f.el.querySelector(".music-play").getAttribute("aria-label") : "";
    });
    assert("Musik: Play schaltet auf Pause", musicState === "Pause", `label=${musicState}`);
    await page.locator(".music-play").click();

    // Dateien: Ordner anlegen per Dialog
    await openApp(page, "finder");
    await page.waitForTimeout(200);
    await page.locator('.finder .btn-icon[aria-label="Neuer Ordner"]').first().click();
    await page.waitForTimeout(120);
    await page.keyboard.press("Enter");
    await page.waitForTimeout(120);
    await page.keyboard.press("Escape");
    const dirMade = await page.evaluate(() => VFS.exists("/Documents/Neuer Ordner", "/"));
    assert("Dateimanager: Neuer Ordner im VFS", dirMade);

    // Escape/Kontext & Fokus-Falle grob
    await page.evaluate(() => WM.windows().forEach((w) => WM.close(WM.get(w.id)))); // freier Desktop
    await page.waitForTimeout(260);
    await page.mouse.click(700, 450, { button: "right" });
    await page.waitForTimeout(100);
    assert("Desktop-Kontextmenü erscheint", await page.locator(".ctx").count() === 1);
    await page.keyboard.press("Escape");

    // Einstellungen: Akzentfarbe
    await openApp(page, "settings");
    await page.waitForTimeout(150);
    await page.locator('.swatch[aria-label="Violett"]').click();
    const accent = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--accent").trim());
    assert("Akzent wirkt global", accent.toLowerCase() === "#9a7cff", accent);

    // Rechner: Division durch 0 → Fehlerzustand statt Infinity
    await openApp(page, "calc");
    await page.waitForTimeout(200);
    for (const k of ["1", "/", "0", "Enter"]) await page.keyboard.press(k);
    const divErr = await page.locator(".calc-result").last().textContent();
    assert("Rechner: Division durch 0 zeigt Fehlerzustand", divErr.trim() === "Division durch 0", `Anzeige: ${divErr}`);
    await page.keyboard.press("Escape");

    // Paint: Strich verändert die Zeichenfläche
    await openApp(page, "paint");
    await page.waitForTimeout(250);
    const pc = await page.locator(".paint-canvas").last().boundingBox();
    await page.mouse.move(pc.x + 60, pc.y + 60);
    await page.mouse.down();
    await page.mouse.move(pc.x + 200, pc.y + 140, { steps: 8 });
    await page.mouse.up();
    const painted = await page.locator(".paint-canvas").last().evaluate((c) => {
      const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
      let n = 0;
      for (let i = 0; i < d.length; i += 4) if (d[i] !== 255 || d[i + 1] !== 255 || d[i + 2] !== 255) n++;
      return n;
    });
    assert("Paint: Pinselstrich ändert Pixel", painted > 200, `${painted} Pixel`);

    // Uhr: Stoppuhr läuft und zeigt Zeit an
    await openApp(page, "clock");
    await page.waitForTimeout(200);
    await page.locator('[role="tab"]', { hasText: "Stoppuhr" }).last().click();
    await page.locator("button", { hasText: "Start" }).last().click();
    await page.waitForTimeout(600);
    const stopText = await page.locator(".stop-display").last().textContent();
    assert("Stoppuhr läuft (Anzeige ändert sich)", stopText !== "00:00.000", stopText);

    // Dateimanager: F2 benennt um
    await openApp(page, "finder");
    await page.waitForTimeout(200);
    await page.evaluate(() => { VFS.write("/Documents/rename-me.txt", "x", { cwd: "/" }); State.touch("vfs"); });
    await page.waitForTimeout(150);
    await page.locator(".finder-list").last().focus();
    await page.locator('.frow[data-path="/Documents/rename-me.txt"]').last().click();
    await page.keyboard.press("F2");
    await page.keyboard.press("Control+a");
    await page.keyboard.type("umbenannt.txt");
    await page.keyboard.press("Enter");
    await page.waitForTimeout(150);
    const renamed = await page.evaluate(() => VFS.exists("/Documents/umbenannt.txt", "/") && !VFS.exists("/Documents/rename-me.txt", "/"));
    assert("Dateimanager: F2 benennt inline um", renamed);

    // Fehlerzähler bleibt 0
    const errs = await page.evaluate(() => Kernel.errors.length);
    assert("Fehler-Bus meldet 0 Fehler nach Interaktionen", errs === 0, `errors=${errs}`);

    await page.screenshot({ path: join(OUT, "interaktion-1440x900-dark.png") });
    await ctx.close();
  }

  /* 1b) Persistenz nach Reload + Offline-Prüfung + Hintergrund-Galerie */
  {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    const external = [];
    page.on("request", (r) => {
      const u = r.url();
      if (!/^(file|data|blob):/.test(u)) external.push(u);
    });
    await page.goto(INDEX);
    await unlock(page);
    await openApp(page, "settings");
    await page.waitForTimeout(150);
    await page.locator('.set-nav-item[data-id="wallpaper"]').click();
    const thumbs = await page.locator(".wp-thumb").count();
    assert("Hintergrund-Galerie: 12 Hintergründe", thumbs === 12, `${thumbs}`);
    await page.evaluate(() => {
      Shell.setUI("theme", "light");
      State.set("ui.wallpaper", "welle-02");
      Wallpapers.apply("welle-02");
      VFS.write("/Documents/persist.txt", "bleibt", { cwd: "/" });
      State.flush();
    });
    await page.reload();
    await unlock(page);
    const persisted = await page.evaluate(() => ({
      theme: document.documentElement.getAttribute("data-theme"),
      wp: State.get("ui.wallpaper"),
      file: VFS.exists("/Documents/persist.txt", "/") && VFS.read("/Documents/persist.txt", "/") === "bleibt"
    }));
    assert("Reload erhält Theme, Wallpaper und VFS", persisted.theme === "light" && persisted.wp === "welle-02" && persisted.file, JSON.stringify(persisted));
    assert("Keine externen Netzwerkzugriffe (offline-fähig)", external.length === 0, external.slice(0, 3).join(" "));
    await ctx.close();
  }

  /* 2) Screenshot-Matrix */
  for (const vp of VIEWPORTS) {
    for (const theme of THEMES) {
      const ctx = await browser.newContext({ viewport: { width: vp.w, height: vp.h }, deviceScaleFactor: 1 });
      const page = await ctx.newPage();
      page.on("pageerror", (e) => consoleErrors.push("pageerror: " + e.message));
      page.on("console", (m) => {
        if (m.type() === "error") consoleErrors.push("console: " + m.text());
      });
      await page.goto(INDEX);
      await unlock(page);
      await page.evaluate((t) => Shell.setUI("theme", t), theme);
      await page.waitForTimeout(400);
      const tag = `${vp.w}x${vp.h}-${theme}`;
      await page.screenshot({ path: join(OUT, `desktop-leer-${tag}.png`) });
      await openApp(page, "finder");
      await openApp(page, "notes");
      await openApp(page, "calc");
      await page.waitForTimeout(400);
      await page.screenshot({ path: join(OUT, `drei-fenster-${tag}.png`) });
      await page.evaluate(() => WM.windows().forEach((w) => WM.close(WM.get(w.id))));
      await page.waitForTimeout(300);
      for (const app of APPS) {
        await openApp(page, app);
        await page.waitForTimeout(450);
        await page.screenshot({ path: join(OUT, `app-${app}-${tag}.png`) });
        await page.evaluate((id) => WM.byApp(id).forEach((w) => WM.close(w)), app);
        await page.waitForTimeout(260);
      }
      await ctx.close();
    }
  }

  assert("Konsole ohne Fehler während der Matrix", consoleErrors.length === 0, consoleErrors.slice(0, 3).join(" | "));
  await browser.close();
  console.log(`\n${results.length - failures}/${results.length} Prüfungen bestanden. Screenshots: ${OUT}`);
  process.exit(failures ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
