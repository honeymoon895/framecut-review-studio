import Cocoa
import WebKit
import UniformTypeIdentifiers

func renderCaption() throws {
    let args = CommandLine.arguments
    guard args.count == 5, let y = Double(args[4]) else { exit(2) }
    let bitmap = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: 960, pixelsHigh: 540,
        bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
    NSGraphicsContext.saveGraphicsState()
    NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: bitmap)
    let style = NSMutableParagraphStyle()
    style.alignment = .center
    let text = NSAttributedString(string: args[3], attributes: [.font: NSFont.systemFont(ofSize: 24, weight: .semibold), .foregroundColor: NSColor.white, .paragraphStyle: style])
    let size = text.boundingRect(with: NSSize(width: 852, height: 150), options: [.usesLineFragmentOrigin, .usesFontLeading]).integral.size
    let r = NSRect(x: (960-size.width)/2, y: 540*(1-y)-size.height/2, width: size.width, height: size.height)
    NSColor.black.withAlphaComponent(0.72).setFill()
    NSBezierPath(roundedRect: r.insetBy(dx: -10, dy: -5), xRadius: 4,yRadius: 4).fill()
    text.draw(with: r, options: [.usesLineFragmentOrigin, .usesFontLeading])
    NSGraphicsContext.restoreGraphicsState()
    try bitmap.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: args[2]))
}
if CommandLine.arguments.contains("--caption") { try renderCaption(); exit(0) }

