import { MAX_M_GENERAL, parseDeviceAddress, toInt16 } from './devices.js';
import type { PlcMemory } from './types.js';
import type { PlcVM } from './vm.js';

export type HmiColor = 'GREEN' | 'RED' | 'AMBER' | 'BLUE' | 'GRAY';

export interface HmiPageSpec {
  id: string;
  title: string;
}

export interface HmiAlarmSpec {
  id: string;
  /** 監控位元（例如 M350 左極限、M351 右極限、M354 緊急停機） */
  bit: string;
  message: string;
  severity: 'ALARM' | 'WARNING';
}

export interface HmiTextElement {
  id: string;
  kind: 'TEXT';
  /** 多頁 HMI 所屬頁 ID；省略則顯示於所有頁（或單頁預設） */
  pageId?: string;
  text: string;
  x: number;
  y: number;
  width?: number;
  height?: number;
  fontSize?: number;
  color?: string;
  role?: 'TITLE' | 'CANDIDATE_INFO' | 'LABEL';
}

export interface HmiBitLampElement {
  id: string;
  kind: 'BIT_LAMP';
  pageId?: string;
  /** 黑箱評分與畫面識別代號（例如 PL1..PL6, EMS） */
  targetId: string;
  label: string;
  /** 監控軟元件位址（Y / X / M） */
  device: string;
  offColor: HmiColor;
  onColor: HmiColor;
  offText?: string;
  onText?: string;
  /** 若為 true，當軟元件為 FALSE 時視為動作（例如直接綁定 NC 的 X6 急停接點） */
  invert?: boolean;
  shape?: 'CIRCLE' | 'RECT';
  x: number;
  y: number;
  width?: number;
  height?: number;
}

export interface HmiBitSwitchElement {
  id: string;
  kind: 'BIT_SWITCH';
  pageId?: string;
  /** 黑箱評分與畫面識別代號（例如 PB1, PB2, START, STOP, HOME, SAVE, JOG+, JOG-, MOVE_STEP） */
  targetId: string;
  label: string;
  /** 寫入目標軟元件（嚴格僅限內部輔助繼電器 M0–M1023，禁止綁定實體 X） */
  device: string;
  mode: 'MOMENTARY' | 'TOGGLE';
  offColor: HmiColor;
  onColor: HmiColor;
  shape?: 'RECT' | 'CIRCLE';
  x: number;
  y: number;
  width?: number;
  height?: number;
}

export type HmiSelector3PosBinding =
  | {
      mode: 'PULSE_COUNTER';
      /** 寫入脈波之內部輔助繼電器（例如 M3 -> OUT C0 K3） */
      pulseDevice: string;
      /** 脈衝循環順序（預設 ['1', '0', '2']） */
      cycleOrder: [string, string, string];
    }
  | {
      mode: 'THREE_BIT_DIRECT';
      /** 三個段位各自綁定之內部輔助繼電器（例如 { '1': 'M101', '0': 'M100', '2': 'M102' }） */
      devices: Record<string, string>;
    };

export interface HmiSelector3PosElement {
  id: string;
  kind: 'SELECTOR_3POS';
  pageId?: string;
  /** 黑箱評分與畫面識別代號（例如 COS1） */
  targetId: string;
  label: string;
  positions: [string, string, string];
  initialPosition: string;
  binding: HmiSelector3PosBinding;
  x: number;
  y: number;
  width?: number;
  height?: number;
}

/** Phase 5.1：數值顯示元件（16/32 位元 D 暫存器、小數位數、單位、狀態文字對照與閃爍位元） */
export interface HmiNumericDisplayElement {
  id: string;
  kind: 'NUMERIC_DISPLAY';
  pageId?: string;
  targetId: string;
  label: string;
  register: string;
  is32Bit?: boolean;
  /** 小數位數（例如 0.1 mm → 1；0.1 s → 1；Hz 顯示為 kHz → 3） */
  decimals?: number;
  unit?: string;
  /** 離散數值轉文字對照（例如 D109：0=單步運轉、1=連續運轉、2=定點設定） */
  displayMap?: Record<number, string>;
  /** 閃爍監控位元（例如 M190–M193 控制 A/B/C/D 數值 1Hz 閃爍） */
  blinkBit?: string;
  x: number;
  y: number;
  width?: number;
  height?: number;
}

