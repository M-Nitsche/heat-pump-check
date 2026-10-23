// Re-encoding through a canvas drops all EXIF metadata (GPS position, device, timestamp)
// before a photo leaves the device, and shrinks it to what the vision model needs.
const MAX_EDGE = 1568;
/** Phone photos are 2–12 MB; anything far larger is not worth decoding in the browser. */
const MAX_IMAGE_BYTES = 30 * 1024 * 1024;

export async function toUploadableImage(file: File): Promise<{ mediaType: string; data: string; previewUrl: string }> {
  if (file.size > MAX_IMAGE_BYTES) throw new Error("Photo is too large (max 30 MB).");
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const dataUrl = canvas.toDataURL("image/jpeg", 0.85);
  return { mediaType: "image/jpeg", data: dataUrl.split(",")[1], previewUrl: dataUrl };
}

export async function toBase64(file: File): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
