import crypto from "node:crypto";
const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
function decode(s: string) {
  let bits = 0, value = 0; const out: number[] = [];
  for (const c of s) {
    const n = alphabet.indexOf(c); if (n < 0) throw new Error("Invalid secret");
    value = (value << 5) | n; bits += 5;
    if (bits >= 8) { bits -= 8; out.push((value >>> bits) & 255); }
  }
  return Buffer.from(out);
}
export function matchingStep(secret: string, code: string, now = Date.now()): number | null {
  if (!/^\d{6}$/.test(code)) return null;
  const current = Math.floor(now / 30000);
  for (const step of [current, current - 1, current + 1]) {
    const counter = Buffer.alloc(8); counter.writeBigUInt64BE(BigInt(step));
    const digest = crypto.createHmac("sha1", decode(secret)).update(counter).digest();
    const offset = digest[19] & 15;
    const value = (digest.readUInt32BE(offset) & 0x7fffffff) % 1000000;
    if (crypto.timingSafeEqual(Buffer.from(String(value).padStart(6, "0")), Buffer.from(code))) return step;
  }
  return null;
}
