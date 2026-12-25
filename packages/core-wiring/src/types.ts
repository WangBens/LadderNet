export type WiringNodeType =
  | 'POWER_POS'   // DC 24V+
  | 'POWER_GND'   // DC 0V
  | 'PLC_SS'      // PLC 輸入共用端 S/S
  | 'PLC_IN'      // PLC 輸入點 X0~X37（八進位）
  | 'PLC_COM'     // PLC 輸出共用端 COM（可含 comGroup，如 COM0, COM1）
  | 'PLC_OUT'     // PLC 輸出點 Y0~Y37（八進位，綁定所屬 comGroup）
  | 'CONTACT_PIN' // 外部實體開關接點接腳（NO 或 NC，每組接點有 A/B 兩腳）
  | 'LOAD_PIN';   // 外部實體負載線圈接腳（MC, PL, BZ, SV，每個負載有 A/B 兩腳）

export interface WiringNode {
  id: string;
  type: WiringNodeType;
  address?: string;          // PLC_IN / PLC_OUT 用，例如 "X0", "Y10"
  comGroup?: string;         // PLC_COM / PLC_OUT 用，例如 "COM0"（預設 "COM0"）
  componentId?: string;      // 實體元件 ID，例如 "PB1", "PB2", "MC1", "PL1"
  contactType?: 'NO' | 'NC'; // CONTACT_PIN 用
  contactIndex?: number;     // CONTACT_PIN 用，同元件多組同類接點索引（預設 0）
  pin?: 'A' | 'B';           // 元件雙端接腳標識
}

export interface WiringEdge {
  id: string;
  from: string; // WiringNode.id
  to: string;   // WiringNode.id
}

export interface Netlist {
  nodes: WiringNode[];
  edges: WiringEdge[];
}

export type WiringDiagnosticCode =
  | 'SHORT_CIRCUIT'
  | 'MISSING_SS_POWER'
  | 'POLARITY_MISMATCH'
  | 'INVALID_ADDRESS';

export interface WiringDiagnostic {
  code: WiringDiagnosticCode;
  message: string;
  involvedNodeIds?: string[];
}

export interface WiringSolveResult {
  ok: boolean;
  shortCircuit: boolean;
  diagnostics: WiringDiagnostic[];
  plcInputs: Record<string, boolean>;  // 輸出給 VM 的 X 狀態，例如 { X0: true, X1: false }
  plantLoads: Record<string, boolean>; // 輸出給實體面板的負載狀態，例如 { MC1: true, PL1: true }
}
