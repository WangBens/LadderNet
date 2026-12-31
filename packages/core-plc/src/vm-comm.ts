import {
  MAX_D_GENERAL,
  toInt16,
} from './devices.js';
import type {
  ModbusSlaveDevice,
  PlcCommChannelStatus,
  PlcMemory,
} from './types.js';
import {
  readInt16D,
  readWordSource,
  writeInt16D,
  type CompiledVmInstruction,
} from './vm-math.js';

/** 確定性 RTC 基準：2026-01-01 08:00:00（星期四, dow=4），純整數運算零系統時鐘依賴 */
const RTC_BASE_HOUR = 8;
const RTC_BASE_YEAR_2DIGIT = 26;
const RTC_BASE_MONTH = 1;
const RTC_BASE_DAY = 1;
const RTC_BASE_DOW = 4; // 0=日..6=六

export interface PlcCommRuntime {
  /** 外部指撥開關目前設定數值（0..9999，預設 0） */
  dswValue: number;
  /** 是否已收到實體接線層注入之 commChannel 狀態 */
  hasExternalCommWiring: boolean;
  commStatus: PlcCommChannelStatus;
  /** 已註冊之零 DOM Modbus RTU 從站（以 stationId 為鍵） */
  modbusSlaves: Map<number, ModbusSlaveDevice>;
  /** 本次 M8029 是否由 ADPRW 置位（與軸定位 ownsM8029 完全隔離） */
  adprwOwnsM8029: boolean;
  /** 本掃描是否有 ADPRW 指令被驅動執行 */
  adprwDrivenThisScan: boolean;
}

export function createCommRuntime(): PlcCommRuntime {
  return {
    dswValue: 0,
    hasExternalCommWiring: false,
    commStatus: {
      modulePowered: true,
      rs485Connected: true,
      polarityReversed: false,
      dswWired: true,
      dswDataStartX: null,
      dswStrobeStartY: null,
    },
    modbusSlaves: new Map<number, ModbusSlaveDevice>(),
    adprwOwnsM8029: false,
    adprwDrivenThisScan: false,
  };
}

/**
 * 確定性同步 FX3U 內部即時鐘特殊暫存器 D8013–D8019（純算術，零系統時鐘依賴）：
 * - D8013: 秒 (0..59)
 * - D8014: 分 (0..59)
 * - D8015: 時 (0..23)
 * - D8016: 日 (1..31)
 * - D8017: 月 (1..12)
 * - D8018: 年 (00..99)
 * - D8019: 星期 (0=日..6=六)
 */
export function rtcClockToElapsedMs(hour: number, minute: number, second: number): number {
  const h = ((Math.trunc(hour) % 24) + 24) % 24;
  const m = ((Math.trunc(minute) % 60) + 60) % 60;
  const s = ((Math.trunc(second) % 60) + 60) % 60;
  const targetSec = h * 3600 + m * 60 + s;
  const baseSec = RTC_BASE_HOUR * 3600;
  const offsetSec = targetSec >= baseSec ? targetSec - baseSec : 86400 + targetSec - baseSec;
  return offsetSec * 1000;
}

export function syncRtcRegisters(mem: PlcMemory, rtcElapsedMs: number): void {
  const safeMs = Number.isFinite(rtcElapsedMs) && rtcElapsedMs > 0 ? rtcElapsedMs : 0;
  mem.rtcElapsedMs = safeMs;
  const totalSec = Math.floor(safeMs / 1000) + RTC_BASE_HOUR * 3600;
  const sec = totalSec % 60;
  const totalMin = Math.floor(totalSec / 60);
  const min = totalMin % 60;
  const totalHours = Math.floor(totalMin / 60);
  const hour = totalHours % 24;
  const daysOffset = Math.floor(totalHours / 24);
  const day = RTC_BASE_DAY + (daysOffset % 28);
  const dow = (RTC_BASE_DOW + daysOffset) % 7;

  mem.D[8013] = sec;
  mem.D[8014] = min;
  mem.D[8015] = hour;
  mem.D[8016] = day;
  mem.D[8017] = RTC_BASE_MONTH;
  mem.D[8018] = RTC_BASE_YEAR_2DIGIT;
  mem.D[8019] = dow;
}

