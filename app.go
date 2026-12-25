package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"
)

// Dialogen scheidt de Windows-vensters van de logica, zodat die testbaar blijft.
type Dialogen interface {
	Openen(ctx context.Context) (string, error)
	Opslaan(ctx context.Context, titel, naam, omschrijving, ext string) (string, error)
	Map(ctx context.Context) (string, error)
	Start(pad string) error
}

type App struct {
	ctx     context.Context
	dlg     Dialogen
	dataMap string
	mu      sync.Mutex
	export  string // laatst geëxporteerd bestand
}

func NewApp(d Dialogen, dataMap string) *App {
	os.MkdirAll(dataMap, 0o755)
	return &App{ctx: context.Background(), dlg: d, dataMap: dataMap}
}

type Concept struct {
	Lijst     Lijst  `json:"lijst"`
	Pad       string `json:"pad"`
	Gewijzigd bool   `json:"gewijzigd"`
}

const (
	versie = "1.6.1" // gelijk houden met wails.json
	maker  = "tvisgood4you"
	// Adres van de Buy Me a Coffee-pagina; zolang dit leeg is, toont de app geen knop.
	koffieURL = "https://buymeacoffee.com/tvisgood4you"
)

type Begin struct {
	Versie   string       `json:"versie"`
	Maker    string       `json:"maker"`
	Koffie   string       `json:"koffie"`
	Kolommen []Kolom      `json:"kolommen"`
	Types    []string     `json:"types"`
	Planten  []Soort      `json:"planten"`
	Eigen    []Soort      `json:"eigen"`
	Instel   Instellingen `json:"instel"`
	Concept  *Concept     `json:"concept"`
	Vandaag  string       `json:"vandaag"`
}

type Bestand struct {
	Pad   string `json:"pad"`
	Lijst *Lijst `json:"lijst"`
}

func (a *App) Start() Begin {
	b := Begin{Versie: versie, Maker: maker, Koffie: koffieURL, Kolommen: kolommen, Types: plantTypes, Planten: bibliotheek(), Eigen: a.eigen(), Instel: a.instellingen(), Vandaag: time.Now().Format("2006-01-02")}
	if d, err := os.ReadFile(a.pad("concept.json")); err == nil {
		var c Concept
		if json.Unmarshal(d, &c) == nil {
			b.Concept = &c
		}
	}
	return b
}

func (a *App) pad(n string) string { return filepath.Join(a.dataMap, n) }

// Bewaar houdt een kopie bij van de lijst waar je aan werkt.
func (a *App) Bewaar(c Concept) error { return a.schrijfJSON(a.pad("concept.json"), c) }

func (a *App) schrijfJSON(pad string, v any) error {
	d, err := json.MarshalIndent(v, "", "  ")
	if err != nil {
		return err
	}
	a.mu.Lock()
	defer a.mu.Unlock()
	return schrijf(pad, d)
}

// schrijf vervangt het bestand in één keer, zodat een storing het oude niet beschadigt.
func schrijf(pad string, d []byte) error {
	tmp := pad + ".tmp"
	if err := os.WriteFile(tmp, d, 0o644); err != nil {
		return nlFout(err)
	}
	if err := os.Rename(tmp, pad); err != nil {
		os.Remove(tmp)
		return nlFout(err)
	}
	return nil
}

func nlFout(err error) error {
	var pe *os.PathError
	var le *os.LinkError
	switch {
	case errors.As(err, &le):
		return fmt.Errorf("het bestand kan niet worden geschreven. Staat het nog open in een ander programma? Sluit het en probeer opnieuw")
	case errors.As(err, &pe):
		return fmt.Errorf("geen toegang tot %s", pe.Path)
	}
	return err
}

func (a *App) Openen() (Bestand, error) {
	p, err := a.dlg.Openen(a.ctx)
	if err != nil || p == "" {
		return Bestand{}, err
	}
	d, err := os.ReadFile(p)
	if err != nil {
		return Bestand{}, nlFout(err)
	}
	var l Lijst
	if err := json.Unmarshal(d, &l); err != nil || l.Versie == 0 {
		return Bestand{}, fmt.Errorf("dit is geen geldig beplantingsbestand")
	}
	return Bestand{Pad: p, Lijst: &l}, nil
}

// Opslaan geeft het pad terug, of leeg als de gebruiker annuleert.
func (a *App) Opslaan(l Lijst, pad string) (string, error) {
	if pad == "" {
		p, err := a.dlg.Opslaan(a.ctx, "Beplantingslijst opslaan", bestandsnaam(l.Naam, ""), "Beplantingslijst", "beplanting")
		if err != nil || p == "" {
			return "", err
		}
		pad = p
	}
	l.Versie = 1
	if err := a.schrijfJSON(pad, l); err != nil {
		return "", err
	}
	a.reservekopie(pad)
	return pad, nil
}

func (a *App) Exporteren(l Lijst, o ExportOpties) (string, error) {
	var fiches []Fiche
	if o.Fotos && o.Formaat == "pdf" {
		fiches = a.fiches(l)
	}
	d, err := exporteer(l, o, fiches)
	if err != nil {
		return "", err
	}
	oms := map[string]string{"xlsx": "Excel-werkmap", "pdf": "PDF-document", "docx": "Word-document", "csv": "CSV-bestand", "dxf": "DXF-tekening"}[o.Formaat]
	suf := map[string]string{"bestel": " - bestellijst", "vak": " - per plantvak", "type": " - per soort"}[o.Indeling]
	p, err := a.dlg.Opslaan(a.ctx, "Exporteren als "+oms, bestandsnaam(l.Naam, suf), oms, o.Formaat)
	if err != nil || p == "" {
		return "", err
	}
	if err := schrijf(p, d); err != nil {
		return "", err
	}
	a.export = p
	return p, nil
}

func (a *App) OpenExport() error {
	if a.export == "" {
		return nil
	}
	return a.dlg.Start(a.export)
}

func bestandsnaam(n, suf string) string {
	n = strings.TrimSpace(strings.Map(func(r rune) rune {
		if r < 32 || strings.ContainsRune(`<>:"/\|?*`, r) {
			return '-'
		}
		return r
	}, n))
	n = strings.TrimRight(n, ". ")
	if n == "" {
		n = "Beplantingslijst"
	}
	return n + suf
}
