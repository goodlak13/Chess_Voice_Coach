// Prepares a photo for upload. JPG/PNG/WebP are downscaled in a canvas to keep requests small;
// HEIC can't be decoded by most browsers' canvas, so it is sent as-is (Gemini reads HEIC natively).

const MAX_EDGE = 2400;
const JPEG_QUALITY = 0.9;

export interface PreparedImage {
  base64: string;
  mimeType: string;
  previewUrl: string;
}

function fileToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1] ?? '');
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

function heicMime(file: File): string | null {
  if (file.type === 'image/heic' || file.type === 'image/heif') return file.type;
  if (/\.(heic|heif)$/i.test(file.name)) return 'image/heic';
  return null;
}

export async function prepareImage(file: File): Promise<PreparedImage> {
  const heic = heicMime(file);
  if (heic) {
    return { base64: await fileToBase64(file), mimeType: heic, previewUrl: URL.createObjectURL(file) };
  }

  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
  const w = Math.round(bitmap.width * scale);
  const h = Math.round(bitmap.height * scale);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();
  const blob = await new Promise<Blob>((res, rej) =>
    canvas.toBlob((b) => (b ? res(b) : rej(new Error('Could not encode image'))), 'image/jpeg', JPEG_QUALITY),
  );
  return { base64: await fileToBase64(blob), mimeType: 'image/jpeg', previewUrl: URL.createObjectURL(blob) };
}
