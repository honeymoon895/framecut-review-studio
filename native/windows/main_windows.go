package main

import (
	"bytes"
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"syscall"
	"time"
	"unsafe"
)

func ptr(s string) *uint16 { p, _ := syscall.UTF16PtrFromString(s); return p }
func openDefault(target string) error {
	result, _, _ := syscall.NewLazyDLL("shell32.dll").NewProc("ShellExecuteW").Call(0, uintptr(unsafe.Pointer(ptr("open"))), uintptr(unsafe.Pointer(ptr(target))), 0, 0, 1)
	if result <= 32 {
		return fmt.Errorf("无法打开浏览器或文件 (%d)", result)
	}
	return nil
}
func alert(text string, flags uintptr) uintptr {
	result, _, _ := syscall.NewLazyDLL("user32.dll").NewProc("MessageBoxW").Call(0, uintptr(unsafe.Pointer(ptr(text))), uintptr(unsafe.Pointer(ptr("Framecut"))), flags)
	return result
}
func hidden(ctx context.Context, program string, args ...string) *exec.Cmd {
	cmd := exec.CommandContext(ctx, program, args...)
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true}
	return cmd
}
func pythonPath() (string, error) {
	for _, name := range []string{"py.exe", "python.exe", "python3.exe"} {
		exe, err := exec.LookPath(name)
		if err != nil {
			continue
		}
		args := []string{"-X", "utf8", "-c", "import sys; assert sys.version_info >= (3,9); print(sys.executable)"}
		if name == "py.exe" {
			args = append([]string{"-3"}, args...)
		}
		ctx, cancel := context.WithTimeout(context.Background(), 8*time.Second)
		output, err := hidden(ctx, exe, args...).Output()
		cancel()
		if err == nil {
			file := strings.TrimSpace(string(output))
			if info, e := os.Stat(file); filepath.IsAbs(file) && e == nil && !info.IsDir() {
				return file, nil
			}
		}
	}
	return "", errors.New("完整工作台需要 Python 3.9 或更新版本。请运行压缩包内的 Install-dependencies.cmd，安装后重新打开 Framecut.exe。")
}

const dialogScript = `
$ErrorActionPreference='Stop'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
Add-Type -AssemblyName System.Windows.Forms
$owner = New-Object Windows.Forms.Form
$owner.TopMost = $true
if ($env:FRAMECUT_DIALOG -eq 'import') {
    $d = New-Object Windows.Forms.OpenFileDialog
    $d.Multiselect = $true
    $d.Filter='Video|*.mp4;*.mov;*.mkv;*.webm;*.avi;*.m4v;*.mts;*.wmv|All files|*.*'
} else {
    $d = New-Object Windows.Forms.SaveFileDialog
    $d.Filter='MP4 video|*.mp4'
    $d.DefaultExt='mp4'
    $d.FileName='Framecut.mp4'
    $d.OverwritePrompt=$true
}
try {
    if ($d.ShowDialog($owner) -eq [Windows.Forms.DialogResult]::OK) {
        [Console]::Write((ConvertTo-Json -InputObject @($d.FileNames) -Compress))
    } else { [Console]::Write('[]') }
} finally { $d.Dispose(); $owner.Dispose() }
`

func selectFiles(action string) ([]string, error) {
	executable := filepath.Join(os.Getenv("SystemRoot"), "System32", "WindowsPowerShell", "v1.0", "powershell.exe")
	cmd := hidden(context.Background(), executable, "-NoProfile", "-STA", "-NonInteractive", "-Command", dialogScript)
	cmd.Env = append(os.Environ(), "FRAMECUT_DIALOG="+action)
	output, err := cmd.Output()
	if err != nil {
		return nil, errors.New("无法打开 Windows 文件对话框，请检查 Windows PowerShell 是否可用。")
	}
	var files []string
	err = json.Unmarshal(output, &files)
	return files, err
}
func psQuote(s string) string { return "'" + strings.ReplaceAll(s, "'", "''") + "'" }

type backend struct{ python, resources, data string }

