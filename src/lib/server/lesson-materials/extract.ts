import { createHash } from "node:crypto";
import path from "node:path";
import { pathToFileURL } from "node:url";

import { ocrPng } from "./ocr";

export const LESSON_MATERIAL_BUCKET = "lesson-materials";
export const MAX_MATERIAL_BYTES = 5 * 1024 * 1024;
export const MAX_EXTRACTED_CHARS = 20_000;

export type LessonMaterialMime =
  | "text/plain"
  | "application/pdf"
  | "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

export type ExtractedMaterial = {
  mimeType: LessonMaterialMime;
  extension: "txt" | "pdf" | "docx";
  text: string;
  checksum: string;
};

export class MaterialValidationError extends Error {
  readonly stage: string;
  constructor(message: string, stage = "validation") {
    super(message);
    this.name = "MaterialValidationError";
    this.stage = stage;
  }
}

function safeExtension(filename: string): string {
  const cleaned = filename.split(/[\\/]/).pop() ?? "";
  const dot = cleaned.lastIndexOf(".");
  return dot >= 0 ? cleaned.slice(dot + 1).toLowerCase() : "";
}

function normalizeText(value: string): string {
  return value.replace(/\r\n?/g, "\n").replace(/[ \t]+\n/g, "\n").trim();
}

function assertText(text: string): string {
  const normalized = normalizeText(text);
  if (!normalized) throw new MaterialValidationError("No readable text was found in the file.");
  if (normalized.length > MAX_EXTRACTED_CHARS) {
    throw new MaterialValidationError(`Extracted text exceeds the ${MAX_EXTRACTED_CHARS.toLocaleString()} character limit.`);
  }
  return normalized;
}

function decodeUtf8(buffer: Buffer): string {
  if (buffer.includes(0)) throw new MaterialValidationError("The text file contains binary data.");
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(buffer);
  } catch {
    throw new MaterialValidationError("The text file is not valid UTF-8.");
  }
}

