import type { PhysicalActionType } from '@laddernet/core-plant';
import type { HmiScreenConfig } from '@laddernet/core-plc';

export interface FlashingExpectation {
  hz: number;
  /** 選填：與指定負載呈 180° 反相交互閃爍（例如 PL1 與 PL4） */
  antiPhaseWith?: string;
}

export interface TestStepExpect {
  loads?: Record<string, boolean>;
  flashing?: Record<string, FlashingExpectation>;
  /** 採樣時間窗（ms），若含閃爍檢核預設 2000ms，否則預設 200ms */
  windowMs?: number;
}

export interface TestbenchStep {
  action?: PhysicalActionType;
  target?: string;
  value?: string | boolean;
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

export interface TestbenchCase {
  questionId: string;
  caseId?: string;
  caseName: string;
  steps: TestbenchStep[];
}

export interface ComplianceCheckConfig {
  /** §4.1 PL1~PL3 不得脫離對應 MC 輔助接點由 PLC 單獨直驅 */
  plMcPairs?: Array<{ lampId: string; contactorId: string }>;
  /** §4.4 急停開關不得直連 PLC 輸入點，須經安全電驛 */
  emoForbiddenDirectIds?: string[];
  /** §4.2 積熱電驛須為 NC 斷線即跳脫（同時防範未接線誤判） */
  failSafeNcComponents?: string[];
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
