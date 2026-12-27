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
  | 'COMPLIANCE_WIRING_FAULT';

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
  /** 步進狀態（S0–S99）反向展開最大跳數上限，防止循環步進圖膨脹（預設 2） */
  maxStlHops?: number;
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