/** Phase 5.1：數值輸入元件（僅允許寫入一般暫存器 D0–D599） */
export interface HmiNumericInputElement {
  id: string;
  kind: 'NUMERIC_INPUT';
  pageId?: string;
  targetId: string;
  label: string;
  register: string;
  is32Bit?: boolean;
  decimals?: number;
  unit?: string;
  min?: number;
  max?: number;
  /** 預設初始值（選填） */
  defaultValue?: number;
  blinkBit?: string;
  x: number;
  y: number;
  width?: number;
  height?: number;
}

/** Phase 5.1：跨頁切換按鈕元件（由 HMI 自由手動切換頁面，不綁死 COS1） */
export interface HmiPageSwitchElement {
  id: string;
  kind: 'PAGE_SWITCH';
  pageId?: string;
  targetId: string;
  label: string;
  targetPageId: string;
  x: number;
  y: number;
  width?: number;
  height?: number;
}

export type HmiElement =
  | HmiTextElement
  | HmiBitLampElement
  | HmiBitSwitchElement
  | HmiSelector3PosElement
  | HmiNumericDisplayElement
  | HmiNumericInputElement
  | HmiPageSwitchElement;

export interface HmiScreenConfig {
  version: 1;
  questionId: string;
  width: number;
  height: number;
  backgroundColor?: string;
  candidateName: string;
  stationNo: string;
  /** Phase 5.1：多頁 HMI 頁面清單（選填，省略即單頁模式） */
  pages?: HmiPageSpec[];
  /** Phase 5.1：跨頁即時警報彈窗定義（例如 M350 左極限、M351 右極限、M354 緊急停機） */
  alarms?: HmiAlarmSpec[];
  elements: HmiElement[];
}

export interface HmiNumericRuntimeState {
  targetId: string;
  register: string;
  rawValue: number;
  formattedText: string;
  blinking: boolean;
}

export interface HmiAlarmRuntimeState {
  id: string;
  bit: string;
  message: string;
  severity: 'ALARM' | 'WARNING';
  active: boolean;
}

export interface HmiLampRuntimeState {
  targetId: string;
  label: string;
  powered: boolean;
  /** 動作／異常狀態（true = 紅燈動作／異常；false = 綠燈正常／未動作或斷電離線） */
  active: boolean;
  color: HmiColor | 'OFF';
  text: string;
}

export interface HmiRuntimeSnapshot {
  powered: boolean;
  activePageId?: string;
  lamps: Record<string, HmiLampRuntimeState>;
  switches: Record<string, boolean>;
  selectors: Record<string, string>;
  numerics?: Record<string, HmiNumericRuntimeState>;
  alarms?: HmiAlarmRuntimeState[];
}

export interface HmiValidationCheckItem {
  id: string;
  title: string;
  passed: boolean;
  detail: string;
}

export interface HmiValidationResult {
  questionId: string;
  passed: boolean;
  passedCount: number;
  totalCount: number;
  checks: HmiValidationCheckItem[];
}

function readMonitorBit(memory: PlcMemory, rawAddr: string): boolean {
  const parsed = parseDeviceAddress(rawAddr.trim().toUpperCase());
  if (parsed === null) return false;
  switch (parsed.family) {
    case 'X':
      return memory.X[parsed.normalized] ?? false;
    case 'Y':
      return memory.Y[parsed.normalized] ?? false;
    case 'M':
      return memory.M[parsed.value] ?? false;
    case 'S':
      return memory.S[parsed.value] ?? false;
    case 'T':
      return memory.T[parsed.value]?.done ?? false;
    case 'C':
      return memory.C[parsed.value]?.done ?? false;
    case 'D':
    case 'Z':
      return false;
  }
}

function readMonitorRegister(
  memory: PlcMemory,
  rawAddr: string,
  is32Bit: boolean,
): number {
  const parsed = parseDeviceAddress(rawAddr.trim().toUpperCase());
  if (parsed === null || parsed.family !== 'D') return 0;
  if (is32Bit) {
    const low = (memory.D[parsed.value] ?? 0) & 0xffff;
    const high = (memory.D[parsed.value + 1] ?? 0) & 0xffff;
    return (low | (high << 16)) | 0;
  }
  return toInt16(memory.D[parsed.value] ?? 0);
}

