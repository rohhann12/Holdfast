// Draws the DMG window picture: swift scripts/dmg-background.swift <font.ttf> <out.tiff> [note]
import AppKit

let arguments = CommandLine.arguments
CTFontManagerRegisterFontsForURL(URL(fileURLWithPath: arguments[1]) as CFURL, .process, nil)
let size = NSSize(width: 640, height: 410)
let ink = NSColor(srgbRed: 0x10 / 255, green: 0x26 / 255, blue: 0x2E / 255, alpha: 1)
let field = NSColor(srgbRed: 0xD5 / 255, green: 0xE2 / 255, blue: 0xE5 / 255, alpha: 1)

func draw() {
  field.setFill()
  NSRect(origin: .zero, size: size).fill()
  ("Drag Holdfast onto Applications" as NSString).draw(at: NSPoint(x: 34, y: 332), withAttributes: [
    .font: NSFont(name: "SofiaSansExtraCondensed-ExtraBold", size: 44)!, .foregroundColor: ink,
  ])
  // The same rope as in the icon at 128 pt, so the app looks threaded onto it.
  let y = 210.0, end = 470.0
  ink.setFill()
  NSRect(x: 0, y: y - 10, width: end, height: 20).fill()
  NSColor.white.setFill()
  NSRect(x: 0, y: y - 7, width: end, height: 14).fill()
  NSGraphicsContext.saveGraphicsState()
  NSRect(x: 0, y: y - 9, width: end, height: 18).clip()
  ink.setStroke()
  for x in stride(from: -10.0, to: end, by: 9.25) {
    let strand = NSBezierPath()
    strand.lineWidth = 2.1
    strand.move(to: NSPoint(x: x, y: y - 9))
    strand.line(to: NSPoint(x: x + 7.75, y: y + 9))
    strand.stroke()
  }
  NSGraphicsContext.restoreGraphicsState()
  if arguments.count > 3 {
    let style = NSMutableParagraphStyle()
    style.lineSpacing = 2
    (arguments[3] as NSString).draw(in: NSRect(x: 34, y: 32, width: 572, height: 40), withAttributes: [
      .font: NSFont.systemFont(ofSize: 13), .foregroundColor: ink, .paragraphStyle: style,
    ])
  }
}

let image = NSImage(size: size)
for scale in [1, 2] {
  let bitmap = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: Int(size.width) * scale, pixelsHigh: Int(size.height) * scale,
                                bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false,
                                colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
  bitmap.size = size
  NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: bitmap)
  draw()
  image.addRepresentation(bitmap)
}
try image.tiffRepresentation(using: .lzw, factor: 0)!.write(to: URL(fileURLWithPath: arguments[2]))
