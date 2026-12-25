//go:build dev_http

// Testversie: dezelfde app in een gewone browser, met vaste bestandspaden in plaats van dialogen.
package main

import (
	"context"
	"encoding/json"
	"net/http"
	"os"
	"path/filepath"
	"reflect"
	"strings"
)

type nep struct{ map_ string }

func (n nep) Openen(context.Context) (string, error) {
	return filepath.Join(n.map_, "test.beplanting"), nil
}
func (n nep) Opslaan(_ context.Context, _, naam, _, ext string) (string, error) {
	if ext == "beplanting" {
		naam = "test"
	}
	return filepath.Join(n.map_, naam+"."+ext), nil
}
func (n nep) Map(context.Context) (string, error) { return filepath.Join(n.map_, "kopie"), nil }
func (n nep) Start(string) error                  { return nil }

func main() {
	uit := os.Args[1]
	app := NewApp(nep{uit}, filepath.Join(uit, "data"))
	http.Handle("/", http.FileServer(http.Dir("frontend/dist")))
	http.HandleFunc("/call/", func(w http.ResponseWriter, r *http.Request) {
		m := reflect.ValueOf(app).MethodByName(strings.TrimPrefix(r.URL.Path, "/call/"))
		var ruw []json.RawMessage
		json.NewDecoder(r.Body).Decode(&ruw)
		var in []reflect.Value
		for i, x := range ruw {
			v := reflect.New(m.Type().In(i))
			if err := json.Unmarshal(x, v.Interface()); err != nil {
				http.Error(w, err.Error(), 400)
				return
			}
			in = append(in, v.Elem())
		}
		out := m.Call(in)
		var res any
		for _, o := range out {
			if e, ok := o.Interface().(error); ok && e != nil {
				http.Error(w, e.Error(), 500)
				return
			} else if o.Type().String() != "error" {
				res = o.Interface()
			}
		}
		json.NewEncoder(w).Encode(res)
	})
	poort := os.Getenv("POORT")
	if poort == "" {
		poort = "8099"
	}
	http.ListenAndServe("127.0.0.1:"+poort, nil)
}
