package main

import (
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestEditorMediaAndBridge(t *testing.T) {
	base := t.TempDir()
	app := desktop{address: "127.0.0.1:4567", prefix: "/session/", ui: filepath.Join(base, "ui"), data: filepath.Join(base, "data")}
	for path, content := range map[string]string{
		filepath.Join(app.ui, "index.html"):               `<script src="studio.js"></script>`,
		filepath.Join(app.ui, "media/shot1.mp4"):          "0123456789",
		filepath.Join(app.data, "media/123456abcdef.mp4"): "0123456789",
		filepath.Join(app.data, "projects.json"):          "private",
	} {
		if err := os.MkdirAll(filepath.Dir(path), 0700); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(path, []byte(content), 0600); err != nil {
			t.Fatal(err)
		}
	}
	calls := 0
	app.command = func(q message) (any, error) { calls++; return "读到工程", nil }
	for _, tc := range []struct {
		method, path, host, origin, ranges string
		status                             int
		contains                           string
	}{
		{"GET", "/session/ui/index.html", app.address, "", "", 200, "windows-bridge.js"},
		{"GET", "/session/ui/windows-bridge.js", app.address, "", "", 200, "fetch('rpc'"},
		{"GET", "/session/ui/media/shot1.mp4", app.address, "", "bytes=2-4", 206, "234"},
		{"GET", "/session/data/media/123456abcdef.mp4", app.address, "", "bytes=4-5", 206, "45"},
		{"GET", "/session/data/projects.json", app.address, "", "", 404, ""},
		{"GET", "/session/data/media/../projects.json", app.address, "", "", 404, ""},
		{"GET", "/guess/ui/index.html", app.address, "", "", 404, ""},
		{"GET", "/session/ui/index.html", "fake.invalid", "", "", 404, ""},
		{"POST", "/session/ui/rpc", app.address, "https://foreign.invalid", "", 403, ""},
		{"POST", "/session/ui/rpc", app.address, "http://" + app.address, "", 200, "读到工程"},
	} {
		req := httptest.NewRequest(tc.method, "http://"+tc.host+tc.path, strings.NewReader(`{"action":"state"}`))
		req.Header.Set("Origin", tc.origin)
		req.Header.Set("Range", tc.ranges)
		req.Header.Set("Content-Type", "application/json")
		out := httptest.NewRecorder()
		app.ServeHTTP(out, req)
		if out.Code != tc.status || !strings.Contains(out.Body.String(), tc.contains) {
			t.Errorf("%s %s: %d %q", tc.method, tc.path, out.Code, out.Body.String())
		}
	}
	if calls != 1 {
		t.Errorf("RPC called %d times", calls)
	}
}
