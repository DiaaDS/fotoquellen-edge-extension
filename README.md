# Fotoquellen

Eine Erweiterung für Microsoft Edge und Chromium-basierte Chrome-Versionen, die Upload-Quellen in Google Fotos lokal prüft und Medien nach Quelle filtert. Besonders hilfreich ist sie für Fotos und Videos mit der Angabe „Aus Drive for Desktop hochgeladen“.

## Screenshots

Aufnahmen der tatsächlichen Erweiterungsoberfläche mit künstlichen Beispieldaten. Es wurden keine privaten Fotos oder Kontodaten verwendet.

### Scan und Übersicht

<img src="docs/oberflaeche.png" width="360" alt="Fotoquellen mit Scan-Statistik und Quellenfilter">

### Filtern und auswählen

<img src="docs/filter.png" width="360" alt="Fotoquellen mit ausgewählten Drive-Treffern und aktivem Testmodus">

## Funktionen

- Mediathek durchlaufen und Quellen einzelner Medien aus der sichtbaren Google-Fotos-Detailansicht lesen
- Nach Upload-Quelle und Aufnahmezeitraum filtern, Treffer auswählen und Fotos und Videos zählen
- Lokaler Index mit Scan-Pause und Fortsetzung
- Wiederverwendung eines Arbeits-Tabs beim Scan, mit fokussiertem Arbeitsfenster als Ausweichlösung
- Testmodus, erneute Quellenprüfung und bestätigte Verschiebung in den Google-Fotos-Papierkorb
- Gruppenaktion für geeignete Medien und Abgleich mit dem Papierkorb

## Installation

1. Repository herunterladen und entpacken oder klonen.
2. In Edge `edge://extensions` öffnen und den Entwicklermodus aktivieren. In Chrome entsprechend `chrome://extensions` öffnen.
3. „Entpackte Erweiterung laden“ wählen und den Ordner mit `manifest.json` auswählen.
4. Google Fotos öffnen, die Seite neu laden und Fotoquellen über das Erweiterungssymbol öffnen.
5. Das angezeigte Google-Konto prüfen und bei Bedarf „Aktives Konto verbinden“ wählen.

## Verwendung

1. Zunächst „Offenes Einzelbild prüfen“ oder „Stichprobe (5 Medien)“ verwenden.
2. „Scan starten“ erfasst die Übersicht und prüft die Medien. Mit „Scan pausieren“ und „Scan fortsetzen“ kann der Durchlauf unterbrochen werden.
3. Die gewünschte Upload-Quelle auswählen. Der Datumsfilter bezieht sich auf das Aufnahmedatum.
4. Treffer markieren und im standardmäßig aktiven Testmodus prüfen.
5. Für eine echte Verschiebung den Testmodus ausschalten und Konto, Quelle und Anzahl bestätigen. Google Fotos kann eine weitere Bestätigung anzeigen. Synchronisierte Geräte können betroffen sein.

Bestätigte Einzelaktionen schließen ihren Arbeits-Tab nach drei Sekunden. Bei Gruppen bleibt das Google-Bestätigungsfenster bis zur erkannten Erfolgsmeldung offen. Unklare Vorgänge bleiben zur Kontrolle offen. Der Papierkorb wird nicht geleert.

## Grenzen und Datenschutz

Die Erweiterung verwendet die deutsche Google-Fotos-Oberfläche. Änderungen an dieser Oberfläche können die Erkennung beeinträchtigen. Unbekannte Quellen und geschützte Stapel werden nicht zur Löschung freigegeben. Der Scan erfasst die Hauptübersicht und kann bei virtuellen Listen oder langsamem Nachladen Lücken haben. Ein vollständiger Durchlauf muss auf Vollständigkeit geprüft werden.

Der Index liegt in IndexedDB im Browserprofil. Er enthält Medien-IDs, Dateinamen, Quellen, Datumsangaben und Bearbeitungsstände. Es gibt keinen eigenen Server und keine Telemetrie. Google Fotos und seine Vorschaudienste erhalten die üblichen Seiten- und Bildabrufe. Die Erweiterung benötigt Zugriff auf photos.google.com sowie Seitenleisten- und lokalen Speicherzugriff.

## Entwicklung und Tests

Für die synthetischen Tests wird Node.js 24.15 oder neuer empfohlen.

```sh
npm install
npm test
```

Die Tests simulieren die Browser-Oberfläche und verwenden keine echten Google-Fotos-Daten. `core.js` enthält Filter und Prüfungen, `page.js` die Interaktion mit Google Fotos, `panel.js` die Seitenleiste und den Ablauf sowie `worker.js` den Erweiterungs-Service-Worker.

Fotoquellen ist ein unabhängiges Projekt und wird von Google nicht unterstützt.
