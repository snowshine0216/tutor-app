// Shrink a photo to ≤1600 px JPEG before upload (ported from the prototype's shrink()).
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

export const shrinkPhoto = async (file: File): Promise<Photo> => {
  const dataUrl = await toDataUrl(await toBlob(file));
  return { dataUrl, mime: 'image/jpeg', base64: dataUrl.slice(dataUrl.indexOf(',') + 1) };
};
