package main

import (
	"bytes"
	"encoding/base64"
	"image"
	_ "image/jpeg"
	_ "image/png"
	"math"
	"sort"
	"strconv"
	"strings"
)

// Plant is één regel van de beplantingslijst.
type Plant struct {
	Vak         string  `json:"vak"`
	Code        string  `json:"code"`
	Wet         string  `json:"wet"`
	Ned         string  `json:"ned"`
	Type        string  `json:"type"`
	Maat        string  `json:"maat"`
	Opp         float64 `json:"opp"`
	Afstand     float64 `json:"afstand"`
	Dichtheid   float64 `json:"dichtheid"`
	Aantal      float64 `json:"aantal"`
	Hoogte      string  `json:"hoogte"`
	Bloei       string  `json:"bloei"`
	Kleur       string  `json:"kleur"`
	Standplaats string  `json:"standplaats"`
	Prijs       float64 `json:"prijs"`
	Opmerking   string  `json:"opmerking"`
}

func (p Plant) leeg() bool { return p == Plant{} }

// Lijst is een volledig document, zoals opgeslagen in een .beplanting-bestand.
type Lijst struct {
	Versie        int      `json:"versie"`
	Naam          string   `json:"naam"`
	Opdrachtgever string   `json:"opdrachtgever"`
	Locatie       string   `json:"locatie"`
	Opsteller     string   `json:"opsteller"`
	Datum         string   `json:"datum"`
	Notities      string   `json:"notities"`
	Bedrijf       string   `json:"bedrijf"`
	Contact       string   `json:"contact"`
	Logo          string   `json:"logo"` // data-URL (png of jpeg)
	Kolommen      []string `json:"kolommen"`
	Planten       []Plant  `json:"planten"`
}

type Kolom struct {
	ID    string `json:"id"`
	Titel string `json:"titel"`
	Soort string `json:"soort"` // tekst, getal, geheel, geld
	Uit   bool   `json:"uit"`   // standaard verborgen
	gew   float64
}

var kolommen = []Kolom{
	{"vak", "Plantvak", "tekst", false, 16},
	{"code", "Code", "tekst", true, 12},
	{"wet", "Wetenschappelijke naam", "tekst", false, 48},
	{"ned", "Nederlandse naam", "tekst", false, 38},
	{"type", "Soort", "tekst", true, 22},
	{"maat", "Maat / kwaliteit", "tekst", false, 22},
	{"afstand", "Plantafstand (cm)", "getal", false, 19},
	{"dichtheid", "Aantal per m²", "getal", false, 16},
	{"opp", "Opp. (m²)", "getal", false, 15},
	{"aantal", "Aantal", "geheel", false, 14},
	{"prijs", "Prijs per stuk", "geld", false, 18},
	{"totaal", "Totaalprijs", "geld", false, 20},
	{"hoogte", "Hoogte (cm)", "tekst", true, 18},
	{"bloei", "Bloeitijd", "tekst", true, 18},
	{"kleur", "Bloeikleur", "tekst", true, 20},
	{"standplaats", "Groeiplaats", "tekst", true, 28},
	{"opmerking", "Opmerking", "tekst", false, 34},
}

var plantTypes = []string{"Boom", "Conifeer", "Heester", "Haag", "Roos", "Klimplant", "Vaste plant", "Gras", "Varen", "Bodembedekker", "Bolgewas", "Eenjarig", "Kruid", "Waterplant", "Wilde plant"}

func (p Plant) waarde(id string) any {
	switch id {
	case "vak":
		return p.Vak
	case "code":
		return p.Code
	case "wet":
		return p.Wet
	case "ned":
		return p.Ned
	case "type":
		return p.Type
	case "maat":
		return p.Maat
	case "opp":
		return p.Opp
	case "afstand":
		return p.Afstand
	case "dichtheid":
		return p.Dichtheid
	case "aantal":
		return p.Aantal
	case "hoogte":
		return p.Hoogte
	case "bloei":
		return p.Bloei
	case "kleur":
		return p.Kleur
	case "standplaats":
		return p.Standplaats
	case "prijs":
		return p.Prijs
	case "totaal":
		return centen(p.Aantal * p.Prijs)
	case "opmerking":
		return p.Opmerking
	}
	return ""
}

func centen(f float64) float64 { return math.Round(f*100) / 100 }

