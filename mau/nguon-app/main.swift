import Cocoa
import WebKit
let env = ProcessInfo.processInfo.environment
let goc = URL(string: env["VP_URL"] ?? "http://127.0.0.1:@@CONG@@/")!
let thu = env["VP_ANH"]                       // chỉ dùng khi thử: chụp màn hình app rồi thoát
let nha = "@@THU_MUC@@"
final class App: NSObject, NSApplicationDelegate, WKUIDelegate, WKNavigationDelegate {
  var w: NSWindow!, v: WKWebView!, lan = 0
  func applicationDidFinishLaunching(_ n: Notification) {
    let m = NSMenu()
    func muc(_ ten: String, _ ds: [(String, Selector, String)]) { let i = NSMenuItem(), s = NSMenu(title: ten); ds.forEach { s.addItem(withTitle: $0.0, action: $0.1, keyEquivalent: $0.2) }; i.submenu = s; m.addItem(i) }
    muc("Văn phòng @@NGAN@@", [("Ẩn", #selector(NSApplication.hide(_:)), "h"), ("Thoát Văn phòng @@NGAN@@", #selector(NSApplication.terminate(_:)), "q")])
    muc("Sửa", [("Hoàn tác", Selector(("undo:")), "z"), ("Làm lại", Selector(("redo:")), "Z"), ("Cắt", #selector(NSText.cut(_:)), "x"), ("Chép", #selector(NSText.copy(_:)), "c"), ("Dán", #selector(NSText.paste(_:)), "v"), ("Chọn hết", #selector(NSText.selectAll(_:)), "a")])
    muc("Cửa sổ", [("Tải lại", #selector(taiLai), "r"), ("Thu nhỏ", #selector(NSWindow.performMiniaturize(_:)), "m"), ("Toàn màn hình", #selector(NSWindow.toggleFullScreen(_:)), "f"), ("Đóng", #selector(NSWindow.performClose(_:)), "w")])
    NSApp.mainMenu = m
    let man = (NSScreen.main ?? NSScreen.screens[0]).visibleFrame
    w = NSWindow(contentRect: thu == nil ? man : NSRect(x: 40, y: 60, width: 1440, height: 860), styleMask: [.titled, .closable, .miniaturizable, .resizable], backing: .buffered, defer: false)
    w.title = "Văn phòng @@TEN@@"; w.minSize = NSSize(width: 760, height: 560); w.isReleasedWhenClosed = false
    w.appearance = NSAppearance(named: .darkAqua); w.backgroundColor = NSColor(red: 0.06, green: 0.09, blue: 0.15, alpha: 1)
    let c = WKWebViewConfiguration(); if thu != nil { c.websiteDataStore = .nonPersistent() }
    v = WKWebView(frame: w.contentView!.bounds, configuration: c); v.autoresizingMask = [.width, .height]; v.uiDelegate = self; v.navigationDelegate = self
    w.contentView!.addSubview(v)
    if let t = thu { w.orderBack(nil); DispatchQueue.main.asyncAfter(deadline: .now() + 14) { self.v.evaluateJavaScript(env["VP_JS"] ?? "1") { r, e in print("js:", r ?? "-", e ?? "ok"); DispatchQueue.main.asyncAfter(deadline: .now() + 2) { self.v.takeSnapshot(with: nil) { i, e in
      if let i = i, let d = i.tiffRepresentation, let b = NSBitmapImageRep(data: d) { try? b.representation(using: .png, properties: [:])?.write(to: URL(fileURLWithPath: t)) } else { print("loi:", e as Any) }; NSApp.terminate(nil) } } } } }
    else { w.setFrameAutosaveName("chinh"); w.makeKeyAndOrderFront(nil); NSApp.activate(ignoringOtherApps: true) }
    mo(); if thu == nil { DispatchQueue.main.asyncAfter(deadline: .now() + 15) { self.canh() } }
  }
  func mo() { v.load(URLRequest(url: goc, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 5)) }
  // máy chủ tắt giữa chừng thì nhờ app khởi động bật lại; trang tự tải lại khi thấy bản mới
  var hong = 0
  func canh() {
    var r = URLRequest(url: goc.appendingPathComponent("api/state")); r.timeoutInterval = 4
    URLSession.shared.dataTask(with: r) { _, _, e in DispatchQueue.main.async {
      let tat = (e as NSError?)?.code == NSURLErrorCannotConnectToHost; self.hong = tat ? self.hong + 1 : 0
      if self.hong == 2 || self.hong == 12 { NSWorkspace.shared.open(URL(fileURLWithPath: nha + "/Khởi động văn phòng.app")) }
      DispatchQueue.main.asyncAfter(deadline: .now() + 5) { self.canh() } } }.resume()
  }
  @objc func taiLai() { mo() }
  // máy chủ chưa chạy: nhờ app khởi động sẵn có bật lên rồi thử lại
  func webView(_ x: WKWebView, didFailProvisionalNavigation n: WKNavigation!, withError e: Error) {
    if (e as NSError).code == NSURLErrorCancelled { return }
    lan += 1; if lan == 1 && thu == nil { NSWorkspace.shared.open(URL(fileURLWithPath: nha + "/Khởi động văn phòng.app")) }
    if lan == 20 { v.loadHTMLString("<body style='background:#0f1726;color:#dbe6f5;font:16px -apple-system;display:grid;place-items:center;height:95vh'>Văn phòng chưa khởi động được. Anh thoát app rồi mở lại giúp em.</body>", baseURL: nil); return }
    if lan < 20 { DispatchQueue.main.asyncAfter(deadline: .now() + 1) { self.mo() } }
  }
  func webView(_ x: WKWebView, didFinish n: WKNavigation!) { if x.url?.host == goc.host { lan = 0 } }
  func webViewWebContentProcessDidTerminate(_ x: WKWebView) { mo() }
  func trong(_ u: URL?) -> Bool { u?.host == goc.host && u?.port == goc.port }
  func ngoai(_ u: URL?) { if let u = u, ["http", "https", "mailto"].contains(u.scheme ?? "") { NSWorkspace.shared.open(u) } }
  func webView(_ x: WKWebView, decidePolicyFor a: WKNavigationAction, decisionHandler h: @escaping (WKNavigationActionPolicy) -> Void) {
    if let f = a.targetFrame, f.isMainFrame, !trong(a.request.url), a.request.url?.scheme != "about" { if a.navigationType == .linkActivated { ngoai(a.request.url) }; return h(.cancel) }
    h(.allow)
  }
  func webView(_ x: WKWebView, createWebViewWith c: WKWebViewConfiguration, for a: WKNavigationAction, windowFeatures f: WKWindowFeatures) -> WKWebView? { if a.navigationType == .linkActivated { ngoai(a.request.url) }; return nil }
  func hop(_ s: String, _ huy: Bool) -> Bool { let a = NSAlert(); a.messageText = s; a.addButton(withTitle: "Đồng ý"); if huy { a.addButton(withTitle: "Thôi") }; return a.runModal() == .alertFirstButtonReturn }
  func webView(_ x: WKWebView, runJavaScriptAlertPanelWithMessage s: String, initiatedByFrame f: WKFrameInfo, completionHandler h: @escaping () -> Void) { _ = hop(s, false); h() }
  func webView(_ x: WKWebView, runJavaScriptConfirmPanelWithMessage s: String, initiatedByFrame f: WKFrameInfo, completionHandler h: @escaping (Bool) -> Void) { h(hop(s, true)) }
  func applicationShouldHandleReopen(_ a: NSApplication, hasVisibleWindows b: Bool) -> Bool { w.deminiaturize(nil); w.makeKeyAndOrderFront(nil); return true }
  func applicationShouldTerminateAfterLastWindowClosed(_ a: NSApplication) -> Bool { true }
}
let app = NSApplication.shared, d = App(); app.delegate = d; app.setActivationPolicy(thu == nil ? .regular : .accessory); app.run()
