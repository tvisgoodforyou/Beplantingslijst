package main

import (
	_ "embed"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"time"
)

//go:embed assets/planten.txt
var plantenTxt string

//go:embed assets/wild.txt
var wildTxt string

// Soort is een plant in de databank. Lege velden betekenen: onbekend.
type Soort struct {
	Wet       string   `json:"wet"`
	Ned       string   `json:"ned,omitempty"`
	Syn       string   `json:"syn,omitempty"`
	Fam       string   `json:"fam,omitempty"`
	Type      string   `json:"type,omitempty"`
	Hoogte    string   `json:"hoogte,omitempty"`
	Bloei     string   `json:"bloei,omitempty"`
	Kleur     string   `json:"kleur,omitempty"`
	Licht     []string `json:"licht,omitempty"`
	Grond     []string `json:"grond,omitempty"`
	Vocht     []string `json:"vocht,omitempty"`
	Zuur      []string `json:"zuur,omitempty"`
	Omg       []string `json:"omg,omitempty"`
	Zone      int      `json:"zone,omitempty"`
	Inheems   bool     `json:"inheems,omitempty"` // in het wild in Nederland
	Belgie    bool     `json:"belgie,omitempty"`  // in het wild in België
	Koel      bool     `json:"koel,omitempty"`    // soort van koele en gematigde streken
	Dichtheid float64  `json:"dichtheid,omitempty"`
	Maat      string   `json:"maat,omitempty"`
	Prijs     float64  `json:"prijs,omitempty"`
	Info      string   `json:"info,omitempty"`
	Bron      string   `json:"bron,omitempty"`
}

var codes = map[string]map[rune]string{
	"licht": {'z': "zon", 'h': "halfschaduw", 's': "schaduw"},
	"grond": {'z': "zand", 'l': "leem", 'k': "klei", 'v': "veen"},
	"vocht": {'d': "droog", 'n': "normaal", 'v': "vochtig", 't': "nat"},
	"zuur":  {'z': "zuur", 'n': "neutraal", 'k': "kalkrijk"},
	"omg":   {'t': "tuin", 's': "stad en straat", 'k': "kust", 'b': "bos en bosrand", 'w': "water en oever", 'm': "berm en natuurgebied", 'r': "rotstuin en dak", 'p': "pot en terras"},
}

func uitCode(soort, s string) (uit []string) {
	for _, r := range s {
		if v, ok := codes[soort][r]; ok {
			uit = append(uit, v)
		}
	}
	return
}

func lichtUit(s string) []string {
	l := map[string]string{"zon": "z", "zon tot halfschaduw": "zh", "zon tot schaduw": "zhs", "halfschaduw": "h", "halfschaduw tot schaduw": "hs", "schaduw": "s"}
	return uitCode("licht", l[s])
}

func bibliotheek() []Soort {
	var ps []Soort
	gezien, fam := map[string]int{}, map[string]string{}
	for _, r := range strings.Split(plantenTxt, "\n") {
		v := strings.Split(strings.TrimSpace(r), "|")
		if len(v) != 12 {
			continue
		}
		d, _ := strconv.ParseFloat(v[7], 64)
		z, _ := strconv.Atoi(v[8])
		ps = append(ps, Soort{Wet: v[0], Ned: v[1], Type: v[2], Hoogte: v[3], Bloei: v[4], Kleur: v[5], Licht: lichtUit(v[6]), Dichtheid: d,
			Zone: z, Grond: uitCode("grond", v[9]), Vocht: uitCode("vocht", v[10]), Omg: uitCode("omg", v[11]), Bron: "tuin"})
		gezien[v[0]] = len(ps) - 1
	}
	// wet|ned|syn|fam|type|licht|vocht|zuur|omg|nederland|belgie
	for _, r := range strings.Split(wildTxt, "\n") {
		v := strings.Split(strings.TrimRight(r, "\r"), "|")
		if len(v) != 11 {
			continue
		}
		geslacht, _, _ := strings.Cut(strings.TrimPrefix(v[0], "× "), " ")
		if v[3] != "" {
			fam[geslacht] = v[3]
		}
		if i, ok := gezien[v[0]]; ok {
			ps[i].Syn, ps[i].Zuur, ps[i].Inheems, ps[i].Koel, ps[i].Belgie = v[2], uitCode("zuur", v[7]), v[9] != "0", v[9] == "2", v[10] == "1"
			continue
		}
		ps = append(ps, Soort{Wet: v[0], Ned: v[1], Syn: v[2], Fam: v[3], Type: v[4], Licht: uitCode("licht", v[5]), Vocht: uitCode("vocht", v[6]),
			Zuur: uitCode("zuur", v[7]), Omg: uitCode("omg", v[8]), Inheems: v[9] != "0", Koel: v[9] == "2", Belgie: v[10] == "1", Bron: "wild"})
	}
	for i := range ps {
		if ps[i].Fam == "" {
			g, _, _ := strings.Cut(strings.TrimPrefix(ps[i].Wet, "× "), " ")
			ps[i].Fam = fam[g]
		}
	}
	return ps
}

