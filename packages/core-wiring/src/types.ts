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
  | 'LOAD_PIN'    // 外部實體負載線圈接腳（MC, PL, BZ, SV，每個負載有 A/B 兩腳）
  // Phase 5.1：士林 SDE-010A2 伺服驅動器 CN1 四迴路端子
  | 'SERVO_OPC'   // CN1-7：脈波開集極 24V 上拉電源（須接 DC 24V+；斷線時 PLC 發脈波但滑台不動）
  | 'SERVO_SG'    // CN1-24：伺服控制訊號 0V 共用端（須接 DC 0V；斷線時 SON 無法激磁且 RDY 恆 OFF）
  | 'SERVO_PP'    // CN1-8：脈波輸入（接軸一 Y0 或軸二 Y1）
  | 'SERVO_NP'    // CN1-6：方向／逆轉脈波輸入（接軸一 Y4 或軸二 Y5）
  | 'SERVO_SON'   // CN1-14：伺服激磁 ON（接 PLC Y 汲極輸出，例如 Y10）
  | 'SERVO_RDY'   // CN1-45：伺服準備完成開集極輸出（導通至 SG 0V，接 PLC X 例如 X10）
  // Phase 5.1：四端子槽型光電感測器（V+ / L / OUT / V-；L 懸空=Dark-ON NO，L 接 V+=Light-ON NC）
  | 'SENSOR_VPOS' // 感測器電源 V+（接 DC 24V+）
  | 'SENSOR_VNEG' // 感測器電源 V-（接 DC 0V）
  | 'SENSOR_L'    // 感測器模式選擇腳 L（懸空=Dark-ON NO 供 DOG；接 V+=Light-ON NC 供 LSL/LSR）
  | 'SENSOR_OUT'  // 感測器 NPN 開集極輸出 OUT（動作時導通至 V- 0V，接 PLC X）
  // Phase 5.1：電子手搖輪 MPG（V+ / 0V / A / B）
  | 'MPG_VPOS'    // 手搖輪電源 V+（接 DC 24V+）
  | 'MPG_VNEG'    // 手搖輪電源 0V（接 DC 0V）
  | 'MPG_A'       // 手搖輪 A 相輸出（固定接 X3 供 C253）
  | 'MPG_B'       // 手搖輪 B 相輸出（固定接 X4 供 C253）
  // Phase 6.1：秤重模組 FBs-1HLC5、CH2 RS-485 與 4 位 BCD 指撥開關 DSW
  | 'LOADCELL_VPOS' // 秤重模組 FBs-1HLC5 DC 24V+ 受電端
  | 'LOADCELL_VNEG' // 秤重模組 FBs-1HLC5 DC 0V 受電端
  | 'RS485_D_POS'   // RS-485 差動正端 D+（componentId='PLC' 為 PLC CH2；'LOADCELL' 為 FBs-1HLC5）
  | 'RS485_D_NEG'   // RS-485 差動負端 D-
  | 'RS485_SG'      // RS-485 訊號接地 SG / G
  | 'DSW_BIT_1'     // 4 位 BCD 指撥資料線 1（接連續 X 起始位址，如 X14）
  | 'DSW_BIT_2'     // 4 位 BCD 指撥資料線 2（如 X15）
  | 'DSW_BIT_4'     // 4 位 BCD 指撥資料線 4（如 X16）
  | 'DSW_BIT_8'     // 4 位 BCD 指撥資料線 8（如 X17）
  | 'DSW_DIG_0'     // 4 位 BCD 指撥選位線 10^-1（接連續 Y 起始位址，如 Y10）
  | 'DSW_DIG_1'     // 4 位 BCD 指撥選位線 10^0（如 Y11）
  | 'DSW_DIG_2'     // 4 位 BCD 指撥選位線 10^1（如 Y12）
  | 'DSW_DIG_3'     // 4 位 BCD 指撥選位線 10^2（如 Y13）
  // Phase 8.1：第 6 題 3 線式 PNP/NPN 近接開關與變頻器無電壓邏輯輸入端
  | 'PROX_VPOS'     // 3 線式近接開關電源 V+（棕色線，DC 24V+）
  | 'PROX_VNEG'     // 3 線式近接開關電源 V-（藍色線，DC 0V）
  | 'PROX_OUT'      // 3 線式近接開關訊號輸出 OUT（黑色線；PNP 導通至 V+、NPN 導通至 V-）
  | 'INV_COM'       // 變頻器邏輯輸入共點（無電壓乾接點低壓迴路，嚴禁接 AC）
  | 'INV_FWD'       // 變頻器正轉指令端
  | 'INV_SPS';      // 變頻器多段速（40% 低速）指令端

