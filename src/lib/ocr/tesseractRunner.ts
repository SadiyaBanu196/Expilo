import { createWorker, LoggerMessage, Worker } from "tesseract.js";
import { parseOcrPackageText, OcrExtractionResult } from "./parser";
import { preprocessImageForOcr, PreprocessOptions } from "./preprocess";

export interface OcrScanProgress {
  stage: "preprocessing" | "initializing_ocr" | "recognizing" | "parsing" | "done";
  progress: number; // 0-100
  statusText: string;
}

export interface OcrScanOutput {
  originalPreviewUrl: string;
  thumbnailPreviewUrl: string;
  processedPreviewUrl: string;
  extraction: OcrExtractionResult;
  qualityHint: "ok" | "small_or_blurry";
}

/**
 * All Tesseract assets (worker, WASM core, and eng.traineddata.gz) are served from
 * /tesseract so OCR runs fully on-device without any third-party network fetch.
 */
export const LOCAL_OCR_ASSET_PATH = "/tesseract";

function createProgressLogger(
  onProgress?: (progress: OcrScanProgress) => void
): (msg: LoggerMessage) => void {
  return (msg) => {
    if (!onProgress) return;
    if (msg.status === "recognizing text" && typeof msg.progress === "number") {
      onProgress({
        stage: "recognizing",
        progress: Math.round(35 + msg.progress * 55),
        statusText: `Reading package text (${Math.round(msg.progress * 100)}%)...`,
      });
    }
  };
}

// A shared worker is created once and reused across queued package scans.
// The callback is swapped for whichever image is currently being recognized.
let sharedWorkerProgressListener: ((progress: OcrScanProgress) => void) | null = null;

export async function runPackageOcr(
  imageSource: File | Blob | string,
  options: PreprocessOptions = {},
  onProgress?: (progress: OcrScanProgress) => void,
  sharedWorker?: Worker
): Promise<OcrScanOutput> {
  onProgress?.({
    stage: "preprocessing",
    progress: 12,
    statusText: "Enhancing package image contrast locally...",
  });

  const preprocessed = await preprocessImageForOcr(imageSource, options);

  onProgress?.({
    stage: "initializing_ocr",
    progress: 28,
    statusText: sharedWorker
      ? "Using active local Tesseract OCR engine..."
      : "Loading local Tesseract OCR engine...",
  });

  let rawText = "";
  let confidence = 0;

  const ownsWorker = !sharedWorker;
  let worker: Worker;
  if (sharedWorker) {
    worker = sharedWorker;
  } else {
    worker = await createWorker("eng", 1, {
      workerPath: `${LOCAL_OCR_ASSET_PATH}/worker.min.js`,
      corePath: LOCAL_OCR_ASSET_PATH,
      langPath: LOCAL_OCR_ASSET_PATH,
      cacheMethod: "none",
      logger: createProgressLogger(onProgress),
    });
  }

  try {
    if (!ownsWorker) {
      sharedWorkerProgressListener = onProgress ?? null;
      onProgress?.({
        stage: "recognizing",
        progress: 55,
        statusText: "Reading package text locally...",
      });
    }
    const result = await worker.recognize(preprocessed.processedDataUrl);
    rawText = result.data.text || "";
    confidence = typeof result.data.confidence === "number" ? result.data.confidence : 0;
  } finally {
    if (ownsWorker) {
      await worker.terminate();
    } else {
      sharedWorkerProgressListener = null;
    }
  }

  onProgress?.({
    stage: "parsing",
    progress: 94,
    statusText: "Extracting medicine name, batch & expiry patterns...",
  });

  const extraction = parseOcrPackageText(rawText, confidence);
  if (preprocessed.qualityHint === "small_or_blurry") {
    extraction.warnings.unshift(
      "Image resolution is small or potentially blurry. Verify extracted details against the physical package."
    );
    extraction.requiresReview = true;
  }

  onProgress?.({
    stage: "done",
    progress: 100,
    statusText: "Extraction complete",
  });

  return {
    originalPreviewUrl: preprocessed.originalDataUrl,
    thumbnailPreviewUrl: preprocessed.thumbnailDataUrl,
    processedPreviewUrl: preprocessed.processedDataUrl,
    extraction,
    qualityHint: preprocessed.qualityHint,
  };
}

export async function createSharedOcrWorker(
  onProgress?: (progress: OcrScanProgress) => void
): Promise<Worker> {
  return createWorker("eng", 1, {
    workerPath: `${LOCAL_OCR_ASSET_PATH}/worker.min.js`,
    corePath: LOCAL_OCR_ASSET_PATH,
    langPath: LOCAL_OCR_ASSET_PATH,
    cacheMethod: "none",
    logger: (msg) => {
      createProgressLogger(sharedWorkerProgressListener ?? onProgress)(msg);
    },
  });
}