func (a *App) eigen() []Soort {
	ps := []Soort{}
	if d, err := os.ReadFile(a.pad("eigen-planten.json")); err == nil {
		json.Unmarshal(d, &ps)
	}
	return ps
}

// BewaarSoort voegt een eigen plant toe, of verbetert een plant uit de databank.
func (a *App) BewaarSoort(p Soort) ([]Soort, error) {
	p.Wet, p.Ned = strings.TrimSpace(p.Wet), strings.TrimSpace(p.Ned)
	if p.Wet == "" && p.Ned == "" {
		return nil, fmt.Errorf("vul minstens een naam in")
	}
	if p.Wet == "" {
		p.Wet = p.Ned
	}
	p.Bron = "eigen"
	uit := []Soort{}
	for _, e := range a.eigen() {
		if !strings.EqualFold(e.Wet, p.Wet) {
			uit = append(uit, e)
		}
	}
	uit = append(uit, p)
	return uit, a.schrijfJSON(a.pad("eigen-planten.json"), uit)
}

// WisSoort verwijdert de eigen versie; een plant uit de databank krijgt zijn oude gegevens terug.
func (a *App) WisSoort(wet string) ([]Soort, error) {
	uit := []Soort{}
	for _, e := range a.eigen() {
		if !strings.EqualFold(e.Wet, wet) {
			uit = append(uit, e)
		}
	}
	return uit, a.schrijfJSON(a.pad("eigen-planten.json"), uit)
}

/* ---------- Instellingen en reservekopieën ---------- */

type Instellingen struct {
	Bedrijf   string  `json:"bedrijf"`
	Contact   string  `json:"contact"`
	Logo      string  `json:"logo"`
	Opsteller string  `json:"opsteller"`
	KopieMap  string  `json:"kopieMap"`
	Schaal    float64 `json:"schaal"`   // vergroting van de tekst, 0 = gewoon
	GeenMini  bool    `json:"geenMini"` // geen kleine foto's in de zoeklijst
	Gezien    bool    `json:"gezien"`   // uitleg is bij de eerste start aangeboden
}

func (a *App) instellingen() Instellingen {
	var i Instellingen
	if d, err := os.ReadFile(a.pad("instellingen.json")); err == nil {
		json.Unmarshal(d, &i)
	}
	if i.KopieMap == "" {
		if h, err := os.UserHomeDir(); err == nil {
			i.KopieMap = filepath.Join(h, "Documents", "Beplantingslijst reservekopieën")
		}
	}
	return i
}

func (a *App) BewaarInstellingen(i Instellingen) error {
	return a.schrijfJSON(a.pad("instellingen.json"), i)
}

func (a *App) KiesKopieMap() (Instellingen, error) {
	i := a.instellingen()
	m, err := a.dlg.Map(a.ctx)
	if err != nil || m == "" {
		return i, err
	}
	i.KopieMap = m
	return i, a.BewaarInstellingen(i)
}

func (a *App) OpenKopieMap() error {
	m := a.instellingen().KopieMap
	if err := os.MkdirAll(m, 0o755); err != nil {
		return nlFout(err)
	}
	return a.dlg.Start(m)
}

const maxKopieen = 20

// reservekopie bewaart bij elke keer opslaan een gedateerde kopie, plus de eigen planten.
func (a *App) reservekopie(pad string) {
	m := a.instellingen().KopieMap
	if m == "" || os.MkdirAll(m, 0o755) != nil {
		return
	}
	d, err := os.ReadFile(pad)
	if err != nil {
		return
	}
	naam := strings.TrimSuffix(filepath.Base(pad), filepath.Ext(pad))
	schrijf(filepath.Join(m, naam+" "+time.Now().Format("2006-01-02 15.04.05")+".beplanting"), d)
	if e, err := os.ReadFile(a.pad("eigen-planten.json")); err == nil {
		schrijf(filepath.Join(m, "eigen-planten.json"), e)
	}
	es, _ := os.ReadDir(m)
	var oud []string
	for _, e := range es {
		// Alleen eigen kopieën van deze lijst: "<naam> JJJJ-MM-DD uu.mm.ss.beplanting"
		rest, ok := strings.CutPrefix(e.Name(), naam+" ")
		if !ok {
			continue
		}
		if _, err := time.Parse("2006-01-02 15.04.05", strings.TrimSuffix(rest, ".beplanting")); err == nil {
			oud = append(oud, e.Name())
		}
	}
	sort.Strings(oud)
	for len(oud) > maxKopieen {
		os.Remove(filepath.Join(m, oud[0]))
		oud = oud[1:]
	}
}
