// The Windows host serves the shared editor and bridges its commands to the local service.
package main

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"strings"
)

type message map[string]any

type desktop struct {
	address string
	prefix  string
	ui      string
	data    string
	command func(message) (any, error)
}

const bridge = `window.framecutDesktop = {
 async postMessage(request) {
  if (request.action === 'copy') { await navigator.clipboard.writeText(request.text); return true; }
  const response = await fetch('rpc', {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(request)});
  if (!response.ok) throw Error('与本机 Framecut 的连接已中断，请重新打开 Framecut.exe。');
  const reply = await response.json();
  if (!reply.ok) throw Error(reply.error);
  return reply.value;
 }
};`

var importedMedia = regexp.MustCompile(`^data/media/([a-f0-9]{12}\.(?:mp4|jpg))$`)
var demoMedia = regexp.MustCompile(`^ui/media/shot[1-4]\.(?:mp4|jpg)$`)

func (app *desktop) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if r.Host != app.address || !strings.HasPrefix(r.URL.Path, app.prefix) {
		http.NotFound(w, r)
		return
	}
	path := strings.TrimPrefix(r.URL.Path, app.prefix)
	w.Header().Set("Referrer-Policy", "no-referrer")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Content-Security-Policy", "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'")
	if path == "ui/rpc" {
		if r.Method != "POST" || r.Header.Get("Origin") != "http://"+app.address || r.Header.Get("Content-Type") != "application/json" {
			http.Error(w, "Forbidden", http.StatusForbidden)
			return
		}
		var q message
		dec := json.NewDecoder(http.MaxBytesReader(w, r.Body, 2<<20))
		dec.UseNumber()
		if err := dec.Decode(&q); err != nil || q == nil {
			http.Error(w, "Invalid message", 400)
			return
		}
		if err := dec.Decode(new(any)); err != io.EOF {
			http.Error(w, "Invalid message", 400)
			return
		}
		value, err := app.command(q)
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if err != nil {
			json.NewEncoder(w).Encode(message{"ok": false, "error": err.Error()})
			return
		}
		json.NewEncoder(w).Encode(message{"ok": true, "value": value})
		return
	}
	if r.Method != "GET" && r.Method != "HEAD" {
		http.Error(w, "Method not allowed", 405)
		return
	}
	switch path {
	case "ui/index.html":
		page, err := os.ReadFile(filepath.Join(app.ui, "index.html"))
		if err != nil {
			http.Error(w, "Framecut UI files are missing", 500)
			return
		}
		page = bytes.Replace(page, []byte(`<script src="studio.js">`), []byte(`<script src="windows-bridge.js"></script><script src="studio.js">`), 1)
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.Write(page)
		return
	case "ui/windows-bridge.js":
		w.Header().Set("Content-Type", "application/javascript; charset=utf-8")
		fmt.Fprint(w, bridge)
		return
	case "ui/studio.js", "ui/seed.js", "ui/studio.css":
		if path == "ui/studio.css" {
			w.Header().Set("Content-Type", "text/css; charset=utf-8")
		} else {
			w.Header().Set("Content-Type", "application/javascript; charset=utf-8")
		}
		http.ServeFile(w, r, filepath.Join(app.ui, filepath.Base(path)))
		return
	}
	if demoMedia.MatchString(path) {
		http.ServeFile(w, r, filepath.Join(app.ui, "media", filepath.Base(path)))
		return
	}
	if match := importedMedia.FindStringSubmatch(path); match != nil {
		http.ServeFile(w, r, filepath.Join(app.data, "media", match[1]))
		return
	}
	http.NotFound(w, r)
}
