/** The picture as PNG, the one image type every clipboard takes (the library stores WebP). */
async function asPng(url: string): Promise<Blob> {
  const res = await fetch(url);
  if (!res.ok) throw new Error('image');
  const bitmap = await createImageBitmap(await res.blob());
  const canvas = document.createElement('canvas');
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0);
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('image'))), 'image/png'),
  );
}

/** Rejects where the browser can't put a picture on the clipboard. */
export async function copyImage(url: string): Promise<void> {
  // The promise goes inside the item so that Safari still counts it as part of the click.
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': asPng(url) })]);
}
