import type { PhysicalActionType } from '@laddernet/core-plant';
import type { HmiScreenConfig } from '@laddernet/core-plc';

export interface FlashingExpectation {
  hz: number;
  /** 選填：與指定負載呈 180° 反相交互閃爍（例如 PL1 與 PL4） */
  antiPhaseWith?: string;
}

export interface RegisterExpectation {
  value: number;
  is32Bit?: boolean;
  /** 允許數值容差（預設 0） */
  tolerance?: number;
}

export interface SlideExpectation {
  /** 視窗結束時滑台目標實體位置（mm） */
  targetPosMm?: number;
  /** 目標位置容差（mm，預設 0.6 mm） */
  toleranceMm?: number;
  /** 視窗結束位置下限（mm） */
  minPosMm?: number;
  /** 視窗結束位置上限（mm） */
  maxPosMm?: number;
  /** 視窗期間預期之移動方向（'RIGHT' | 'LEFT' | 'STOP'） */
  direction?: 'RIGHT' | 'LEFT' | 'STOP';
  /** 視窗期間預期之實測轉速（rpm） */
  rpm?: number;
  /** 轉速容差（rpm，預設 12 rpm） */
  rpmTolerance?: number;
  /** 是否要求滑台在視窗內確實發生實體位移 */
  expectMoved?: boolean;
}

export interface TestStepExpect {
  loads?: Record<string, boolean>;
  flashing?: Record<string, FlashingExpectation>;
  /** Phase 5.1：PLC 資料暫存器（如 D104/D106/D109/D110/D121–D124）檢核 */
  registers?: Record<string, RegisterExpectation>;
  /** Phase 5.1：伺服滑台實體位置／方向／轉速檢核 */
  slide?: SlideExpectation;
  /** Phase 5.1：HMI 位元穩態檢核（如 M350/M351/M354 警報、M190–M193 停閃） */
  hmiBits?: Record<string, boolean>;
  /** Phase 5.1：HMI 位元閃爍檢核（如 M190–M193 1Hz 閃爍） */
  hmiFlashing?: Record<string, FlashingExpectation>;
  /** 採樣時間窗（ms），若含閃爍檢核預設 2000ms，否則預設 200ms */
  windowMs?: number;
}

export type TestbenchActionType = PhysicalActionType | 'SET_RTC';

export interface TestbenchStep {
  action?: TestbenchActionType;
  target?: string;
  value?: string | boolean | number;
  /** 選填：搭配 action: 'SET_RTC' 即時更新 PLC 虛擬 RTC 時分秒（不重置記憶體與物理狀態） */
  rtcClock?: VirtualRtcClock;
  durationMs?: number;
  waitMs?: number;
  /** 單軌相容欄位 */
  tier?: 'PRIMARY' | 'SECONDARY';
  expect?: TestStepExpect;
  /** 雙軌：同一步驟分別檢核主要功能（馬達）與次要功能（燈號/閃爍/BZ/計時） */
  primaryExpect?: TestStepExpect;
  secondaryExpect?: TestStepExpect;
  /** 次要功能評分項目配重（預設依該步驟次要檢核項數自動計算，或顯式對齊官方 65 項評分表） */
  secondaryWeight?: number;
  failCode?: string;
  errorMsg?: string;
}

export interface VirtualRtcClock {
  hour: number;
  minute: number;
  second: number;
}

export interface TestbenchCase {
  questionId: string;
  caseId?: string;
  caseName: string;
  /** 選填：於本測試案例開始前設定確定性虛擬 RTC 起始時分秒（如 10:59:42 以測試跨分跨時斷電） */
  initialRtcClock?: VirtualRtcClock;
  steps: TestbenchStep[];
}

export interface ComplianceCheckConfig {
  /** 章節條文標籤（例如 Q1: '§4 其它規定'、Q2: '§7 其他規定'、Q3: '§9 其他規定'） */
  clauseLabel?: string;
  /** 自訂合規案例名稱（預設依 clauseLabel 組合） */
  caseName?: string;
  /** §4.1 PL1~PL3 不得脫離對應 MC 常開輔助接點由 PLC 單獨直驅（Q1） */
  plMcPairs?: Array<{ lampId: string; contactorId: string }>;
  /** §6.1 PL1/PL2 運轉指示須經對應 MC 輔助接點（同時容許 MCa//MCb 並聯與雙輸出 MCa+MCb，禁止 PLC 直驅；Q5） */
  plMcViaContactsPairs?: Array<{ lampId: string; contactorId: string }>;
  /** §6.2 接觸器外部常閉硬體互鎖（例 ['MC1', 'MC2']：任一方吸合時另一方線圈必斷電；Q5） */
  mcInterlockPairs?: Array<[string, string]>;
  /** §4.4 急停開關不得直連 PLC 輸入點，須經安全電驛 */
  emoForbiddenDirectIds?: string[];
  /** §4.2 / §7 / §9 保護開關須為 NC 斷線即跳脫（同時防範未接線誤判） */
  failSafeNcComponents?: string[];
  /** §9 四端子槽型光電感測器須接 L→V+（Light-ON NC 斷線即保護，例 LSL/LSR） */
  lightOnNcSensors?: string[];
  /** §9 原點槽型光電須採 Dark-ON NO（L 懸空，例 DOG） */
  darkOnNoSensors?: string[];
  /** §9 伺服驅動器 CN1-7 (OPC) 須接妥 DC 24V+ */
  requireServoOpc?: boolean;
  /** §9 伺服驅動器 CN1-24 (SG) 須接妥 DC 0V */
  requireServoSg?: boolean;
  /** §9 高速計數器 C253 保留 X5 不可佔用 */
  requireMpgX5Free?: boolean;
  /** Phase 8.1（§七）：檢核 3 線式 PNP/NPN 近接開關供電正確且與 PLC S/S 極性匹配 */
  requireProxWiringValid?: boolean;
}

export interface TestbenchSuite {
  questionId: string;
  title: string;
  secondaryMaxAllowed: number;
  complianceChecks?: ComplianceCheckConfig;
  cases: TestbenchCase[];
}

export interface FailureReportItem {
  caseName: string;
  stepIndex: number;
  timeMs: number;
  tier: 'PRIMARY' | 'SECONDARY';
  failCode: string;
  errorMsg: string;
  failedComponent: string;
  expected: string;
  actual: string;
}

export interface CaseGradeResult {
  caseId: string;
  caseName: string;
  passed: boolean;
  primaryTotal: number;
  primaryFailed: number;
  secondaryTotal: number;
  secondaryFailed: number;
  failures: FailureReportItem[];
}

export interface GradeReport {
  questionId: string;
  passed: boolean;
  primaryTotal: number;
  primaryPassed: number;
  primaryFailed: number;
  secondaryTotal: number;
  secondaryPassed: number;
  secondaryFailed: number;
  secondaryMaxAllowed: number;
  elapsedWallMs: number;
  simulatedVirtualMs: number;
  caseResults: CaseGradeResult[];
  failures: FailureReportItem[];
}

export interface GradeOptions {
  /** 選填：由呼叫端注入計時函式（維持核心套件零系統時鐘依賴） */
  nowMs?: () => number;
  /** 選填：含 HMI 題目（如第 2 題）之人機介面設定檔；提供後自動掛載 HmiRuntimeBridge 與合規檢查 */
  hmiConfig?: HmiScreenConfig;
}
