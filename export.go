package main

import (
	"archive/zip"
	"bytes"
	_ "embed"
	"encoding/csv"
	"fmt"
	"html"
	"image"
	"math"
	"strings"

	"github.com/go-pdf/fpdf"
	"github.com/xuri/excelize/v2"
)

//go:embed assets/LiberationSans-Regular.ttf
var fontR []byte

//go:embed assets/LiberationSans-Bold.ttf
var fontB []byte

//go:embed assets/LiberationSans-Italic.ttf
var fontI []byte

func exporteer(l Lijst, o ExportOpties, fiches []Fiche) ([]byte, error) {
	t := maakTabel(l, o)
	if len(t.Kols) == 0 {
		return nil, fmt.Errorf("kies minstens één kolom")
	}
	if len(t.Alles.Planten) == 0 {
		return nil, fmt.Errorf("de lijst bevat nog geen planten")
	}
	t.Fiches = fiches
	switch o.Formaat {
	case "dxf":
		return naarDXF(t), nil
	case "xlsx":
		return naarExcel(t)
	case "pdf":
		return naarPDF(t)
	case "docx":
		return naarWord(t)
	case "csv":
		return naarCSV(t)
	}
	return nil, fmt.Errorf("onbekend formaat %q", o.Formaat)
}

/* ---------- CSV (puntkomma en decimale komma, zoals Nederlandse Excel verwacht) ---------- */

func naarCSV(t Tabel) ([]byte, error) {
	var b bytes.Buffer
	b.WriteString("\uFEFF")
	w := csv.NewWriter(&b)
	w.Comma = ';'
	w.UseCRLF = true
	groep := t.Groepen[0].Naam != ""
	var kop []string
	if groep {
		kop = append(kop, "Groep")
	}
	for _, k := range t.Kols {
		kop = append(kop, k.Titel)
	}
	w.Write(kop)
	for _, g := range t.Groepen {
		for _, p := range g.Planten {
			var r []string
			if groep {
				r = append(r, g.Naam)
			}
			for _, k := range t.Kols {
				if f, ok := p.waarde(k.ID).(float64); ok {
					r = append(r, nlGetal(f, k.Soort, false))
				} else {
					r = append(r, tekst(k, p.waarde(k.ID)))
				}
			}
			w.Write(r)
		}
	}
	w.Flush()
	return b.Bytes(), w.Error()
}

/* ---------- Excel ---------- */

