# 指令集架構（ISA）與跨層資料契約（ISA_AND_CONTRACTS）

本文件為 `core-wiring`、`core-plc`、`core-grader` 之間唯一權威的 TypeScript 介面定義、電路求解規則與三菱 FX 虛擬機行為規範。

---

## 1. 動態接線層契約（`packages/core-wiring`）

### 1.1 資料型別定義（Phase 2.9 雙電源域與線色擴充）
```ts
export type WireColor = 'DC_BLUE' | 'AC_YELLOW';
export type PowerDomain = 'DC' | 'AC' | 'NONE';

export type WiringNodeType =
  | 'POWER_POS'   // PLC 內部 DC 24V+（或舊純 DC 測試）
  | 'POWER_GND'   // PLC 內部 DC 0V
  | 'POWER_AC_L'  // 控制電源 AC 220V 相線 L（單一總電源）
  | 'POWER_AC_N'  // 控制電源 AC 220V 中性線 N
  | 'PLC_AC_L'    // PLC 左側交流受電端 L（具電源阻抗，與 N/G 絕緣）
  | 'PLC_AC_N'    // PLC 左側交流受電端 N
  | 'PLC_AC_G'    // PLC 左側保護接地端 G
  | 'PSU_AC_L'    // 外掛直流電源供應器 AC 220V 輸入 L（與 N/DC 絕緣）
  | 'PSU_AC_N'    // 外掛直流電源供應器 AC 220V 輸入 N
  | 'PSU_DC_POS'  // 外掛直流電源供應器 DC 24V+ 輸出（須 AC L/N 受電才激活）
  | 'PSU_DC_GND'  // 外掛直流電源供應器 DC 0V 輸出
  | 'SR_DC_POS'   // 安全電驛模組 DC 24V+ 電源端（具極性檢核，與 0V 絕緣）
  | 'SR_DC_GND'   // 安全電驛模組 DC 0V 電源端
  | 'HMI_DC_POS'  // 人機介面（HMI）DC 24V+ 供電端（具電源阻抗，與 0V/G 絕緣，須由外掛 PSU 供電）
  | 'HMI_DC_GND'  // 人機介面（HMI）DC 0V 供電端
  | 'HMI_DC_G'    // 人機介面（HMI）保護接地端 G
  | 'PLC_SS'      // PLC 輸入共用端 S/S
  | 'PLC_IN'      // PLC 輸入點 X0~X37（八進位）
  | 'PLC_COM'     // PLC 輸出共用端 COM（可含 comGroup，如 COM1~COM4）
  | 'PLC_OUT'     // PLC 輸出點 Y0~Y37（八進位，綁定所屬 comGroup）
  | 'CONTACT_PIN' // 外部實體開關接點接腳（2 腳 A/B 或 3 腳 SPDT 共用腳 COM 配 NO/NC 之 B 腳）
  | 'LOAD_PIN'    // 外部實體負載線圈接腳（MC, PL, BZ, SV，每個負載有 A/B 兩腳）
  // Phase 8.1：第 6 題 3 線式 PNP/NPN 近接開關與變頻器無電壓邏輯端
  | 'PROX_VPOS'   // 3 線式近接開關電源 V+（棕色線，DC 24V+）
  | 'PROX_VNEG'   // 3 線式近接開關電源 V-（藍色線，DC 0V）
  | 'PROX_OUT'    // 3 線式近接開關訊號輸出 OUT（黑色線；PNP 導通至 V+、NPN 導通至 V-）
  | 'INV_COM'     // 變頻器邏輯輸入共點（無電壓乾接點低壓迴路，嚴禁接 AC）
  | 'INV_FWD'     // 變頻器正轉指令端
  | 'INV_SPS';    // 變頻器多段速（40% 低速）指令端

export interface WiringNode {
  id: string;
  type: WiringNodeType;
  address?: string;          // PLC_IN / PLC_OUT 用，例如 "X0", "Y10"
  comGroup?: string;         // PLC_COM / PLC_OUT 用，例如 "COM1"（預設 "COM0"）
  componentId?: string;      // 實體元件 ID，例如 "PB1", "PB2", "COS", "MC1", "PL1", "PXS1"
  contactType?: 'NO' | 'NC'; // CONTACT_PIN 用（pin === 'COM' 共用腳時可省略）
  contactIndex?: number;     // CONTACT_PIN 用，同元件多組獨立乾接點索引（預設 0）
  pin?: 'A' | 'B' | 'COM';   // 雙端 A/B 或 3 腳切換開關共用腳 COM
  sensorPolarity?: 'PNP' | 'NPN'; // PROX_* 3 線式近接開關輸出極性（預設 'PNP'）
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
  | 'PROX_POWER_MISSING'
  | 'PROX_POWER_REVERSED'
  | 'PROX_POLARITY_MISMATCH'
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
```

### 1.2 電路求解與防呆演算法（Graphology 雙電源域無向圖）
提供純函式 `solveWiring(netlist, physicalInputs, plcOutputs): WiringSolveResult` 與 `analyzeWireColors(netlist): WiringDiagnostic[]`，每次狀態更新時依序執行：

1. **靜態位址驗證**：
   - 檢查所有 `PLC_IN` 與 `PLC_OUT` 的 `address` 是否為合法八進位（`X0–X37`、`Y0–Y37`）。若非法，記錄 `INVALID_ADDRESS` 並回傳 `ok: false`。
2. **建立動態開關子圖（嚴格阻抗邊界）**：
   - 加入所有使用者導線 `edges` 作為無向邊；`LOAD_PIN`、`PLC_SS`、`PLC_IN`、`PLC_AC_L`、`PLC_AC_N`、`PLC_AC_G` 內部彼此不建立無阻抗邊，且 `SR` 各乾接點群組（`a1`/`a2`/`b1`）完全電氣隔離。
   - 針對每個外部開關接點群組（相同 `(componentId, contactType, contactIndex ?? 0)` 之 `A`［或同 `(componentId, contactIndex)` 之 `COM` 共用腳］與 `B`）：
     - `NO`（常開）：`isActuated === true` 時閉合（例：3 腳 `COS` 位置 2 閉合 `COM ↔ 2`）。
     - `NC`（常閉）：`isActuated === false` 時閉合（例：3 腳 `COS` 位置 1 閉合 `COM ↔ 1`）。
   - 針對每個 `PLC_OUT` 節點：當 `plcOutputs[address] === true` 時，在該 `PLC_OUT` 與對應同 `comGroup` 之 `PLC_COM` 間加入閉合邊。
