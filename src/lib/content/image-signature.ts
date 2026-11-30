const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const JPEG = [0xff, 0xd8, 0xff];

function startsWith(bytes: Uint8Array, signature: number[]): boolean {
  return signature.every((value, index) => bytes[index] === value);
}

/**
 * Verify the declared image MIME type against the file's leading bytes.
 * The browser-provided MIME type alone is not trustworthy.
 */
export function hasValidImageSignature(bytes: Uint8Array, mime: string): boolean {
  if (mime === "image/png") return startsWith(bytes, PNG);
  if (mime === "image/jpeg") return startsWith(bytes, JPEG);
  if (mime === "image/gif") {
    const header = new TextDecoder("ascii").decode(bytes.slice(0, 6));
    return header === "GIF87a" || header === "GIF89a";
  }
  if (mime === "image/webp") {
    if (bytes.length < 12) return false;
    const riff = new TextDecoder("ascii").decode(bytes.slice(0, 4));
    const webp = new TextDecoder("ascii").decode(bytes.slice(8, 12));
    return riff === "RIFF" && webp === "WEBP";
  }
  return false;
}