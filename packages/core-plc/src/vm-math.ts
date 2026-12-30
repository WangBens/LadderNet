import {
  getTimerSpec,
  HSC_COUNTERS,
  toInt16,
  toInt32,
  type ParsedCmpSource,
  type ParsedDevice,
} from './devices.js';
import {
  VmRuntimeError,
  type PlcInstruction,
  type PlcMemory,
} from './types.js';

export interface CompiledVmInstruction {
  step: number;
  rungIndex: number;
  op: PlcInstruction['op'];
  target?: ParsedDevice;
  targetBitKey?: string;
  preset?: number;
  presetReg?: ParsedDevice;
  zrstTargets?: ParsedDevice[];
  cmpS1?: ParsedCmpSource;
  cmpS2?: ParsedCmpSource;
  cmpS3?: ParsedCmpSource;
  cmpS4?: ParsedCmpSource;
  cmpDests?: [ParsedDevice, ParsedDevice, ParsedDevice];
  dswInputStart?: ParsedDevice;
  dswStrobeStart?: ParsedDevice;
  is32Bit?: boolean;
  posAxis?: 1 | 2;
  dirTarget?: ParsedDevice;
}

export function readInt16D(mem: PlcMemory, index: number): number {
  return toInt16(mem.D[index] ?? 0);
}

export function readInt32D(mem: PlcMemory, index: number): number {
  const low = (mem.D[index] ?? 0) & 0xffff;
  const high = (mem.D[index + 1] ?? 0) & 0xffff;
  return (low | (high << 16)) | 0;
}

export function writeInt16D(mem: PlcMemory, index: number, value: number): void {
  mem.D[index] = toInt16(value);
}

export function writeInt32D(mem: PlcMemory, index: number, value: number): void {
  const i32 = toInt32(value);
  mem.D[index] = toInt16(i32 & 0xffff);
  mem.D[index + 1] = toInt16((i32 >>> 16) & 0xffff);
}

export function readWordSource(
  mem: PlcMemory,
  src: ParsedCmpSource,
  is32Bit: boolean,
): number {
  if (src.kind === 'CONST') {
    return is32Bit ? toInt32(src.value) : toInt16(src.value);
  }
  const dev = src.device;
  switch (dev.family) {
    case 'C': {
      const acc = mem.C[dev.value]?.acc ?? 0;
      return is32Bit || HSC_COUNTERS.has(dev.value) ? toInt32(acc) : toInt16(acc);
    }
    case 'T': {
      const t = mem.T[dev.value];
      if (t === undefined) return 0;
      const ticks = Math.floor(t.accMs / getTimerSpec(dev.value).unitMs);
      return is32Bit ? toInt32(ticks) : toInt16(ticks);
    }
    case 'D':
      return is32Bit ? readInt32D(mem, dev.value) : readInt16D(mem, dev.value);
    case 'Z':
      return toInt16(mem.Z?.[dev.value] ?? 0);
    default:
      return 0;
  }
}

export function writeWordDest(
  mem: PlcMemory,
  dev: ParsedDevice,
  value: number,
  is32Bit: boolean,
): void {
  if (dev.family === 'Z') {
    if (mem.Z === undefined) mem.Z = {};
    mem.Z[dev.value] = toInt16(value);
    return;
  }
  if (dev.family === 'D') {
    if (is32Bit) {
      writeInt32D(mem, dev.value, value);
    } else {
      writeInt16D(mem, dev.value, value);
    }
    return;
  }
  throw new VmRuntimeError(`不允許數值寫入軟元件 ${dev.normalized}`);
}