async function extractPdf(buffer: Buffer): Promise<string> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const pdfRoot = path.join(process.cwd(), "node_modules", "pdfjs-dist");
  const assetUrl = (name: string) => pathToFileURL(path.join(pdfRoot, name) + path.sep).href;
  const loadingTask = pdfjs.getDocument({
    data: new Uint8Array(buffer),
    useSystemFonts: true,
    useWasm: false,
    cMapUrl: assetUrl("cmaps"),
    standardFontDataUrl: assetUrl("standard_fonts"),
    cMapPacked: true,
  });
  let doc;
  try {
    doc = await loadingTask.promise;
  } catch (error) {
    if (error instanceof Error && error.name === "PasswordException") {
      throw new MaterialValidationError("Password-protected PDFs are not supported.", "pdf_load");
    }
    throw new MaterialValidationError("The PDF could not be read.", "pdf_load");
  }

  if (doc.numPages > 100) throw new MaterialValidationError("PDF has too many pages.");
  const imageOps = new Set([
    pdfjs.OPS.paintImageXObject,
    pdfjs.OPS.paintInlineImageXObject,
    pdfjs.OPS.paintImageMaskXObject,
    pdfjs.OPS.paintImageXObjectRepeat,
    pdfjs.OPS.paintImageMaskXObjectGroup,
  ]);
  const pageParts: string[] = [];
  const started = Date.now();

  for (let pageNumber = 1; pageNumber <= doc.numPages; pageNumber += 1) {
    if (Date.now() - started > 150_000) throw new MaterialValidationError("PDF processing exceeded the time limit.");
    const page = await doc.getPage(pageNumber);
    let nativeText = "";
    let hasImage = false;

    try {
      const content = await page.getTextContent();
      nativeText = content.items
        .map((item) => ("str" in item ? `${item.str}${item.hasEOL ? "\n" : " "}` : ""))
        .join("")
        .replace(/[ \t]+\n/g, "\n")
        .trim();
    } catch {
      nativeText = "";
    }

    try {
      const ops = await page.getOperatorList();
      hasImage = ops.fnArray.some((fn) => imageOps.has(fn));
    } catch {
      hasImage = true;
    }

    let ocrText = "";
    if (hasImage || nativeText.length < 20) {
      try {
        const { createCanvas } = await import("@napi-rs/canvas");
        const base = page.getViewport({ scale: 1 });
        const scale = Math.min(1, 1800 / Math.max(base.width, base.height));
        const viewport = page.getViewport({ scale });
        const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
        const context = canvas.getContext("2d");
        await page.render({ canvasContext: context as unknown as CanvasRenderingContext2D, viewport, canvas: canvas as unknown as HTMLCanvasElement }).promise;
        const rendered = canvas.toBuffer("image/png");
        const ocr = await ocrPng(rendered, pageNumber);
        ocrText = ocr.text;
      } catch (error) {
        if (!nativeText) {
          if (error instanceof Error && error.message.includes("OCR language")) {
            throw new MaterialValidationError("Arabic and English OCR language data are unavailable.", "ocr_language");
          }
          throw new MaterialValidationError("The PDF page could not be read safely.", "pdf_page");
        }
      }
    }

    const nativeLines = nativeText.toLowerCase().split(/\n+/).map((line) => line.replace(/\s+/g, " ").trim()).filter(Boolean);
    const nativeSet = new Set(nativeLines);
    const nativeWords = new Set(nativeText.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").split(/\s+/).filter((word) => word.length > 2));
    const isDuplicate = (line: string) => {
      const normalized = line.toLowerCase().replace(/\s+/g, " ").trim();
      if (normalized.length < 3 || nativeSet.has(normalized) || nativeText.toLowerCase().includes(normalized)) return true;
      const words = normalized.replace(/[^\p{L}\p{N}]+/gu, " ").split(/\s+/).filter((word) => word.length > 2);
      if (words.length < 3) return false;
      const overlap = words.filter((word) => nativeWords.has(word)).length;
      return overlap / words.length >= 0.7;
    };
    const extraLines = ocrText
      .split(/\n+/)
      .map((line) => line.replace(/\s+/g, " ").trim())
      .filter((line) => !isDuplicate(line));
    const pageText = [nativeText, extraLines.join("\n")].filter(Boolean).join("\n").trim();
    if (pageText) pageParts.push(`[Page ${pageNumber}]\n${pageText}`);
    page.cleanup();
    if (pageParts.join("\n\n").length > MAX_EXTRACTED_CHARS) break;
  }
  return pageParts.join("\n\n");
}

async function extractDocx(buffer: Buffer): Promise<string> {
  const mammoth = await import("mammoth");
  const result = await mammoth.extractRawText({ buffer });
  return result.value;
}

export async function extractLessonMaterial(
  filename: string,
  declaredMime: string,
  buffer: Buffer,
): Promise<ExtractedMaterial> {
  if (buffer.length === 0) throw new MaterialValidationError("The file is empty.");
  if (buffer.length > MAX_MATERIAL_BYTES) {
    throw new MaterialValidationError(`The file exceeds the ${MAX_MATERIAL_BYTES / 1024 / 1024} MB limit.`);
  }

  const extension = safeExtension(filename);
  const permitted: Record<string, LessonMaterialMime> = {
    txt: "text/plain",
    pdf: "application/pdf",
    docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  };
  const expectedMime = permitted[extension];
  if (!expectedMime) throw new MaterialValidationError("Only TXT, PDF and DOCX files are supported.");
  if (declaredMime && declaredMime !== expectedMime) {
    throw new MaterialValidationError("The file type does not match its extension.");
  }

  let text: string;
  if (expectedMime === "text/plain") {
    text = decodeUtf8(buffer);
  } else if (expectedMime === "application/pdf") {
    if (!buffer.subarray(0, 5).equals(Buffer.from("%PDF-"))) {
      throw new MaterialValidationError("The file is not a valid PDF.");
    }
    text = await extractPdf(buffer);
  } else {
    if (buffer[0] !== 0x50 || buffer[1] !== 0x4b || buffer[2] !== 0x03 || buffer[3] !== 0x04) {
      throw new MaterialValidationError("The file is not a valid DOCX archive.");
    }
    text = await extractDocx(buffer);
  }

  return {
    mimeType: expectedMime,
    extension: extension as "txt" | "pdf" | "docx",
    text: assertText(text),
    checksum: createHash("sha256").update(buffer).digest("hex"),
  };
}




