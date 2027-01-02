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
  /** 秤重模組 FBs-1HLC5 42307 原始顯示值（0..20000，即 weightKg × 100） */
  loadCellRaw: number;
  /** 出料閘門是否關閉（true=LS-G 動作/實線關閉，false=LS-G 未動作/虛線開啟） */
  gateClosed: boolean;
  /** M1 下料電動機是否運轉中 */
  m1Running: boolean;
  /** M1 馬達葉片轉角（供前端動畫使用） */
  m1AngleDeg: number;
}

export type Q5DoorDirection = 'OPENING' | 'CLOSING' | 'STOP';

export interface Q5ControlInputs {
  nfbOn: boolean;
  /** CB1 串接於 MC1 線圈之 1P 3A 測試斷路器（true=閉合正常、false=跳開切斷） */
  cb1On: boolean;
  /** CB2 串接於 MC2 線圈之 1P 3A 測試斷路器（true=閉合正常、false=跳開切斷） */
  cb2On: boolean;
  /** 兩段模式切換開關 COS：'1'=手動關門（預設）、'2'=自動關門 */
  cosPosition: SelectorPosition;
  vsPosition: VoltmeterSelector;
  asPosition: AmmeterSelector;
  /** PB1 開門按鈕（自復式） */
  pb1Pressed: boolean;
  /** PB2 關門按鈕（自復式） */
  pb2Pressed: boolean;
  /** PB3 警報復歸按鈕（自復式） */
  pb3Pressed: boolean;
  /** PH 紅外線活體感測器：true=有人／活體接近、false=無障礙 */
  personPresent: boolean;
  /** TH 積熱電驛（9A 1b NC）：true=過載跳脫、false=正常 */
  thTripped: boolean;
  /** §6.5(2) 輸出確認故障注入：手動押下 MC1 閉合桿（PLC 未輸出卻吸合） */
  forceMc1Closed: boolean;
  /** §6.5(2) 輸出確認故障注入：手動押下 MC2 閉合桿（PLC 未輸出卻吸合） */
  forceMc2Closed: boolean;
  /** 選用覆寫：LS1 全開極限開關（null=純物理門位連動 >=100%） */
  forceLs1: boolean | null;
  /** 選用覆寫：LS2 全閉極限開關（null=純物理門位連動 <=0%） */
  forceLs2: boolean | null;
}

export interface Q5LoadsState {
  MC1: boolean;
  MC2: boolean;
  PL1: boolean;
  PL2: boolean;
  PL3: boolean;
  PL4: boolean;
  BZ: boolean;
}

export interface Q5DoorState {
  /** 自動門開度百分比 0..100（0=全閉 LS2 ON、100=全開 LS1 ON）；NFB OFF 停電期間保持不變 */
  doorPosition: number;
  direction: Q5DoorDirection;
  motorRunning: boolean;
  motorAngleDeg: number;
  /** 若 MC1 與 MC2 同時激磁（違反 §6.2 正反轉互鎖），鎖定硬體錯誤並停止門體移動 */
  interlockFault: boolean;
}

export interface Q5PlantSnapshot {
  controls: Q5ControlInputs;
  loads: Q5LoadsState;
  door: Q5DoorState;
  ls1Active: boolean;
  ls2Active: boolean;
  voltageReadoutV: number;
  currentReadoutA: number;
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

export type Q6CosPosition = '1' | '0' | '2';
export type Q6WaterLevelMode = 'JIG' | 'FLUID';
export type Q6M1State = 'STOP' | 'STARTING' | 'RUNNING';
export type Q6M2SpeedMode = 'STOP' | 'LOW_40' | 'HIGH_100';

export interface Q6ControlInputs {
  nfbOn: boolean;
  /** 三段切換開關 COS：'1'=手動、'0'=停機（M8034 禁止全部輸出）、'2'=自動 */
  cosPosition: Q6CosPosition;
  /** PB1 手自動開始運轉（自復） */
  pb1Pressed: boolean;
  /** PB2 手動 SV 開啟／關閉（自復） */
  pb2Pressed: boolean;
  /** PB3 手動 M1 運轉／停止（自復） */
  pb3Pressed: boolean;
  /** PB4 手動 M2 低速／停止（自復） */
  pb4Pressed: boolean;
  /** PB5 故障復歸／S5 BZ 停響（自復） */
  pb5Pressed: boolean;
  /** PB6 緊急停止 EMS（1b NC 保持型） */
  pb6EmsLatched: boolean;
  /** 緩啟動器 SMC 過載接點 Tc-Tb（1b NC）：true=過載跳脫、false=正常 */
  smcOverload: boolean;
  /** 變頻器 INV 過載接點 Tc-Tb（1b NC）：true=過載跳脫、false=正常 */
  invOverload: boolean;
  /** 水位模擬模式：'JIG'=測試治具精準水位（黑箱批改預設）、'FLUID'=進排水動態積分 */
  waterLevelMode: Q6WaterLevelMode;
}

export interface Q6LoadsState {
  MC1: boolean;
  MC2: boolean;
  PL1: boolean;
  PL2: boolean;
  PL3: boolean;
  PL4: boolean;
  PL5: boolean;
  PL6: boolean;
  BZ: boolean;
  SMC_START: boolean;
  INV_FWD: boolean;
  INV_SPS: boolean;
}

export interface Q6PlantSnapshot {
  controls: Q6ControlInputs;
  loads: Q6LoadsState;
  /** 連續污水池水位（0..100%） */
  waterLevelPct: number;
  /** 水位區間訊息碼（0..6） */
  waterLevelCode: 0 | 1 | 2 | 3 | 4 | 5 | 6;
  /** 6 顆 3 線近接開關觸發狀態（S1..S6） */
  pxsActive: Record<'PXS1' | 'PXS2' | 'PXS3' | 'PXS4' | 'PXS5' | 'PXS6', boolean>;
  /** 緩啟動器 M1 啟動進度（0..1，3.0 秒滿額閉合 bypass） */
  smcProgress: number;
  /** 緩啟動器 bypass 完成回授接點狀態 */
  smcBypassClosed: boolean;
  /** M1 泵狀態（STOP / STARTING / RUNNING） */
  m1State: Q6M1State;
  /** M2 泵變頻速度段（STOP / LOW_40 / HIGH_100） */
  m2SpeedMode: Q6M2SpeedMode;
  /** 變頻器目標頻率（0 / 24 / 60 Hz） */
  invTargetFreqHz: number;
  /** 變頻器平滑加減速即時頻率（0..60 Hz，加速 3s / 減速 6s） */
  invActualFreqHz: number;
  m1AngleDeg: number;
  m2AngleDeg: number;
}

/**
 * Phase 3.5 / 8.1：跨題通用實體機台模型介面（供第 1～6 題實作與 core-grader / 前端統一呼叫）。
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
  /** 選填：回報實體機構衍生布林遙測（供黑箱評分檢核緩啟動／變頻高低速等複合動力狀態） */
  getDerivedLoads?(): Record<string, boolean>;
  stepPhysics(plantLoads: Record<string, boolean>, dtMs: number): void;
  reset(): void;
  getSnapshot(): TSnapshot;
}
