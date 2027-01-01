import type {
  PhysicalActionType,
  PlantModel,
  Q4ControlInputs,
  Q4Cos4Position,
  Q4LoadsState,
  Q4PlantSnapshot,
} from './types.js';

/** 秤重系統最大滿量程（kg） */
export const Q4_MAX_WEIGHT_KG = 200.0;
/** VR 滿量程旋轉圈數（順時針 3 圈 = 200.0 kg） */
export const Q4_VR_MAX_TURNS = 3.0;
/** 下料電動機 M1 運轉進料速率（kg/s） */
export const Q4_FILL_RATE_KG_PER_SEC = 20.0;
/** 出料氣壓缸電磁閥 MC2 開閘排料速率（kg/s） */
export const Q4_DISCHARGE_RATE_KG_PER_SEC = 25.0;
/** FBs-1HLC5 滿量程顯示值（42307 校正滿刻度預設 20000 → 200.0 kg） */
export const Q4_LOADCELL_FULL_SCALE = 20000;
/** 預設 4 位 BCD 指撥設定值（100.0 kg = 1000） */
export const Q4_DEFAULT_DSW_VALUE = 1000;

/** 結構上完全相容 @laddernet/core-plc 之 ModbusSlaveDevice 介面（純 TS 零跨套件循環依賴） */
export interface Q4ModbusSlaveDevice {
  readonly stationId: number;
  readonly baudRate: number;
  readHoldingRegisters(startAddr: number, count: number): number[] | null;
  writeSingleRegister(addr: number, value: number): boolean;
}

/**
 * 01300 第一站第四題「粉料秤重控制系統」純 TypeScript 物理機台模型：
 * - 儲料桶三段位準（LT1–LT3 / COS1–COS3，1=滿位 ON、2=空位 OFF）
 * - 計量桶重量（0.0..200.0 kg，支援 M1 自動下料 20kg/s、MC2 自動出料 25kg/s 與 VR 模擬器直調）
 * - 內建永宏 FBs-1HLC5 秤重模組 Modbus RTU 從站（站號 1、19200 bps、42307/K2306 2-word 輸出 weightKg×100）
 * - 出料閘門限位 LS-G (COS5)：預設機械連動 (!MC2)，並支援 FORCE_LS_G 強制覆寫（驗證閘門未關妥連鎖）
 * - 4 位 BCD 指撥開關（0000..9999，預設 1000 = 100.0 kg）
 * - 嚴格純 TS、無 DOM、不感知任何 PLC X/Y 位址。
 */
export class Q4PlantModel implements PlantModel<Q4PlantSnapshot> {
  private controls: Q4ControlInputs;
  private loads: Q4LoadsState;
  private weightKg: number;
  private gateClosed: boolean;
  private m1AngleDeg: number;
  private readonly customModbusRegs = new Map<number, number>();
  private readonly modbusSlave: Q4ModbusSlaveDevice;

  constructor() {
    this.controls = this.createDefaultControls();
    this.loads = this.createDefaultLoads();
    this.weightKg = 0;
    this.gateClosed = true;
    this.m1AngleDeg = 0;
    this.modbusSlave = this.buildFbs1Hlc5Slave();
  }

  private createDefaultControls(): Q4ControlInputs {
    return {
      nfbOn: true,
      lt1Full: true,
      lt2Full: true,
      lt3Full: true,
      cos4Position: '1',
      pb1Pressed: false,
      pb2Pressed: false,
      pb3Pressed: false,
      pb4EmsLatched: false,
      thTripped: false,
      dswValue: Q4_DEFAULT_DSW_VALUE,
      forceLsGClosed: null,
    };
  }

  private createDefaultLoads(): Q4LoadsState {
    return {
      MC1: false,
      MC2: false,
      PL1: false,
      PL2: false,
      PL3: false,
      BZ: false,
    };
  }

  private buildFbs1Hlc5Slave(): Q4ModbusSlaveDevice {
    const self = this;
    return {
      stationId: 1,
      baudRate: 19200,
      readHoldingRegisters(startAddr: number, count: number): number[] | null {
        if (count < 1 || count > 125) return null;
        // 42307 顯示值 (K2306)、42309 毛重 (K2308)、42311 淨重 (K2310)：
        // 標準為 2-word 32-bit（預設滿量程 20000 ≤ 32767，實務考場亦相容 1-word 讀法）
        if (
          (startAddr === 2306 || startAddr === 2308 || startAddr === 2310) &&
          (count === 1 || count === 2)
        ) {
          const raw = self.getLoadCellRawValue();
          return count === 1
            ? [raw & 0xffff]
            : [raw & 0xffff, (raw >>> 16) & 0xffff];
        }
        // 42567 校正滿量程值（預設 20000，2-word）
        if (startAddr === 2566 && count === 2) {
          const fs = Q4_LOADCELL_FULL_SCALE;
          return [fs & 0xffff, (fs >>> 16) & 0xffff];
        }
        // 41025 站號 (K1024 = 1)、41026 鮑率代碼 (K1025 = 1 表示 19200)
        if (startAddr === 1024 && count === 1) return [1];
        if (startAddr === 1025 && count === 1) return [1];

        const out: number[] = [];
        for (let i = 0; i < count; i += 1) {
          const reg = startAddr + i;
          if (!self.customModbusRegs.has(reg)) return null;
          out.push(self.customModbusRegs.get(reg)! & 0xffff);
        }
        return out;
      },
      writeSingleRegister(addr: number, value: number): boolean {
        self.customModbusRegs.set(addr, value & 0xffff);
        return true;
      },
    };
  }