function formatNumericValue(
  rawValue: number,
  decimals?: number,
  unit?: string,
  displayMap?: Record<number, string>,
): string {
  if (displayMap !== undefined && displayMap[rawValue] !== undefined) {
    return displayMap[rawValue]!;
  }
  const dec = decimals ?? 0;
  const numStr = dec > 0 ? (rawValue / 10 ** dec).toFixed(dec) : String(rawValue);
  return unit !== undefined && unit !== '' ? `${numStr} ${unit}` : numStr;
}

function isWritableM(rawAddr: string): string | null {
  const parsed = parseDeviceAddress(rawAddr.trim().toUpperCase());
  if (parsed === null || parsed.family !== 'M' || parsed.isSpecial) {
    return null;
  }
  return parsed.normalized;
}

function isReadableLampDevice(rawAddr: string): string | null {
  const parsed = parseDeviceAddress(rawAddr.trim().toUpperCase());
  if (
    parsed === null ||
    (parsed.family !== 'Y' && parsed.family !== 'X' && parsed.family !== 'M')
  ) {
    return null;
  }
  return parsed.normalized;
}

interface PulseSelectorRuntime {
  el: HmiSelector3PosElement;
  pulseDevice: string;
  cycleOrder: [string, string, string];
  /** 目前使用者所選的實體旋鈕位置 */
  desiredPos: string;
  /** PLC 計數器目前已知對應之位置索引（0..2） */
  syncedIndex: number;
  /** 待發送之剩餘脈波次數（每次脈波 = 1 scan ON + 1 scan OFF） */
  pendingPulses: number;
  /** 當前掃描週期脈波相位（true = 本週期輸出 ON、下一週期轉 OFF） */
  pulseHighPhase: boolean;
}

/**
 * 零 DOM 純 TypeScript HMI 執行期橋接器：
 * - 每掃描週期於 vm.step() 之前將 HMI 按鈕與三段切換開關寫入 PLC M 區；
 * - 於 vm.step() 之後讀取 PLC 記憶體反推所有 HMI 指示燈狀態（紅／綠、文字與標準化布林訊號）；
 * - 當 HMI 失電（未接外掛 DC 24V 或 NFB OFF）時強制離線熄滅且所有操作無效。
 */
export class HmiRuntimeBridge {
  private readonly config: HmiScreenConfig;
  private readonly lamps: HmiBitLampElement[];
  private readonly numerics: Array<HmiNumericDisplayElement | HmiNumericInputElement>;
  private readonly switchesByTarget: Map<string, HmiBitSwitchElement>;
  private readonly selectorsByTarget: Map<string, HmiSelector3PosElement>;
  private readonly numericInputsByTarget: Map<string, HmiNumericInputElement>;
  private readonly pageSwitchesByTarget: Map<string, HmiPageSwitchElement>;
  private readonly switchStates: Map<string, boolean>;
  private readonly selectorPositions: Map<string, string>;
  private readonly pulseSelectors: Map<string, PulseSelectorRuntime>;
  private readonly pendingRegisterWrites: Array<{
    register: string;
    value: number;
    is32Bit: boolean;
  }>;
  private activePageId: string | undefined;
  private powered = true;

  constructor(config: HmiScreenConfig) {
    this.config = config;
    this.lamps = [];
    this.numerics = [];
    this.switchesByTarget = new Map();
    this.selectorsByTarget = new Map();
    this.numericInputsByTarget = new Map();
    this.pageSwitchesByTarget = new Map();
    this.switchStates = new Map();
    this.selectorPositions = new Map();
    this.pulseSelectors = new Map();
    this.pendingRegisterWrites = [];
    this.activePageId = config.pages?.[0]?.id;

    for (const el of config.elements) {
      if (el.kind === 'BIT_LAMP') {
        this.lamps.push(el);
      } else if (el.kind === 'BIT_SWITCH') {
        this.switchesByTarget.set(el.targetId, el);
        this.switchStates.set(el.targetId, false);
      } else if (el.kind === 'SELECTOR_3POS') {
        this.selectorsByTarget.set(el.targetId, el);
        this.selectorPositions.set(el.targetId, el.initialPosition);
        if (el.binding.mode === 'PULSE_COUNTER') {
          const initIdx = Math.max(0, el.binding.cycleOrder.indexOf(el.initialPosition));
          this.pulseSelectors.set(el.targetId, {
            el,
            pulseDevice: el.binding.pulseDevice,
            cycleOrder: el.binding.cycleOrder,
            desiredPos: el.initialPosition,
            syncedIndex: 0,
            pendingPulses: initIdx,
            pulseHighPhase: false,
          });
        }
      } else if (el.kind === 'NUMERIC_DISPLAY') {
        this.numerics.push(el);
      } else if (el.kind === 'NUMERIC_INPUT') {
        this.numerics.push(el);
        this.numericInputsByTarget.set(el.targetId, el);
        this.numericInputsByTarget.set(el.register.toUpperCase(), el);
      } else if (el.kind === 'PAGE_SWITCH') {
        this.pageSwitchesByTarget.set(el.targetId, el);
      }
    }
  }