3. **交直流短路與混接偵測（最高優先權）**：
   - `SHORT_CIRCUIT`：DC `24V+` 直接連通 DC `0V` → `shortCircuit: true` 鎖定中止。
   - `AC_SHORT_CIRCUIT`：AC `L` 直接連通 AC `N` → `shortCircuit: true` 鎖定中止。
   - `AC_DC_MIXED`：AC 電源極連通 DC 電源極、DC 誤接 `PLC_AC_L`/`N`、AC 誤接 `PLC_SS`/`PLC_IN`，或單一負載兩端跨接 AC 與 DC → `shortCircuit: true` 鎖定中止。
4. **PLC 交流受電檢核（僅於 Netlist 含 `PLC_AC_L`/`PLC_AC_N` 時啟用，確保舊純 DC 測試向下相容）**：
   - 須確認 `PLC_AC_L` 與 `PLC_AC_N` 分別連通至 `POWER_AC_L` 與 `POWER_AC_N`；否則回傳 `MISSING_PLC_AC_POWER` 且輸入與負載歸零。
5. **輸入迴路判定（DC 24V Sink 漏型 / Source 源型）**與**雙電源域輸出負載判定**：
   - 每個具 `LOAD_PIN (A, B)` 之實體負載，只要跨接於 AC 域（`POWER_AC_L ↔ POWER_AC_N`）或向下相容之 DC 域（`POWER_POS ↔ POWER_GND`），即判定導通 `true`。
6. **串聯中段線色驗證（`analyzeWireColors`）**：
   - 建立「全開關接點＋全 `COM ↔ Y` 繼電器＋全負載閉合」之拓樸電源域傳播圖（不跨接獨立乾接點，故 `SR a1` 走 DC、`SR a2` 走 AC 互不干擾），判定每條具 `wireColor` 導線（包含 `Y4 → MC1-a` 等靜態浮空之串聯中段導線）所屬電源域，檢核 DC 須為 `DC_BLUE`、AC 須為 `AC_YELLOW`。

### 1.4 接線拓樸 I/O 反推契約（Phase 2.7 / 2.9 `extractIoMapping`）
```ts
export type InputPolarity = 'SINK' | 'SOURCE' | 'UNWIRED' | 'CONFLICT';

export interface IoContactRef {
  componentId: string;
  contactType: 'NO' | 'NC';
  contactIndex: number;
  isSpdt?: boolean; // 3 腳切換開關（如 COS：位置1/NC、位置2/NO）
}

export interface IoInputMappingEntry {
  address: string;            // 正規化八進位位址，例如 "X0", "X10"
  wired: boolean;             // 是否連通至外部開關並形成完整輸入迴路
  contacts: IoContactRef[];   // 串接開關鏈
  chainLabel: string;         // 例如 "PB2 (NO)"、"TH1 (NC)"、"COS (位置2/NO)"
}

export interface ComGroupMappingEntry {
  comGroup: string;           // 例如 "COM1", "COM2", "COM3", "COM4"
  powerSource: 'POWER_POS' | 'POWER_GND' | 'POWER_AC_L' | 'POWER_AC_N' | 'NONE';
  powerDomain: PowerDomain;   // 'AC' | 'DC' | 'NONE'
  seriesContacts: IoContactRef[]; // 串於電源與 COM 間的接點（如 SR NO）
  label: string;              // 例如 "AC L 經 SR(NO)"、"AC L"、"未接電源"
}

export interface IoOutputMappingEntry {
  address: string;            // 正規化八進位位址，例如 "Y0", "Y4", "Y11"
  comGroup: string;           // 所屬共用端群組，例如 "COM1"
  powerDomain: PowerDomain;   // 'AC' | 'DC' | 'NONE'
  wireColors: WireColor[];    // 該輸出迴路實際使用之線色
  wired: boolean;
  loadIds: string[];          // 驅動的實體負載 ID，例如 ["MC1"]、["PL1"]
  seriesContacts: IoContactRef[]; // 串於 Y 與負載間的輔助接點（如 MC1 NO）
  comContacts: IoContactRef[];    // 串於 COM 電源側之安全接點（如 SR NO）
  chainLabel: string;         // 例如 "MC1"、"MC1(NO) → PL1"、"BZ"
}

export interface IoMappingReport {
  polarity: InputPolarity;
  polarityLabel: string;
  plcAcPowered: boolean;
  inputs: IoInputMappingEntry[];
  comGroups: ComGroupMappingEntry[];
  outputs: IoOutputMappingEntry[];
}
```

---

## 2. 結構化階梯圖 AST 與編譯契約（`packages/core-plc`）

### 2.1 Ladder AST 型別定義
```ts
export type ConditionNode =
  | { type: 'SERIES'; children: ConditionNode[] }
  | { type: 'PARALLEL'; children: ConditionNode[] }
  | { type: 'CONTACT_NO'; operand: string }          // LD / AND / OR
  | { type: 'CONTACT_NC'; operand: string }          // LDI / ANI / ORI
  | { type: 'CONTACT_PULSE_UP'; operand: string }    // LDP / ANDP / ORP
  | { type: 'CONTACT_PULSE_DOWN'; operand: string }  // LDF / ANDF / ORF
  | { type: 'INV' };                                 // 邏輯反轉

export type OutputNode =
  | { type: 'COIL_OUT'; operand: string }                  // OUT Y0 / M0
  | { type: 'COIL_SET'; operand: string }                  // SET Y0 / M0 / S0
  | { type: 'COIL_RST'; operand: string }                  // RST Y0 / M0 / T0 / C0 / S0
  | { type: 'COIL_PLS'; operand: string }                  // PLS M10
  | { type: 'COIL_PLF'; operand: string }                  // PLF M11
  | { type: 'COIL_TMR'; operand: string; preset: number }  // TMR T0 K50 (100ms 基準)
  | { type: 'COIL_CNT'; operand: string; preset: number }  // CNT C0 K3
  | { type: 'COIL_ALTP'; operand: string }                 // ALTP M0 / Y0（上升沿交替）
  | { type: 'COIL_ZRST'; start: string; end: string }      // ZRST M0 M20
  | { type: 'COIL_CMP'; s1: string; s2: string; dest: string }; // Phase 4.1：CMP K1 C0 M10 (FNC 10)

export interface OutputBranch {
  condition?: ConditionNode; // 選填：該輸出分支獨有的前置串聯條件
  output: OutputNode;
}

export interface LadderRung {
  rungIndex: number;
  comment?: string;
  stlState?: string;               // Phase 2.8：若設定（如 "S0"），表示於左母線掛載 [STL Sx] 開啟步進狀態區間
  isRet?: boolean;                 // Phase 2.8：若為 true，表示獨立之 [RET] 步進結束列（返回主母線）
  condition: ConditionNode | null; // null 表示直接連接左母線／步進副母線（等同恆通 M8000 / true）
  outputs: OutputBranch[];
}

export interface LadderProgram {
  rungs: LadderRung[];
}
```

