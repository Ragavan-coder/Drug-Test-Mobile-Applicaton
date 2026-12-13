import * as FileSystem from 'expo-file-system/legacy';
import * as Crypto from 'expo-crypto';

export const b64ToBytes = (b64: string): Uint8Array<ArrayBuffer> => {
  const bin = globalThis.atob(b64); const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i); return out;
};
export const toHex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
export const sha256Bytes = async (b: Uint8Array<ArrayBuffer>) => toHex(await Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, b));
export async function readFileBytes(uri: string) {
  return b64ToBytes(await FileSystem.readAsStringAsync(uri, { encoding: FileSystem.EncodingType.Base64 }));
}
export const sha256File = async (uri: string) => sha256Bytes(await readFileBytes(uri));
export const sha256Text = async (t: string) => Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, t);
