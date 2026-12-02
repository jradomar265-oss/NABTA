import assert from "node:assert/strict";
import { PDFDocument, StandardFonts } from "pdf-lib";
import JSZip from "jszip";
import { extractLessonMaterial } from "../../src/lib/server/lesson-materials/extract";

const text = "Fractions describe equal parts of a whole. A numerator counts the parts.";

async function pdfFixture() {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([400, 300]);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  page.drawText(text, { x: 30, y: 250, size: 11, font });
  return Buffer.from(await pdf.save());
}

async function docxFixture() {
  const zip = new JSZip();
  zip.file("[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`);
  zip.folder("_rels")?.file(".rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`);
  zip.folder("word")?.file("document.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>${text}</w:t></w:r></w:p></w:body></w:document>`);
  return zip.generateAsync({ type: "nodebuffer" });
}

async function main() {
  const txt = await extractLessonMaterial("fractions.txt", "text/plain", Buffer.from(text));
  assert.match(txt.text, /Fractions describe/);

  const pdf = await extractLessonMaterial("fractions.pdf", "application/pdf", await pdfFixture());
  assert.match(pdf.text, /Fractions describe/);

  const docx = await extractLessonMaterial("fractions.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", await docxFixture());
  assert.match(docx.text, /Fractions describe/);

  await assert.rejects(() => extractLessonMaterial("fake.pdf", "application/pdf", Buffer.from("not a pdf")));
  await assert.rejects(() => extractLessonMaterial("fake.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", Buffer.from("not a zip")));
  await assert.rejects(() => extractLessonMaterial("bad.txt", "text/plain", Buffer.from([0xc3, 0x28])));
  await assert.rejects(() => extractLessonMaterial("notes.txt", "application/pdf", Buffer.from(text)));
  await assert.rejects(() => extractLessonMaterial("empty.txt", "text/plain", Buffer.alloc(0)));

  console.log("PHASE9_FORMAT_TESTS=PASS");
  console.log("TXT=PASS PDF=PASS DOCX=PASS INVALID=REJECTED");
}

main().catch((error) => { console.error(error); process.exit(1); });