### 2.1.1 2D 柵格階梯圖契約（Phase 2.5 GX Works2 雙向轉換）
```ts
export const DEFAULT_GRID_COLS = 12; // Phase 2.10：GX Works2 12 欄（1..12），支援 2~3 格多詞元指令與自動擴欄

export interface GridSymbolSpanMeta {
  tokens: string[];        // 例：['OUT', 'T0', 'K50']、['SET', 'S0']、['STL', 'S0']、['CMP', 'K1', 'C0', 'M10']
  span: 1 | 2 | 3 | 4;     // 佔用欄寬（1=單格線圈/接點/RET；2=SET/RST/PLS/PLF/ALTP/STL；3=TMR/CNT/ZRST；4=CMP）
  align: 'LEFT' | 'RIGHT'; // STL 靠左 col 0..1；多格輸出靠右 col (cols-span)..(cols-1)
}

export interface GridSearchMatch {
  rungIdx: number;
  row: number;
  col: number;
  matchKind: 'CELL' | 'COMMENT';
}

export type ContactCellNode =
  | { type: 'CONTACT_NO'; operand: string }
  | { type: 'CONTACT_NC'; operand: string }
  | { type: 'CONTACT_PULSE_UP'; operand: string }
  | { type: 'CONTACT_PULSE_DOWN'; operand: string }
  | { type: 'INV' };

export type GridCellSymbol =
  | { kind: 'CONTACT'; node: ContactCellNode }
  | { kind: 'OUTPUT'; node: OutputNode }
  | { kind: 'STL'; operand: string } // 僅置於 (0, 0) 左母線，形成步進副母線
  | { kind: 'RET' };                 // 獨立 [RET] 步進結束列（置於 (0, 0)）

export interface RungGrid {
  rungIndex: number;
  comment?: string;
  cols: number;
  rows: number;
  cells: Array<Array<GridCellSymbol | null>>; // [rows][cols]
  hWires: boolean[][];                        // [rows][cols]，與 CONTACT 互斥且 col=cols-1 恆 false
  vWires: boolean[][];                        // [rows][cols]，(r,c) 左側縱線連接 (r,c)<->(r+1,c)，c>=1
}

export interface LadderGridProgram {
  rungs: RungGrid[];
}

export type GridCompileErrorCode =
  | 'INVALID_CELL_PLACEMENT'
  | 'INVALID_ADDRESS'
  | 'INVALID_PARAM'
  | 'MISSING_OUTPUT'
  | 'DISCONNECTED_OUTPUT'
  | 'DANGLING_CONTACT'
  | 'DANGLING_WIRE'
  | 'SHORTED_CONTACT'
  | 'BACKFEED_LOOP'
  | 'UNSUPPORTED_BRIDGE_TOPOLOGY'
  | 'INVALID_INV_PLACEMENT'
  | 'INVALID_STL_PLACEMENT'
  | 'MISSING_RET';

export interface GridCompileError {
  rungIndex: number;
  row: number;
  col: number;
  code: GridCompileErrorCode;
  message: string;
}

export interface GridCompileResult {
  ok: boolean;
  program: LadderProgram | null;
  errors: GridCompileError[];
}

export interface RungPowerFlow {
  energizedJunctions: boolean[][]; // [rows][cols]
  energizedHWires: boolean[][];    // [rows][cols]
  energizedVWires: boolean[][];    // [rows][cols]
  energizedCells: boolean[][];     // [rows][cols]
}

export interface GridPowerFlow {
  rungs: RungPowerFlow[];
}
```

### 2.1.2 鍵盤指令直打解析契約（Phase 2.6 / 2.8.5 `parseLadderCommand` 與 `describeCommandPreview`）
> **Phase 2.8.5 簡寫直打規則**：`parseLadderCommand()` 除支援全部顯式指令外，亦支援省略指令名前綴之軟元件簡寫：
> - 單一 `X`/`T`/`C`/`M`（含 `M8000–M8014`）/`S` → 串聯常開接點（`CONTACT_SERIAL`, `CONTACT_NO`）；
> - 單一 `Y` → 輸出線圈（`OUTPUT`, `COIL_OUT`）；
> - 兩詞元 `T<n> [K]<val>` / `C<n> [K]<val>` → 計時器 `COIL_TMR` / 計數器 `COIL_CNT`；
> - `filterCommandSuggestions()` 於偵測到「軟元件字首＋數字」（如 `s0`/`t0`/`c0`/`x0`/`y0`）時回傳空陣列以防關鍵字補全誤搶 `Enter`；`describeCommandPreview(rawInput)` 回傳即時中文預覽提示。

```ts
export interface CommandPreviewHint {
  kind: 'READY' | 'HINT';
  badge: string; // 例如 "接點"、"線圈"、"計時器"、"計數器"、"步進"、"簡寫提示"
  text: string;  // 例如 "Enter → 常開接點 X0"、"Enter → 輸出線圈 (Y0)"
}
```
```ts
export type LadderCommandCategory =
  | 'CONTACT_SERIAL'
  | 'CONTACT_PARALLEL'
  | 'OUTPUT'
  | 'APP';

export interface LadderCommandCatalogEntry {
  keyword: string;       // 例如 "LD", "LDI", "OUT", "OUT T", "OUT C", "SET", "ZRST"
  insertText: string;    // Tab 補全寫入字串，例如 "LD ", "OUT T", "INV"
  category: LadderCommandCategory;
  symbol: string;        // 簡圖，例如 "┤ ├─", "( )", "[TMR]"
  syntax: string;        // 例如 "OUT T<n> K<val>"
  example: string;       // 例如 "OUT T0 K50"
  description: string;   // 中文說明
}

export type ParsedCommandPlacement =
  | {
      kind: 'CONTACT_SERIAL';
      mnemonic: 'LD' | 'LDI' | 'AND' | 'ANI' | 'LDP' | 'LDF' | 'ANDP' | 'ANDF' | 'INV';
      node: ContactCellNode;
    }
  | {
      kind: 'CONTACT_PARALLEL';
      mnemonic: 'OR' | 'ORI' | 'ORP' | 'ORF';
      node: ContactCellNode;
    }
  | {
      kind: 'OUTPUT';
      mnemonic: 'OUT' | 'TMR' | 'CNT' | 'SET' | 'RST' | 'PLS' | 'PLF' | 'ALTP' | 'ZRST';
      node: OutputNode;
    };

export type LadderCommandErrorCode =
  | 'EMPTY_INPUT'
  | 'UNKNOWN_COMMAND'
  | 'MISSING_OPERAND'
  | 'TOO_MANY_OPERANDS'
  | 'INVALID_OCTAL_ADDRESS'
  | 'INVALID_ADDRESS'
  | 'READONLY_OR_UNSUPPORTED_TARGET'
  | 'INVALID_PRESET'
  | 'INVALID_RANGE';

export interface LadderCommandError {
  code: LadderCommandErrorCode;
  message: string;
  badToken?: string;
  suggestion?: string;
}

export type ParsedLadderCommandResult =
  | { ok: true; command: ParsedCommandPlacement; normalizedText: string }
  | { ok: false; error: LadderCommandError };
```

