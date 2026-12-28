export type WireColor = 'DC_BLUE' | 'AC_YELLOW';

export type PowerDomain = 'DC' | 'AC' | 'NONE';

export type WiringNodeType =
  | 'POWER_POS'   // PLC 內部 DC 24V+
  | 'POWER_GND'   // PLC 內部 DC 0V
  | 'POWER_AC_L'  // 控制電源 AC 220V 相線 L
  | 'POWER_AC_N'  // 控制電源 AC 220V 中性線 N
  | 'PSU_AC_L'    // 外掛直流電源供應器 AC 220V 輸入端 L（具電源阻抗，與 N/DC 絕緣）
  | 'PSU_AC_N'    // 外掛直流電源供應器 AC 220V 輸入端 N
  | 'PSU_DC_POS'  // 外掛直流電源供應器 DC 24V+ 輸出端（須 PSU AC 受電始輸出）
  | 'PSU_DC_GND'  // 外掛直流電源供應器 DC 0V 輸出端
  | 'SR_DC_POS'   // 安全電驛模組 DC 24V+ 供電端（具線圈阻抗，與 0V 及乾接點絕緣）
  | 'SR_DC_GND'   // 安全電驛模組 DC 0V 供電端
  | 'HMI_DC_POS'  // 人機介面（HMI）DC 24V+ 供電端（具電源阻抗，與 0V/G 絕緣）
  | 'HMI_DC_GND'  // 人機介面（HMI）DC 0V 供電端
  | 'HMI_DC_G'    // 人機介面（HMI）保護接地端 G
  | 'PLC_AC_L'    // PLC 左側交流受電端 L（具電源阻抗，與 N/G 絕緣）
  | 'PLC_AC_N'    // PLC 左側交流受電端 N
  | 'PLC_AC_G'    // PLC 左側保護接地端 G
  | 'PLC_SS'      // PLC 輸入共用端 S/S
  | 'PLC_IN'      // PLC 輸入點 X0~X37（八進位）
  | 'PLC_COM'     // PLC 輸出共用端 COM（可含 comGroup，如 COM0, COM1~COM4）
  | 'PLC_OUT'     // PLC 輸出點 Y0~Y37（八進位，綁定所屬 comGroup）
  | 'CONTACT_PIN' // 外部實體開關接點接腳（2 腳 A/B 或 3 腳 SPDT 共用腳 COM 配 NO/NC 之 B 腳）
  | 'LOAD_PIN';   // 外部實體負載線圈接腳（MC, PL, BZ, SV，每個負載有 A/B 兩腳）

export interface WiringNode {
  id: string;
  type: WiringNodeType;
  address?: string;          // PLC_IN / PLC_OUT 用，例如 "X0", "Y10"
  comGroup?: string;         // PLC_COM / PLC_OUT 用，例如 "COM1"（預設 "COM0"）
  componentId?: string;      // 實體元件 ID，例如 "PB1", "PB2", "COS", "MC1", "PL1"
  contactType?: 'NO' | 'NC'; // CONTACT_PIN 用（pin === 'COM' 時可省略）
  contactIndex?: number;     // CONTACT_PIN 用，同元件多組獨立乾接點索引（預設 0）
  pin?: 'A' | 'B' | 'COM';   // 雙端 A/B 或 3 腳切換開關共用腳 COM
}

export interface WiringEdge {
  id: string;
  from: string;          // WiringNode.id
  to: string;            // WiringNode.id
  wireColor?: WireColor; // Phase 2.9：'DC_BLUE'（直流藍線）或 'AC_YELLOW'（交流黃線）
}

export interface Netlist {
  nodes: WiringNode[];
  edges: WiringEdge[];
}

export type WiringDiagnosticCode =
  | 'SHORT_CIRCUIT'
  | 'AC_SHORT_CIRCUIT'
  | 'AC_DC_MIXED'
  | 'DC_SOURCE_CONFLICT'
  | 'MISSING_PLC_AC_POWER'
  | 'MISSING_PSU_AC_POWER'
  | 'MISSING_SR_DC_POWER'
  | 'MISSING_HMI_DC_POWER'
  | 'MISSING_SS_POWER'
  | 'POLARITY_MISMATCH'
  | 'WIRE_COLOR_MISMATCH'
  | 'INVALID_ADDRESS';

export interface WiringDiagnostic {
  code: WiringDiagnosticCode;
  message: string;
  involvedNodeIds?: string[];
  involvedEdgeIds?: string[];
}

export interface WiringSolveResult {
  ok: boolean;
  shortCircuit: boolean;
  diagnostics: WiringDiagnostic[];
  plcInputs: Record<string, boolean>;  // 輸出給 VM 的 X 狀態，例如 { X0: true, X1: false }
  plantLoads: Record<string, boolean>; // 輸出給實體面板的負載狀態，例如 { MC1: true, PL1: true }
}
