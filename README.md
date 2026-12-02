# Adventskalender 🎄

Statische Webseite: 24 Türchen, jedes lässt sich erst ab seinem Tag öffnen.
Bilder und Texte liegen nur verschlüsselt im Repo und werden im Browser mit dem Passwort entschlüsselt.

## Aufbau

| Pfad | Inhalt | Im Repo? |
|---|---|---|
| `config.js` | Titel, Theme, Passwort-Hinweis | ja |
| `private/content.mjs` | Bilder, Texte, Emojis pro Tag | **nein** |
| `private/photos/` | Originalfotos (jpg, png, heic, gif) | **nein** |
| `private/password.txt` | das Passwort (eine Zeile) | **nein** |
| `data/` | verschlüsselte Ausgabe von `build.mjs` | ja |

## Bilder oder Texte ändern

1. Foto nach `private/photos/` legen
2. In `private/content.mjs` eintragen, z. B. `5: { image: "prag.jpg", text: "Weißt du noch? 🥰", emoji: "🍪" }`
3. `node build.mjs` verkleinert die Bilder (max. 1600 px, GIFs bleiben unverändert) und verschlüsselt alles nach `data/`
4. Committen und pushen: `git add -A` und dann `git commit -m "hier commit Beschreibung"` und dann `git push`

Hinweis: `private/` existiert nur auf diesem Rechner, also am besten zusätzlich sichern.

## Lokal testen

Die Seite muss über einen lokalen Server laufen, weil `file://` keine Dateien nachladen darf:

```sh
python3 -m http.server 8000
```

Dann <http://localhost:8000> öffnen. Nützliche URL-Parameter:

- `?date=2026-12-24`: tut so, als wäre heute der 24.
- `?theme=cozy`: Theme vorwählen

Der Browser merkt sich Passwort, Theme und geöffnete Türchen. Zum Zurücksetzen in der Konsole
`localStorage.clear()` ausführen.

## Hosting

GitHub Pages aus dem Branch `main`, Ordner `/`.
