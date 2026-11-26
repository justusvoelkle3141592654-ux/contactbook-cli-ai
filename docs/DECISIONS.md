# DECISIONS — Liquid Glass OS

Format: Entscheidung · Grund

1. Quelle in `src/` (klassische Skripte, kein ES-Modul) · `file://` blockiert ES-Module per CORS; klassische Skripte laufen per Doppelklick.
2. Endprodukt `index.html` wird von `build/build.mjs` erzeugt (CSS/JS inline) · ein Dateipfad, kein CDN, offline.
3. UI-Sprache Deutsch · Auftrag und Nutzer sind deutschsprachig. Terminal-Befehle bleiben englisch (Unix-Konvention).
4. Kein Passwort am Lock-Screen (beliebige Eingabe/Enter entsperrt) · Vorgabe im Prompt; kein echter Login, daher auch kein Sicherheitsversprechen.
5. VFS-Knoten `children` als Objekt (Name → Knoten) statt Array · einfachere Lookups; Namen sind je Ordner eindeutig.
6. `~` = `/Documents` (HOME) · sinnvoller Startort für `cd ~`.
7. Notizen liegen als `.md`-Dateien in `/Documents/Notizen` · Vorgabe „Autosave ins VFS /Documents“; Titel = erste Zeile, Dateiname bleibt stabil.
8. Fenster werden beim Reload nicht wiederhergestellt · Vorgabe nennt nur Theme/Wallpaper/VFS als persistent.
9. Wallpaper-Thumbnails sind Standbilder · Live-Thumbs aller animierten Hintergründe würden die Budgetgrenze sprengen; Abweichung im Bericht genannt.
10. Browser-Iframe-Blockade wird nur per Timeout erkannt · Cross-Origin-Fehler (X-Frame-Options) sind aus Skriptsicht nicht von einer normalen Seite zu unterscheiden.
11. Systemmonitor: CPU/RAM sind simuliert (Badge „simuliert“); FPS und JS-Heap (nur Chromium) sind echt.
12. Bildbetrachter (optional) wird nicht gebaut · Pflicht-Apps und Gates haben Vorrang (Prompt Abschnitt 3.5).
13. Electron-Paket wird angelegt, aber in dieser Umgebung nicht gestartet · kein Electron-Download erlaubt/geprüft.
