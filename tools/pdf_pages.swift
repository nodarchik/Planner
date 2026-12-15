// swift tools/pdf_pages.swift in.pdf outdir -> outdir/pdf_page1.png, pdf_page2.png ...
import PDFKit
import AppKit
let a = CommandLine.arguments
let doc = PDFDocument(url: URL(fileURLWithPath: a[1]))!
for i in 0..<doc.pageCount {
  let pg = doc.page(at: i)!, r = pg.bounds(for: .mediaBox), s: CGFloat = 1600 / r.width
  let img = pg.thumbnail(of: NSSize(width: r.width * s, height: r.height * s), for: .mediaBox)
  let rep = NSBitmapImageRep(data: img.tiffRepresentation!)!
  try! rep.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: "\(a[2])/pdf_page\(i + 1).png"))
}
