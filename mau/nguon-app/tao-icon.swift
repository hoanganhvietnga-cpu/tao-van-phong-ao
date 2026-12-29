// tao-icon <chữ> <màu hex> <thư mục .iconset> <thư mục PNG điện thoại>
import Cocoa
let a = CommandLine.arguments, chu = a[1], x = UInt32(a[2], radix: 16)!
func mau(_ k: CGFloat) -> NSColor { let f = { (s: UInt32) in min(1, CGFloat((x >> s) & 255) / 255 * k) }; return NSColor(red: f(16), green: f(8), blue: f(0), alpha: 1) }
func ve(_ s: Int, _ tep: String, _ kin: Bool) {
  let b = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: s, pixelsHigh: s, bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
  NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: b); let k = CGFloat(s) / 1024, le = kin ? 0 : 100 * k, r = CGFloat(s) - 2 * le
  NSGradient(colors: [mau(0.8), mau(1.7)])!.draw(in: NSBezierPath(roundedRect: NSRect(x: le, y: le, width: r, height: r), xRadius: kin ? 0 : 185 * k, yRadius: kin ? 0 : 185 * k), angle: 90)
  var c = 460 * k, t = NSAttributedString(); repeat { c *= 0.95; t = NSAttributedString(string: chu, attributes: [.font: NSFont.systemFont(ofSize: c, weight: .heavy), .foregroundColor: NSColor.white]) } while t.size().width > r * 0.78
  t.draw(at: NSPoint(x: (CGFloat(s) - t.size().width) / 2, y: (CGFloat(s) - t.size().height) / 2)); NSGraphicsContext.current!.flushGraphics()
  try! b.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: tep))
}
for n in [16, 32, 128, 256, 512] { ve(n, "\(a[3])/icon_\(n)x\(n).png", false); ve(n * 2, "\(a[3])/icon_\(n)x\(n)@2x.png", false) }
for n in [180, 512] { ve(n, "\(a[4])/icon-\(n).png", true) }