### 2.2 PLC-DSL 指令格式
```ts
export type Opcode =
  // MVP 16 核心指令
  | 'LD' | 'LDI' | 'AND' | 'ANI' | 'OR' | 'ORI'
  | 'ANB' | 'ORB'
  | 'OUT' | 'SET' | 'RST' | 'TMR' | 'CNT' | 'PLS' | 'PLF'
  | 'END'
  // 編譯器與工乙實戰必備延伸指令
  | 'MPS' | 'MRD' | 'MPP'
  | 'LDP' | 'LDF' | 'ANDP' | 'ANDF' | 'ORP' | 'ORF'
  | 'INV' | 'ALTP' | 'ZRST' | 'CMP' | 'STL' | 'RET';

export interface PlcInstruction {
  step: number;        // 指令步序（0-based）
  rungIndex: number;   // 所屬階梯圖行號（供 Phase 3 Program Slicer 使用）
  op: Opcode;
  operand?: string;    // 例如 "X0", "Y0", "M0", "T0", "C0"（CMP 時為起始目標 D，如 "M10"）
  preset?: number;     // TMR / CNT 的 K 常數值
  endOperand?: string; // ZRST 的結束元件
  s1?: string;         // CMP 來源 1（K / C / T / D）
  s2?: string;         // CMP 來源 2（K / C / T / D）
}
```

### 2.3 AST 轉 PLC-DSL 編譯規則（`compileLadderToDsl(program)`）
- 所有操作數於編譯期即執行位址合法性檢查（包含八進位 `X/Y` 檢查），不合法立即拋出 `CompileError`。
- **條件樹展開（DFS）**：
  - `SERIES([c0, c1, ...])`：先編譯 `c0`；對後續每個 `ci`，若為單一接點則直接輸出 `AND`/`ANI`/`ANDP`/`ANDF`，若為複合區塊（如 `PARALLEL`）則先以區塊起點模式編譯 `ci` 再補發 `ANB`。
  - `PARALLEL([c0, c1, ...])`：先編譯 `c0`；對後續每個 `ci`，若為單一接點則直接輸出 `OR`/`ORI`/`ORP`/`ORF`，若為複合區塊（如 `SERIES`）則先以區塊起點模式編譯 `ci` 再補發 `ORB`。
  - `condition === null` 時，自動發出 `LD M8000` 作為恆通主幹。
- **多輸出分支展開（`outputs.length > 1`）**：
  - 第 1 個分支前發 `MPS`；中間分支（`1 .. n-2`）前發 `MRD`；最後一個分支（`n-1`）前發 `MPP`。
  - 若該分支帶有獨有 `branch.condition`，則將該條件串聯（`AND` / `ANB`）於分支堆疊頂端後，再發出輸出指令。
- 程式最末自動補上 `END` 指令，並提供 `formatDslToText(instructions): string` 輸出人類與 AI 可讀之文字指令表（例如 `0000 LD X0`）。

---

## 3. PLC 堆疊式虛擬機規格（`PlcVM`）

### 3.1 記憶體配置與定址規則
```ts
export interface TimerState {
  en: boolean;       // 本週期驅動條件
  accMs: number;     // 累計時間（毫秒）
  presetMs: number;  // 設定時間（K * 100ms）
  done: boolean;     // 達設定值導通狀態
}

export interface CounterState {
  prevIn: boolean;   // 上一掃描週期驅動條件（用於上升沿判定）
  acc: number;       // 當前計數值
  preset: number;    // 設定計數值 K
  done: boolean;     // 達設定值導通狀態
}

export interface PlcMemory {
  X: Record<string, boolean>;        // X0~X37（八進位）
  Y: Record<string, boolean>;        // Y0~Y37（八進位）
  M: Record<number, boolean>;        // M0~M1023（含停電保持 M500~M1023）+ 特殊繼電器 M8000, M8002, M8003, M8011~M8014
  S: Record<number, boolean>;        // S0~S599（三菱 FX3G/FX3U 步進狀態，相容 ZRST S10 S500 與 STL S300）
  T: Record<number, TimerState>;     // T0~T199 (100ms 通用), T200~T245 (10ms 通用), T246~T249 (1ms 積算), T250~T255 (100ms 積算)
  C: Record<number, CounterState>;   // C0~C199（C100~C199 停電保持）+ C253（32-bit 停電保持高速計數器）
  D: Record<number, number>;         // D0~D599（D0~D199 一般區、D200~D511 停電保持區、D512~D599 擴充區）+ 特殊暫存器 D8013~D8019 / D8340~D8351 / D8400~D8421
  Z: Record<number, number>;         // Z0~Z7（變址暫存器）
  edgePrev: Record<number, boolean>; // 以 instruction.step 為鍵，儲存邊緣偵測上一週期狀態
  elapsedMs: number;                 // 累計模擬時間（ms）
  scanCount: number;                 // 累計掃描次數
}
```
- **八進位驗證函式**：`isValidOctalAddress(addr: string)` 僅允許 `^[XY]([0-3]?[0-7])$`（允許前導零如 `X000` 並正規化為 `X0`；嚴格拒絕 `X8`、`X9`、`X18`、`Y8`、`Y9` 等）。
- **三菱 FX3G/FX3U 計時器分級表（`getTimerSpec(index)`）**：
  - `T0–T199`：100ms 通用型（`retentive: false`，條件轉 FALSE 或離開 `STL` 區間立即歸零）。
  - `T200–T245`：10ms 通用型（`retentive: false`，條件轉 FALSE 或離開 `STL` 區間立即歸零）。
  - `T246–T249`：1ms 積算型（`retentive: true`，斷電與離開 `STL` 區間皆保持 `accMs` 與 `done`，僅靠 `RST`/`ZRST` 歸零）。
  - `T250–T255`：100ms 積算型（`retentive: true`，斷電與離開 `STL` 區間皆保持 `accMs` 與 `done`，僅靠 `RST`/`ZRST` 歸零）。

