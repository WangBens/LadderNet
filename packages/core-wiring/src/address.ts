const OCTAL_IO_PATTERN = /^([XY])([0-7]+)$/;
const MAX_OCTAL_IO_VALUE = 0o37; // X0~X37, Y0~Y37

/**
 * 驗證並正規化三菱 FX 八進位 I/O 位址（X0~X37、Y0~Y37）。
 * 支援前導零（如 X000 -> X0、X010 -> X10），嚴格拒絕 X8、X9、Y8、Y9、X40 等非法位址。
 */
export function normalizeOctalAddress(
  addr: string,
  expectedPrefix?: 'X' | 'Y',
): string | null {
  const match = OCTAL_IO_PATTERN.exec(addr);
  if (!match) {
    return null;
  }

  const prefix = match[1] as 'X' | 'Y';
  const rawDigits = match[2];
  if (rawDigits === undefined) {
    return null;
  }

  if (expectedPrefix !== undefined && prefix !== expectedPrefix) {
    return null;
  }

  const stripped = rawDigits.replace(/^0+/, '') || '0';
  const numericValue = Number.parseInt(stripped, 8);
  if (Number.isNaN(numericValue) || numericValue < 0 || numericValue > MAX_OCTAL_IO_VALUE) {
    return null;
  }

  return `${prefix}${stripped}`;
}

/**
 * 檢查位址是否為合法的三菱 FX 八進位輸入/輸出位址（X0~X37 或 Y0~Y37）。
 */
export function isValidOctalAddress(
  addr: string,
  expectedPrefix?: 'X' | 'Y',
): boolean {
  return normalizeOctalAddress(addr, expectedPrefix) !== null;
}
