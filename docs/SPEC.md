# SPEC — Liquid Glass OS

## Zweck
Desktop-Betriebssystem im Browser. Vanilla HTML/CSS/JS, offline, Doppelklick auf `index.html`.

## Dateien
- `src/styles/tokens.css` — einzige Quelle für Werte (Farben, Radien, Blur, Elevation, Motion, Chrome)
- `src/styles/shell.css`, `windows.css`, `apps.css` — Komponenten, Fenster, App-Layouts
- `src/js/*.js`, `src/js/apps/*.js` — Module (klassische Skripte, Reihenfolge in `build/build.mjs`)
- `src/index.template.html` — Körper-Markup aller Layer
- `build/build.mjs` — erzeugt die inline `index.html` und prüft Syntax sowie Offline-Freiheit
- `tests/ui-matrix.mjs` — Browser-Prüfung (Interaktionen, Persistenz, Offline, Screenshot-Matrix)
- `electron/` — optionale Desktop-Hülle

## Tokens (Auszug)
Flächen `--bg-0…3`, `--glass-1…3`, `--grain` · Kanten `--stroke-light/soft/dark` · Akzent `--accent`, `--accent-soft`, `--accent-contrast` · Text `--text-1…3` · Schrift `--fs-11…28` · Radien `--r-1…4` · Blur `--blur-1…3` · Elevation `--elev-1…4` · Motion `--ease-spring`, `--dur-1…3` · Chrome `--topbar-h`, `--dock-size`, `--win-titlebar-h`.

## State-Schema (`lgos.state.v1`, version 2)
```
{ version: 2,
  ui: { theme, accent, wallpaper, dockSize, brightness, volume, reduceMotion, wifi, bluetooth, virtualDesktop, desktops },
  windows: [],          // nur im Speicher, wird beim Reload nicht wiederhergestellt
  vfs: { type:'dir', children:{…} },
  bookmarks: [{title,url}], history: [{url,title,time}], notifications: [...],
  calc: { history: [{expr,result}] } }
```
- Schreiben debounced (300 ms), try/catch, Quota-Fehler → Mitteilung „Speicher voll“.
- `mergeDefaults` füllt fehlende Felder auf, `sanitize` begrenzt Werte (Theme, Akzent, Dock 40–72, Helligkeit 30–100 %, Lautstärke).

## Fenster-Geometrie
- Arbeitsbereich: unter der Top-Bar bis über dem Dock. Vollbild: unter der Top-Bar bis zum Rand.
- Mindestgröße 360 × 260. Clamping hält die Titelleiste sichtbar.
- Snap: linke/rechte Kante = 50 % Breite, obere Kante = maximiert. Vorschau vor dem Loslassen.
- Griffe liegen innerhalb des Fensters (`overflow: hidden` mit Eckenradius).
- Minimieren fliegt zur Dock-Position des App-Icons.
- Zwei virtuelle Desktops, Wechsel per Slide (`Strg/Cmd+1/2`).

## Tastatur
`Strg/Cmd+K` Suche · `Strg/Cmd+W` Fenster schließen · `Strg/Cmd+M` minimieren · `Esc` Menü/Dialog/Panel schließen · Dialoge: Fokus-Falle.

## Phasen
Siehe `docs/PROGRESS.md`.