export function evaluateContactComparison(
  mem: PlcMemory,
  inst: CompiledVmInstruction,
): boolean {
  const is32 = inst.is32Bit === true;
  const v1 = readWordSource(mem, inst.cmpS1!, is32);
  const v2 = readWordSource(mem, inst.cmpS2!, is32);
  const suffix = inst.op.slice(inst.op.indexOf('_') + 1);
  if (suffix === 'EQ') return v1 === v2;
  if (suffix === 'NE') return v1 !== v2;
  if (suffix === 'GT') return v1 > v2;
  if (suffix === 'GE') return v1 >= v2;
  if (suffix === 'LT') return v1 < v2;
  return v1 <= v2;
}

export function executeMovInstruction(
  mem: PlcMemory,
  inst: CompiledVmInstruction,
  top: boolean,
): void {
  const isPulse = inst.op.endsWith('P');
  let fire = top;
  if (isPulse) {
    const prev = mem.edgePrev[inst.step] ?? false;
    fire = !prev && top;
    mem.edgePrev[inst.step] = top;
  }
  if (!fire) return;
  const is32 = inst.is32Bit === true;
  const val = readWordSource(mem, inst.cmpS1!, is32);
  writeWordDest(mem, inst.target!, val, is32);
}

export function executeMathInstruction(
  mem: PlcMemory,
  inst: CompiledVmInstruction,
  top: boolean,
): void {
  const op = inst.op;
  const isPulse = op.endsWith('P');
  let fire = top;
  if (isPulse) {
    const prev = mem.edgePrev[inst.step] ?? false;
    fire = !prev && top;
    mem.edgePrev[inst.step] = top;
  }
  if (!fire) return;

  const is32 = inst.is32Bit === true;
  const v1 = readWordSource(mem, inst.cmpS1!, is32);
  const v2 = readWordSource(mem, inst.cmpS2!, is32);
  const dest = inst.target!;

  if (op.includes('ADD')) {
    writeWordDest(mem, dest, v1 + v2, is32);
  } else if (op.includes('SUB')) {
    writeWordDest(mem, dest, v1 - v2, is32);
  } else if (op.includes('MUL')) {
    if (is32) {
      // 32×32 → 64-bit 有號乘積：低 32 位存 (D, D+1)，高 32 位存 (D+2, D+3)
      const prod = BigInt(v1) * BigInt(v2);
      const low32 = Number(BigInt.asIntN(32, prod));
      const high32 = Number(BigInt.asIntN(32, prod >> 32n));
      writeInt32D(mem, dest.value, low32);
      writeInt32D(mem, dest.value + 2, high32);
    } else {
      // 16×16 → 32-bit 有號乘積：存 (D, D+1)
      writeInt32D(mem, dest.value, v1 * v2);
    }
  } else if (v2 !== 0) {
    // DIV / DDIV（除數為 0 時安全略過）
    const q = Math.trunc(v1 / v2);
    const r = v1 - q * v2;
    if (is32) {
      // 嚴守三菱 FX 手冊：DDIV 商存 (D, D+1)，餘數存 (D+2, D+3)
      writeInt32D(mem, dest.value, q);
      writeInt32D(mem, dest.value + 2, r);
    } else {
      writeInt16D(mem, dest.value, q);
      writeInt16D(mem, dest.value + 1, r);
    }
  }
}

export function executeIncDecInstruction(
  mem: PlcMemory,
  inst: CompiledVmInstruction,
  top: boolean,
): void {
  const op = inst.op;
  const isPulse = op.endsWith('P');
  let fire = top;
  if (isPulse) {
    const prev = mem.edgePrev[inst.step] ?? false;
    fire = !prev && top;
    mem.edgePrev[inst.step] = top;
  }
  if (!fire) return;

  const is32 = inst.is32Bit === true;
  const delta = op.includes('INC') ? 1 : -1;
  const dest = inst.target!;
  if (dest.family === 'Z') {
    const cur = toInt16(mem.Z?.[dest.value] ?? 0);
    writeWordDest(mem, dest, cur + delta, false);
  } else {
    const cur = is32 ? readInt32D(mem, dest.value) : readInt16D(mem, dest.value);
    writeWordDest(mem, dest, cur + delta, is32);
  }
}
