import type { HmiScreenConfig } from '@laddernet/core-plc';
import type { IoContactRef, PowerDomain } from '@laddernet/core-wiring';

export interface SliceInputWiringSummary {
  address: string;
  chainLabel: string;
  contacts: IoContactRef[];
}

export interface SliceOutputWiringSummary {
  address: string;
  comGroup: string;
  powerDomain: PowerDomain;
  loadIds: string[];
  seriesContacts: IoContactRef[];
  comContacts: IoContactRef[];
  chainLabel: string;
}

export interface SlicedRungEntry {
  rungIndex: number;
  comment?: string;
  stlContext?: string;
  isStlHeader?: boolean;
  isRet?: boolean;
  dslText: string;
}

export type CrossLayerHintCode =
  | 'NC_CONTACT_DOUBLE_INVERSION'
  | 'NO_CONTACT_EXPECTED_NC'
  | 'MISSING_OUTPUT_WIRING'
  | 'COM_SAFETY_INTERLOCK'
  | 'AUX_CONTACT_INTERLOCK'
  | 'STL_TRANSITION_SCOPE'
  | 'DOUBLE_COIL_OVERRIDE'
  | 'COMPLIANCE_WIRING_FAULT'
  | 'LATCHED_DEVICE_RETENTION_HINT';

export interface CrossLayerHint {
  code: CrossLayerHintCode;
  severity: 'HIGH' | 'MEDIUM' | 'INFO';
  title: string;
  detail: string;
  relatedDevices: string[];
}

export interface SliceOptions {
  /** 題目編號（預設 "01300-10802101"） */
  questionId?: string;
  /** 步進狀態（S0–S599）反向展開最大跳數上限，防止循環步進圖膨脹（預設 2） */
  maxStlHops?: number;
  /** 選填：7 吋 HMI 畫面組態（用於反查 Q2 虛擬指示燈／按鈕／三段開關，及 Q3/Q4 內建 HMI 數值與警報位元） */
  hmiConfig?: HmiScreenConfig | null;
}

export interface DebugSlice {
  questionId: string;
  failCode: string;
  failedComponent: string;
  targetOutputs: string[];
  includedRungIndices: number[];
  totalRungCount: number;
  rungs: SlicedRungEntry[];
  dslSliceText: string;
  relevantInputs: SliceInputWiringSummary[];
  relevantOutputs: SliceOutputWiringSummary[];
  wiringSummaryText: string;
  trackedDevices: string[];
  staticHints: CrossLayerHint[];
  /** 純 TS 64-bit FNV-1a 十六進位指紋（Browser 與 Node.js 輸出完全一致） */
  sliceHash: string;
}
