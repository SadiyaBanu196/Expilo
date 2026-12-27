export interface PreprocessOptions {
  enhanceContrast?: boolean;
  upscaleMinWidth?: number;
  binarize?: boolean;
}

/**
 * Preprocesses a medicine package image on an offscreen canvas to improve OCR legibility
 * on small, low-contrast packaging stamps without uploading images anywhere.
 */
export async function preprocessImageForOcr(
  imageSource: File | Blob | string,
  options: PreprocessOptions = {}
): Promise<{
  originalDataUrl: string;
  thumbnailDataUrl: string;
  processedDataUrl: string;
  width: number;
  height: number;
  qualityHint: "ok" | "small_or_blurry";
}> {
  const { enhanceContrast = true, upscaleMinWidth = 1000, binarize = false } = options;

  const originalDataUrl = await toDataUrl(imageSource);
  const img = await loadImage(originalDataUrl);
  const thumbnailDataUrl = createThumbnailDataUrl(img, 480) || originalDataUrl;

  const scale = img.width < upscaleMinWidth ? Math.min(2.5, upscaleMinWidth / Math.max(1, img.width)) : 1;
  const targetWidth = Math.round(img.width * scale);
  const targetHeight = Math.round(img.height * scale);

  const canvas = document.createElement("canvas");
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const ctx = canvas.getContext("2d");

  if (!ctx) {
    return {
      originalDataUrl,
      thumbnailDataUrl,
      processedDataUrl: originalDataUrl,
      width: img.width,
      height: img.height,
      qualityHint: img.width < 320 || img.height < 200 ? "small_or_blurry" : "ok",
    };
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

  if (enhanceContrast || binarize) {
    const imageData = ctx.getImageData(0, 0, targetWidth, targetHeight);
    const data = imageData.data;

    let minLum = 255;
    let maxLum = 0;

    for (let i = 0; i < data.length; i += 4) {
      const lum = Math.round(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]);
      if (lum < minLum) minLum = lum;
      if (lum > maxLum) maxLum = lum;
    }

    const range = Math.max(1, maxLum - minLum);
    for (let i = 0; i < data.length; i += 4) {
      const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      let stretched = ((lum - minLum) / range) * 255;
      if (binarize) {
        stretched = stretched > 135 ? 255 : 0;
      }
      data[i] = stretched;
      data[i + 1] = stretched;
      data[i + 2] = stretched;
    }

    ctx.putImageData(imageData, 0, 0);
  }

  const processedDataUrl = canvas.toDataURL("image/png");
  const qualityHint = img.width < 320 || img.height < 200 ? "small_or_blurry" : "ok";

  return {
    originalDataUrl,
    thumbnailDataUrl,
    processedDataUrl,
    width: img.width,
    height: img.height,
    qualityHint,
  };
}

function createThumbnailDataUrl(img: HTMLImageElement, maxWidth: number): string {
  if (img.width <= 0 || img.height <= 0) return "";
  const scale = img.width > maxWidth ? maxWidth / img.width : 1;
  const w = Math.max(1, Math.round(img.width * scale));
  const h = Math.max(1, Math.round(img.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";
  ctx.drawImage(img, 0, 0, w, h);
  return canvas.toDataURL("image/jpeg", 0.78);
}

function toDataUrl(source: File | Blob | string): Promise<string> {
  if (typeof source === "string") return Promise.resolve(source);
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Failed to read image file."));
    reader.readAsDataURL(source);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Could not decode image."));
    img.src = src;
  });
}
