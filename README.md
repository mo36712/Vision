# Vision

Persönliche KI-App mit leuchtendem Emotions-Kern. Nur für den Eigengebrauch.

## IPA bauen (ohne Mac)

1. Auf GitHub ein neues Repository anlegen (public = Build-Zeit gratis).
2. Alle Dateien dieses Ordners ins Repository hochladen. Wichtig: auch den Ordner `.github` mit `workflows/ios.yml`.
3. Im Repository oben auf **Actions** gehen. Der Build startet bei jedem Push von selbst. Von Hand: Workflow "Build Vision IPA (unsigned)" wählen, **Run workflow**.
4. Nach etwa 10 Minuten den Lauf öffnen. Unten bei **Artifacts** liegt `Vision-unsigned-ipa`. Herunterladen, entpacken, `Vision.ipa` signieren und installieren.
5. Schlägt der Build fehl: das Artifact `build-log` herunterladen und das Log schicken.

## Erster Start

1. Einstellungen öffnen (rechts unten) und den Gemini-API-Key eintragen (kostenlos in Google AI Studio).
2. Unter "Emotionen ansehen" die Farben durchtippen.
3. Auf den Kern tippen und sprechen. Ein weiterer Tipp beendet die Aufnahme, sonst hört Vision von selbst auf, wenn du fertig bist.
4. Bessere Stimme: iOS-Einstellungen, Bedienungshilfen, Gesprochene Inhalte, Stimmen, Deutsch, eine "Erweitert"- oder "Premium"-Stimme laden. Danach in Vision unter Stimme auswählen.

## Aufbau

- `src/core/` Kern (WebGL-Shader, Partikel) und die 12 Emotionen
- `src/lib/` Gemini, Mikrofon, Sprachausgabe, Kamera, Haptik
- `src/App.jsx` Oberfläche