### 3.2 特殊輔助繼電器自動更新規則（每週期階段 1 執行）
| 元件 | 更新規則 |
| :--- | :--- |
| **M8000** | 處於 RUN 模式時恆為 `true` |
| **M8002** | 僅在 `scanCount === 0`（第一個掃描週期）為 `true`，之後恆為 `false` |
| **M8003** | 初始脈衝反向（`!M8002`）：冷開機首掃描 `false`，第 2 掃描起恆為 `true` |
| **M8011** | 10ms 時鐘脈波：`Math.floor(elapsedMs / 5) % 2 === 0` |
| **M8012** | 100ms 時鐘脈波：`Math.floor(elapsedMs / 50) % 2 === 0` |
| **M8013** | **1s 時鐘脈波（500ms ON / 500ms OFF）**：`Math.floor(elapsedMs / 500) % 2 === 0` |
| **M8014** | 1min 時鐘脈波：`Math.floor(elapsedMs / 30000) % 2 === 0` |
| **M8034** | **全部輸出禁止（可讀寫特殊繼電器）**：支援 `OUT` / `SET` / `RST`；於階段 3 輸出刷新時若為 `true`，所有實體輸出 `Y` 強制回傳 `false`（不破壞內部 `M`/`S` 與程式掃描） |

### 3.3 指令堆疊行為定義（`stack: boolean[]`，頂端為目前運算結果）
| 指令 | 堆疊與記憶體行為 |
| :--- | :--- |
| `LD op` / `LDI op` | 讀取 `val = readBit(op)`，執行 `stack.push(val)` / `stack.push(!val)` |
| `AND op` / `ANI op` | `a = stack.pop()`，執行 `stack.push(a && val)` / `stack.push(a && !val)` |
| `OR op` / `ORI op` | `a = stack.pop()`，執行 `stack.push(a \|\| val)` / `stack.push(a \|\| !val)` |
| `LDP op` / `LDF op` | 讀取 `val = readBit(op)`、`prev = edgePrev[step] ?? false`；上升沿 `(!prev && val)` / 下降沿 `(prev && !val)` 推入堆疊，並更新 `edgePrev[step] = val` |
| `ANDP` / `ANDF` / `ORP` / `ORF` | 同 `LDP`/`LDF` 計算邊緣布林值 `edge` 並更新 `edgePrev[step]`，再與 `stack.pop()` 執行 `&&` 或 `\|\|` 推回堆疊 |
| `ANB` / `ORB` | `b = stack.pop(); a = stack.pop(); stack.push(a && b)` 或 `stack.push(a \|\| b)` |
| `INV` | `stack[stack.length - 1] = !stack[stack.length - 1]` |
| `MPS` | 複製頂端並壓入：`stack.push(stack[stack.length - 1])` |
| `MRD` | 丟棄當前分支頂端，重新複製前一層保存值：`stack.pop(); stack.push(stack[stack.length - 1])` |
| `MPP` | 丟棄當前分支頂端，還原保存值至頂端：`stack.pop()` |
| `OUT op` | 讀取 `top = stack[stack.length - 1]`（不彈出），執行 `writeBit(op, top)`。**同週期多次 `OUT` 同一元件時，後寫覆蓋前寫（雙線圈特性）** |
| `SET op` | 若 `top === true`，執行 `writeBit(op, true)`；`false` 時保持不變 |
| `RST op` | 若 `top === true`：`Y/M/S` 設為 `false`；`T` 設 `accMs = 0, done = false, en = false`；`C` 設 `acc = 0, done = false` |
| `TMR T_n K_val` | 依 `getTimerSpec(n)` 計算 `presetMs = K_val * unitMs`（`T0–199`/`T250–255` 為 100ms、`T200–245` 為 10ms、`T246–249` 為 1ms）。`top === true` 時 `en = true`、`accMs = min(accMs + dtMs, presetMs)`，達標 `done = true`（`K0` 當週期立即 `done = true`）。`top === false` 時：通用型（`T0–T245`）**立即歸零**；積算型（`T246–T255`）僅設 `en = false` 並**完整保持 `accMs` 與 `done`**（離開 `STL` Off-Cleanup 亦不清除），僅由 `RST`/`ZRST` 歸零 |
| `STL S_n` / `RET` | 支援並行雙步進（如 `STL S0` 同階梯 `SET S20` + `SET S80`）與主母線預設值後接 `STL` 覆寫（如 `STL S81` 執行 `ZRST Y1 Y17` 急停遮罩）。離開 `STL` 區間之 Off-Cleanup 僅清除普通 `OUT`/`PLS`/`PLF` 與通用計時器 `T0–T245`，且 `activeWrittenBits` 僅採計主母線與掃描結尾仍為 ON 之 `STL` 區間寫入（排除正離開之來源 `STL`），並保留積算計時器 `T246–T255` |
| `CNT C_n K_val` | 一般 16 位元計數器（`C0–C199`，其中 `C100–C199` 停電保持）：計算 `effectivePreset = Math.max(1, K_val)`（`K0` 動作同 `K1`）。若本掃描曾執行 `RST`/`ZRST` 清除 `C_n`，同掃描封鎖計數（維持 `acc = 0, done = false` 並更新 `prevIn = top`）；否則上升沿（`!prevIn && top`）僅於 `acc < effectivePreset` 時遞增 `acc += 1`，達標即置 `done = true` 並鎖定停止累加。`C253` 為 32 位元停電保持高速計數器。`top` 轉 `false` 時不歸零，須靠 `RST`/`ZRST` 歸零 |
| `PLS op` / `PLF op` | 讀取 `prev = edgePrev[step] ?? false`；偵測 `top` 上升沿 `(!prev && top)` 或下降沿 `(prev && !top)`，執行 `writeBit(op, edge)`（僅於觸發該掃描週期為 `true`，下一週期自動變 `false`），並更新 `edgePrev[step] = top` |
| `ALTP op` | 偵測 `top` 上升沿 `(!prev && top)` 時反轉 `op` 狀態：`writeBit(op, !readBit(op))`，更新 `edgePrev[step] = top` |
| `ZRST start end` | 若 `top === true`，將 `start` 至 `end`（須為同類元件且 `start <= end`；`C` 區間嚴禁跨越一般計數器 `C0–C199` 與高速計數器 `C253`）區間內所有元件執行 `RST` |
| `CMP S1 S2 D` | （FNC 10，Phase 4.1）若 `top === true`，比較數值 `S1` 與 `S2`（支援 `K` 整數、`H` 十六進位常數、`C0–C199`/`C253` 當前值、`T0–T255` 當前格數、`D0–D599` 與 `Z0–Z7`）：`S1 > S2` → `D=1, D+1=0, D+2=0`；`S1 == S2` → `D=0, D+1=1, D+2=0`；`S1 < S2` → `D=0, D+1=0, D+2=1`。`top === false` 時保持 `D..D+2` 原狀態不變更 |
| `END` | 終止本輪掃描，清空 `stack`，進入階段 3 輸出刷新 |