  public getConfig(): HmiScreenConfig {
    return this.config;
  }

  public getActivePageId(): string | undefined {
    return this.activePageId;
  }

  public setActivePageId(pageId: string): void {
    if (!this.powered) return;
    if (this.config.pages?.some((p) => p.id === pageId)) {
      this.activePageId = pageId;
    }
  }

  public queueRegisterWrite(register: string, value: number, is32Bit = false): void {
    if (!this.powered) return;
    this.pendingRegisterWrites.push({
      register: register.trim().toUpperCase(),
      value: Math.trunc(value),
      is32Bit,
    });
  }

  public setPowered(powered: boolean): void {
    this.powered = powered;
    if (!powered) {
      // 斷電時釋放所有暫態按鈕狀態
      for (const [targetId, sw] of this.switchesByTarget.entries()) {
        if (sw.mode === 'MOMENTARY') {
          this.switchStates.set(targetId, false);
        }
      }
    }
  }

  public isPowered(): boolean {
    return this.powered;
  }

  public reset(): void {
    this.powered = true;
    this.activePageId = this.config.pages?.[0]?.id;
    this.pendingRegisterWrites.length = 0;
    for (const targetId of this.switchesByTarget.keys()) {
      this.switchStates.set(targetId, false);
    }
    for (const [targetId, sel] of this.selectorsByTarget.entries()) {
      this.selectorPositions.set(targetId, sel.initialPosition);
      const pulse = this.pulseSelectors.get(targetId);
      if (pulse !== undefined) {
        const initIdx = Math.max(0, pulse.cycleOrder.indexOf(sel.initialPosition));
        pulse.desiredPos = sel.initialPosition;
        pulse.syncedIndex = 0;
        pulse.pendingPulses = initIdx;
        pulse.pulseHighPhase = false;
      }
    }
  }

  /**
   * 當 PLC 執行 NFB OFF → ON 冷重啟時呼叫：
   * C0 計數器已歸零至 cycleOrder[0]，若旋鈕目前位於其他位置則重新排程脈波對齊。
   */
  public onPlcColdRestart(): void {
    for (const pulse of this.pulseSelectors.values()) {
      const desiredIdx = Math.max(0, pulse.cycleOrder.indexOf(pulse.desiredPos));
      pulse.syncedIndex = 0;
      pulse.pendingPulses = desiredIdx;
      pulse.pulseHighPhase = false;
    }
  }

