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

## Neu in Version 5

- Harte Zeitlimits: Antwortet ein Modell nicht innerhalb von 25 Sekunden, nimmt Vision sofort das nächste. Insgesamt wartet sie höchstens 70 Sekunden und sagt dann ehrlich, woran es lag.
- Beim Denken siehst du, welches Modell gerade antwortet und wie lange schon. Tippen auf den Kern bricht ab.
- Modelle sind jetzt Knöpfe: antippen schaltet ein oder aus, mindestens eines bleibt an.
- "Alle Modelle testen" misst die echte Antwortzeit jedes Modells und prüft, ob die Websuche wirklich funktioniert. Es wird nichts automatisch umgeschaltet.
- Ehrlicher Suchstatus: unter der Antwort steht, ob Vision im Netz gesucht hat, und bei Misserfolg der echte Grund. Ein einmaliger Aussetzer schaltet die Suche nicht mehr für Stunden ab.
- Neues Wetter-Werkzeug (Open-Meteo, ohne Schlüssel): "Wie ist das Wetter in Stuttgart?" und Vorhersage bis fünf Tage.

## Neu in Version 6 (Fehler-Durchgang)

Kompletter Code-Durchgang, 23 Punkte behoben:

- **Mikrofon beim ersten Tippen**: Ein zweiter Tipp während des Mikrofon-Starts erzeugte eine zweite Aufnahme, die die erste ausgebremst hat (nur ~3 Wörter, Mikrofon blieb an). Jetzt gibt es nie zwei Aufnahmen, der Kern zeigt sofort "Zuhören", und das Mikrofon wird in jedem Fehlerfall freigegeben.
- **Audio**: suspendierter Audio-Kontext wird erneut gestartet (notfalls frisch angelegt), leise Sprache zählt auch bei manuellem Beenden, kurzes Einschwingen ignoriert Knacken und Echo, Aufnahme-Speicher ist begrenzt.
- **Gehirn**: Antwortet ein Modell leer oder mit Fehler 400, kommt das nächste Modell dran. Erinnerungs-Erkennung nur noch bei echten Bitten. Leere Antwort ergibt eine klare Meldung und landet nicht im Verlauf.
- **Stimme**: Zahlen wie "14.30" werden nicht mehr mitten im Satz getrennt, harte Zeitgrenze pro Modell, Teil 2 wird erst bestellt, wenn Teil 1 da ist, bei knappem Minutenlimit nur eine Anfrage, Audio-Sitzung wechselt nicht mehr zwischen den Teilen.
- **App**: gelöschter Termin streicht auch seine Erinnerung, Texteingabe unterbricht Sprechen/Denken/Zuhören, sauberes Verhalten beim Wechsel in den Hintergrund (Kamera, Aufnahme, hängendes Denken), keine doppelte Ansage fälliger Erinnerungen, Gedächtnis bis 400 Einträge (die neuesten 150 gehen in jede Anfrage).
- **Sicherung**: Einstellungen → "Sicherung kopieren / einlesen" (ohne API-Key). Der Speicher wird zusätzlich als dauerhaft angefordert.
- **Build festgenagelt**: Alle Bibliotheken mit genauen Versionen, damit ein Build immer dasselbe ergibt.