const FX_BAUD_NIBBLE_MAP: Readonly<Record<number, number>> = {
  0x7: 4800,
  0x8: 9600,
  0x9: 19200,
  0xa: 38400,
  0xb: 57600,
};

export interface ParsedFxCommChannel {
  channel: 1 | 2;
  baudRate: number;
  isModbusRtuMaster: boolean;
  isRs485: boolean;
}

/**
 * 解析 FX3U 通訊設定暫存器（優先檢核 CH2 D8420/D8421，向下相容 CH1 D8400/D8401）：
 * - D8420 (例 H1091): b12=1 (RS-485), b4..b7=1001 (19200 bps)
 * - D8421 (例 H1): b0=1 (MODBUS), b4=0 (Master 主站), b8=0 (RTU 模式)
 */
export function parseFxModbusMasterConfig(mem: PlcMemory): ParsedFxCommChannel | null {
  const candidates: Array<{ ch: 1 | 2; fmtReg: number; protoReg: number }> = [
    { ch: 2, fmtReg: 8420, protoReg: 8421 },
    { ch: 1, fmtReg: 8400, protoReg: 8401 },
  ];

  for (const c of candidates) {
    const fmt = readInt16D(mem, c.fmtReg) & 0xffff;
    const proto = readInt16D(mem, c.protoReg) & 0xffff;
    if (fmt === 0 && proto === 0) continue;

    // b0=1 (MODBUS), b4=0 (Master), b8=0 (RTU)
    const isModbusRtuMaster = (proto & 0x0111) === 0x0001;
    const isRs485 = (fmt & 0x1000) !== 0;
    const baudNibble = (fmt >>> 4) & 0x0f;
    const baudRate = FX_BAUD_NIBBLE_MAP[baudNibble] ?? 0;

    if (isModbusRtuMaster && isRs485 && baudRate > 0) {
      return {
        channel: c.ch,
        baudRate,
        isModbusRtuMaster: true,
        isRs485: true,
      };
    }
  }
  return null;
}

/**
 * 執行 DSW (FNC 72) 四位數 BCD 指撥開關讀取：
 * - 驗證外部指撥接線（若已由 core-wiring 注入）：確認資料起點 X 與選位起點 Y 與指令參數一致；
 * - 寫入 0..9999（4 位整數）至目標資料暫存器 D2（K2 則同步將高組寫入 D2+1）。
 */
export function executeDswInstruction(
  mem: PlcMemory,
  inst: CompiledVmInstruction,
  top: boolean,
  comm: PlcCommRuntime,
): void {
  if (!top) return;
  const dest = inst.target!;
  const groups = inst.preset === 2 ? 2 : 1;

  if (comm.hasExternalCommWiring) {
    const st = comm.commStatus;
    const expectedX = inst.dswInputStart?.normalized ?? null;
    const expectedY = inst.dswStrobeStart?.normalized ?? null;
    const wiringMatches =
      st.dswWired &&
      (st.dswDataStartX === null || st.dswDataStartX === expectedX) &&
      (st.dswStrobeStartY === null || st.dswStrobeStartY === expectedY);
    if (!wiringMatches) {
      writeInt16D(mem, dest.value, 0);
      if (groups === 2 && dest.value + 1 <= MAX_D_GENERAL) {
        writeInt16D(mem, dest.value + 1, 0);
      }
      return;
    }
  }

  const clamped = Math.max(0, Math.min(9999, Math.trunc(comm.dswValue)));
  writeInt16D(mem, dest.value, clamped);
  if (groups === 2 && dest.value + 1 <= MAX_D_GENERAL) {
    writeInt16D(mem, dest.value + 1, 0);
  }
}