### 3.4 嚴格三階段掃描週期（`vm.step(inputs, dtMs)`）
1. **階段 1（輸入取樣）**：將 `inputs` 快照寫入 `X`；若 `scanCount > 0` 則累加 `elapsedMs += dtMs`（確保第 1 掃描週期在 `t = 0ms` 時 `M8002 === true`、`M8003 === false`）；更新 `M8000`、`M8002`、`M8003`、`M8011`–`M8014`。
2. **階段 2（指令執行）**：清空 `stack`，由 `step = 0` 依序執行至 `END`（跨 Rung `rungIndex` 切換時清空 `stack` 以確保堆疊隔離），更新 `M`、`T`、`C`、`S` 與 `Y` 映象區（註：掃描過程中讀取 `Y` 接點應反映當下映象區數值，但外部硬體負載要等階段 3 才刷新）。
3. **階段 3（輸出刷新）**：若 `M8034 === true` 則強制回傳全部鍵值為 `false` 的輸出快照（禁止全部實體輸出，不破壞內部 `M`/`S`）；否則回傳本週期最終 `Y` 映象區快照（淺拷貝），`scanCount += 1`。

---

## 4. 自動批改與失敗日誌契約（`packages/core-grader`）

```ts
export interface FlashingExpectation {
  hz: number;
  antiPhaseWith?: string; // 選填：與指定負載呈 180° 反相交互閃爍（例如 PL1 與 PL4）
}

export interface TestStepExpect {
  loads?: Record<string, boolean>;               // 恆亮 / 熄滅檢查，例如 { MC1: true, PL1: true }
  flashing?: Record<string, FlashingExpectation>; // 閃爍 / 交互閃爍 / 斷續響檢查
  windowMs?: number;                             // 採樣視窗（預設 2000ms）
}

export interface TestbenchStep {
  action?: 'PRESS' | 'RELEASE' | 'SET_SWITCH' | 'TRIP' | 'RESET';
  target?: string;                // 實體元件 ID，例如 "PB1", "PB6", "TH1", "COS", "CB1", "CB2"
  value?: string | boolean;       // 選擇開關位置等
  durationMs?: number;            // 按下持續時間
  waitMs?: number;                // 推進的虛擬時間
  tier?: 'PRIMARY' | 'SECONDARY'; // 單軌寫法相容欄位
  expect?: TestStepExpect;        // 單軌寫法相容欄位
  primaryExpect?: TestStepExpect; // 雙軌：同一步驟之主要功能檢核（馬達）
  secondaryExpect?: TestStepExpect; // 雙軌：同一步驟之次要功能檢核（燈號/閃爍/BZ/計時）
  secondaryWeight?: number;       // 選填：對應官方次要評分表之項目配重（Q1 合計 65 項）
  failCode?: string;
  errorMsg?: string;
}

export interface TestbenchCase {
  questionId: string;
  caseId?: string;                // 例如 "壹" ~ "拾壹"
  caseName: string;
  steps: TestbenchStep[];
}

export interface ComplianceCheckConfig {
  plMcPairs?: Array<{ lampId: string; contactorId: string }>; // §4.1 PL 不得脫離 MC 輔助接點直驅
  emoForbiddenDirectIds?: string[];                           // §4.4 EMO 不得直連 PLC_IN
  failSafeNcComponents?: string[];                            // §4.2 TH1~TH3 須為 NC 斷線即跳脫
}

export interface TestbenchSuite {
  questionId: string;
  title: string;
  secondaryMaxAllowed: number; // 例如 Q1 官方標準：65 項容錯 13 項（20%）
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
  failedComponent: string; // 供 Program Slicer 反查 Netlist 用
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

// Phase 2.7：第 1 關外部接線審核結果契約（validateWiringStage）
export interface WiringStageCheckItem {
  id: string;
  title: string;
  passed: boolean;
  detail: string;
}

export interface WiringStageValidationResult {
  questionId: string;
  passed: boolean;
  passedCount: number;
  totalCount: number;
  checks: WiringStageCheckItem[];
  ioMapping: IoMappingReport;
}
```

---

## 5. 反向靜態程式切片器契約（`packages/core-slicer`，Phase 3）

> 純 TypeScript、零 DOM 依賴、零 `node:crypto` 依賴（Browser / Node.js 雙環境輸出 100% 一致）。

```ts
export interface SliceInputWiringSummary {
  address: string;            // 正規化八進位輸入位址，例如 "X3"
  chainLabel: string;         // 例如 "TH1 (NC)"、"COS (位置2/NO)"
  contacts: IoContactRef[];   // 結構化開關接點清單
}

export interface SliceOutputWiringSummary {
  address: string;            // 正規化八進位輸出位址，例如 "Y4"
  comGroup: string;           // 例如 "COM2"
  powerDomain: PowerDomain;   // 'AC' | 'DC' | 'NONE'
  loadIds: string[];          // 驅動的實體負載，例如 ["PL1"]
  seriesContacts: IoContactRef[]; // 串接輔點（例如 MC1 NO）
  comContacts: IoContactRef[];    // COM 電源側保護接點（例如 SR NO）
  chainLabel: string;         // 例如 "MC1(NO) → PL1"
}

export interface SlicedRungEntry {
  rungIndex: number;
  comment?: string;
  stlContext?: string;        // 該階梯所屬之步進狀態（如 "S20"）
  isStlHeader?: boolean;      // 是否為 [STL Sx] 標題列
  isRet?: boolean;            // 是否為 [RET] 結束列
  dslText: string;            // 附原始步序號之 PLC-DSL 指令片段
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
  questionId?: string;
  /** 步進狀態（S0–S599）反向展開最大跳數上限，防止循環 SFC 拉入整份程式（預設 2） */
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
  /** 純 TS 64-bit FNV-1a 十六進位指紋，供 (questionId + failCode + sliceHash) 快取 */
  sliceHash: string;
}
```

---

## 6. Phase 1 必備 Vitest 驗收測試清單