class Studio: NSObject, NSApplicationDelegate, WKScriptMessageHandlerWithReply, WKNavigationDelegate {
    var window: NSWindow!
    var web: WKWebView!
    let fm = FileManager.default
    let root = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("Framecut")
    let resources = Bundle.main.resourceURL!
    func applicationDidFinishLaunching(_ n: Notification) {
        do {
            try fm.createDirectory(at: root, withIntermediateDirectories: true)
            // Replace packaged UI only. Mutable media and projects live in a sibling directory.
            let ui = root.appendingPathComponent("ui")
            try fm.createDirectory(at: ui, withIntermediateDirectories: true)
            let original = resources.appendingPathComponent("ui")
            for item in try fm.contentsOfDirectory(at: original, includingPropertiesForKeys: nil) {
                let dst = ui.appendingPathComponent(item.lastPathComponent)
                if fm.fileExists(atPath: dst.path) { try fm.removeItem(at: dst) }
                try fm.copyItem(at: item,to: dst)
            }
            let cfg = WKWebViewConfiguration()
            cfg.mediaTypesRequiringUserActionForPlayback = []
            cfg.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "studio")
            web = WKWebView(frame: .zero, configuration: cfg)
            web.navigationDelegate = self
            window = NSWindow(contentRect: NSRect(x:0,y:0,width:1320,height:848), styleMask:[.titled,.closable,.resizable,.miniaturizable],backing:.buffered,defer:false)
            window.minSize = NSSize(width:720,height:550)
            window.title = "Framecut · 审片工作台"
            window.appearance = NSAppearance(named: .darkAqua)
            window.contentView = web
            window.center()
            window.makeKeyAndOrderFront(nil)
            createMenu()
            web.loadFileURL(ui.appendingPathComponent("index.html"), allowingReadAccessTo: root)
            NSApp.activate(ignoringOtherApps: true)
        } catch { NSAlert(error:error).runModal(); NSApp.terminate(nil) }
    }
    func createMenu() {
        let menu = NSMenu()
        let appMenu = NSMenu()
        appMenu.addItem(withTitle:"退出 Framecut",action:#selector(NSApplication.terminate(_:)),keyEquivalent:"q")
        let appRoot = NSMenuItem(); appRoot.submenu=appMenu;menu.addItem(appRoot)
        let edit=NSMenu(title:"编辑")
        for (name,sel,key) in [("撤销","undo:","z"),("剪切","cut:","x"),("复制","copy:","c"),("粘贴","paste:","v"),("全选","selectAll:","a")] {
            edit.addItem(withTitle:name,action:Selector(sel),keyEquivalent:key)
        }
        let editRoot=NSMenuItem();editRoot.submenu=edit;menu.addItem(editRoot);NSApp.mainMenu=menu
    }
    func applicationShouldTerminateAfterLastWindowClosed(_ sender:NSApplication)->Bool { true }
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy)->Void) {
        decisionHandler(action.request.url?.standardizedFileURL == root.appendingPathComponent("ui/index.html").standardizedFileURL ? .allow : .cancel)
    }
    func userContentController(_ controller: WKUserContentController, didReceive m: WKScriptMessage, replyHandler: @escaping (Any?,String?)->Void) {
        guard m.frameInfo.isMainFrame, var q = m.body as? [String:Any], let op=q["action"] as? String else {replyHandler(nil,"无效请求");return}
        if op=="stamp" {
            let date=(try? fm.attributesOfItem(atPath:root.appendingPathComponent("data/projects.json").path)[.modificationDate]) as? Date
            replyHandler(date?.timeIntervalSince1970 ?? 0,nil);return
        }
        if op=="connection" {
            let path=resources.appendingPathComponent("mcp.py").path.replacingOccurrences(of:"'",with:"'\\''")
            replyHandler("codex mcp add framecut -- /usr/bin/python3 '"+path+"'",nil);return
        }
        if op=="copy" {
            NSPasteboard.general.clearContents();NSPasteboard.general.setString(q["text"] as? String ?? "",forType:.string)
            replyHandler(true,nil);return
        }
        if op=="import" {
            let dialog=NSOpenPanel();dialog.allowsMultipleSelection=true;dialog.allowedContentTypes=[.movie,.video,.mpeg4Movie,.quickTimeMovie,.audiovisualContent]
            guard dialog.runModal() == .OK else {replyHandler(NSNull(),nil);return}
            q["paths"]=dialog.urls.map{$0.path}
        }
        if op=="export" {
            let dialog=NSSavePanel();dialog.allowedContentTypes=[.mpeg4Movie];dialog.nameFieldStringValue="Framecut.mp4"
            guard dialog.runModal() == .OK,let url=dialog.url else {replyHandler(NSNull(),nil);return}
            q["path"]=url.path
        }
        guard ["state","change","agent","ideas","import","export","prepareDeliveries","submitDelivery","refreshDelivery","openCreator","showMaterials","recordDelivery"].contains(op) else {replyHandler(nil,"未知命令");return}
        guard let input=try? JSONSerialization.data(withJSONObject:q) else {replyHandler(nil,"无效参数");return}
        let res=resources.path,work=root.path
        DispatchQueue.global(qos:.userInitiated).async {
            do {
                let proc=Process(),stdin=Pipe(),stdout=Pipe()
                proc.executableURL=URL(fileURLWithPath:"/usr/bin/python3")
                proc.arguments=[res+"/service.py"]
                var env=ProcessInfo.processInfo.environment
                env["PATH"]="/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:"+(env["PATH"] ?? "")
                env["FRAMECUT_DATA"]=work+"/data";env["FRAMECUT_UI"]=work+"/ui";env["PYTHONDONTWRITEBYTECODE"]="1"
                proc.environment=env;proc.standardInput=stdin;proc.standardOutput=stdout
                try proc.run()
                stdin.fileHandleForWriting.write(input);try stdin.fileHandleForWriting.close()
                let data=stdout.fileHandleForReading.readDataToEndOfFile();proc.waitUntilExit()
                guard let response=try JSONSerialization.jsonObject(with:data) as? [String:Any] else {throw NSError(domain:"Framecut",code:1)}
                DispatchQueue.main.async {
                    if response["ok"] as? Bool == true {replyHandler(response["value"],nil)}
                    else {replyHandler(nil,response["error"] as? String ?? "操作失败")}
                }
            } catch {DispatchQueue.main.async {replyHandler(nil,error.localizedDescription)}}
        }
    }
}
let app=NSApplication.shared
let studio=Studio()
app.delegate=studio
app.setActivationPolicy(.regular)
app.run()
