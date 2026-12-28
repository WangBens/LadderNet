export type SelectorPosition = '1' | '2';

export type VoltmeterSelector = 'OFF' | 'VRS' | 'VST' | 'VTR';

export type AmmeterSelector = 'OFF' | 'R' | 'S' | 'T';

export type PhysicalActionType =
  | 'PRESS'
  | 'RELEASE'
  | 'SET_SWITCH'
  | 'TRIP'
  | 'RESET';

export interface SafetyRelayState {
  nfbOn: boolean;
  ch1Closed: boolean;
  ch2Closed: boolean;
  safeReady: boolean;
  faultLatched: boolean;
}

export interface MotorState {
  id: 'M1' | 'M2' | 'M3';
  contactorId: 'MC1' | 'MC2' | 'MC3';
  running: boolean;
  angleDeg: number;
  travelDurationMs: number;
  beltOffset: number;
}

export interface ConveyorItem {
  id: number;
  segment: 1 | 2 | 3;
  progress: number; // 0..100
}

export interface Q1ControlInputs {
  nfbOn: boolean;
  cb1On: boolean;
  cb2On: boolean;
  pb1Pressed: boolean;
  pb2Pressed: boolean;
  emoLatched: boolean;
  cosPosition: SelectorPosition;
  vsPosition: VoltmeterSelector;
  th1Tripped: boolean;
  th2Tripped: boolean;
  th3Tripped: boolean;
}

export interface Q1LoadsState {
  MC1: boolean;
  MC2: boolean;
  MC3: boolean;
  PL1: boolean;
  PL2: boolean;
  PL3: boolean;
  PL4: boolean;
  PL5: boolean;
  BZ: boolean;
}

export interface Q1PlantSnapshot {
  controls: Q1ControlInputs;
  safetyRelay: SafetyRelayState;
  motors: Record<'M1' | 'M2' | 'M3', MotorState>;
  loads: Q1LoadsState;
  items: ConveyorItem[];
  voltageReadoutV: number;
}

export interface Q2ControlInputs {
  nfbOn: boolean;
  cb1On: boolean;
  cb2On: boolean;
  emsLatched: boolean;
  /** 蓄水池浮球切換開關：'1'=缺水（接通 X3）、'2'=允許抽水（預設） */
  cos2Position: SelectorPosition;
  vsPosition: VoltmeterSelector;
  asPosition: AmmeterSelector;
  th1Tripped: boolean;
  th2Tripped: boolean;
  /** §7.4(1) 故障注入：模擬 MC1 接點熔著或手動押入（PLC 未輸出卻吸合） */
  forceMc1Closed: boolean;
  /** §7.4(1) 故障注入：模擬 MC2 接點熔著或手動押入（PLC 未輸出卻吸合） */
  forceMc2Closed: boolean;
  /** 選填：前端即時模擬「自動用水消耗」開關（預設 false，確保無頭批改 100% 確定性） */
  autoDrainEnabled?: boolean;
}

export interface Q2LoadsState {
  MC1: boolean;
  MC2: boolean;
  BZ: boolean;
}

export interface Q2PumpState {
  id: 'M1' | 'M2';
  contactorId: 'MC1' | 'MC2';
  running: boolean;
  angleDeg: number;
}

export interface Q2PlantSnapshot {
  controls: Q2ControlInputs;
  pumps: Record<'M1' | 'M2', Q2PumpState>;
  loads: Q2LoadsState;
  /** 水塔水位百分比 0..100（<=20 下水位缺水、20..90 中水位、>=90 滿水） */
  waterLevelPct: number;
  /** 水塔下水位浮球（LS1D）：true=缺水（<=20%） */
  ls1dLow: boolean;
  /** 水塔上水位浮球（LS1U）：true=未滿水（<90%）、false=滿水（>=90%） */
  ls1uNotFull: boolean;
  voltageReadoutV: number;
  currentReadoutA: number;
}

/**
 * Phase 3.5：跨題通用實體機台模型介面（供第 1～6 題實作與 core-grader / 前端統一呼叫）。
 * 嚴格純 TypeScript、無 DOM、不感知任何 PLC X/Y 位址。
 */
export interface PlantModel<TSnapshot = unknown> {
  /** 主電源開關（如 NFB）是否處於送電狀態；false 時 PLC 停止掃描並於恢復 ON 時冷重啟 */
  isMainPowerOn(): boolean;
  applyAction(
    action: PhysicalActionType,
    target: string,
    value?: string | boolean,
  ): void;
  getPhysicalInputs(): Record<string, boolean>;
  /** 同步電磁接觸器輔助接點狀態，回傳本週期是否有任一接觸器狀態改變 */
  syncContactorFeedback(plantLoads: Record<string, boolean>): boolean;
  stepPhysics(plantLoads: Record<string, boolean>, dtMs: number): void;
  reset(): void;
  getSnapshot(): TSnapshot;
}
