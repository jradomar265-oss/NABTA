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

/**
 * Why a file was rejected. The teacher sees the matching sentence from the
 * teacher-studio-materials catalogue; `message` stays English for logs and checks.
 */
export type MaterialErrorCode =
  | "noText"
  | "tooLong"
  | "binary"
  | "notUtf8"
  | "pdfPassword"
  | "pdfUnreadable"
  | "pdfTooManyPages"
  | "pdfTimeout"
  | "ocrLanguage"
  | "pdfPage"
  | "empty"
  | "tooLarge"
  | "unsupported"
  | "typeMismatch"
  | "notPdf"
  | "notDocx";

export class MaterialValidationError extends Error {
  readonly stage: string;
  readonly code: MaterialErrorCode;
  /** The limit named in the message, for "tooLong" (characters) and "tooLarge" (MB). */
  readonly limit?: number;
  constructor(code: MaterialErrorCode, message: string, options: { stage?: string; limit?: number } = {}) {
    super(message);
    this.name = "MaterialValidationError";
    this.code = code;
    this.stage = options.stage ?? "validation";
    this.limit = options.limit;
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
  if (!normalized) throw new MaterialValidationError("noText", "No readable text was found in the file."); // i18n-ignore: log text; the teacher sees the catalogue sentence for the code
  if (normalized.length > MAX_EXTRACTED_CHARS) {
    throw new MaterialValidationError("tooLong", `Extracted text exceeds the ${MAX_EXTRACTED_CHARS.toLocaleString()} character limit.`, { limit: MAX_EXTRACTED_CHARS }); // i18n-ignore: log text; the teacher sees the catalogue sentence for the code
  }
  return normalized;
}

function decodeUtf8(buffer: Buffer): string {
  if (buffer.includes(0)) throw new MaterialValidationError("binary", "The text file contains binary data."); // i18n-ignore: log text; the teacher sees the catalogue sentence for the code
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(buffer);
  } catch {
    throw new MaterialValidationError("notUtf8", "The text file is not valid UTF-8."); // i18n-ignore: log text; the teacher sees the catalogue sentence for the code
  }
}

async function extractPdf(buffer: Buffer): Promise<string> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  // pdf.js loads its worker by a computed path, which the Vercel build does not copy, so every
  // PDF failed to load there (Dec 2026). Importing it by name ships it and hands it to pdf.js.
  const scope = globalThis as { pdfjsWorker?: unknown };
  // @ts-expect-error -- pdfjs-dist ships no type declarations for its worker module.
  scope.pdfjsWorker ??= await import("pdfjs-dist/legacy/build/pdf.worker.mjs");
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
      throw new MaterialValidationError("pdfPassword", "Password-protected PDFs are not supported.", { stage: "pdf_load" }); // i18n-ignore: log text; the teacher sees the catalogue sentence for the code
    }
    // The error name and pdf.js message only: never the file's text.
    console.error("[lesson-materials] PDF load failed", { error: error instanceof Error ? `${error.name}: ${error.message.slice(0, 200)}` : "unknown" });
    throw new MaterialValidationError("pdfUnreadable", "The PDF could not be read.", { stage: "pdf_load" }); // i18n-ignore: log text; the teacher sees the catalogue sentence for the code
  }

  if (doc.numPages > 100) throw new MaterialValidationError("pdfTooManyPages", "PDF has too many pages."); // i18n-ignore: log text; the teacher sees the catalogue sentence for the code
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
    if (Date.now() - started > 150_000) throw new MaterialValidationError("pdfTimeout", "PDF processing exceeded the time limit."); // i18n-ignore: log text; the teacher sees the catalogue sentence for the code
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
            throw new MaterialValidationError("ocrLanguage", "Arabic and English OCR language data are unavailable.", { stage: "ocr_language" }); // i18n-ignore: log text; the teacher sees the catalogue sentence for the code
          }
          throw new MaterialValidationError("pdfPage", "The PDF page could not be read safely.", { stage: "pdf_page" }); // i18n-ignore: log text; the teacher sees the catalogue sentence for the code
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
  if (buffer.length === 0) throw new MaterialValidationError("empty", "The file is empty."); // i18n-ignore: log text; the teacher sees the catalogue sentence for the code
  if (buffer.length > MAX_MATERIAL_BYTES) {
    throw new MaterialValidationError("tooLarge", `The file exceeds the ${MAX_MATERIAL_BYTES / 1024 / 1024} MB limit.`, { limit: MAX_MATERIAL_BYTES / 1024 / 1024 }); // i18n-ignore: log text; the teacher sees the catalogue sentence for the code
  }

  const extension = safeExtension(filename);
  const permitted: Record<string, LessonMaterialMime> = {
    txt: "text/plain",
    pdf: "application/pdf",
    docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  };
  const expectedMime = permitted[extension];
  if (!expectedMime) throw new MaterialValidationError("unsupported", "Only TXT, PDF and DOCX files are supported."); // i18n-ignore: log text; the teacher sees the catalogue sentence for the code
  const generic = ["application/octet-stream", "application/x-pdf", "application/zip", "application/x-zip-compressed", "binary/octet-stream"];
  if (declaredMime && declaredMime !== expectedMime && !generic.includes(declaredMime.toLowerCase())) {
    throw new MaterialValidationError("typeMismatch", "The file type does not match its extension."); // i18n-ignore: log text; the teacher sees the catalogue sentence for the code
  }

  let text: string;
  if (expectedMime === "text/plain") {
    text = decodeUtf8(buffer);
  } else if (expectedMime === "application/pdf") {
    if (!buffer.subarray(0, 5).equals(Buffer.from("%PDF-"))) {
      throw new MaterialValidationError("notPdf", "The file is not a valid PDF."); // i18n-ignore: log text; the teacher sees the catalogue sentence for the code
    }
    text = await extractPdf(buffer);
  } else {
    if (buffer[0] !== 0x50 || buffer[1] !== 0x4b || buffer[2] !== 0x03 || buffer[3] !== 0x04) {
      throw new MaterialValidationError("notDocx", "The file is not a valid DOCX archive."); // i18n-ignore: log text; the teacher sees the catalogue sentence for the code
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




