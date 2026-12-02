import { copyFile, mkdir, unlink, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";

const OCR_LANG = "ara+eng";
const OCR_MAX_PAGES = 100;
const OCR_PAGE_TIMEOUT_MS = 45_000;
const OCR_TOTAL_TIMEOUT_MS = 150_000;

let ocrLock: Promise<unknown> = Promise.resolve();
let languageDirPromise: Promise<string> | null = null;

export type OcrPageResult = { pageNumber: number; text: string };

function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), ms);
    promise.then(
      (value) => { clearTimeout(timer); resolve(value); },
      (error) => { clearTimeout(timer); reject(error); },
    );
  });
}

function serialized<T>(task: () => Promise<T>): Promise<T> {
  const next = ocrLock.then(task, task);
  ocrLock = next.then(() => undefined, () => undefined);
  return next;
}

async function languagePath(): Promise<string> {
  if (!languageDirPromise) {
    languageDirPromise = (async () => {
      const dir = path.join(os.tmpdir(), "nabta-ocr-ara-eng");
      await mkdir(dir, { recursive: true });
      const root = process.cwd();
      const sources = {
        eng: path.join(root, "node_modules", "@tesseract.js-data", "eng", "4.0.0", "eng.traineddata.gz"),
        ara: path.join(root, "node_modules", "@tesseract.js-data", "ara", "4.0.0", "ara.traineddata.gz"),
      };
      for (const [code, source] of Object.entries(sources)) {
        const target = path.join(dir, `${code}.traineddata.gz`);
        if (!existsSync(target)) {
          if (!existsSync(source)) throw new Error("Arabic or English OCR language data is unavailable.");
          await copyFile(source, target);
        }
      }
      return dir;
    })();
  }
  return languageDirPromise;
}

export async function assertOcrLanguagesAvailable(): Promise<void> {
  const dir = await languagePath();
  if (!existsSync(path.join(dir, "ara.traineddata.gz")) || !existsSync(path.join(dir, "eng.traineddata.gz"))) {
    throw new Error("Arabic and English OCR language data are required.");
  }
}

/**
 * OCR a page image. Workers are serialized globally and terminated after each
 * page so a malformed document cannot leave a background worker consuming memory.
 */
export async function ocrPng(buffer: Buffer, pageNumber: number): Promise<OcrPageResult> {
  await assertOcrLanguagesAvailable();
  const dir = await languagePath();
  const prepared = buffer;
  const tempPath = path.join(os.tmpdir(), `nabta-ocr-${randomUUID()}.png`);
  await writeFile(tempPath, prepared);
  return serialized(async () => {
    const { createWorker, PSM } = await import("tesseract.js");
    const worker = await createWorker(OCR_LANG, 1, {
      langPath: dir,
      gzip: true,
      logger: () => {},
    });
    try {
      await worker.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT });
      let text = (await withTimeout(
        worker.recognize(tempPath).then(({ data }) => data.text),
        OCR_PAGE_TIMEOUT_MS,
        "OCR page processing timed out.",
      )).replace(/[\u200e\u200f\u202a-\u202e]/g, "").trim();
      // Sparse Arabic headings/worksheets are often missed by automatic layout
      // detection. Retry only when the first pass found nothing.
      if (!text) {
        await worker.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT });
        text = (await withTimeout(
          worker.recognize(tempPath).then(({ data }) => data.text),
          OCR_PAGE_TIMEOUT_MS,
          "OCR page processing timed out.",
        )).replace(/[\u200e\u200f\u202a-\u202e]/g, "").trim();
      }
      return { pageNumber, text };
    } finally {
      await worker.terminate();
      await unlink(tempPath).catch(() => undefined);
    }
  });
}

export async function ocrPdfPages(
  pages: Array<{ pageNumber: number; buffer: Buffer }>,
): Promise<OcrPageResult[]> {
  if (pages.length > OCR_MAX_PAGES) throw new Error("PDF has too many pages.");
  return withTimeout(
    (async () => {
      const results: OcrPageResult[] = [];
      for (const page of pages) results.push(await ocrPng(page.buffer, page.pageNumber));
      return results;
    })(),
    OCR_TOTAL_TIMEOUT_MS,
    "OCR processing exceeded the total time limit.",
  );
}




