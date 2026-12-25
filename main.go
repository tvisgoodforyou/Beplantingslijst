//go:build !dev_http

package main

import (
	"context"
	"embed"
	"os"
	"os/exec"
	"path/filepath"
	"strings"

	"github.com/wailsapp/wails/v2"
	"github.com/wailsapp/wails/v2/pkg/options"
	"github.com/wailsapp/wails/v2/pkg/options/assetserver"
	"github.com/wailsapp/wails/v2/pkg/options/windows"
	"github.com/wailsapp/wails/v2/pkg/runtime"
)

//go:embed all:frontend/dist
var bestanden embed.FS

type vensters struct{}

func (vensters) Openen(ctx context.Context) (string, error) {
	return runtime.OpenFileDialog(ctx, runtime.OpenDialogOptions{Title: "Beplantingslijst openen", Filters: []runtime.FileFilter{{DisplayName: "Beplantingslijst (*.beplanting)", Pattern: "*.beplanting"}}})
}

func (vensters) Opslaan(ctx context.Context, titel, naam, oms, ext string) (string, error) {
	p, err := runtime.SaveFileDialog(ctx, runtime.SaveDialogOptions{Title: titel, DefaultFilename: naam + "." + ext, Filters: []runtime.FileFilter{{DisplayName: oms + " (*." + ext + ")", Pattern: "*." + ext}}})
	if err == nil && p != "" && !strings.EqualFold(filepath.Ext(p), "."+ext) {
		p += "." + ext
	}
	return p, err
}

func (vensters) Map(ctx context.Context) (string, error) {
	return runtime.OpenDirectoryDialog(ctx, runtime.OpenDialogOptions{Title: "Map voor reservekopieën kiezen"})
}

func (vensters) Start(pad string) error {
	return exec.Command("rundll32.exe", "url.dll,FileProtocolHandler", pad).Start()
}

func main() {
	cfg, err := os.UserConfigDir()
	if err != nil {
		cfg = os.TempDir()
	}
	app := NewApp(vensters{}, filepath.Join(cfg, "Beplantingslijst"))
	err = wails.Run(&options.App{
		Title: "Beplantingslijst", Width: 1360, Height: 820, MinWidth: 900, MinHeight: 560,
		BackgroundColour: &options.RGBA{R: 247, G: 248, B: 245, A: 255},
		AssetServer:      &assetserver.Options{Assets: bestanden},
		OnStartup:        func(ctx context.Context) { app.ctx = ctx },
		Bind:             []any{app},
		Windows:          &windows.Options{Theme: windows.Light, WebviewUserDataPath: filepath.Join(app.dataMap, "webview")},
	})
	if err != nil {
		os.WriteFile(app.pad("fout.txt"), []byte(err.Error()), 0o644)
	}
}