func naarExcel(t Tabel) ([]byte, error) {
	f := excelize.NewFile()
	defer f.Close()
	s := "Beplantingslijst"
	if t.Kop[0][1] == "Bestellijst" {
		s = "Bestellijst"
	}
	f.SetSheetName("Sheet1", s)
	f.SetDefaultFont("Calibri")
	n := len(t.Kols)
	cel := func(k, r int) string { c, _ := excelize.CoordinatesToCellName(k+1, r); return c }
	stijl := func(st *excelize.Style) int { i, _ := f.NewStyle(st); return i }
	rand := []excelize.Border{{Type: "bottom", Color: "D5DDD2", Style: 1}}
	dun := []excelize.Border{{Type: "top", Color: "2F5D3A", Style: 1}}
	vul := func(c string) excelize.Fill { return excelize.Fill{Type: "pattern", Pattern: 1, Color: []string{c}} }
	fmtVoor := func(soort string) *string {
		m := map[string]string{"geld": `"€" #,##0.00`, "geheel": "#,##0", "getal": "#,##0.##"}
		if v, ok := m[soort]; ok {
			if soort == "getal" {
				v = "General"
			}
			return &v
		}
		return nil
	}
	stijlen := map[string]int{}
	maakStijl := func(naam, soort string, id string) int {
		sl := naam + soort + id
		if v, ok := stijlen[sl]; ok {
			return v
		}
		st := &excelize.Style{CustomNumFmt: fmtVoor(soort), Alignment: &excelize.Alignment{Vertical: "top", WrapText: soort == "tekst"}}
		if naam == "rij" {
			st.Border = rand
			st.Font = &excelize.Font{Family: "Calibri", Size: 10, Italic: id == "wet"}
		} else {
			st.Border = dun
			st.Font = &excelize.Font{Family: "Calibri", Size: 10, Bold: true}
		}
		if soort != "tekst" {
			st.Alignment.Horizontal = "right"
		}
		stijlen[sl] = stijl(st)
		return stijlen[sl]
	}
	r := 1
	if t.Logo != nil {
		c, _, _ := image.DecodeConfig(bytes.NewReader(t.Logo))
		_, lh := logoMaat(t.Logo, 220, 70)
		sc := lh / float64(c.Height)
		if err := f.AddPictureFromBytes(s, "A1", &excelize.Picture{Extension: "." + t.LogoExt, File: t.Logo, Format: &excelize.GraphicOptions{ScaleX: sc, ScaleY: sc, OffsetX: 4, OffsetY: 4, Positioning: "oneCell"}}); err != nil {
			return nil, err
		}
		f.SetRowHeight(s, r, lh*0.75+8)
		r++
	}
	for _, v := range []string{t.Bedrijf, t.Contact} {
		if v != "" {
			f.SetCellStr(s, cel(0, r), v)
			r++
		}
	}
	f.SetCellStr(s, cel(0, r), t.Titel)
	f.SetCellStyle(s, cel(0, r), cel(0, r), stijl(&excelize.Style{Font: &excelize.Font{Family: "Calibri", Bold: true, Size: 16, Color: "2F5D3A"}}))
	f.SetRowHeight(s, r, 24)
	r++
	for _, k := range t.Kop {
		f.SetCellStr(s, cel(0, r), k[0]+": "+k[1])
		r++
	}
	if t.Notitie != "" {
		f.SetCellStr(s, cel(0, r), "Notities: "+strings.Join(strings.Fields(t.Notitie), " "))
		r++
	}
	r++
	kopRij := r
	kopStijl := stijl(&excelize.Style{Font: &excelize.Font{Family: "Calibri", Bold: true, Size: 10, Color: "FFFFFF"}, Fill: vul("2F5D3A"), Alignment: &excelize.Alignment{WrapText: true, Vertical: "center"}})
	for i, k := range t.Kols {
		f.SetCellStr(s, cel(i, r), k.Titel)
		kn, _ := excelize.ColumnNumberToName(i + 1)
		f.SetColWidth(s, kn, kn, math.Max(9, k.gew*0.62))
	}
	f.SetCellStyle(s, cel(0, r), cel(n-1, r), kopStijl)
	f.SetRowHeight(s, r, 30)
	r++
	groepStijl := stijl(&excelize.Style{Font: &excelize.Font{Family: "Calibri", Bold: true, Size: 11, Color: "2F5D3A"}, Fill: vul("E6EEE3")})
	ka, kp := t.heeft("aantal"), t.heeft("prijs")
	var bereiken [][2]int
	zetSom := func(rij int, naam string, g Groep, ber [][2]int) {
		label := false
		for i, k := range t.Kols {
			f.SetCellStyle(s, cel(i, rij), cel(i, rij), maakStijl("som", k.Soort, ""))
			if telbaar(k.ID) {
				var d []string
				for _, b := range ber {
					d = append(d, cel(i, b[0])+":"+cel(i, b[1]))
				}
				f.SetCellFloat(s, cel(i, rij), g.som(k.ID), -1, 64)
				f.SetCellFormula(s, cel(i, rij), "SUM("+strings.Join(d, ",")+")")
			} else if !label {
				f.SetCellStr(s, cel(i, rij), naam)
				label = true
			}
		}
	}
	for _, g := range t.Groepen {
		if g.Naam != "" {
			f.SetCellStr(s, cel(0, r), g.Naam)
			f.SetCellStyle(s, cel(0, r), cel(n-1, r), groepStijl)
			r++
		}
		begin := r
		for _, p := range g.Planten {
			for i, k := range t.Kols {
				c := cel(i, r)
				f.SetCellStyle(s, c, c, maakStijl("rij", k.Soort, k.ID))
				switch v := p.waarde(k.ID).(type) {
				case float64:
					if v == 0 {
						continue
					}
					f.SetCellFloat(s, c, v, -1, 64)
					if k.ID == "totaal" && ka >= 0 && kp >= 0 {
						f.SetCellFormula(s, c, fmt.Sprintf("ROUND(%s*%s,2)", cel(ka, r), cel(kp, r)))
					}
				case string:
					if v != "" {
						f.SetCellStr(s, c, strings.TrimSpace(v))
					}
				}
			}
			r++
		}
		bereiken = append(bereiken, [2]int{begin, r - 1})
		if g.Naam != "" {
			zetSom(r, "Subtotaal", g, bereiken[len(bereiken)-1:])
			r += 2
		}
	}
	zetSom(r, "Totaal", t.Alles, bereiken)
	if len(t.Groepen) == 1 && t.Groepen[0].Naam == "" {
		f.AutoFilter(s, cel(0, kopRij)+":"+cel(n-1, r-1), nil)
	}
	f.SetPanes(s, &excelize.Panes{Freeze: true, YSplit: kopRij, TopLeftCell: cel(0, kopRij+1), ActivePane: "bottomLeft"})
	ja, a4, breed, hoog := true, 9, 1, 0
	ligt := "landscape"
	if n <= 7 {
		ligt = "portrait"
	}
	f.SetSheetProps(s, &excelize.SheetPropsOptions{FitToPage: &ja})
	f.SetPageLayout(s, &excelize.PageLayoutOptions{Size: &a4, Orientation: &ligt, FitToWidth: &breed, FitToHeight: &hoog})
	f.SetDefinedName(&excelize.DefinedName{Name: "_xlnm.Print_Titles", RefersTo: fmt.Sprintf("%s!$%d:$%d", s, kopRij, kopRij), Scope: s})
	f.SetCalcProps(&excelize.CalcPropsOptions{FullCalcOnLoad: &ja})
	b, err := f.WriteToBuffer()
	if err != nil {
		return nil, err
	}
	return b.Bytes(), nil
}

