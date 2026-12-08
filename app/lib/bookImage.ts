// Browser image helpers for the Book Club. Covers and author photos are
// resized on the member's own device before upload, so the room stays fast
// on phones and storage stays small.

function loadImage(file: File): Promise<{ img: HTMLImageElement; url: string }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => resolve({ img, url });
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('That photo could not be opened. Try a JPG or PNG.'));
    };
    img.src = url;
  });
}

function toJpeg(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('That photo could not be prepared. Try another.'))),
      'image/jpeg',
      quality,
    );
  });
}

function checkFile(file: File): void {
  if (file.type && !file.type.startsWith('image/')) throw new Error('Choose a photo.');
  if (file.size > 25 * 1024 * 1024) throw new Error('That photo is too large. Choose one under 25 MB.');
}

/** A book cover, shrunk so the longest side is at most 1200 px. Nothing is
 *  cropped, so the cover looks exactly like the real one. */
export async function resizeCover(file: File): Promise<Blob> {
  checkFile(file);
  const { img, url } = await loadImage(file);
  try {
    const w = img.naturalWidth;
    const h = img.naturalHeight;
    if (w < 200 || h < 200) throw new Error('That cover is too small. Use one at least 200 pixels wide.');
    const scale = Math.min(1, 1200 / Math.max(w, h));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(w * scale);
    canvas.height = Math.round(h * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('That photo could not be prepared. Try another.');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return await toJpeg(canvas, 0.86);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** A square author photo, cropped from the center and sized to 640 px. */
export async function resizeSquarePhoto(file: File): Promise<Blob> {
  checkFile(file);
  const { img, url } = await loadImage(file);
  try {
    const side = Math.min(img.naturalWidth, img.naturalHeight);
    if (side < 120) throw new Error('That photo is too small. Use one at least 120 pixels wide.');
    const out = Math.min(640, side);
    const canvas = document.createElement('canvas');
    canvas.width = out;
    canvas.height = out;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('That photo could not be prepared. Try another.');
    const sx = (img.naturalWidth - side) / 2;
    const sy = (img.naturalHeight - side) / 2;
    ctx.drawImage(img, sx, sy, side, side, 0, 0, out, out);
    return await toJpeg(canvas, 0.88);
  } finally {
    URL.revokeObjectURL(url);
  }
}