  public getLoadCellRawValue(): number {
    return Math.max(
      0,
      Math.min(Q4_LOADCELL_FULL_SCALE, Math.round(this.weightKg * 100)),
    );
  }

  public getModbusSlave(): Q4ModbusSlaveDevice {
    return this.modbusSlave;
  }

  public getDswValue(): number {
    return this.controls.dswValue;
  }

  public isMainPowerOn(): boolean {
    return this.controls.nfbOn;
  }

  public reset(): void {
    this.controls = this.createDefaultControls();
    this.loads = this.createDefaultLoads();
    this.weightKg = 0;
    this.gateClosed = true;
    this.m1AngleDeg = 0;
    this.customModbusRegs.clear();
  }

  private recomputeGateClosed(): void {
    if (this.controls.forceLsGClosed !== null) {
      this.gateClosed = this.controls.forceLsGClosed;
    } else {
      // MC2 激磁開啟出料閘門（LS-G 未動作 = false）；MC2 斷電關閉閘門（LS-G 動作 = true）
      this.gateClosed = !(this.controls.nfbOn && this.loads.MC2);
    }
  }

  public applyAction(
    action: PhysicalActionType,
    target: string,
    value?: string | boolean | number,
  ): void {
    const key = target.trim().toUpperCase();

    if (action === 'SET_DSW') {
      const num = typeof value === 'number' ? value : Number(value);
      if (Number.isFinite(num)) {
        this.controls.dswValue = Math.max(0, Math.min(9999, Math.round(num)));
      }
      return;
    }

    if (action === 'SET_WEIGHT') {
      const num = typeof value === 'number' ? value : Number(value);
      if (Number.isFinite(num)) {
        if (key === 'VR_TURNS') {
          const kg = (num / Q4_VR_MAX_TURNS) * Q4_MAX_WEIGHT_KG;
          this.weightKg = Math.max(0, Math.min(Q4_MAX_WEIGHT_KG, kg));
        } else {
          this.weightKg = Math.max(0, Math.min(Q4_MAX_WEIGHT_KG, num));
        }
      }
      return;
    }

    switch (action) {
      case 'PRESS': {
        if (key === 'PB1') this.controls.pb1Pressed = true;
        else if (key === 'PB2') this.controls.pb2Pressed = true;
        else if (key === 'PB3') this.controls.pb3Pressed = true;
        else if (key === 'PB4' || key === 'EMS' || key === 'EMO') {
          this.controls.pb4EmsLatched = true;
        }
        return;
      }
      case 'RELEASE': {
        if (key === 'PB1') this.controls.pb1Pressed = false;
        else if (key === 'PB2') this.controls.pb2Pressed = false;
        else if (key === 'PB3') this.controls.pb3Pressed = false;
        else if (key === 'PB4' || key === 'EMS' || key === 'EMO') {
          this.controls.pb4EmsLatched = false;
        }
        return;
      }
      case 'TRIP': {
        if (key === 'TH' || key === 'TH1') this.controls.thTripped = true;
        else if (key === 'PB4' || key === 'EMS' || key === 'EMO') {
          this.controls.pb4EmsLatched = true;
        }
        return;
      }
      case 'RESET': {
        if (key === 'TH' || key === 'TH1') this.controls.thTripped = false;
        else if (key === 'PB4' || key === 'EMS' || key === 'EMO') {
          this.controls.pb4EmsLatched = false;
        }
        return;
      }
      case 'SET_SWITCH': {
        if (key === 'NFB') {
          this.controls.nfbOn = value === true || value === 'ON' || value === '1';
          this.recomputeGateClosed();
        } else if (key === 'LT1' || key === 'COS1') {
          this.controls.lt1Full = value === true || value === '1' || value === 'FULL';
        } else if (key === 'LT2' || key === 'COS2') {
          this.controls.lt2Full = value === true || value === '1' || value === 'FULL';
        } else if (key === 'LT3' || key === 'COS3') {
          this.controls.lt3Full = value === true || value === '1' || value === 'FULL';
        } else if (key === 'COS4') {
          const v = String(value);
          if (v === '0' || v === '1' || v === '2') {
            this.controls.cos4Position = v as Q4Cos4Position;
          }
        } else if (key === 'FORCE_LS_G' || key === 'LS_G' || key === 'LS-G' || key === 'COS5') {
          if (value === 'AUTO' || value === '' || value === undefined) {
            this.controls.forceLsGClosed = null;
          } else {
            this.controls.forceLsGClosed =
              value === true || value === '1' || value === 'CLOSED' || value === 'ACTUATED';
          }
          this.recomputeGateClosed();
        }
        return;
      }
      default:
        return;
    }
  }

