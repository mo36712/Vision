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

## Neu in Version 2

- Startbild mit App-Symbol, Kern zündet beim Öffnen
- Erinnerungen per Sprache ("Erinnere mich in 5 Minuten, dass ich Schokolade kaufen muss"), kommen als Benachrichtigung
- Bahn und Bus (VVS) per Sprache, Heimathaltestelle in den Einstellungen
- Zeitgefühl: Vision kennt Datum, Uhrzeit und wie lange das letzte Gespräch her ist
- Automatischer Modellwechsel (nur kostenlose Modelle), Reihenfolge in den Einstellungen
- Text erscheint Wort für Wort mit Glühen, während Vision spricht
- Mikrofon öffnet sich nach einer Rückfrage automatisch, optional nach jeder Antwort (Gesprächsmodus)
- Kein vorzeitiges Abbrechen mehr beim Sprechen (neue Pausenerkennung, 2,4 Sekunden)
- Liquid-Glass-Design und neuer Kern

## Neu in Version 4

- Gemini-Stimme (mehrere Stimm-Modelle der Reihe nach, Stimme wählbar und vorhörbar); bei leerem Limit oder Fehler spricht automatisch die iOS-Stimme. In den Einstellungen steht, welche Stimme zuletzt gesprochen hat und warum
- Neuer, kleinerer Perlen-Kern mit haarfeinen Bahnen, Glow und Kometen beim Nachdenken
- Versteckte Seitenleiste: auf "Vision" oben links tippen (Termine, Notizen, Erinnerungen, Gedächtnis)
- Per Sprache: Notizen, Kalendertermine, Wecker, Timer, tägliche und wöchentliche Gewohnheiten
- Gedächtnis nach Themen (Menschen, Projekte, Gewohnheiten, Vorlieben, Ziele) und einzeln löschbar
- Benachrichtigungen: fragt beim Start einmal nach, zeigt in den Einstellungen den echten Fehlertext

## Update installieren

Neue `Vision.ipa` mit demselben Zertifikat und derselben Bundle-ID (`com.mohamed.vision`) signieren und über die alte App installieren. Die alte App nicht vorher löschen, sonst sind Key und Verlauf weg.

## Aufbau

- `src/core/` Kern (WebGL-Shader, Partikel) und die 12 Emotionen
- `src/lib/` Gemini, Mikrofon, Sprachausgabe, Kamera, Haptik
- `src/App.jsx` Oberfläche