// ExportOpties bepaalt vorm en inhoud van een export.
type ExportOpties struct {
	Formaat  string   `json:"formaat"`  // xlsx, pdf, docx, csv
	Indeling string   `json:"indeling"` // lijst, vak, type, bestel
	Kolommen []string `json:"kolommen"`
	Fotos    bool     `json:"fotos"` // fotobladen achter de lijst (alleen PDF)
}

type Groep struct {
	Naam    string
	Planten []Plant
}

func (g Groep) som(id string) (s float64) {
	for _, p := range g.Planten {
		f, _ := p.waarde(id).(float64)
		s += f
	}
	return centen(s)
}

// Tabel is de opmaakonafhankelijke inhoud; elk exportformaat tekent deze.
type Tabel struct {
	Titel   string
	Kop     [][2]string
	Notitie string
	Bedrijf string
	Contact string
	Logo    []byte
	LogoExt string
	Fiches  []Fiche
	Kols    []Kolom
	Groepen []Groep
	Alles   Groep
}

func telbaar(id string) bool { return id == "opp" || id == "aantal" || id == "totaal" }

func (t Tabel) heeft(id string) int {
	for i, k := range t.Kols {
		if k.ID == id {
			return i
		}
	}
	return -1
}

func maakTabel(l Lijst, o ExportOpties) Tabel {
	t := Tabel{Titel: strings.TrimSpace(l.Naam), Notitie: strings.TrimSpace(l.Notities)}
	if t.Titel == "" {
		t.Titel = "Beplantingslijst"
	}
	t.Bedrijf, t.Contact = strings.TrimSpace(l.Bedrijf), strings.TrimSpace(l.Contact)
	t.Logo, t.LogoExt = leesLogo(l.Logo)
	soort := "Beplantingslijst"
	if o.Indeling == "bestel" {
		soort = "Bestellijst"
	}
	for _, r := range [][2]string{{"Soort lijst", soort}, {"Opdrachtgever", l.Opdrachtgever}, {"Locatie", l.Locatie}, {"Opgesteld door", l.Opsteller}, {"Datum", nlDatum(l.Datum)}} {
		if strings.TrimSpace(r[1]) != "" {
			t.Kop = append(t.Kop, r)
		}
	}
	kies := map[string]bool{}
	for _, k := range o.Kolommen {
		kies[k] = true
	}
	var planten []Plant
	for _, p := range l.Planten {
		if !p.leeg() {
			planten = append(planten, p)
		}
	}
	if o.Indeling == "bestel" {
		kies = map[string]bool{"wet": true, "ned": true, "type": true, "maat": true, "aantal": true, "prijs": kies["prijs"], "totaal": kies["totaal"]}
		planten = samenvoegen(planten)
	}
	for _, k := range kolommen {
		if !kies[k.ID] || (o.Indeling == "vak" && k.ID == "vak") || (o.Indeling == "type" && k.ID == "type") {
			continue
		}
		t.Kols = append(t.Kols, k)
	}
	t.Alles = Groep{Planten: planten}
	switch o.Indeling {
	case "vak":
		t.Groepen = groepeer(planten, "vak", "Zonder plantvak")
	case "type":
		t.Groepen = groepeer(planten, "type", "Zonder soort")
	default:
		t.Groepen = []Groep{{Planten: planten}}
	}
	return t
}

func groepeer(ps []Plant, id, leeg string) []Groep {
	idx := map[string]int{}
	var gs []Groep
	for _, p := range ps {
		n := strings.TrimSpace(p.waarde(id).(string))
		if n == "" {
			n = leeg
		} else if id == "vak" && !strings.HasPrefix(strings.ToLower(n), "vak") && !strings.HasPrefix(strings.ToLower(n), "plantvak") {
			n = "Plantvak " + n
		}
		i, ok := idx[strings.ToLower(n)]
		if !ok {
			i = len(gs)
			idx[strings.ToLower(n)] = i
			gs = append(gs, Groep{Naam: n})
		}
		gs[i].Planten = append(gs[i].Planten, p)
	}
	rang := func(n string) int {
		if n == leeg {
			return 1000
		}
		if id == "type" {
			for i, t := range plantTypes {
				if strings.EqualFold(t, n) {
					return i
				}
			}
			return 999
		}
		return 0
	}
	sort.SliceStable(gs, func(a, b int) bool {
		ra, rb := rang(gs[a].Naam), rang(gs[b].Naam)
		if ra != rb {
			return ra < rb
		}
		return natuurlijk(gs[a].Naam, gs[b].Naam)
	})
	return gs
}

