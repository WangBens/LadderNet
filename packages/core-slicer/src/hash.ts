/**
 * 純 TypeScript 雙 32-bit FNV-1a（輸出 16 字元小寫十六進位，等同 64-bit 指紋）。
 * 零 node:crypto 與零 DOM 依賴，確保 Browser 與 Node.js 產生完全一致的 sliceHash。
 */
export function computeSliceHash(payload: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;

  for (let i = 0; i < payload.length; i += 1) {
    const ch = payload.charCodeAt(i);
    h1 ^= ch & 0xff;
    h1 = Math.imul(h1, 0x01000193);

    h2 ^= ((ch >>> 8) ^ (ch & 0xff)) & 0xff;
    h2 = Math.imul(h2, 0x01000193);
  }

  // 額外雪崩混合（Murmur3 finalizer）提升分布均勻度
  h1 ^= h1 >>> 16;
  h1 = Math.imul(h1, 0x85ebca6b);
  h1 ^= h1 >>> 13;
  h1 = Math.imul(h1, 0xc2b2ae35);
  h1 ^= h1 >>> 16;

  h2 ^= h2 >>> 16;
  h2 = Math.imul(h2, 0x85ebca6b);
  h2 ^= h2 >>> 13;
  h2 = Math.imul(h2, 0xc2b2ae35);
  h2 ^= h2 >>> 16;

  const hex1 = (h1 >>> 0).toString(16).padStart(8, '0');
  const hex2 = (h2 >>> 0).toString(16).padStart(8, '0');
  return `${hex1}${hex2}`;
}
