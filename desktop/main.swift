// HillBoards for Mac: a window around the built web app, served from inside the app bundle.
import Cocoa
import UniformTypeIdentifiers
import WebKit

let root = Bundle.main.resourceURL!.appendingPathComponent("web").standardizedFileURL

/** Serves app://hillboards/<path> from the bundle's web folder. */
final class Files: NSObject, WKURLSchemeHandler {
    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        let url = task.request.url!
        let path = url.path.isEmpty || url.path == "/" ? "/index.html" : url.path
        let file = root.appendingPathComponent(path).standardizedFileURL
        guard file.path.hasPrefix(root.path + "/"), let data = try? Data(contentsOf: file) else {
            task.didReceive(HTTPURLResponse(url: url, statusCode: 404, httpVersion: nil, headerFields: nil)!)
            task.didFinish()
            return
        }
        let types = ["js": "text/javascript", "html": "text/html", "css": "text/css", "webmanifest": "application/manifest+json"]
        let type = types[file.pathExtension] ?? UTType(filenameExtension: file.pathExtension)?.preferredMIMEType ?? "application/octet-stream"
        task.didReceive(HTTPURLResponse(url: url, statusCode: 200, httpVersion: "HTTP/1.1",
                                        headerFields: ["Content-Type": type, "Content-Length": String(data.count)])!)
        task.didReceive(data)
        task.didFinish()
    }
    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}
}

final class App: NSObject, NSApplicationDelegate, WKUIDelegate, WKNavigationDelegate, WKDownloadDelegate {
    var window: NSWindow!
    var web: WKWebView!

    func applicationDidFinishLaunching(_ note: Notification) {
        let config = WKWebViewConfiguration()
        config.setURLSchemeHandler(Files(), forURLScheme: "app")
        web = WKWebView(frame: NSRect(x: 0, y: 0, width: 1380, height: 860), configuration: config)
        web.uiDelegate = self
        web.navigationDelegate = self
        window = NSWindow(contentRect: web.frame, styleMask: [.titled, .closable, .miniaturizable, .resizable], backing: .buffered, defer: false)
        window.title = "HillBoards"
        window.contentView = web
        window.contentMinSize = NSSize(width: 820, height: 600)
        window.center()
        window.setFrameAutosaveName("HillBoards")
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
        web.load(URLRequest(url: URL(string: "app://hillboards/index.html")!))
        #if TESTING
        runTest()
        #endif
    }
    func applicationShouldTerminateAfterLastWindowClosed(_ app: NSApplication) -> Bool { true }

    // MARK: dialogs the web page asks for
    func ask(_ message: String, cancel: Bool, field: NSTextField? = nil) -> Bool {
        let a = NSAlert()
        a.messageText = message
        a.accessoryView = field
        a.addButton(withTitle: "OK")
        if cancel { a.addButton(withTitle: "Cancel") }
        return a.runModal() == .alertFirstButtonReturn
    }
    func webView(_ w: WKWebView, runJavaScriptAlertPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
        _ = ask(message, cancel: false)
        completionHandler()
    }
    func webView(_ w: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        completionHandler(ask(message, cancel: true))
    }
    func webView(_ w: WKWebView, runJavaScriptTextInputPanelWithPrompt prompt: String, defaultText: String?, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (String?) -> Void) {
        let field = NSTextField(string: defaultText ?? "")
        field.frame = NSRect(x: 0, y: 0, width: 260, height: 24)
        completionHandler(ask(prompt, cancel: true, field: field) ? field.stringValue : nil)
    }
    func webView(_ w: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping ([URL]?) -> Void) {
        let panel = NSOpenPanel()
        panel.allowsMultipleSelection = parameters.allowsMultipleSelection
        panel.begin { completionHandler($0 == .OK ? panel.urls : nil) }
    }

    // MARK: links and saved files
    func webView(_ w: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        if action.shouldPerformDownload { return decisionHandler(.download) }
        if let url = action.request.url, url.scheme == "https" {
            NSWorkspace.shared.open(url)
            return decisionHandler(.cancel)
        }
        decisionHandler(.allow)
    }
    func webView(_ w: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) { download.delegate = self }
    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse, suggestedFilename: String, completionHandler: @escaping (URL?) -> Void) {
        #if TESTING
        let file = FileManager.default.temporaryDirectory.appendingPathComponent("test-" + suggestedFilename)
        try? FileManager.default.removeItem(at: file)
        print("download:", file.path)
        completionHandler(file)
        #else
        let panel = NSSavePanel()
        panel.nameFieldStringValue = suggestedFilename
        panel.begin { result in
            guard result == .OK, let url = panel.url else { return completionHandler(nil) }
            try? FileManager.default.removeItem(at: url) // the panel has already asked about replacing it
            completionHandler(url)
        }
        #endif
    }

    #if TESTING
    func runTest() {
        let env = ProcessInfo.processInfo.environment
        let script = try! String(contentsOfFile: env["HB_SCRIPT"]!, encoding: .utf8)
        DispatchQueue.main.asyncAfter(deadline: .now() + 4) {
            self.web.callAsyncJavaScript(script, arguments: [:], in: nil, in: .page) { result in
                print("result:", result)
                DispatchQueue.main.asyncAfter(deadline: .now() + 2) {
                    self.web.takeSnapshot(with: nil) { image, _ in
                        let rep = NSBitmapImageRep(data: image!.tiffRepresentation!)!
                        try! rep.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: env["HB_SHOT"]!))
                        exit(0)
                    }
                }
            }
        }
    }
    #endif
}

/** The standard menus. Undo is left to the page, which handles ⌘Z itself. */
func menus() -> NSMenu {
    let bar = NSMenu()
    func add(_ title: String, _ items: [NSMenuItem]) {
        let item = NSMenuItem()
        let menu = NSMenu(title: title)
        items.forEach(menu.addItem)
        item.submenu = menu
        bar.addItem(item)
    }
    func item(_ title: String, _ action: Selector, _ key: String) -> NSMenuItem { NSMenuItem(title: title, action: action, keyEquivalent: key) }
    add("HillBoards", [item("About HillBoards", #selector(NSApplication.orderFrontStandardAboutPanel(_:)), ""), .separator(),
                       item("Hide HillBoards", #selector(NSApplication.hide(_:)), "h"), item("Quit HillBoards", #selector(NSApplication.terminate(_:)), "q")])
    add("Edit", [item("Cut", #selector(NSText.cut(_:)), "x"), item("Copy", #selector(NSText.copy(_:)), "c"),
                 item("Paste", #selector(NSText.paste(_:)), "v"), item("Select All", #selector(NSText.selectAll(_:)), "a")])
    let full = item("Enter Full Screen", #selector(NSWindow.toggleFullScreen(_:)), "f")
    full.keyEquivalentModifierMask = [.command, .control]
    add("Window", [item("Minimize", #selector(NSWindow.performMiniaturize(_:)), "m"), item("Close", #selector(NSWindow.performClose(_:)), "w"), full])
    return bar
}

let app = NSApplication.shared
let delegate = App()
app.delegate = delegate
app.setActivationPolicy(.regular)
app.mainMenu = menus()
app.run()
