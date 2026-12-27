export type SelectorPosition = '1' | '2';

export type VoltmeterSelector = 'OFF' | 'VRS' | 'VST' | 'VTR';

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