/* ---------- PDF ---------- */

func naarPDF(t Tabel) ([]byte, error) {
	ori := "L"
	if len(t.Kols) <= 7 {
		ori = "P"
	}
	d := fpdf.New(ori, "mm", "A4", "")
	d.AddUTF8FontFromBytes("L", "", fontR)
	d.AddUTF8FontFromBytes("L", "B", fontB)
	d.AddUTF8FontFromBytes("L", "I", fontI)
	d.SetTitle(t.Titel, true)
	d.SetMargins(12, 12, 12)
	d.SetCellMargin(0)
	d.SetAutoPageBreak(false, 14)
	pb, ph := d.GetPageSize()
	breed := pb - 24
	onder := ph - 15
	d.AliasNbPages("{pp}")
	d.SetFooterFunc(func() {
		d.SetY(-11)
		d.SetFont("L", "", 7.5)
		d.SetTextColor(110, 120, 110)
		d.SetX(12)
		d.CellFormat(breed/2, 5, t.Titel, "", 0, "L", false, 0, "")
		d.CellFormat(breed/2, 5, fmt.Sprintf("Pagina %d van {pp}", d.PageNo()), "", 0, "R", false, 0, "")
	})
	d.AddPage()
	if t.Logo != nil || t.Bedrijf != "" || t.Contact != "" {
		y, h := d.GetY(), 0.0
		if t.Logo != nil {
			lw, lh := logoMaat(t.Logo, 60, 20)
			d.RegisterImageOptionsReader("logo", fpdf.ImageOptions{ImageType: t.LogoExt}, bytes.NewReader(t.Logo))
			d.ImageOptions("logo", 12, y, lw, lh, false, fpdf.ImageOptions{ImageType: t.LogoExt}, 0, "")
			h = lh
		}
		d.SetTextColor(30, 30, 30)
		ty := y
		for i, v := range []string{t.Bedrijf, t.Contact} {
			if v == "" {
				continue
			}
			d.SetFont("L", []string{"B", ""}[i], []float64{11, 9}[i])
			d.SetXY(12+65, ty)
			d.MultiCell(breed-65, 5, v, "", "R", false)
			ty = d.GetY()
		}
		d.SetXY(12, math.Max(y+h, ty)+5)
	}
	d.SetTextColor(47, 93, 58)
	d.SetFont("L", "B", 17)
	d.MultiCell(breed, 7.5, t.Titel, "", "L", false)
	d.Ln(1.5)
	for i, k := range t.Kop {
		x := 12 + float64(i%2)*breed/2
		d.SetX(x)
		d.SetFont("L", "B", 9)
		d.SetTextColor(90, 100, 90)
		d.CellFormat(28, 5, k[0], "", 0, "L", false, 0, "")
		d.SetFont("L", "", 9)
		d.SetTextColor(30, 30, 30)
		w := k[1]
		for d.GetStringWidth(w) > breed/2-31 {
			ru := []rune(strings.TrimSuffix(w, "…"))
			w = string(ru[:len(ru)-1]) + "…"
		}
		d.CellFormat(breed/2-28, 5, w, "", 0, "L", false, 0, "")
		if i%2 == 1 || i == len(t.Kop)-1 {
			d.Ln(5)
		}
	}
	if t.Notitie != "" {
		d.Ln(1)
		d.SetFont("L", "", 9)
		d.MultiCell(breed, 4.5, t.Notitie, "", "L", false)
	}
	d.Ln(3)

	const pt, rh, pad = 8.0, 3.7, 1.2
	// Kolombreedte: naar de langste inhoud, begrensd, daarna geschaald naar de pagina.
	w := make([]float64, len(t.Kols))
	minw := make([]float64, len(t.Kols))
	som := 0.0
	for i, k := range t.Kols {
		meet := func(s, st string) {
			d.SetFont("L", st, pt)
			w[i] = math.Max(w[i], d.GetStringWidth(s))
			for _, wd := range strings.Fields(s) {
				minw[i] = math.Max(minw[i], math.Min(d.GetStringWidth(wd), 32))
			}
		}
		if telbaar(k.ID) {
			meet(tekst(k, t.Alles.som(k.ID)), "B")
		}
		for _, wd := range strings.Fields(k.Titel) {
			meet(wd, "B")
		}
		for _, p := range t.Alles.Planten {
			st := ""
			if k.ID == "wet" {
				st = "I"
			}
			meet(tekst(k, p.waarde(k.ID)), st)
		}
		w[i] = math.Min(w[i], 58) + 2*pad + 0.8
		minw[i] += 2*pad + 0.8
		if k.Soort != "tekst" {
			minw[i] = w[i]
		}
		som += w[i]
	}
	if som < breed {
		for i := range w {
			w[i] += (breed - som) * w[i] / som
		}
	} else {
		// Krimp alleen de ruimte boven het langste woord.
		sm := 0.0
		for i := range w {
			minw[i] = math.Min(minw[i], w[i])
			sm += minw[i]
		}
		for i := range w {
			if sm >= breed {
				w[i] = minw[i] * breed / sm
			} else {
				w[i] = minw[i] + (w[i]-minw[i])*(breed-sm)/(som-sm)
			}
		}
	}
	regels := func(s string, i int) []string {
		if s == "" {
			return nil
		}
		return d.SplitText(s, w[i]-2*pad)
	}
	rij := func(vals []string, stijl func(int) string, vul, lijn bool) {
		h := 1
		ls := make([][]string, len(vals))
		for i, v := range vals {
			d.SetFont("L", stijl(i), pt)
			ls[i] = regels(v, i)
			h = max(h, len(ls[i]))
		}
		hh := float64(h)*rh + 2*pad
		x, y := 12.0, d.GetY()
		if vul {
			d.Rect(x, y, breed, hh, "F")
		}
		for i := range vals {
			d.SetFont("L", stijl(i), pt)
			al := "L"
			if t.Kols[i].Soort != "tekst" {
				al = "R"
			}
			for j, r := range ls[i] {
				d.SetXY(x+pad, y+pad+float64(j)*rh)
				d.SetCellMargin(0)
				d.CellFormat(w[i]-2*pad, rh, r, "", 0, al, false, 0, "")
			}
			x += w[i]
		}
		if lijn {
			d.Line(12, y+hh, 12+breed, y+hh)
		}
		d.SetXY(12, y+hh)
	}
	hoogte := func(vals []string) float64 {
		h := 1
		for i, v := range vals {
			d.SetFont("L", "", pt)
			h = max(h, len(regels(v, i)))
		}
		return float64(h)*rh + 2*pad
	}
	vet := func(int) string { return "B" }
	kop := func() {
		d.SetFillColor(47, 93, 58)
		d.SetTextColor(255, 255, 255)
		var v []string
		for _, k := range t.Kols {
			v = append(v, k.Titel)
		}
		rij(v, vet, true, false)
		d.SetTextColor(30, 30, 30)
		d.SetDrawColor(213, 221, 210)
	}
	ruimte := func(h float64) bool {
		if d.GetY()+h > onder {
			d.AddPage()
			kop()
			return true
		}
		return false
	}
	groepkop := func(n string) {
		d.SetFillColor(230, 238, 227)
		d.SetFont("L", "B", 9)
		d.SetTextColor(47, 93, 58)
		y := d.GetY()
		d.Rect(12, y, breed, 6, "F")
		d.SetXY(12+pad, y)
		d.CellFormat(breed-pad, 6, n, "", 0, "L", false, 0, "")
		d.SetXY(12, y+6)
		d.SetTextColor(30, 30, 30)
	}
	somrij := func(naam string, g Groep) {
		v := make([]string, len(t.Kols))
		label := false
		for i, k := range t.Kols {
			if telbaar(k.ID) {
				v[i] = tekst(k, g.som(k.ID))
			} else if !label {
				v[i], label = naam, true
			}
		}
		ruimte(hoogte(v))
		d.SetDrawColor(47, 93, 58)
		d.Line(12, d.GetY(), 12+breed, d.GetY())
		rij(v, vet, false, false)
		d.SetDrawColor(213, 221, 210)
	}
	kop()
	for _, g := range t.Groepen {
		if g.Naam != "" {
			ruimte(6 + 14)
			groepkop(g.Naam)
		}
		for _, p := range g.Planten {
			v := make([]string, len(t.Kols))
			for i, k := range t.Kols {
				v[i] = tekst(k, p.waarde(k.ID))
			}
			if ruimte(hoogte(v)) && g.Naam != "" {
				groepkop(g.Naam + " (vervolg)")
			}
			rij(v, func(i int) string {
				if t.Kols[i].ID == "wet" {
					return "I"
				}
				return ""
			}, false, true)
		}
		if g.Naam != "" {
			somrij("Subtotaal", g)
			d.Ln(2.5)
		}
	}
	somrij("Totaal", t.Alles)
	fotobladen(d, t.Fiches, breed, onder)
	var b bytes.Buffer
	err := d.Output(&b)
	return b.Bytes(), err
}