  public getPhysicalInputs(): Record<string, boolean> {
    return {
      NFB: this.controls.nfbOn,
      LT1: this.controls.lt1Full,
      COS1: this.controls.lt1Full,
      LT2: this.controls.lt2Full,
      COS2: this.controls.lt2Full,
      LT3: this.controls.lt3Full,
      COS3: this.controls.lt3Full,
      COS4_1: this.controls.cos4Position === '1',
      COS4_2: this.controls.cos4Position === '2',
      /** 定錨 1：gateClosed=true 代表閘門關閉（LS-G 動作）；搭配黃金接線 NC 接點即對齊講義 /X5=關、X5=開 */
      COS5: this.gateClosed,
      LS_G: this.gateClosed,
      PB1: this.controls.pb1Pressed,
      PB2: this.controls.pb2Pressed,
      PB3: this.controls.pb3Pressed,
      PB4: this.controls.pb4EmsLatched,
      EMS: this.controls.pb4EmsLatched,
      TH: this.controls.thTripped,
      TH1: this.controls.thTripped,
      MC1: this.controls.nfbOn && this.loads.MC1,
      MC2: this.controls.nfbOn && this.loads.MC2,
    };
  }

  public syncContactorFeedback(plantLoads: Record<string, boolean>): boolean {
    const prevMc1 = this.loads.MC1;
    const prevMc2 = this.loads.MC2;
    const prevGate = this.gateClosed;

    const nextMc1 = this.controls.nfbOn && Boolean(plantLoads.MC1);
    const nextMc2 = this.controls.nfbOn && Boolean(plantLoads.MC2);

    this.loads.MC1 = nextMc1;
    this.loads.MC2 = nextMc2;
    this.recomputeGateClosed();

    return prevMc1 !== nextMc1 || prevMc2 !== nextMc2 || prevGate !== this.gateClosed;
  }

  public stepPhysics(plantLoads: Record<string, boolean>, dtMs: number): void {
    const safeDtMs = Number.isFinite(dtMs) && dtMs > 0 ? dtMs : 0;
    const dtSec = safeDtMs / 1000;

    if (!this.controls.nfbOn) {
      this.loads = this.createDefaultLoads();
      this.recomputeGateClosed();
      return;
    }

    this.loads = {
      MC1: Boolean(plantLoads.MC1),
      MC2: Boolean(plantLoads.MC2),
      PL1: Boolean(plantLoads.PL1),
      PL2: Boolean(plantLoads.PL2),
      PL3: Boolean(plantLoads.PL3),
      BZ: Boolean(plantLoads.BZ),
    };
    this.recomputeGateClosed();

    // M1 下料電動機運轉（未過載）→ 進料 20 kg/s
    const m1Running = this.loads.MC1 && !this.controls.thTripped;
    if (m1Running && dtSec > 0) {
      this.weightKg = Math.min(
        Q4_MAX_WEIGHT_KG,
        this.weightKg + Q4_FILL_RATE_KG_PER_SEC * dtSec,
      );
      this.m1AngleDeg = (this.m1AngleDeg + 360 * dtSec) % 360;
    }

    // MC2 出料氣壓缸電磁閥動作（開閘）→ 排料 25 kg/s
    if (this.loads.MC2 && dtSec > 0) {
      this.weightKg = Math.max(
        0,
        this.weightKg - Q4_DISCHARGE_RATE_KG_PER_SEC * dtSec,
      );
    }
  }

  public getSnapshot(): Q4PlantSnapshot {
    const m1Running = this.controls.nfbOn && this.loads.MC1 && !this.controls.thTripped;
    const roundedWeight = Math.round(this.weightKg * 100) / 100;
    const vrTurns =
      Math.round(((roundedWeight / Q4_MAX_WEIGHT_KG) * Q4_VR_MAX_TURNS) * 1000) / 1000;

    return {
      controls: { ...this.controls },
      loads: { ...this.loads },
      weightKg: roundedWeight,
      vrTurns,
      loadCellRaw: this.getLoadCellRawValue(),
      gateClosed: this.gateClosed,
      m1Running,
      m1AngleDeg: this.m1AngleDeg,
    };
  }
}
