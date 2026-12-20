// Turns the two Markdown guides of this folder into Word files that open on a phone.
// Handles only what the guides use: headings, paragraphs, lists, tables, code blocks, **bold** and `code`.
// Usage: node build_docs.js <repo-root>
const fs = require("fs");
const path = require("path");
const { Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, WidthType, ShadingType, BorderStyle,
  AlignmentType, HeadingLevel, PageNumber, Footer } = require("docx");

const DIR = path.join(process.argv[2], "report", "part3");
const FONT = "Calibri", BODY = 22, SMALL = 20;         // 11 pt text, 10 pt tables
const PAGE_W = 11906, MARGIN = 1134, TEXT_W = PAGE_W - 2 * MARGIN;  // A4, 2 cm margins

const runs = (text, size = BODY, bold = false) => text.split(/(\*\*[^*]+\*\*|`[^`]+`)/).filter(Boolean).map((part) => {
  if (part.startsWith("**")) return new TextRun({ text: part.slice(2, -2), bold: true, font: FONT, size });
  if (part.startsWith("`")) return new TextRun({ text: part.slice(1, -1), font: "Consolas", size: size - 2, bold });
  return new TextRun({ text: part, font: FONT, size, bold });
});
const line = { style: BorderStyle.SINGLE, size: 4, color: "A0A0A0" };
const borders = { top: line, bottom: line, left: line, right: line };

function table(rows) {
  // Column widths follow the longest text of each column, counted between 12 and 70 characters.
  const longest = rows[0].map((_, c) => Math.min(70, Math.max(12, ...rows.map((r) => r[c].length))));
  const total = longest.reduce((a, b) => a + b, 0);
  const widths = longest.map((l) => Math.floor((l / total) * TEXT_W));
  return new Table({
    width: { size: widths.reduce((a, b) => a + b, 0), type: WidthType.DXA }, columnWidths: widths,
    rows: rows.map((cells, r) => new TableRow({
      tableHeader: r === 0, cantSplit: true,
      children: cells.map((cell, c) => new TableCell({
        borders, width: { size: widths[c], type: WidthType.DXA }, margins: { top: 50, bottom: 50, left: 90, right: 90 },
        shading: r === 0 ? { fill: "DCE6F2", type: ShadingType.CLEAR, color: "auto" } : undefined,
        children: [new Paragraph({ children: runs(cell, SMALL, r === 0) })],
      })),
    })),
  });
}

function convert(markdown) {
  const out = [], lines = markdown.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const text = lines[i];
    if (!text.trim()) continue;
    const heading = text.match(/^(#+) (.*)/);
    if (heading) {
      out.push(new Paragraph({ heading: heading[1].length === 1 ? HeadingLevel.HEADING_1 : HeadingLevel.HEADING_2,
        children: [new TextRun({ text: heading[2], font: FONT })] }));
    } else if (text.trim().startsWith("```")) {
      for (i++; !lines[i].trim().startsWith("```"); i++) {
        out.push(new Paragraph({ shading: { fill: "F2F2F2", type: ShadingType.CLEAR, color: "auto" }, indent: { left: 200 },
          children: [new TextRun({ text: lines[i].trim(), font: "Consolas", size: 18 })] }));
      }
      out.push(new Paragraph({ children: [], spacing: { after: 60 } }));
    } else if (text.startsWith("|")) {
      const rows = [];
      for (; i < lines.length && lines[i].startsWith("|"); i++) rows.push(lines[i].split("|").slice(1, -1).map((c) => c.trim()));
      i--;
      out.push(table(rows.filter((r) => !r.every((c) => /^-+$/.test(c)))), new Paragraph({ children: [], spacing: { after: 80 } }));
    } else if (/^\d+\. /.test(text)) {
      out.push(new Paragraph({ children: runs(text), indent: { left: 360, hanging: 360 }, spacing: { after: 60 } }));
    } else {
      const question = /^\*\*.*\*\*$/.test(text);  // a question in bold stays on the same page as its answer
      out.push(new Paragraph({ children: runs(text.trim()), spacing: { after: question ? 30 : 120 }, keepNext: question }));
    }
  }
  return out;
}

const heading = (id, name, size, before) => ({ id, name, basedOn: "Normal", next: "Normal", quickFormat: true,
  run: { font: FONT, size, bold: true, color: "1F3864" }, paragraph: { spacing: { before, after: 100 }, keepNext: true } });

for (const [from, to] of [["VIVA_PART3.md", "Viva_Understanding_Part3.docx"], ["DEMO_SCRIPT.md", "Demo_Script.docx"]]) {
  const doc = new Document({
    creator: "ShopPulse team", title: to.replace(".docx", "").replace(/_/g, " "),
    styles: { default: { document: { run: { font: FONT, size: BODY } } },
      paragraphStyles: [heading("Heading1", "Heading 1", 34, 0), heading("Heading2", "Heading 2", 26, 240)] },
    sections: [{
      properties: { page: { size: { width: PAGE_W, height: 16838 }, margin: { top: MARGIN, bottom: MARGIN, left: MARGIN, right: MARGIN } } },
      footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER,
        children: [new TextRun({ children: [PageNumber.CURRENT], font: FONT, size: SMALL })] })] }) },
      children: convert(fs.readFileSync(path.join(DIR, from), "utf8")),
    }],
  });
  Packer.toBuffer(doc).then((buffer) => { fs.writeFileSync(path.join(DIR, to), buffer); console.log("wrote", to); });
}