/* ---------- Word ---------- */

func naarWord(t Tabel) ([]byte, error) {
	var x strings.Builder
	run := func(s, props string) string {
		return `<w:r><w:rPr>` + props + `</w:rPr><w:t xml:space="preserve">` + xmlTekst(s) + `</w:t></w:r>`
	}
	pw, ph := 16838, 11906
	attr := ` w:orient="landscape"`
	if len(t.Kols) <= 7 {
		pw, ph, attr = 11906, 16838, ""
	}
	breed := pw - 1360
	x.WriteString(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:body>`)
	if t.Logo != nil {
		lw, lh := logoMaat(t.Logo, 60*36000, 20*36000)
		fmt.Fprintf(&x, `<w:p><w:r><w:drawing><wp:inline xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" distT="0" distB="0" distL="0" distR="0"><wp:extent cx="%[1]d" cy="%[2]d"/><wp:docPr id="1" name="Logo"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="1" name="Logo"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rId2"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="%[1]d" cy="%[2]d"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`, int(lw), int(lh))
	}
	if t.Bedrijf != "" {
		x.WriteString(`<w:p>` + run(t.Bedrijf, "<w:b/>") + `</w:p>`)
	}
	if t.Contact != "" {
		x.WriteString(`<w:p>` + run(t.Contact, "") + `</w:p>`)
	}
	x.WriteString(`<w:p><w:pPr><w:pStyle w:val="Title"/></w:pPr>` + run(t.Titel, "") + `</w:p>`)
	for _, k := range t.Kop {
		x.WriteString(`<w:p>` + run(k[0]+": ", "<w:b/>") + run(k[1], "") + `</w:p>`)
	}
	for _, r := range strings.Split(t.Notitie, "\n") {
		if strings.TrimSpace(r) != "" {
			x.WriteString(`<w:p>` + run(strings.TrimSpace(r), "") + `</w:p>`)
		}
	}
	x.WriteString(`<w:p/>`)
	som := 0.0
	for _, k := range t.Kols {
		som += k.gew
	}
	b := make([]int, len(t.Kols))
	fmt.Fprintf(&x, `<w:tbl><w:tblPr><w:tblW w:w="%d" w:type="dxa"/><w:tblBorders><w:bottom w:val="single" w:sz="4" w:color="D5DDD2"/><w:insideH w:val="single" w:sz="4" w:color="D5DDD2"/></w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar><w:left w:w="70" w:type="dxa"/><w:right w:w="70" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>`, breed)
	for i, k := range t.Kols {
		b[i] = int(k.gew / som * float64(breed))
		fmt.Fprintf(&x, `<w:gridCol w:w="%d"/>`, b[i])
	}
	x.WriteString(`</w:tblGrid>`)
	rij := func(vals []string, trpr, vul string, props func(int) string) {
		x.WriteString(`<w:tr><w:trPr><w:cantSplit/>` + trpr + `</w:trPr>`)
		for i, v := range vals {
			jc := ""
			if t.Kols[i].Soort != "tekst" {
				jc = `<w:jc w:val="right"/>`
			}
			fmt.Fprintf(&x, `<w:tc><w:tcPr><w:tcW w:w="%d" w:type="dxa"/>%s</w:tcPr><w:p><w:pPr><w:spacing w:before="30" w:after="30"/>%s</w:pPr>%s</w:p></w:tc>`, b[i], vul, jc, run(v, props(i)+`<w:sz w:val="16"/>`))
		}
		x.WriteString(`</w:tr>`)
	}
	shd := func(c string) string { return `<w:shd w:val="clear" w:color="auto" w:fill="` + c + `"/>` }
	vet := func(int) string { return "<w:b/>" }
	var kop []string
	for _, k := range t.Kols {
		kop = append(kop, k.Titel)
	}
	rij(kop, `<w:tblHeader/>`, shd("2F5D3A"), func(int) string { return `<w:b/><w:color w:val="FFFFFF"/>` })
	somrij := func(naam string, g Groep) {
		v := make([]string, len(t.Kols))
		label := false
		for i, k := range t.Kols {
			if telbaar(k.ID) {
				v[i] = tekst(k, g.som(k.ID))
			} else if !label {
				v[i], label = naam, true
			}
		}
		rij(v, "", "", vet)
	}
	for _, g := range t.Groepen {
		if g.Naam != "" {
			fmt.Fprintf(&x, `<w:tr><w:trPr><w:cantSplit/></w:trPr><w:tc><w:tcPr><w:tcW w:w="%d" w:type="dxa"/><w:gridSpan w:val="%d"/>%s</w:tcPr><w:p><w:pPr><w:keepNext/><w:spacing w:before="40" w:after="40"/></w:pPr>%s</w:p></w:tc></w:tr>`, breed, len(t.Kols), shd("E6EEE3"), run(g.Naam, `<w:b/><w:color w:val="2F5D3A"/><w:sz w:val="18"/>`))
		}
		for _, p := range g.Planten {
			v := make([]string, len(t.Kols))
			for i, k := range t.Kols {
				v[i] = tekst(k, p.waarde(k.ID))
			}
			rij(v, "", "", func(i int) string {
				if t.Kols[i].ID == "wet" {
					return "<w:i/>"
				}
				return ""
			})
		}
		if g.Naam != "" {
			somrij("Subtotaal", g)
		}
	}
	somrij("Totaal", t.Alles)
	fmt.Fprintf(&x, `</w:tbl><w:p/><w:sectPr><w:pgSz w:w="%d" w:h="%d"%s/><w:pgMar w:top="800" w:right="680" w:bottom="800" w:left="680" w:header="400" w:footer="400" w:gutter="0"/></w:sectPr></w:body></w:document>`, pw, ph, attr)

	logoRel, logoType := "", ""
	if t.Logo != nil {
		logoRel = `<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/logo.` + t.LogoExt + `"/>`
		logoType = `<Default Extension="` + t.LogoExt + `" ContentType="image/` + t.LogoExt + `"/>`
	}
	var buf bytes.Buffer
	z := zip.NewWriter(&buf)
	if t.Logo != nil {
		w, err := z.Create("word/media/logo." + t.LogoExt)
		if err != nil {
			return nil, err
		}
		w.Write(t.Logo)
	}
	for _, f := range [][2]string{
		{"[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>` + logoType + `<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>`},
		{"_rels/.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`},
		{"word/_rels/document.xml.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` + logoRel + `</Relationships>`},
		{"word/styles.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/><w:sz w:val="20"/><w:lang w:val="nl-NL"/></w:rPr></w:rPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style><w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="120"/></w:pPr><w:rPr><w:b/><w:color w:val="2F5D3A"/><w:sz w:val="36"/></w:rPr></w:style></w:styles>`},
		{"word/document.xml", x.String()},
	} {
		w, err := z.Create(f[0])
		if err != nil {
			return nil, err
		}
		if _, err = w.Write([]byte(f[1])); err != nil {
			return nil, err
		}
	}
	err := z.Close()
	return buf.Bytes(), err
}

func xmlTekst(s string) string {
	return html.EscapeString(strings.Map(func(r rune) rune {
		if r < 32 && r != '\t' {
			return ' '
		}
		return r
	}, s))
}

/* ---------- Fotobladen in PDF ---------- */

// Fiche is een plantkaart met foto en verplichte bronvermelding.
type Fiche struct {
	Wet, Ned string
	Regels   []string
	Foto     []byte // jpeg
	Bron     string
}

func fotobladen(d *fpdf.Fpdf, fs []Fiche, breed, onder float64) {
	if len(fs) == 0 {
		return
	}
	const kh, fb, fh, gat = 50.0, 56.0, 42.0, 6.0
	kb := (breed - gat) / 2
	y := onder
	for i, f := range fs {
		if i%2 == 0 && y+kh > onder {
			d.AddPage()
			d.SetFont("L", "B", 13)
			d.SetTextColor(47, 93, 58)
			d.CellFormat(breed, 7, "Planten in beeld", "", 1, "L", false, 0, "")
			y = d.GetY() + 3
		}
		x := 12 + float64(i%2)*(kb+gat)
		tx := x
		if f.Foto != nil {
			n := fmt.Sprintf("foto%d", i)
			d.RegisterImageOptionsReader(n, fpdf.ImageOptions{ImageType: "jpeg"}, bytes.NewReader(f.Foto))
			w, h := logoMaat(f.Foto, math.Min(fb, kb*0.45), fh)
			d.ImageOptions(n, x, y, w, h, false, fpdf.ImageOptions{ImageType: "jpeg"}, 0, "")
			tx = x + math.Min(fb, kb*0.45) + 3
		}
		tb := x + kb - tx
		schrijf := func(st string, pt, rh float64, s string, maxr int) {
			d.SetFont("L", st, pt)
			for j, r := range d.SplitText(s, tb) {
				if j < maxr {
					d.SetX(tx)
					d.CellFormat(tb, rh, r, "", 1, "L", false, 0, "")
				}
			}
		}
		d.SetY(y)
		d.SetTextColor(30, 30, 30)
		schrijf("I", 10, 4.6, f.Wet, 2)
		schrijf("B", 9, 4.4, f.Ned, 2)
		d.Ln(1)
		for _, r := range f.Regels {
			schrijf("", 8, 3.8, r, 2)
		}
		if f.Bron != "" {
			d.SetTextColor(110, 120, 110)
			d.SetFont("L", "", 6)
			d.SetXY(x, y+fh+0.8)
			for j, r := range d.SplitText(f.Bron, kb) {
				if j < 2 {
					d.SetX(x)
					d.CellFormat(kb, 2.5, r, "", 1, "L", false, 0, "")
				}
			}
		}
		if i%2 == 1 {
			y += kh + 2
		}
	}
}

/* ---------- DXF: de lijst als tabel voor een tekenprogramma (maten in mm op papier) ---------- */

func naarDXF(t Tabel) []byte {
	var b strings.Builder
	esc := func(s string) string {
		var o strings.Builder
		for _, r := range s {
			if r < 32 {
				o.WriteByte(' ')
			} else if r > 126 {
				fmt.Fprintf(&o, "\\U+%04X", r)
			} else {
				o.WriteRune(r)
			}
		}
		return o.String()
	}
	b.WriteString("0\r\nSECTION\r\n2\r\nHEADER\r\n9\r\n$ACADVER\r\n1\r\nAC1009\r\n0\r\nENDSEC\r\n0\r\nSECTION\r\n2\r\nENTITIES\r\n")
	txt := func(x, y, h float64, s string) {
		if s != "" {
			fmt.Fprintf(&b, "0\r\nTEXT\r\n8\r\nPLANTENLIJST-TEKST\r\n10\r\n%.3f\r\n20\r\n%.3f\r\n30\r\n0.0\r\n40\r\n%.2f\r\n1\r\n%s\r\n", x, y, h, esc(s))
		}
	}
	lijn := func(x1, y1, x2, y2 float64) {
		fmt.Fprintf(&b, "0\r\nLINE\r\n8\r\nPLANTENLIJST-LIJN\r\n10\r\n%.3f\r\n20\r\n%.3f\r\n30\r\n0.0\r\n11\r\n%.3f\r\n21\r\n%.3f\r\n31\r\n0.0\r\n", x1, y1, x2, y2)
	}
	const h, rh = 2.5, 5.0
	w := make([]float64, len(t.Kols))
	tot := 0.0
	for i, k := range t.Kols {
		n := len([]rune(k.Titel))
		for _, p := range t.Alles.Planten {
			n = max(n, len([]rune(tekst(k, p.waarde(k.ID)))))
		}
		if telbaar(k.ID) {
			n = max(n, len([]rune(tekst(k, t.Alles.som(k.ID)))))
		}
		w[i] = float64(n)*h*0.95 + 3
		tot += w[i]
	}
	y := 0.0
	txt(1, y+2, 4, t.Titel)
	rij := func(v []string) {
		x := 0.0
		for i, s := range v {
			txt(x+1, y-rh+1.3, h, s)
			x += w[i]
		}
		y -= rh
		lijn(0, y, tot, y)
	}
	lijn(0, 0, tot, 0)
	var kop []string
	for _, k := range t.Kols {
		kop = append(kop, k.Titel)
	}
	rij(kop)
	for _, g := range t.Groepen {
		if g.Naam != "" {
			txt(1, y-rh+1.3, h, g.Naam)
			y -= rh
			lijn(0, y, tot, y)
		}
		for _, p := range g.Planten {
			v := make([]string, len(t.Kols))
			for i, k := range t.Kols {
				v[i] = tekst(k, p.waarde(k.ID))
			}
			rij(v)
		}
	}
	v := make([]string, len(t.Kols))
	label := false
	for i, k := range t.Kols {
		if telbaar(k.ID) {
			v[i] = tekst(k, t.Alles.som(k.ID))
		} else if !label {
			v[i], label = "Totaal", true
		}
	}
	rij(v)
	x := 0.0
	lijn(0, 0, 0, y)
	for _, k := range w {
		x += k
		lijn(x, 0, x, y)
	}
	b.WriteString("0\r\nENDSEC\r\n0\r\nEOF\r\n")
	return []byte(b.String())
}
