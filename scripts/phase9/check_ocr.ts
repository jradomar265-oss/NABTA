import assert from "node:assert/strict";
import fs from "node:fs";
import { createCanvas } from "@napi-rs/canvas";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { extractLessonMaterial, MaterialValidationError } from "../../src/lib/server/lesson-materials/extract";

async function png(text: string, arabic = false): Promise<Buffer> {
  const canvas = createCanvas(1000, 360);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, 1000, 360);
  ctx.fillStyle = "#000";
  ctx.font = "52px Arial";
  if (arabic) {
    ctx.direction = "rtl";
    ctx.textAlign = "right";
    ctx.fillText(text, 900, 120);
    ctx.fillText("Arabic OCR works 123", 900, 230);
  } else {
    ctx.fillText(text, 40, 120);
  }
  return canvas.toBuffer("image/png");
}

async function mixedPdf(): Promise<Buffer> {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const p1 = pdf.addPage([1000, 600]);
  p1.drawText("Selectable native English text.", { x: 40, y: 550, size: 24, font });
  p1.drawImage(await pdf.embedPng(await png("Image based English worksheet")), { x: 40, y: 300, width: 900, height: 324 });
  const p2 = pdf.addPage([1000, 360]);
  p2.drawImage(await pdf.embedPng(fs.readFileSync("scripts/phase9/fixtures/arabic-worksheet.png")), { x: 0, y: 0, width: 1000, height: 360 });
  const p3 = pdf.addPage([1000, 400]);
  p3.drawText("Final selectable page.", { x: 40, y: 340, size: 24, font });
  return Buffer.from(await pdf.save());
}

async function imageOnlyPdf(image: Buffer, width: number, height: number): Promise<Buffer> {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([width, height]);
  page.drawImage(await pdf.embedPng(image), { x: 0, y: 0, width, height });
  return Buffer.from(await pdf.save());
}

async function main() {
  const mixed = await extractLessonMaterial("mixed.pdf", "application/pdf", await mixedPdf());
  assert.match(mixed.text, /Selectable native English text/i);
  assert.match(mixed.text, /Image based English worksheet/i);
  assert.match(mixed.text, /\u0627\u0644\u0643\u0633\u0648\u0631/);
  assert.match(mixed.text, /Final selectable page/i);
  assert.equal((mixed.text.match(/Image based English worksheet/gi) ?? []).length, 1);
  console.log("MIXED_NATIVE_PLUS_OCR=PASS");

  const english = await extractLessonMaterial("image-only.pdf", "application/pdf", await imageOnlyPdf(await png("Image only English OCR"), 1000, 360));
  assert.match(english.text, /Image only English OCR/i);
  console.log("IMAGE_ONLY_ENGLISH_OCR=PASS");

  const arabic = await extractLessonMaterial("arabic-only.pdf", "application/pdf", await imageOnlyPdf(fs.readFileSync("scripts/phase9/fixtures/arabic-worksheet.png"), 1000, 360));
  assert.match(arabic.text, /\u0627\u0644\u0643\u0633\u0648\u0631/);
  assert.match(arabic.text, /Arabic OCR works 123/i);
  console.log("IMAGE_ONLY_ARABIC_OCR=PASS");

  const tooMany = await PDFDocument.create();
  for (let i = 0; i < 101; i += 1) tooMany.addPage([200, 200]);
  await assert.rejects(
    async () => extractLessonMaterial("many.pdf", "application/pdf", Buffer.from(await tooMany.save())),
    /too many pages/i,
  );
  console.log("PAGE_LIMIT=PASS");

  await assert.rejects(
    () => extractLessonMaterial("bad.pdf", "application/pdf", Buffer.from("%PDF-not-a-real-pdf")),
    MaterialValidationError,
  );
  console.log("INVALID_PDF_REJECTED=PASS");

  const blank = await PDFDocument.create();
  blank.addPage([200, 200]);
  await assert.rejects(
    async () => extractLessonMaterial("blank.pdf", "application/pdf", Buffer.from(await blank.save())),
    /No readable text|not be read/i,
  );
  console.log("NO_READABLE_TEXT=PASS");

  const txt = await extractLessonMaterial("notes.txt", "text/plain", Buffer.from("Native TXT remains readable."));
  assert.match(txt.text, /Native TXT remains readable/);
  console.log("TXT_REGRESSION=PASS");

  console.log("PHASE9_OCR_TESTS=PASS");
}

main().catch((error) => { console.error(error); process.exit(1); });


