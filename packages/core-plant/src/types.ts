export type SelectorPosition = '1' | '2';

export type VoltmeterSelector = 'OFF' | 'VRS' | 'VST' | 'VTR';

export type AmmeterSelector = 'OFF' | 'R' | 'S' | 'T';

export type PhysicalActionType =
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
  | 'POWER_CYCLE_OUTAGE';

export type Q4Cos4Position = '1' | '0' | '2';

export interface Q4ControlInputs {
  nfbOn: boolean;
  /** 儲料桶高位準 LT1 (COS1)：true=滿位(1)、false=空位(2) */
  lt1Full: boolean;
  /** 儲料桶中位準 LT2 (COS2)：true=滿位(1)、false=空位(2) */
  lt2Full: boolean;
  /** 儲料桶低位準 LT3 (COS3)：true=滿位(1)、false=空位(2) */
  lt3Full: boolean;
  /** 三段切換開關 COS4：'1'=手動、'0'=BZ停、'2'=自動 */
  cos4Position: Q4Cos4Position;
  /** PB1 自動計量 */
  pb1Pressed: boolean;
  /** PB2 手動計量 */
  pb2Pressed: boolean;
  /** PB3 手動出料 */
  pb3Pressed: boolean;
  /** PB4 緊急停止 EMS（1b NC 自鎖）：true=壓下急停、false=正常 */
  pb4EmsLatched: boolean;
  /** M1 下料電動機積熱電驛 TH（15A 1b NC）：true=跳脫、false=正常 */
  thTripped: boolean;
  /** 4 位數 BCD 指撥開關數值（0000..9999，對應 0.0..999.9 kg，預設 1000 = 100.0 kg） */
  dswValue: number;
  /** 閘門限位 LS-G (COS5) 強制覆寫：null=機械連動(!MC2)、true=強制關妥、false=強制未關妥 */
  forceLsGClosed: boolean | null;
}

export interface Q4LoadsState {
  MC1: boolean;
  MC2: boolean;
  PL1: boolean;
  PL2: boolean;
  PL3: boolean;
  BZ: boolean;
}

export interface Q4PlantSnapshot {
  controls: Q4ControlInputs;
  loads: Q4LoadsState;
  /** 計量桶即時重量（0.0..200.0 kg） */
  weightKg: number;
  /** 模擬器 VR 等效圈數（0.0..3.0 圈，3 圈 = 200.0 kg） */
  vrTurns: number;
  /** 稱重模組 FBs-1HLC5 42307 原始顯示值（0..20000，即 weightKg × 100） */
  loadCellRaw: number;
  /** 出料閘門是否關閉（true=LS-G 動作/實線關閉，false=LS-G 未動作/虛線開啟） */
  gateClosed: boolean;
  /** M1 下料電動機是否運轉中 */
  m1Running: boolean;
  /** M1 馬達葉片轉角（供前端動畫使用） */
  m1AngleDeg: number;
}

export type Q3Cos1Position = '0' | '1' | '2';
export type Q3Cos2Position = '1' | '0' | '2';
export type SlideDirection = 'RIGHT' | 'LEFT' | 'STOP';

export interface Q3ControlInputs {
  nfbOn: boolean;
  vsPosition: VoltmeterSelector;
  /** 緊急停止按鈕（1b NC 自鎖）：true = 壓下急停、false = 正常釋放 */
  emsLatched: boolean;
  /** 模式切換 3 段開關：'0'=單步運轉、'1'=連續運轉、'2'=定點設定（預設） */
  cos1Position: Q3Cos1Position;
  /** 手搖輪倍率 3 段開關：'1'=×1、'0'=×10（預設）、'2'=×100 */
  cos2Position: Q3Cos2Position;
}

export interface Q3LoadsState {
  MC1: boolean;
}

export interface Q3SlideTelemetry {
  /** 滑台實體位置（mm），範圍 [-25.0, +330.0] */
  positionMm: number;
  /** 當前實測伺服轉速（rpm）；停止時為 0 */
  rpm: number;
  /** 當前行進方向 */
  direction: SlideDirection;
  /** 滾珠螺桿轉角（度），供前端動畫使用 */
  screwAngleDeg: number;
  /** 感測器遮光狀態：DOG (0..+4mm)、LSL (<= -20mm)、LSR (>= 320mm) */
  dogActive: boolean;
  lslActive: boolean;
  lsrActive: boolean;
  /** 伺服激磁備妥（NFB + MC1 + SG + SON） */
  servoReady: boolean;
  /** 伺服主電源（NFB + MC1） */
  servoMainPower: boolean;
  /** OPC 脈波上拉電源是否正常 */
  opcPowered: boolean;
}

export interface Q3PlantSnapshot {
  controls: Q3ControlInputs;
  loads: Q3LoadsState;
  slide: Q3SlideTelemetry;
  voltageReadoutV: number;
}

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
  /** 選配互動功能：水塔自動用水消耗（預設 false，確保無頭批改 100% 確定性） */
  autoDrainEnabled: boolean;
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
    value?: string | boolean | number,
  ): void;
  getPhysicalInputs(): Record<string, boolean>;
  /** 同步電磁接觸器輔助接點狀態，回傳本週期是否有任一接觸器狀態改變 */
  syncContactorFeedback(plantLoads: Record<string, boolean>): boolean;
  stepPhysics(plantLoads: Record<string, boolean>, dtMs: number): void;
  reset(): void;
  getSnapshot(): TSnapshot;
}
