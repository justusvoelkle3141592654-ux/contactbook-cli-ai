# START — Liquid Glass OS

1. `index.html` per Doppelklick im Browser öffnen (Chrome, Edge, Firefox oder Safari, aktuelle Version). Keine Installation, kein Netzwerk nötig.
2. Boot-Screen abwarten, dann eine Taste drücken oder klicken, um anzumelden (kein Passwort).
3. Dock unten öffnet Apps: Dateien, Browser, Notizen, Rechner, Uhr, Terminal, Paint, Musik, Systemmonitor, Einstellungen. Systemmenü links oben, Suche mit `Strg/Cmd+K`.
4. Alle Daten liegen im Speicher dieses Browsers (localStorage). Zum Zurücksetzen: Einstellungen → Zurücksetzen.
5. Neu bauen nach Quelländerungen: `node build/build.mjs` (Node 18+, ohne Abhängigkeiten). Tests: `node tests/ui-matrix.mjs` (braucht Playwright).
