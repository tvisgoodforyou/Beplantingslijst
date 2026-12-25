package main

import (
	"crypto/sha1"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"
	"unicode"
)

var client = &http.Client{Timeout: 15 * time.Second}

var gbifURL = "https://api.gbif.org/v1/species/search" // in tests een lokale server

func haal(u string) ([]byte, error) {
	for poging := 0; ; poging++ {
		r, err := http.NewRequest("GET", u, nil)
		if err != nil {
			return nil, err
		}
		r.Header.Set("User-Agent", "Beplantingslijst/"+versie+" Go-http-client")
		res, err := client.Do(r)
		if err != nil {
			return nil, fmt.Errorf("geen internetverbinding")
		}
		d, err := io.ReadAll(io.LimitReader(res.Body, 20<<20))
		res.Body.Close()
		if res.StatusCode == 429 {
			// De bron zegt zelf hoelang we moeten wachten; alleen een korte wachttijd uitzitten.
			w, _ := strconv.Atoi(res.Header.Get("Retry-After"))
			if poging == 0 && w <= 5 {
				time.Sleep(time.Duration(max(w, 1)) * time.Second)
				continue
			}
			return nil, fmt.Errorf("de plantenbron is even druk, probeer het over een minuut opnieuw")
		}
		if res.StatusCode != 200 {
			return nil, fmt.Errorf("de bron op internet gaf een fout (%d)", res.StatusCode)
		}
		return d, err
	}
}

func haalJSON(basis string, q map[string]string, uit any) error {
	v := url.Values{}
	for k, s := range q {
		v.Set(k, s)
	}
	d, err := haal(basis + "?" + v.Encode())
	if err != nil {
		return err
	}
	return json.Unmarshal(d, uit)
}

// Foto met de bronvermelding die de licentie vraagt.
type Foto struct {
	Data     string `json:"data"` // data-URL
	Maker    string `json:"maker"`
	Licentie string `json:"licentie"`
	Pagina   string `json:"pagina"`
	Soort    bool   `json:"soort"` // foto toont de soort, niet de cultivar
	Tekst    string `json:"tekst"`
	TekstURL string `json:"tekstUrl"`
	Taal     string `json:"taal"`
}

func (f Foto) bron() string {
	if f.Data == "" {
		return ""
	}
	s := "Foto: " + f.Maker + ", " + f.Licentie + ", via Wikimedia Commons"
	if f.Pagina != "" {
		s += " (" + f.Pagina + ")"
	}
	return s
}

func (a *App) fotoPad(wet, ext string) string {
	m := filepath.Join(a.dataMap, "fotos")
	os.MkdirAll(m, 0o755)
	return filepath.Join(m, fmt.Sprintf("%x%s", sha1.Sum([]byte(strings.ToLower(wet))), ext))
}

// LeesFoto geeft een eerder opgehaalde foto met beschrijving, of niets.
func (a *App) LeesFoto(wet string) *Foto {
	d, err := os.ReadFile(a.fotoPad(wet, ".json"))
	if err != nil {
		return nil
	}
	var f Foto
	if json.Unmarshal(d, &f) != nil {
		return nil
	}
	return &f
}

// BewaarFoto onthoudt een opgehaalde foto, zodat die ook zonder internet werkt.
func (a *App) BewaarFoto(wet string, f Foto) error {
	return a.schrijfJSON(a.fotoPad(wet, ".json"), f)
}

// Mini is de kleine foto voor de plantnaam in de zoeklijst.
type Mini struct {
	Data string `json:"data"`
	Bron string `json:"bron"`
}

// LeesMinis geeft de bewaarde kleine foto's; een cultivar zonder eigen foto krijgt die van de soort.
func (a *App) LeesMinis(namen []string) map[string]Mini {
	uit := map[string]Mini{}
	for _, wet := range namen {
		soort, _, _ := strings.Cut(wet, "'")
		for _, n := range []string{wet, strings.TrimSpace(soort)} {
			d, err := os.ReadFile(a.fotoPad(n, ".mini"))
			var m Mini
			if err == nil && json.Unmarshal(d, &m) == nil && m.Data != "" {
				uit[wet] = m
				break
			}
		}
	}
	return uit
}