func (b backend) handle(q message) (any, error) {
	op, _ := q["action"].(string)
	switch op {
	case "stamp":
		info, err := os.Stat(filepath.Join(b.data, "projects.json"))
		if os.IsNotExist(err) {
			return "", nil
		}
		if err != nil {
			return nil, err
		}
		return fmt.Sprint(info.ModTime().UnixNano()), nil
	case "connection":
		return "codex mcp add framecut -- " + psQuote(b.python) + " -X utf8 " + psQuote(filepath.Join(b.resources, "mcp.py")), nil
	case "import", "export":
		files, err := selectFiles(op)
		if err != nil || len(files) == 0 {
			return nil, err
		}
		if op == "import" {
			q["paths"] = files
		} else {
			q["path"] = files[0]
		}
	case "state", "change", "agent", "ideas", "prepareDeliveries", "submitDelivery", "refreshDelivery", "openCreator", "showMaterials", "recordDelivery":
	default:
		return nil, errors.New("未知命令。")
	}
	input, err := json.Marshal(q)
	if err != nil {
		return nil, err
	}
	// Use the same Python interpreter for the desktop and the MCP registration.
	cmd := hidden(context.Background(), b.python, "-X", "utf8", filepath.Join(b.resources, "service.py"))
	cmd.Dir = b.resources
	cmd.Env = append(os.Environ(), "PYTHONDONTWRITEBYTECODE=1", "FRAMECUT_DATA="+b.data, "FRAMECUT_UI="+filepath.Join(b.resources, "ui"))
	cmd.Stdin = bytes.NewReader(input)
	output, err := cmd.Output()
	if err != nil {
		return nil, fmt.Errorf("Framecut 本地服务启动失败：%w", err)
	}
	var reply struct {
		OK    bool
		Value json.RawMessage
		Error string
	}
	if err := json.Unmarshal(output, &reply); err != nil {
		return nil, errors.New("本地服务返回了无效响应。")
	}
	if !reply.OK {
		return nil, errors.New(reply.Error)
	}
	return reply.Value, nil
}
func start() error {
	exe, err := os.Executable()
	if err != nil {
		return err
	}
	root := filepath.Dir(exe)
	resources := filepath.Join(root, "resources")
	html := filepath.Join(resources, "ui", "index.html")
	for _, f := range []string{html, filepath.Join(resources, "service.py")} {
		if _, err := os.Stat(f); err != nil {
			return errors.New("请先完整解压 Windows 压缩包，再启动 Framecut.exe。")
		}
	}
	python, err := pythonPath()
	if len(os.Args) == 2 && os.Args[1] == "--self-test" {
		if err != nil {
			return err
		}
		cmd := hidden(context.Background(), python, "-X", "utf8", filepath.Join(resources, "smoke.py"))
		cmd.Dir = resources
		cmd.Env = append(os.Environ(), "PYTHONDONTWRITEBYTECODE=1")
		cmd.Stdout, cmd.Stderr = os.Stdout, os.Stderr
		return cmd.Run()
	}
	if err != nil {
		if alert(err.Error()+"\n\n现在打开可离线使用的样片体验页？", 0x24) == 6 {
			return openDefault(html)
		}
		return nil
	}
	local := os.Getenv("LOCALAPPDATA")
	if local == "" {
		return errors.New("无法定位当前用户的 LocalAppData。")
	}
	data := filepath.Join(local, "Framecut", "data")
	if configured := os.Getenv("FRAMECUT_DATA"); configured != "" {
		data, err = filepath.Abs(configured)
		if err != nil {
			return err
		}
	}
	if err := os.MkdirAll(data, 0700); err != nil {
		return err
	}
	listener, err := net.Listen("tcp4", "127.0.0.1:0")
	if err != nil {
		return err
	}
	defer listener.Close()
	secret := make([]byte, 24)
	if _, err := rand.Read(secret); err != nil {
		return err
	}
	app := desktop{address: listener.Addr().String(), prefix: "/" + hex.EncodeToString(secret) + "/", ui: filepath.Dir(html), data: data, command: backend{python, resources, data}.handle}
	url := "http://" + app.address + app.prefix + "ui/index.html"
	fmt.Println("Framecut 已启动。请保留此窗口；关闭这个窗口即可退出本地服务。")
	fmt.Println("在本机浏览器打开：" + url)
	if err := openDefault(url); err != nil {
		fmt.Println(err)
	}
	server := http.Server{Handler: &app, ReadHeaderTimeout: 10 * time.Second, IdleTimeout: 90 * time.Second}
	return server.Serve(listener)
}
func main() {
	syscall.NewLazyDLL("kernel32.dll").NewProc("SetConsoleOutputCP").Call(65001)
	if err := start(); err != nil {
		if len(os.Args) > 1 {
			fmt.Fprintln(os.Stderr, err)
		} else {
			alert(err.Error(), 0x10)
		}
		os.Exit(1)
	}
}