  /**
   * 處理操作者或 Testbench 對 HMI 元件之操作；若目標不屬於本 HMI 則回傳 false。
   */
  public applyAction(
    action:
      | 'PRESS'
      | 'RELEASE'
      | 'SET_SWITCH'
      | 'TRIP'
      | 'RESET'
      | 'SET_REGISTER'
      | 'MPG_TURN'
      | 'SET_SLIDE_POS'
      | 'SET_DSW'
      | 'SET_WEIGHT'
      | 'POWER_CYCLE_OUTAGE',
    target: string,
    value?: string | boolean | number,
  ): boolean {
    if (action === 'SET_REGISTER' && value !== undefined) {
      if (!this.powered) return true;
      const numVal = typeof value === 'number' ? value : Number(value);
      if (!Number.isFinite(numVal)) return true;
      const inputEl =
        this.numericInputsByTarget.get(target) ??
        this.numericInputsByTarget.get(target.toUpperCase());
      if (inputEl !== undefined) {
        const clamped =
          inputEl.min !== undefined || inputEl.max !== undefined
            ? Math.min(
                inputEl.max ?? Infinity,
                Math.max(inputEl.min ?? -Infinity, Math.trunc(numVal)),
              )
            : Math.trunc(numVal);
        this.queueRegisterWrite(inputEl.register, clamped, inputEl.is32Bit === true);
        return true;
      }
      if (/^D[0-9]+$/i.test(target.trim())) {
        this.queueRegisterWrite(target.trim().toUpperCase(), Math.trunc(numVal), false);
        return true;
      }
      return false;
    }

    const pageSw = this.pageSwitchesByTarget.get(target);
    if (pageSw !== undefined) {
      if (this.powered && (action === 'PRESS' || action === 'SET_SWITCH')) {
        this.setActivePageId(pageSw.targetPageId);
      }
      return true;
    }
    if (target === 'HMI_PAGE' && action === 'SET_SWITCH' && typeof value === 'string') {
      this.setActivePageId(value);
      return true;
    }

    const sw = this.switchesByTarget.get(target);
    if (sw !== undefined) {
      if (!this.powered) return true; // HMI 離線時吸收操作但不產生效果
      if (action === 'PRESS') {
        if (sw.mode === 'TOGGLE') {
          this.switchStates.set(target, !(this.switchStates.get(target) ?? false));
        } else {
          this.switchStates.set(target, true);
        }
      } else if (action === 'RELEASE') {
        if (sw.mode === 'MOMENTARY') {
          this.switchStates.set(target, false);
        }
      } else if (action === 'SET_SWITCH') {
        this.switchStates.set(target, Boolean(value));
      }
      return true;
    }

    const sel = this.selectorsByTarget.get(target);
    if (sel !== undefined) {
      if (!this.powered) return true; // HMI 離線時操作無效
      if (action === 'SET_SWITCH' && value !== undefined) {
        const nextPos = String(value);
        if (sel.positions.includes(nextPos)) {
          this.selectorPositions.set(target, nextPos);
          const pulse = this.pulseSelectors.get(target);
          if (pulse !== undefined) {
            const targetIdx = pulse.cycleOrder.indexOf(nextPos);
            if (targetIdx >= 0) {
              const effectiveCurrent = (pulse.syncedIndex + pulse.pendingPulses) % 3;
              const delta = (targetIdx - effectiveCurrent + 3) % 3;
              pulse.desiredPos = nextPos;
              pulse.pendingPulses += delta;
            }
          }
        }
      }
      return true;
    }

    return false;
  }

  /**
   * 掃描前注入：將目前 HMI 按鈕與三段開關狀態寫入 PLC M 區（僅於 HMI 受電時有效）。
   */
  public injectToVm(vm: PlcVM): void {
    if (!this.powered) return;

    while (this.pendingRegisterWrites.length > 0) {
      const req = this.pendingRegisterWrites.shift();
      if (req !== undefined) {
        vm.writeHmiRegister(req.register, req.value, req.is32Bit);
      }
    }

    for (const [targetId, sw] of this.switchesByTarget.entries()) {
      const mAddr = isWritableM(sw.device);
      if (mAddr !== null) {
        vm.writeHmiBit(mAddr, this.switchStates.get(targetId) ?? false);
      }
    }

    for (const [targetId, sel] of this.selectorsByTarget.entries()) {
      if (sel.binding.mode === 'THREE_BIT_DIRECT') {
        const curPos = this.selectorPositions.get(targetId) ?? sel.initialPosition;
        for (const [posKey, rawDev] of Object.entries(sel.binding.devices)) {
          const mAddr = isWritableM(rawDev);
          if (mAddr !== null) {
            vm.writeHmiBit(mAddr, posKey === curPos);
          }
        }
      } else {
        const pulse = this.pulseSelectors.get(targetId);
        if (pulse === undefined) continue;
        const mAddr = isWritableM(pulse.pulseDevice);
        if (mAddr === null) continue;

        if (pulse.pulseHighPhase) {
          // 上一掃描剛送出上升沿 ON，本掃描拉回 OFF 完成一顆脈波
          vm.writeHmiBit(mAddr, false);
          pulse.pulseHighPhase = false;
        } else if (pulse.pendingPulses > 0) {
          vm.writeHmiBit(mAddr, true);
          pulse.pulseHighPhase = true;
          pulse.pendingPulses -= 1;
          pulse.syncedIndex = (pulse.syncedIndex + 1) % 3;
        } else {
          vm.writeHmiBit(mAddr, false);
        }
      }
    }
  }

