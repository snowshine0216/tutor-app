// Shrink a photo to ≤1600 px JPEG before upload (ported from the prototype's shrink()).
import type { FigureRegion, Orientation } from '@tutor/shared';
import { cropOutput, cropRect, fitSide, type PixelRect } from './figure/crop';

export type Photo = { base64: string; mime: string; dataUrl: string };

const MAX_SIDE = 2048;

const DECODE_TIMEOUT_MS = 15_000;

const withTimeout = <T>(p: Promise<T>, ms: number, message: string): Promise<T> => new Promise((ok, fail) => {
  const t = setTimeout(() => fail(new Error(message)), ms);
  p.then((v) => { clearTimeout(t); ok(v); }, (e) => { clearTimeout(t); fail(e); });
});

const toBlob = async (file: Blob): Promise<Blob> => {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await withTimeout(img.decode(), DECODE_TIMEOUT_MS, 'image decode timeout');
    const k = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * k);
    c.height = Math.round(img.naturalHeight * k);
    c.getContext('2d')?.drawImage(img, 0, 0, c.width, c.height);
    return await withTimeout(
      new Promise<Blob>((ok, fail) => c.toBlob((b) => (b ? ok(b) : fail(new Error('encode failed'))), 'image/jpeg', 0.85)),
      DECODE_TIMEOUT_MS,
      'image encode timeout',
    );
  } finally {
    URL.revokeObjectURL(url);
  }
};

const toDataUrl = (b: Blob) => new Promise<string>((ok, fail) => {
  const r = new FileReader();
  r.onload = () => ok(String(r.result));
  r.onerror = () => fail(r.error);
  r.readAsDataURL(b);
});

export const blobToPhoto = async (blob: Blob, fallbackMime = 'image/jpeg'): Promise<Photo> => {
  const dataUrl = await toDataUrl(blob);
  const mime = blob.type || fallbackMime;
  return { dataUrl, mime, base64: dataUrl.slice(dataUrl.indexOf(',') + 1) };
};

export const shrinkPhoto = async (file: File): Promise<Photo> => {
  const dataUrl = await toDataUrl(await toBlob(file));
  return { dataUrl, mime: 'image/jpeg', base64: dataUrl.slice(dataUrl.indexOf(',') + 1) };
};

// figure.extract: crop the exact uploaded pixels (the Photo the model saw), never a redraw. Geometry comes from figure/crop.ts.
const MAX_CROP_SIDE = 1600;
const MAX_CROP_BYTES = 480 * 1024; // the server takes up to 512 KB

const loadImage = async (dataUrl: string): Promise<HTMLImageElement> => {
  const img = new Image();
  img.src = dataUrl;
  await withTimeout(img.decode(), DECODE_TIMEOUT_MS, 'image decode timeout');
  return img;
};

const encodeUnder = async (c: HTMLCanvasElement, limit: number): Promise<Blob> => {
  const qualities = [0.85, 0.7, 0.55];
  for (const q of qualities) {
    const blob = await withTimeout(new Promise<Blob>((ok, fail) => c.toBlob((b) => (b ? ok(b) : fail(new Error('encode failed'))), 'image/jpeg', q)), DECODE_TIMEOUT_MS, 'image encode timeout');
    if (blob.size <= limit || q === qualities[qualities.length - 1]) return blob;
  }
  throw new Error('encode failed');
};

export type Crop = { base64: string; mime: 'image/jpeg'; dataUrl: string };
const cropPhoto = async (photo: Photo, rect: PixelRect, orientation?: Orientation): Promise<Crop> => {
  const img = await loadImage(photo.dataUrl);
  const out = cropOutput(rect, orientation);
  const size = fitSide(out.width, out.height, MAX_CROP_SIDE);
  const c = document.createElement('canvas');
  [c.width, c.height] = [size.width, size.height];
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('canvas unavailable');
  const k = size.width / out.width;
  ctx.translate(c.width / 2, c.height / 2);
  ctx.rotate((out.turns * Math.PI) / 2);
  ctx.scale(k, k);
  ctx.drawImage(img, rect.x, rect.y, rect.w, rect.h, -rect.w / 2, -rect.h / 2, rect.w, rect.h);
  const dataUrl = await toDataUrl(await encodeUnder(c, MAX_CROP_BYTES));
  return { dataUrl, mime: 'image/jpeg', base64: dataUrl.slice(dataUrl.indexOf(',') + 1) };
};

// The whole of a chosen file as a bounded crop (补充配图 by upload).
export const wholePhotoCrop = async (file: File): Promise<Crop> => {
  const photo = await shrinkPhoto(file);
  const img = await loadImage(photo.dataUrl);
  return cropPhoto(photo, { x: 0, y: 0, w: img.naturalWidth, h: img.naturalHeight });
};

// A normalized region of the uploaded photo (what the model returned, or a parent's adjustment).
export const cropRegion = async (photo: Photo, region: FigureRegion, orientation?: Orientation): Promise<Crop> => {
  const img = await loadImage(photo.dataUrl);
  return cropPhoto(photo, cropRect(region, { width: img.naturalWidth, height: img.naturalHeight }), orientation);
};
