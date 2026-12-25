package main

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

type testDlg struct{ pad string }

func (d testDlg) Openen(context.Context) (string, error) { return d.pad, nil }
func (d testDlg) Opslaan(context.Context, string, string, string, string) (string, error) {
	return d.pad, nil
}
func (d testDlg) Map(context.Context) (string, error) { return filepath.Dir(d.pad), nil }
func (d testDlg) Start(string) error                  { return nil }

func TestBestellijst(t *testing.T) {
	u := samenvoegen([]Plant{{Wet: "B", Maat: "P9", Aantal: 3, Prijs: 2}, {Wet: "A", Aantal: 1}, {Wet: "b ", Maat: "P9", Aantal: 4, Prijs: 2}, {Wet: "B", Maat: "C2", Aantal: 5}})
	if len(u) != 3 || u[0].Wet != "A" || u[1].Aantal != 7 || u[2].Aantal != 5 {
		t.Fatalf("%+v", u)
	}
}

func TestGetalEnSortering(t *testing.T) {
	for f, w := range map[float64]string{1234567.5: "1.234.567,50", 12: "12,00", 0: ""} {
		if g := nlGetal(f, "geld", true); g != w {
			t.Errorf("%v: %q", f, g)
		}
	}
	if !natuurlijk("Vak 2", "Vak 10") || natuurlijk("Vak 10", "Vak 2") {
		t.Error("vak 2 hoort voor vak 10")
	}
}

func TestBibliotheek(t *testing.T) {
	ps := bibliotheek()
	g := map[string]bool{}
	types := map[string]bool{}
	for _, x := range plantTypes {
		types[x] = true
	}
	for _, p := range ps {
		if g[p.Wet] || !types[p.Type] {
			t.Errorf("dubbel of onbekende soort: %+v", p)
		}
		g[p.Wet] = true
		if p.Bron == "tuin" && (len(p.Licht) == 0 || len(p.Grond) == 0 || len(p.Vocht) == 0 || len(p.Omg) == 0 || p.Zone == 0) {
			t.Errorf("onvolledig: %s", p.Wet)
		}
	}
	nl, be := 0, 0
	for _, p := range ps {
		if p.Inheems {
			nl++
		}
		if p.Belgie {
			be++
		}
		if p.Wet == "Fagus sylvatica" && !(p.Inheems && p.Belgie) {
			t.Error("beuk hoort in beide landen")
		}
	}
	if nl < 4000 || be < 1400 {
		t.Errorf("nederland %d, belgie %d", nl, be)
	}
	if len(ps) < 12000 {
		t.Errorf("maar %d planten", len(ps))
	}
}

func TestLangeLijstAlleFormaten(t *testing.T) {
	l := Lijst{Naam: "Lang"}
	for i, p := range bibliotheek()[:400] {
		l.Planten = append(l.Planten, Plant{Vak: string(rune('A' + i%7)), Wet: p.Wet, Ned: p.Ned, Type: p.Type, Hoogte: p.Hoogte, Aantal: float64(i), Prijs: 1.15, Opmerking: strings.Repeat("lange opmerking ", i%9)})
	}
	var alle []string
	for _, k := range kolommen {
		alle = append(alle, k.ID)
	}
	for _, f := range []string{"xlsx", "pdf", "docx", "csv", "dxf"} {
		for _, i := range []string{"lijst", "vak", "type", "bestel"} {
			d, err := exporteer(l, ExportOpties{Formaat: f, Indeling: i, Kolommen: alle}, nil)
			if err != nil || len(d) < 1000 {
				t.Errorf("%s/%s: %v %d", f, i, err, len(d))
			}
			if o := os.Getenv("UIT"); o != "" && i == "vak" {
				os.WriteFile(filepath.Join(o, "lang."+f), d, 0o644)
			}
		}
	}
}

func TestReservekopieRuimtAlleenEigenKopieenOp(t *testing.T) {
	m := t.TempDir()
	a := NewApp(testDlg{filepath.Join(m, "x", "Tuin.beplanting")}, filepath.Join(m, "data"))
	os.MkdirAll(filepath.Join(m, "x"), 0o755)
	k := filepath.Join(m, "kopie")
	os.MkdirAll(k, 0o755)
	a.BewaarInstellingen(Instellingen{KopieMap: k})
	for i := range 25 {
		os.WriteFile(filepath.Join(k, fmt.Sprintf("Tuin 2020-01-01 10.00.%02d.beplanting", i)), nil, 0o644)
	}
	os.WriteFile(filepath.Join(k, "Tuin achter 2020-01-01 10.00.00.beplanting"), nil, 0o644)
	if _, err := a.Opslaan(Lijst{Naam: "Tuin"}, ""); err != nil {
		t.Fatal(err)
	}
	es, _ := os.ReadDir(k)
	if len(es) != maxKopieen+1 {
		t.Errorf("%d bestanden", len(es))
	}
	b, err := a.Openen()
	if err != nil || b.Lijst.Naam != "Tuin" {
		t.Error(b, err)
	}
}

func TestZoekOnline(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Write([]byte(`{"results":[{"canonicalName":"Telopea speciosissima","family":"Proteaceae","vernacularNames":[{"vernacularName":"waratah","language":"nld"}]}]}`))
	}))
	defer srv.Close()
	g := gbifURL
	defer func() { gbifURL = g }()
	gbifURL = srv.URL
	r, err := NewApp(nil, t.TempDir()).ZoekOnline("telopea")
	if err != nil || len(r) != 1 || r[0].Ned != "Waratah" {
		t.Fatalf("%v %+v", err, r)
	}
}

func TestVersieGelijkAanWails(t *testing.T) {
	d, _ := os.ReadFile("wails.json")
	if !strings.Contains(string(d), `"productVersion": "`+versie+`"`) {
		t.Error("versie in app.go en wails.json verschilt")
	}
}
