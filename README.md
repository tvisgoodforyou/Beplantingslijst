# Beplantingslijst

<img src="build/appicon.png" alt="Logo van Beplantingslijst" width="96">

Windows-programma om beplantingslijsten te maken en te exporteren.

- Zoek planten op naam en filter op onder meer licht, grond en vocht
- Voeg eigen planten toe
- Exporteer naar Excel, PDF, Word, CSV of DXF
- Bekijk foto's en beschrijvingen van Wikimedia Commons en Wikipedia (internet nodig)

<!-- Buy Me a Coffee: vervang JOUWNAAM en haal deze commentaartekens weg.
[☕ Buy me a coffee](https://buymeacoffee.com/JOUWNAAM)
-->

## Zelf bouwen

Gemaakt met Go en Wails v2. De interface staat in `frontend/dist` en heeft geen bundelstap.

1. Installeer [Go](https://go.dev/dl) 1.27.5 of nieuwer.
2. Installeer Wails: `go install github.com/wailsapp/wails/v2/cmd/wails@v2.17.4`
3. Voer in deze map uit: `wails build -platform windows/amd64 -skipbindings -s -webview2 embed -m -trimpath`
4. Het programma staat daarna in `build\bin\Beplantingslijst.exe`.

Bij de eerste keer bouwen haalt Go de bibliotheken uit `go.mod` van internet.

## Ontwikkelen

- Het versienummer staat in `app.go` en `wails.json` en moet op beide plekken gelijk zijn.
- Testen: `go test .`
- In de browser draaien: `go build -tags dev_http -o dev . && ./dev <map>` en open http://127.0.0.1:8099
- `hulp/` bevat Playwright-tests en de scripts die de plantgegevens maakten. De paden daarin horen bij de oorspronkelijke testomgeving en moet je aanpassen.

## Plantgegevens en bronnen

- `assets/planten.txt`: 464 tuinplanten met richtwaarden, zelf samengesteld. Velden: wetenschappelijke naam, Nederlandse naam, soort, hoogte, bloei, kleur, licht, aantal per m², zone, grond, vocht, omgeving.
- `assets/wild.txt`: samengesteld en bewerkt uit de bronnen hieronder. De plantsoort is afgeleid van familie en geslacht.
  - EIVE 1.0, Dengler e.a. 2023, [doi 10.5281/zenodo.7534792](https://doi.org/10.5281/zenodo.7534792), CC BY 4.0
  - Nederlands Soortenregister, Naturalis, CC BY 4.0
  - Belgian Species List, Belgian Biodiversity Platform, 2011, CC0
  - GBIF, CC BY 4.0
- Lettertype Liberation Sans: SIL Open Font License, zie `assets/OFL-Liberation.txt`.
