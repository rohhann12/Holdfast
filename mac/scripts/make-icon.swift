// Draws Resources/Holdfast.icns: swift scripts/make-icon.swift <out.iconset>
import AppKit

let out = CommandLine.arguments[1]
let ink = NSColor(srgbRed: 0x10 / 255, green: 0x26 / 255, blue: 0x2E / 255, alpha: 1)
let oilskin = NSColor(srgbRed: 1, green: 0xC2 / 255, blue: 0x1A / 255, alpha: 1)

func draw() {
  let tile = NSBezierPath(roundedRect: NSRect(x: 100, y: 100, width: 824, height: 824), xRadius: 186, yRadius: 186)
  tile.addClip()
  oilskin.setFill()
  tile.fill()
  ink.setFill()
  NSRect(x: 100, y: 432, width: 824, height: 160).fill()
  NSColor.white.setFill()
  NSRect(x: 100, y: 456, width: 824, height: 112).fill()
  ink.setStroke()
  for x in stride(from: 90.0, to: 940, by: 74) {
    let strand = NSBezierPath()
    strand.lineWidth = 17
    strand.move(to: NSPoint(x: x, y: 440))
    strand.line(to: NSPoint(x: x + 62, y: 584))
    strand.stroke()
  }
  let ring = NSBezierPath(ovalIn: NSRect(x: 302, y: 302, width: 420, height: 420))
  ring.lineWidth = 152
  ring.stroke()
  oilskin.setStroke()
  ring.lineWidth = 104
  ring.stroke()
}

try FileManager.default.createDirectory(atPath: out, withIntermediateDirectories: true)
for size in [16, 32, 128, 256, 512] {
  for scale in [1, 2] {
    let pixels = size * scale
    let bitmap = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: pixels, pixelsHigh: pixels, bitsPerSample: 8, samplesPerPixel: 4,
                                  hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
    NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: bitmap)
    NSGraphicsContext.current!.cgContext.scaleBy(x: CGFloat(pixels) / 1024, y: CGFloat(pixels) / 1024)
    draw()
    let name = scale == 1 ? "icon_\(size)x\(size).png" : "icon_\(size)x\(size)@2x.png"
    try bitmap.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: out + "/" + name))
  }
}