// BewaarMini onthoudt een kleine foto voor gebruik zonder internet.
func (a *App) BewaarMini(wet string, m Mini) error {
	return a.schrijfJSON(a.fotoPad(wet, ".mini"), m)
}

// fiches verzamelt de plantkaarten voor de PDF; de interface haalt ontbrekende foto's vooraf op.
func (a *App) fiches(l Lijst) []Fiche {
	info := map[string]Soort{}
	for _, s := range append(bibliotheek(), a.eigen()...) {
		info[strings.ToLower(s.Wet)] = s
	}
	gezien := map[string]bool{}
	var fs []Fiche
	for _, p := range l.Planten {
		sl := strings.ToLower(strings.TrimSpace(p.Wet))
		if sl == "" || gezien[sl] {
			continue
		}
		gezien[sl] = true
		f := Fiche{Wet: p.Wet, Ned: p.Ned}
		s := info[sl]
		for _, r := range [][2]string{{"Hoogte", eerste(p.Hoogte, s.Hoogte)}, {"Bloei", strings.Trim(eerste(p.Bloei, s.Bloei)+", "+eerste(p.Kleur, s.Kleur), ", ")},
			{"Groeiplaats", eerste(p.Standplaats, strings.Join(s.Licht, ", "))}, {"Grond", strings.Join(s.Grond, ", ")}, {"Vocht", strings.Join(s.Vocht, ", ")}} {
			if r[1] != "" {
				if r[0] == "Hoogte" {
					r[1] += " cm"
				}
				f.Regels = append(f.Regels, r[0]+": "+r[1])
			}
		}
		fs = append(fs, f)
	}
	for i := range fs {
		ft := a.LeesFoto(fs[i].Wet)
		if ft == nil || ft.Data == "" {
			continue
		}
		_, b, _ := strings.Cut(ft.Data, "base64,")
		fs[i].Foto, _ = base64.StdEncoding.DecodeString(b)
		fs[i].Bron = ft.bron()
		if ft.Soort {
			fs[i].Bron = "Foto toont de soort. " + fs[i].Bron
		}
	}
	return fs
}

func eerste(a, b string) string {
	if strings.TrimSpace(a) != "" {
		return a
	}
	return b
}

// ZoekOnline zoekt in GBIF naar planten die niet in de eigen databank staan.
func (a *App) ZoekOnline(q string) ([]Soort, error) {
	q = strings.TrimSpace(q)
	uit := []Soort{}
	if len([]rune(q)) < 3 {
		return uit, nil
	}
	var g struct {
		Results []struct {
			CanonicalName   string `json:"canonicalName"`
			Family          string `json:"family"`
			TaxonomicStatus string `json:"taxonomicStatus"`
			VernacularNames []struct {
				Name     string `json:"vernacularName"`
				Language string `json:"language"`
			} `json:"vernacularNames"`
		} `json:"results"`
	}
	err := haalJSON(gbifURL, map[string]string{"q": q, "datasetKey": "d7dddbf4-2cf0-4f39-9b2a-bb099caae36c", "highertaxonKey": "6", "rank": "SPECIES", "status": "ACCEPTED", "limit": "20"}, &g)
	if err != nil {
		return uit, err
	}
	gezien := map[string]bool{}
	for _, r := range g.Results {
		if r.CanonicalName == "" || gezien[r.CanonicalName] {
			continue
		}
		gezien[r.CanonicalName] = true
		s := Soort{Wet: r.CanonicalName, Fam: r.Family, Bron: "online"}
		for _, v := range r.VernacularNames {
			if v.Language == "nld" || v.Language == "nl" {
				s.Ned = hoofdletter(v.Name)
				break
			}
		}
		uit = append(uit, s)
	}
	return uit, nil
}

func hoofdletter(s string) string {
	r := []rune(s)
	if len(r) > 0 {
		r[0] = unicode.ToUpper(r[0])
	}
	return string(r)
}
