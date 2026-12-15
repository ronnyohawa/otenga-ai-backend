// Photos are shrunk in the browser before upload to save farmers' mobile data.
export const MAX_IMAGE_SIDE = 1600;
export const JPEG_QUALITY = 0.8;

/** Scales a size down so its long side is at most maxSide. Never scales up. */
export function fitWithin(
  width: number,
  height: number,
  maxSide: number = MAX_IMAGE_SIDE,
): { width: number; height: number } {
  const longSide = Math.max(width, height);
  if (longSide <= maxSide) return { width, height };
  const scale = maxSide / longSide;
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

function loadImage(file: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("The photo could not be read"));
    };
    image.src = url;
  });
}

/** Returns a JPEG no larger than MAX_IMAGE_SIDE on its long side. Browser only. */
export async function compressImage(file: File): Promise<Blob> {
  const image = await loadImage(file);
  const { width, height } = fitWithin(image.naturalWidth, image.naturalHeight);
  if (width === 0 || height === 0) throw new Error("The photo is empty");

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("The photo could not be prepared");
  context.drawImage(image, 0, 0, width, height);

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("The photo could not be prepared"))),
      "image/jpeg",
      JPEG_QUALITY,
    );
  });
}