/**
 * 執行 ADPRW (FNC 276) MODBUS RTU 主站讀寫：
 * - 驗證 D8420/D8421（或 D8400/D8401）設定為 MODBUS RTU 主站與鮑率；
 * - 驗證實體 RS-485 迴路（受電、已連線、D+/D- 未反接）；
 * - 支援功能碼 H3/K3（讀保持暫存器 1..125 words）與 H6/K6（寫入單一暫存器）；
 * - 成功時置位 M8029（且獨立標記 adprwOwnsM8029）；失敗時清除 M8029 並不覆寫目標暫存器。
 */
export function executeAdprwInstruction(
  mem: PlcMemory,
  inst: CompiledVmInstruction,
  top: boolean,
  comm: PlcCommRuntime,
): void {
  if (!top) return;
  comm.adprwDrivenThisScan = true;

  const fail = (): void => {
    if (comm.adprwOwnsM8029) {
      mem.M[8029] = false;
      comm.adprwOwnsM8029 = false;
    }
  };

  // 1. 檢核實體 RS-485 接線健康（受電、已接線且極性正確）
  if (comm.hasExternalCommWiring) {
    const st = comm.commStatus;
    if (!st.modulePowered || !st.rs485Connected || st.polarityReversed) {
      fail();
      return;
    }
  }

  // 2. 檢核 PLC MODBUS RTU 主站通訊參數（D8420/D8421 或 D8400/D8401）
  const cfg = parseFxModbusMasterConfig(mem);
  if (cfg === null) {
    fail();
    return;
  }

  const station = readWordSource(mem, inst.cmpS1!, false) & 0xffff;
  const funcCode = readWordSource(mem, inst.cmpS2!, false) & 0xffff;
  const modbusAddr = readWordSource(mem, inst.cmpS3!, false) & 0xffff;
  const count = readWordSource(mem, inst.cmpS4!, false) & 0xffff;
  const dest = inst.target!;

  // 3. 讀取保持暫存器（H3 / K3）
  if (funcCode === 0x03) {
    if (count < 1 || count > 125 || dest.value + count - 1 > MAX_D_GENERAL) {
      fail();
      return;
    }
    const slave = comm.modbusSlaves.get(station);
    if (slave === undefined || slave.baudRate !== cfg.baudRate) {
      fail();
      return;
    }
    const words = slave.readHoldingRegisters(modbusAddr, count);
    if (words === null || words.length < count) {
      fail();
      return;
    }
    for (let i = 0; i < count; i += 1) {
      writeInt16D(mem, dest.value + i, toInt16(words[i] ?? 0));
    }
    mem.M[8029] = true;
    comm.adprwOwnsM8029 = true;
    return;
  }

  // 4. 寫入單一暫存器（H6 / K6）
  if (funcCode === 0x06) {
    const valToWrite = readInt16D(mem, dest.value) & 0xffff;
    if (station === 0) {
      // 廣播寫入所有同鮑率從站
      let anyWritten = false;
      for (const slave of comm.modbusSlaves.values()) {
        if (slave.baudRate === cfg.baudRate && slave.writeSingleRegister(modbusAddr, valToWrite)) {
          anyWritten = true;
        }
      }
      if (!anyWritten) {
        fail();
        return;
      }
      mem.M[8029] = true;
      comm.adprwOwnsM8029 = true;
      return;
    }

    const slave = comm.modbusSlaves.get(station);
    if (slave === undefined || slave.baudRate !== cfg.baudRate) {
      fail();
      return;
    }
    if (!slave.writeSingleRegister(modbusAddr, valToWrite)) {
      fail();
      return;
    }
    mem.M[8029] = true;
    comm.adprwOwnsM8029 = true;
    return;
  }

  fail();
}
