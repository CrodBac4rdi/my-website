# Staubkorn

Das Spiel unter `/staubkorn` wird im privaten Repo `CrodBac4rdi/staubkorn` entwickelt. Dort liegen Quelltext, Doku
(ebenfalls `STAUBKORN.md`) und Prüfwerkzeuge.

Hier liegt nur, was die Website zum Zeigen braucht:

- `app/staubkorn/page.tsx`: Seite mit eigenem Titel, blendet Kopf und Fuß der Website aus
- `app/staubkorn/Loader.tsx`: lädt das Spiel erst auf dieser Seite und nur im Browser
- `app/staubkorn/konto.ts`: reicht dem Spiel die Anmeldung der Website, Spielstände liegen in der Tabelle `staubkorn_saves`
- `app/staubkorn_v1/`: Spielwiese mit einer anderen Fassung, gleiches Konto und gleicher Spielstand
- `app/staubkorn/spiel/`: fertiges Paket (samt three.js), nicht von Hand ändern

Neue Fassung einspielen: im Repo `staubkorn` `npm run testseite` aufrufen, beide Repos liegen dafür nebeneinander.
Danach hier `npx next build`, prüfen, committen.

Die Schriften kommen aus `app/fonts/` der Website, der Rest der Website bleibt vom Spiel unberührt.