Antigravity 完成 Phase 1 後，以下測試案例必須全數實作並通過：
1. **八進位驗證**：`X0`, `X7`, `X10`, `Y17` 合法；`X8`, `X9`, `Y18`, `Y29` 拋出錯誤。
2. **接線短路偵測**：`24V+` 直接或經閉合開關直通 `0V` 時回傳 `shortCircuit: true` 並阻斷模擬。
3. **Sink / Source 極性切換**：同一顆按鈕在 `S/S` 接 `24V+`（Sink）與 `S/S` 接 `0V`（Source）下各自正確導通對應 `X` 點；未接 `S/S` 時回傳 `MISSING_SS_POWER`。
4. **自保持與互鎖**：傳統起保停階梯圖（`PB1` 啟動自保持、`PB2` 停止解除）運作正確。
5. **雙線圈後蓋前**：同一程式對 `Y0` 寫兩次 `OUT`，最終輸出以後者結果覆蓋前者。
6. **單週期脈波（`PLS`/`PLF`/`LDP`/`LDF`）**：觸發瞬間僅於單一掃描週期為 `true`，下一掃描週期立即為 `false`。
7. **計時器斷電歸零（`TMR`）**：`TMR T0 K10`（1000ms）累加至 600ms 時條件斷開，`accMs` 立刻歸零且 `done` 維持 `false`；持續通電滿 1000ms 後 `done === true`。
8. **計數器上升沿與歸零（`CNT`/`RST`）**：`CNT C0 K3` 持續通電不重複累加，必須經過 3 次上升沿才導通，且條件斷開仍保持，直到 `RST C0` 才歸零。
9. **特殊繼電器與延伸指令**：驗證 `M8002` 僅首週期為 `true`、`M8013` 每 500ms 反相、`ALTP` 單鍵交替、`ZRST` 區間清除、`MPS/MRD/MPP` 多輸出分支。
10. **三層解耦跨層整合測試（核心驗收）**：撰寫一份只操作實體名稱（`PB_START`, `PB_STOP`, `MC1`）的測試函式，驗證：
    - 情境 A：`PB_START(NO) -> X0`, `PB_STOP(NO) -> X1`, `Y0 -> MC1`（程式用 `ANI X1`）通過。
    - 情境 B：**改接線**為 `PB_START(NO) -> X5`, `PB_STOP(NC) -> X10`, `Y3 -> MC1`（程式改用 `AND X10`）後，**不修改實體測試函式**依然完全通過。

---

## 7. Phase 5.1 擴充契約（第 3 題定位 ISA、伺服 CN1 四迴路與多頁 HMI）

- **軟元件擴充（`packages/core-plc`）**：`D0–D599`（16/32 位元有號二補數）、`Z0–Z7`、`C253`（32 位元兩相高速計數器 `X3/X4`、`X5` 保留）、定位特殊旗標 `M8029` 與軸一／軸二（`M8340/3/4/9`, `D8340/D8341`；`M8350/3/4/9`, `D8350/D8351`）、動態計時器設定值 `OUT T<n> D<m>`。
- **指令擴充**：16/32 位元接點比較（3 格 `CONTACT_CMP`：`LD=`..`ORD<=`）、資料搬移（`MOV/MOVP/DMOV/DMOVP`）、四則運算（`ADD/SUB/MUL/DIV` 含 32 位元與脈衝；嚴守 `MUL` 16×16→32 位元、`DDIV` 商存 `D,D+1` / 餘數存 `D+2,D+3`）、遞增減（`INC/INCP/DEC/DECP`）、`ZRST D/Z`、雙軸 5 格定位指令（`DDRVI / DDRVA / DZRN`）。
- **外部硬體節點（`packages/core-wiring`）**：`SERVO_OPC/SG/PP/NP/SON/RDY`（自動識別軸一 `Y0/Y4` 或軸二 `Y1/Y5`，`OPC` 斷線滑台不動、`SG` 斷線 `SON/RDY` 失效）、四端子槽型光電 `SENSOR_VPOS/VNEG/L/OUT`（`L` 懸空 Dark-ON NO / `L→V+` Light-ON NC 安全失效）、`MPG_VPOS/VNEG/A/B`（含 `MPG_X5_CONFLICT` 檢查）。
- **多頁零 DOM HMI 與黑箱批改擴充**：支援 `pages`、`NUMERIC_DISPLAY`、`NUMERIC_INPUT`（僅限寫入 `D0–D599`）、`PAGE_SWITCH`、`alarms`（`M350/351/354`）；`TestStepExpect` 新增 `registers`、`slide`、`hmiBits`、`hmiFlashing`；`ComplianceCheckConfig.clauseLabel` 參數化各題章節名（Q1 `§4 其它規定`、Q2 `§7 其他規定`、Q3 `§9 其他規定`、Q4 `§2 其它規定`）。

---

## 8. Phase 6.1 擴充契約（第 4 題秤重通訊 ISA、停電保持與確定性 RTC）

- **軟元件與常數擴充（`packages/core-plc`）**：
  - 十六進位常數 `H0..HFFFF`（32-bit 至 `HFFFFFFFF`）；
  - 特殊通訊繼電器 `M8411`（受電 ON）、CH1/CH2 通訊參數暫存器 `D8400/D8401/D8420/D8421`（16-bit 可寫）、確定性即時鐘 `D8013–D8019`（唯讀，純算術推進零系統時鐘依賴）；
  - `M8011` 10ms 時鐘脈衝於 `dtMs >= 10`（含標準 `20ms`）改依 `scanCount` 奇偶交替以防 Nyquist 混疊；
  - FX3U 停電保持區（`M500–M1023`、`S500–S599`、`C100–C199`、`C253`、`D200–D511`、`T246–T255`）於 `PlcVM.powerCycle(outageDurationMs?)` 完整保留並推進 RTC，`PlcVM.hardReset()` 全清空。
- **新增指令與零 DOM 從站介面**：
  - `COIL_DSW`（FNC 72 `DSW S D1 D2 K1|K2`，5 格輸出）與 `COIL_ADPRW`（FNC 276 `ADPRW S S1 S2 S3 S4/D`，6 格輸出，支援 `H3`/`H6` 與獨立 `adprwOwnsM8029` 所有權隔離）；
  - `ModbusSlaveDevice` 與 `PlcCommChannelStatus` 介面，供 `Q4PlantModel`（內建 `FBs-1HLC5` 站號 1、19200 bps、`K2306/42307` 2-word 輸出 `weightKg×100`）掛接。
- **外部硬體節點（`packages/core-wiring`）**：
  - 新增 `LOADCELL_VPOS/VNEG`、`RS485_D_POS/D_NEG/SG`、`DSW_BIT_1/2/4/8`、`DSW_DIG_0/1/2/3` 與 `WiringSolveResult.commChannel`（含 `modulePowered`、`rs485Connected`、`polarityReversed`、`rs485Shorted`、`dswWired`、`dswDataStartX`、`dswStrobeStartY`、`dswStrobeComValid`）。
