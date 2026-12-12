import convert from "heic-convert";

/** Identifica fotos que necesitan decodificarse antes de guardarse como JPEG. */
export function isHeicUpload(bytes: Uint8Array, declaredMime?: string, filename?: string): boolean {
  const type = String(declaredMime || "").toLowerCase();
  if (type === "image/heic" || type === "image/heif") return true;
  if (/\.(heic|heif)$/i.test(String(filename || ""))) return true;
  if (bytes.length < 12) return false;
  const box = String.fromCharCode(bytes[4]!, bytes[5]!, bytes[6]!, bytes[7]!);
  if (box !== "ftyp") return false;
  const brand = String.fromCharCode(bytes[8]!, bytes[9]!, bytes[10]!, bytes[11]!);
  return ["heic", "heix", "hevc", "hevx", "mif1", "msf1"].includes(brand);
}

export async function convertHeicToJpeg(bytes: Uint8Array): Promise<Uint8Array> {
  const jpeg = new Uint8Array(await convert({ buffer: bytes, format: "JPEG", quality: 0.88 }));
  if (jpeg[0] !== 0xff || jpeg[1] !== 0xd8) throw new Error("La conversión HEIC no produjo un JPEG.");
  return jpeg;
}