  /**
   * 掃描後讀取：依 PLC 記憶體計算所有 HMI 指示燈顏色、文字與動作狀態。
   */
  public readSnapshot(memory: PlcMemory | null): HmiRuntimeSnapshot {
    const lamps: Record<string, HmiLampRuntimeState> = {};
    for (const lamp of this.lamps) {
      if (!this.powered || memory === null || memory.powered === false) {
        lamps[lamp.targetId] = {
          targetId: lamp.targetId,
          label: lamp.label,
          powered: false,
          active: false,
          color: 'OFF',
          text: '',
        };
        continue;
      }
      const rawBit = readMonitorBit(memory, lamp.device);
      const active = lamp.invert === true ? !rawBit : rawBit;
      lamps[lamp.targetId] = {
        targetId: lamp.targetId,
        label: lamp.label,
        powered: true,
        active,
        color: active ? lamp.onColor : lamp.offColor,
        text: active ? (lamp.onText ?? lamp.label) : (lamp.offText ?? lamp.label),
      };
    }

    const switches: Record<string, boolean> = {};
    for (const [k, v] of this.switchStates.entries()) {
      switches[k] = this.powered ? v : false;
    }

    const selectors: Record<string, string> = {};
    for (const [k, v] of this.selectorPositions.entries()) {
      selectors[k] = v;
    }

    const snap: HmiRuntimeSnapshot = {
      powered: this.powered,
      lamps,
      switches,
      selectors,
    };

    if (this.activePageId !== undefined) {
      snap.activePageId = this.activePageId;
    }

    if (this.numerics.length > 0) {
      const numerics: Record<string, HmiNumericRuntimeState> = {};
      for (const el of this.numerics) {
        const isOnline = this.powered && memory !== null && memory.powered !== false;
        const rawValue = isOnline
          ? readMonitorRegister(memory, el.register, el.is32Bit === true)
          : 0;
        const blinking =
          isOnline && el.blinkBit !== undefined
            ? readMonitorBit(memory, el.blinkBit)
            : false;
        numerics[el.targetId] = {
          targetId: el.targetId,
          register: el.register,
          rawValue,
          formattedText: isOnline
            ? formatNumericValue(
                rawValue,
                el.decimals,
                el.unit,
                el.kind === 'NUMERIC_DISPLAY' ? el.displayMap : undefined,
              )
            : '---',
          blinking,
        };
      }
      snap.numerics = numerics;
    }

    if (this.config.alarms !== undefined && this.config.alarms.length > 0) {
      const isOnline = this.powered && memory !== null && memory.powered !== false;
      snap.alarms = this.config.alarms.map((a) => ({
        id: a.id,
        bit: a.bit,
        message: a.message,
        severity: a.severity,
        active: isOnline ? readMonitorBit(memory, a.bit) : false,
      }));
    }

    return snap;
  }

  /**
   * 產出標準化布林燈號映象（供黑箱批改器與實體負載合併檢核穩態與 1Hz 閃爍）：
   * true = 紅燈動作／異常；false = 綠燈正常／未動作或 HMI 斷電離線。
   */
  public readCanonicalLampBooleans(memory: PlcMemory | null): Record<string, boolean> {
    const snap = this.readSnapshot(memory);
    const out: Record<string, boolean> = {};
    for (const [targetId, state] of Object.entries(snap.lamps)) {
      out[targetId] = state.powered && state.active;
    }
    return out;
  }
}

const Q2_REQUIRED_LAMPS = ['PL1', 'PL2', 'PL3', 'PL4', 'PL5', 'PL6', 'EMS'] as const;
const Q2_REQUIRED_SWITCHES = ['PB1', 'PB2'] as const;
const Q2_REQUIRED_COS1_POSITIONS = ['1', '0', '2'] as const;