// natuurlijk sorteert "Vak 2" vóór "Vak 10".
func natuurlijk(a, b string) bool {
	a, b = strings.ToLower(a), strings.ToLower(b)
	for a != "" && b != "" {
		na, ra := knip(a)
		nb, rb := knip(b)
		if na != nb {
			ia, ea := strconv.Atoi(na)
			ib, eb := strconv.Atoi(nb)
			if ea == nil && eb == nil && ia != ib {
				return ia < ib
			}
			return na < nb
		}
		a, b = ra, rb
	}
	return len(a) < len(b)
}

func knip(s string) (string, string) {
	cijfer := func(c byte) bool { return c >= '0' && c <= '9' }
	i := 1
	for i < len(s) && cijfer(s[i]) == cijfer(s[0]) {
		i++
	}
	return s[:i], s[i:]
}

// samenvoegen telt gelijke planten (naam, maat en prijs) bij elkaar op.
func samenvoegen(ps []Plant) []Plant {
	idx := map[string]int{}
	var uit []Plant
	for _, p := range ps {
		naam := p.Wet
		if strings.TrimSpace(naam) == "" {
			naam = "ned:" + p.Ned
		}
		sl := strings.ToLower(strings.Join([]string{strings.TrimSpace(naam), strings.TrimSpace(p.Maat), strconv.FormatFloat(p.Prijs, 'f', 4, 64)}, "\x00"))
		if i, ok := idx[sl]; ok {
			uit[i].Aantal += p.Aantal
			if uit[i].Ned == "" {
				uit[i].Ned = p.Ned
			}
			if uit[i].Type == "" {
				uit[i].Type = p.Type
			}
			continue
		}
		idx[sl] = len(uit)
		uit = append(uit, Plant{Wet: p.Wet, Ned: p.Ned, Type: p.Type, Maat: p.Maat, Aantal: p.Aantal, Prijs: p.Prijs})
	}
	sort.SliceStable(uit, func(a, b int) bool {
		na, nb := uit[a].Wet, uit[b].Wet
		if na == "" {
			na = uit[a].Ned
		}
		if nb == "" {
			nb = uit[b].Ned
		}
		return strings.ToLower(na) < strings.ToLower(nb)
	})
	return uit
}

func nlDatum(s string) string {
	d := strings.Split(s, "-")
	if len(d) == 3 && len(d[0]) == 4 {
		return d[2] + "-" + d[1] + "-" + d[0]
	}
	return s
}

// nlGetal schrijft een getal met decimale komma; nul wordt leeg.
func nlGetal(f float64, soort string, duizend bool) string {
	if f == 0 {
		return ""
	}
	s := strconv.FormatFloat(f, 'f', -1, 64)
	if soort == "geld" {
		s = strconv.FormatFloat(f, 'f', 2, 64)
	}
	heel, dec, _ := strings.Cut(s, ".")
	if duizend {
		neg := strings.HasPrefix(heel, "-")
		heel = strings.TrimPrefix(heel, "-")
		for i := len(heel) - 3; i > 0; i -= 3 {
			heel = heel[:i] + "." + heel[i:]
		}
		if neg {
			heel = "-" + heel
		}
	}
	if dec != "" {
		heel += "," + dec
	}
	return heel
}

func tekst(k Kolom, v any) string {
	if f, ok := v.(float64); ok {
		s := nlGetal(f, k.Soort, true)
		if k.Soort == "geld" && s != "" {
			s = "€ " + s
		}
		return s
	}
	return strings.TrimSpace(v.(string))
}

func leesLogo(s string) ([]byte, string) {
	_, d, ok := strings.Cut(s, "base64,")
	if !ok {
		return nil, ""
	}
	b, err := base64.StdEncoding.DecodeString(d)
	if err != nil {
		return nil, ""
	}
	_, f, err := image.DecodeConfig(bytes.NewReader(b))
	if err != nil || (f != "png" && f != "jpeg") {
		return nil, ""
	}
	return b, f
}

// logoMaat past het logo in een kader en geeft breedte en hoogte in dezelfde eenheid.
func logoMaat(b []byte, maxB, maxH float64) (float64, float64) {
	c, _, _ := image.DecodeConfig(bytes.NewReader(b))
	s := math.Min(maxB/float64(c.Width), maxH/float64(c.Height))
	return float64(c.Width) * s, float64(c.Height) * s
}
