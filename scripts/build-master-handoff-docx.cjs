const fs = require('fs');
const path = require('path');
const { Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, HeadingLevel, AlignmentType, WidthType, BorderStyle, Footer, PageNumber } = require('docx');

const root = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'AVICORE_SMS_MASTER_HANDOFF.md'), 'utf8');
const lines = source.split(/\r?\n/);
const children = [];

function runs(s) {
  const out = [];
  const re = /\*\*([^*]+)\*\*|`([^`]+)`|([^*`]+)/g;
  let m;
  while ((m = re.exec(s)) !== null) {
    if (m[1]) out.push(new TextRun({ text: m[1], bold: true }));
    else if (m[2]) out.push(new TextRun({ text: m[2], font: 'Consolas', size: 18, color: '075E68' }));
    else if (m[3]) out.push(new TextRun({ text: m[3] }));
  }
  return out.length ? out : [new TextRun('')];
}
function para(s, opts = {}) {
  return new Paragraph({ children: runs(s.replace(/  $/, '')), spacing: { after: 105, line: 260 }, ...opts });
}
function tableRow(cells, header, widths) {
  return new TableRow({ children: cells.map((cell, i) => new TableCell({
    width: { size: widths[i], type: WidthType.DXA },
    shading: header ? { fill: '0A6070' } : undefined,
    margins: { top: 90, bottom: 90, left: 110, right: 110 },
    children: [new Paragraph({ children: runs(cell).map(r => header ? new TextRun({ text: r.text, bold: true, color: 'FFFFFF' }) : r), spacing: { after: 0, line: 240 } })]
  })) });
}

for (let i = 0; i < lines.length; i++) {
  const line = lines[i].trim();
  if (!line) continue;
  if (line.startsWith('# ')) {
    children.push(new Paragraph({ text: line.slice(2), heading: HeadingLevel.TITLE, spacing: { after: 280 }, border: { bottom: { color: 'F29A38', space: 8, size: 13, style: BorderStyle.SINGLE } } }));
  } else if (line.startsWith('## ')) {
    children.push(new Paragraph({ text: line.slice(3), heading: HeadingLevel.HEADING_1, spacing: { before: 260, after: 110 } }));
  } else if (line.startsWith('| ')) {
    const rows = [];
    while (i < lines.length && lines[i].trim().startsWith('| ')) {
      const cells = lines[i].trim().slice(1, -1).split('|').map(x => x.trim());
      if (!cells.every(x => /^:?-{3,}:?$/.test(x))) rows.push(cells);
      i++;
    }
    i--;
    const n = Math.max(...rows.map(r => r.length));
    const widths = n === 3 ? [1500, 4300, 3550] : [2600, 6750];
    children.push(new Table({ columnWidths: widths, width: { size: 9350, type: WidthType.DXA }, rows: rows.map((r, idx) => tableRow(r, idx === 0, widths)) }));
    children.push(new Paragraph({ text: '', spacing: { after: 80 } }));
  } else if (/^\d+\. /.test(line)) {
    children.push(para(line, { indent: { left: 420, hanging: 290 } }));
  } else if (line.startsWith('- ')) {
    children.push(para('– ' + line.slice(2), { indent: { left: 320 } }));
  } else {
    children.push(para(line));
  }
}

const doc = new Document({
  creator: 'AviCore SMS',
  title: 'AviCore SMS — Master Handoff',
  styles: { default: { document: { run: { font: 'Aptos', size: 20, color: '18343B' }, paragraph: { spacing: { line: 260 } } } },
    paragraphStyles: [
      { id: 'Title', name: 'Title', basedOn: 'Normal', run: { font: 'Aptos Display', size: 38, bold: true, color: '075E68' } },
      { id: 'Heading1', name: 'Heading 1', basedOn: 'Normal', run: { font: 'Aptos Display', size: 26, bold: true, color: '075E68' } }
    ] },
  sections: [{
    properties: { page: { margin: { top: 1000, right: 850, bottom: 900, left: 850 } } },
    footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.RIGHT, children: [new TextRun({ text: 'AviCore SMS  |  Master Handoff  |  ' }), new TextRun({ children: [PageNumber.CURRENT] })] })] }) },
    children
  }]
});

Packer.toBuffer(doc).then(buffer => fs.writeFileSync(path.join(root, 'AVICORE_SMS_MASTER_HANDOFF.docx'), buffer));