/**
 * 確定性驗證 HMI 畫面組態是否符合官方檢定規範（01300 第二題對齊課本 2-8～2-9）：
 * 1. 7 顆位元指示燈（PL1–PL6, EMS）完整配置且綁定合法 Y/X/M；
 * 2. 2 顆位元按鈕（PB1, PB2）完整配置且僅寫入 M 區（嚴禁寫入實體 X）；
 * 3. 1 顆三段切換開關（COS1：1/0/2）支援 3-Bit 直綁或課本單脈衝模式，且 M 區無衝突；
 * 4. 14 處靜態文字＋應檢人姓名與崗位編號必填；
 * 5. 全頁面按鈕與指示燈皆遵守「未動作綠（GREEN）、動作／異常紅（RED）」配色規則。
 */
export function validateHmiConfig(
  config: HmiScreenConfig,
  questionId = 'q2',
): HmiValidationResult {
  const checks: HmiValidationCheckItem[] = [];

  const lamps = config.elements.filter(
    (e): e is HmiBitLampElement => e.kind === 'BIT_LAMP',
  );
  const switches = config.elements.filter(
    (e): e is HmiBitSwitchElement => e.kind === 'BIT_SWITCH',
  );
  const selectors = config.elements.filter(
    (e): e is HmiSelector3PosElement => e.kind === 'SELECTOR_3POS',
  );
  const texts = config.elements.filter(
    (e): e is HmiTextElement => e.kind === 'TEXT',
  );

  // 1. 7 顆位元指示燈與合法軟元件
  const lampErrors: string[] = [];
  for (const reqId of Q2_REQUIRED_LAMPS) {
    const found = lamps.find((l) => l.targetId === reqId);
    if (!found) {
      lampErrors.push(`缺少位元指示燈 ${reqId}`);
    } else if (isReadableLampDevice(found.device) === null) {
      lampErrors.push(`${reqId} 綁定位址「${found.device}」無效（須為合法 Y / X / M）`);
    }
  }
  checks.push({
    id: 'HMI_CHECK_LAMPS',
    title: '7 顆位元指示燈（PL1–PL6 / EMS）與軟元件綁定',
    passed: lampErrors.length === 0,
    detail:
      lampErrors.length === 0
        ? '全 7 顆指示燈均已配置並綁定合法 PLC 軟元件（支援 Y11–Y17 或課本 Y1/Y2/X6 寫法）'
        : lampErrors.join('；'),
  });

  // 2. 2 顆位元按鈕且嚴禁寫入實體 X
  const switchErrors: string[] = [];
  const usedWriteM = new Map<string, string>();
  for (const reqSw of Q2_REQUIRED_SWITCHES) {
    const found = switches.find((s) => s.targetId === reqSw);
    if (!found) {
      switchErrors.push(`缺少位元按鈕 ${reqSw}`);
      continue;
    }
    const mNorm = isWritableM(found.device);
    if (mNorm === null) {
      switchErrors.push(
        `${reqSw} 綁定「${found.device}」不合法（按鈕僅限寫入內部 M0–M${MAX_M_GENERAL}，不可綁定實體 X）`,
      );
    } else {
      const prevOwner = usedWriteM.get(mNorm);
      if (prevOwner !== undefined) {
        switchErrors.push(`${reqSw} 與 ${prevOwner} 重複使用同一寫入位址 ${mNorm}`);
      } else {
        usedWriteM.set(mNorm, reqSw);
      }
    }
  }
  checks.push({
    id: 'HMI_CHECK_SWITCHES',
    title: '2 顆位元按鈕（PB1 / PB2）與 M 區安全綁定',
    passed: switchErrors.length === 0,
    detail:
      switchErrors.length === 0
        ? 'PB1（警報 OFF）與 PB2（手動操作）均已綁定獨立 M 區位元，無實體 X 衝突'
        : switchErrors.join('；'),
  });

  // 3. 三段切換開關 COS1（支援 3-Bit 直綁與課本單脈衝模式）
  const cosErrors: string[] = [];
  const cos1 = selectors.find((s) => s.targetId === 'COS1');
  if (!cos1) {
    cosErrors.push('缺少三段切換開關 COS1（1 自動交替 / 0 手動交替 / 2 緊急抽水）');
  } else {
    for (const pos of Q2_REQUIRED_COS1_POSITIONS) {
      if (!cos1.positions.includes(pos)) {
        cosErrors.push(`COS1 缺少段位「${pos}」`);
      }
    }
    if (cos1.binding.mode === 'THREE_BIT_DIRECT') {
      for (const pos of Q2_REQUIRED_COS1_POSITIONS) {
        const rawDev = cos1.binding.devices[pos] ?? '';
        const mNorm = isWritableM(rawDev);
        if (mNorm === null) {
          cosErrors.push(`COS1 段位 ${pos} 綁定「${rawDev}」無效（僅限 M0–M${MAX_M_GENERAL}）`);
        } else {
          const prevOwner = usedWriteM.get(mNorm);
          if (prevOwner !== undefined) {
            cosErrors.push(`COS1 段位 ${pos} 與 ${prevOwner} 重複使用 ${mNorm}`);
          } else {
            usedWriteM.set(mNorm, `COS1-${pos}`);
          }
        }
      }
    } else {
      const mNorm = isWritableM(cos1.binding.pulseDevice);
      if (mNorm === null) {
        cosErrors.push(
          `COS1 脈衝位址「${cos1.binding.pulseDevice}」無效（僅限 M0–M${MAX_M_GENERAL}，例：M3）`,
        );
      } else {
        const prevOwner = usedWriteM.get(mNorm);
        if (prevOwner !== undefined) {
          cosErrors.push(`COS1 脈衝位址 ${mNorm} 與 ${prevOwner} 衝突`);
        } else {
          usedWriteM.set(mNorm, 'COS1');
        }
      }
      for (const pos of Q2_REQUIRED_COS1_POSITIONS) {
        if (!cos1.binding.cycleOrder.includes(pos)) {
          cosErrors.push(`COS1 脈衝循環序缺少段位「${pos}」`);
        }
      }
    }
  }
  checks.push({
    id: 'HMI_CHECK_COS1',
    title: '三段切換開關 COS1（3-Bit 直綁或課本脈衝比較模式）',
    passed: cosErrors.length === 0,
    detail:
      cosErrors.length === 0
        ? cos1?.binding.mode === 'PULSE_COUNTER'
          ? `COS1 採課本脈衝模式（${cos1.binding.pulseDevice} 驅動 C0 + CMP），三段位設定完整`
          : 'COS1 採三點直綁模式，三段位 M 區設定完整且無衝突'
        : cosErrors.join('；'),
  });

  // 4. 14 處靜態文字與應檢人姓名／崗位編號
  const textErrors: string[] = [];
  if (config.candidateName.trim() === '' || config.stationNo.trim() === '') {
    textErrors.push('尚未填寫應檢人姓名或現場崗位編號');
  }
  const nonEmptyTexts = texts.filter((t) => t.text.trim() !== '');
  if (nonEmptyTexts.length < 14) {
    textErrors.push(`畫面靜態文字目前為 ${nonEmptyTexts.length} 處，官方規範須至少 14 處`);
  }
  checks.push({
    id: 'HMI_CHECK_TEXTS',
    title: '14 處畫面文字與應檢人姓名／崗位編號',
    passed: textErrors.length === 0,
    detail:
      textErrors.length === 0
        ? `已備妥 ${nonEmptyTexts.length} 處畫面文字（含 ${config.candidateName} · 崗位 ${config.stationNo}）`
        : textErrors.join('；'),
  });

  // 5. 全頁面按鈕與指示燈配色規範（未動作綠、動作／異常紅）
  const colorErrors: string[] = [];
  for (const l of lamps) {
    if (l.offColor !== 'GREEN' || l.onColor !== 'RED') {
      colorErrors.push(`指示燈 ${l.targetId} 須設定為「未動作綠、動作／異常紅」`);
    }
  }
  for (const s of switches) {
    if (s.offColor !== 'GREEN' || s.onColor !== 'RED') {
      colorErrors.push(`按鈕 ${s.targetId} 須設定為「未動作綠、動作紅」`);
    }
  }
  checks.push({
    id: 'HMI_CHECK_COLORS',
    title: 'HMI 配色規範（未動作亮綠燈、動作或異常亮紅燈）',
    passed: colorErrors.length === 0,
    detail:
      colorErrors.length === 0
        ? '全頁面指示燈與按鈕開關均符合「未動作綠 / 動作或異常紅」檢定要求'
        : colorErrors.join('；'),
  });

  const passedCount = checks.filter((c) => c.passed).length;
  return {
    questionId,
    passed: passedCount === checks.length,
    passedCount,
    totalCount: checks.length,
    checks,
  };
}