- **批改與測試契約（`packages/core-grader`）**：
  - `PhysicalActionType` / `TestbenchStep` 新增 `SET_DSW`、`SET_WEIGHT`、`POWER_CYCLE_OUTAGE`；
  - 新增 `validators/q4-wiring.ts`（10 項審核）與 `data/questions/q4/` 黃金資產（壹～伍 5 大項、55 次要功能、容許錯誤 ≤ 11）。

---

## 9. Phase 7.1 擴充契約（第 5 題一般階梯 `S` 接點、`§6.1/§6.2` 硬體合規與自動門模型）

- **一般階梯讀取步進狀態接點（`packages/core-plc` & `packages/core-slicer`）**：
  - `assertReadableBitOperand`、`compileLadderToDsl`、`PlcVM`、`gridToAst`、`evaluateGridPowerFlow` 與 `sliceForFailure` 完整支援於非 `STL` 主母線一般階梯以 `LD/LDI/AND/ANI/OR/ORI` 讀取 `S0–S599` 步進狀態接點（例如 `LDI S0 AND LDI S20 AND LDI S30 AND LDI S32` 判定馬達運轉中）。
- **硬體合規契約擴充（`packages/core-grader/src/compliance.ts`）**：
  - `ComplianceCheckConfig.plMcViaContactsPairs`（`§6.1`）：以「`MC=ON` 時可點亮 ＋ 邏輯斷開 `MC` 全部內部 NO/NC 接點（保留外部螺絲共線跨接）後不可點亮」數學等價驗證，同時放行單輸出並聯 `Y → (MCa // MCb) → PL` 與雙輸出 `Ya → MCa → PL` ＋ `Yb → MCb → PL`，嚴格攔截 PLC 直驅（`ERR_PL_DIRECT_PLC_DRIVE`）；
  - `ComplianceCheckConfig.mcInterlockPairs`（`§6.2`）：驗證雙向外部常閉硬體互鎖（`MC2=ON ⇒ MC1=OFF`、`MC1=ON ⇒ MC2=OFF`，且雙方 `OFF` 時均可正常激磁），缺失回報 `ERR_MC_INTERLOCK_MISSING`。
- **第 5 題物理模型與批改（`packages/core-plant` & `packages/core-grader`）**：
  - 新增 `Q5PlantModel`（`doorPosition 0..100%` 停電保持、`LS1/LS2` 極限與選用覆寫、`PH` 活體感測、`TH 9A 1b`、`CB1/CB2` 線圈串接測試斷路器、`FORCE_MC1/MC2`、`MC1 && MC2` 同時激磁互鎖錯誤鎖定）；
  - 新增 `validators/q5-wiring.ts`（10 項審核，PLC 內部 DC 24V 無須外掛 PSU）與 `data/questions/q5/` 黃金資產（`合規` ＋ `壹～拾貳` 12 大項、101 次要功能、容許錯誤 ≤ 21）。

---

## 10. Phase 8.1 擴充契約（第 6 題 3 線 PNP/NPN 近接開關、變頻器無壓乾接點、`M8034` 輸出禁止與污水池模型）

- **PLC 特殊繼電器與並進分歧語意（`packages/core-plc`）**：
  - 新增可寫系統旗標 **`M8034`（All Output Disable）**：於掃描階段 3 輸出刷新時強制遮罩全部實體 `Y` 輸出為 `false`（同時保留內部 `M/S/T/C/D` 運算狀態），供 `COS=0` 停機全禁；
  - 完善 `STL` 並進分歧下執行 **`ZRST S0 S99`** 之精準 Off-Cleanup：一次釋放多條被重置之步進分支線圈（如 `Y11–Y15`、`Y1–Y3`、`Y0`），且離開異常狀態 `S100` 返回 `S0` 時不誤清主母線所寫之水位訊息碼線圈（`Y4–Y6`）。
- **3 線式近接開關與變頻器浮接無壓乾接點求解（`packages/core-wiring`）**：
  - 新增節點類型 **`PROX_VPOS` / `PROX_VNEG` / `PROX_OUT`**（附 `sensorPolarity?: 'PNP' | 'NPN'`）與 **`INV_COM` / `INV_FWD` / `INV_SPS`**；
  - 新增 `solver-prox.ts` 與 `WiringSolveResult.proxChannel`（追蹤每顆近接供電正反接、PNP/NPN 與 PLC `S/S` 極性匹配、`INV_COM/FWD/SPS` 獨立無壓孤島導通），並新增診斷碼 `PROX_POWER_REVERSED` 與 `PROX_POLARITY_MISMATCH`；
  - `INV_COM / INV_FWD / INV_SPS` 接於獨立共用端（如 `COM4 / Y14 / Y15`）時於 `solver-power.ts`、`io-mapping.ts` 與 `analyzeWireColors()` 統一歸屬低壓直流域（`DC_BLUE`），不誤報未供電；任一端混接 AC 220V 立即觸發 `AC_DC_MIXED`。
- **第 6 題物理模型、接線審核、切片與批改（`core-plant` / `core-grader` / `core-slicer`）**：
  - 新增 `Q6PlantModel`（連續液位 `0..100%`、`PXS1–PXS6` 6 階感測、緩啟動器 `SMC` 3.0s 斜坡啟動與旁路 `SMC_BYPASS`、變頻器 `INV` `24/60 Hz` 多段速、雙獨立 `SMC_OL` / `INV_OL` 過載跳脫復歸與保持型急停 `PB6`）；
  - 新增 `validators/q6-wiring.ts`（10 項外部接線審核，支援 `plcInputType: 'PNP' | 'NPN'`，同時容許 `SMC_OL`/`INV_OL` 雙 1b 串聯單 X 或獨立雙 X、容許省略 `SMC_BYPASS` 改用計時器、容許 `SMC_START` 採 AC 或 DC 線圈，且 `PROX_POLARITY_MISMATCH`/`PROX_POWER_REVERSED` 僅精準命中 #3/#4 不連鎖誤傷 AC 負載與線色）；
  - 新增 `data/questions/q6/` 黃金資產（`golden-netlist-pnp.json`、`golden-netlist-npn.json`、`golden-ladder-stl.json`、`testbench.json`：官方 `壹～柒` 7 大項、主要 0 容錯、次要精準 69 項／門檻 ≤ 14），並於 `core-slicer` 補齊 `M1_*` / `M2_*` / `SV` / `M8034` 跨層反向切片追蹤。