export interface WiringNode {
  id: string;
  type: WiringNodeType;
  address?: string;          // PLC_IN / PLC_OUT 用，例如 "X0", "Y10"
  comGroup?: string;         // PLC_COM / PLC_OUT 用，例如 "COM1"（預設 "COM0"）
  componentId?: string;      // 實體元件 ID，例如 "PB1", "PB2", "COS", "MC1", "PL1", "PXS1"
  contactType?: 'NO' | 'NC'; // CONTACT_PIN 用（pin === 'COM' 時可省略）
  contactIndex?: number;     // CONTACT_PIN 用，同元件多組獨立乾接點索引（預設 0）
  pin?: 'A' | 'B' | 'COM';   // 雙端 A/B 或 3 腳切換開關共用腳 COM
  sensorPolarity?: 'PNP' | 'NPN'; // PROX_* 3 線式近接開關極性（預設 'PNP'）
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
  | 'MPG_X5_CONFLICT'
  | 'RS485_POLARITY_REVERSED'
  | 'RS485_SHORT_CIRCUIT'
  | 'MISSING_LOADCELL_POWER'
  | 'DSW_WIRING_ERROR'
  | 'PROX_POWER_MISSING'
  | 'PROX_POWER_REVERSED'
  | 'PROX_POLARITY_MISMATCH'
  | 'INVALID_ADDRESS';

export type PhotoSensorMode = 'LIGHT_ON_NC' | 'DARK_ON_NO' | 'UNPOWERED';
export type ProxSensorPowerState = 'OK' | 'UNPOWERED' | 'REVERSED';

/** Phase 8.1：單顆 3 線式 PNP/NPN 近接開關接線診斷狀態 */
export interface ProxSensorChannelStatus {
  componentId: string;
  polarity: 'PNP' | 'NPN';
  powerState: ProxSensorPowerState;
  outInputAddress: string | null;
  polarityMatchesSs: boolean;
}

/** Phase 8.1：第 6 題 3 線式近接開關（PNP/NPN）與變頻器乾接點（INV COM/FWD/SPS）接線狀態 */
export interface ProxWiringStatus {
  sensors: Record<string, ProxSensorChannelStatus>;
  invComConnected: boolean;
  invFwdWired: boolean;
  invSpsWired: boolean;
}

/** Phase 6.1：第 4 題 FBs-1HLC5 秤重模組 RS-485 與 4 位 BCD 指撥開關即時接線狀態 */
export interface CommWiringStatus {
  modulePowered: boolean;
  modulePolarityReversed: boolean;
  rs485Connected: boolean;
  rs485SgConnected: boolean;
  polarityReversed: boolean;
  rs485Shorted: boolean;
  dswWired: boolean;
  dswDataStartX: string | null;
  dswStrobeStartY: string | null;
  dswStrobeComGroup: string | null;
  dswStrobeComValid: boolean;
  dswErrors: string[];
}

/** Phase 5.1：第 3 題伺服驅動器 CN1 四迴路、槽型光電與手搖輪即時接線狀態 */
export interface ServoWiringStatus {
  opcPowered: boolean;
  sgGrounded: boolean;
  sonEnergized: boolean;
  pulseAxis: 1 | 2 | null;
  pulseWired: boolean;
  dirWired: boolean;
  rdyInputAddress: string | null;
  mpgPowered: boolean;
  mpgX5Occupied: boolean;
  sensorModes: Record<string, PhotoSensorMode>;
}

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
  /** 僅於 Netlist 包含伺服／光電／MPG 端子時填充，對第 1、2 題維持 undefined */
  servoChannel?: ServoWiringStatus;
  /** 僅於 Netlist 包含秤重模組 RS-485 或 DSW 指撥開關端子時填充，對第 1～3 題維持 undefined */
  commChannel?: CommWiringStatus;
  /** 僅於 Netlist 包含 3 線式 PNP/NPN 近接開關或變頻器邏輯端時填充，對第 1～5 題維持 undefined */
  proxChannel?: ProxWiringStatus;
}
