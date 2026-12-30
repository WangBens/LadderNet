import {
  astToGrid,
  DEFAULT_GRID_COLS,
  gridToAst,
  isRungGridEmpty,
  type GridCellSymbol,
  type LadderGridProgram,
  type LadderProgram,
  type RungGrid,
} from '@laddernet/core-plc';

export interface LadderExportFileV1 {
  schemaVersion: 1;
  questionId: string;
  exportedAt: string;
  grid: LadderGridProgram;
  program: LadderProgram;
}

export type LadderImportParseResult =
  | {
      ok: true;
      grid: LadderGridProgram;
      program: LadderProgram | null;
      sourceQuestionId: string;
      questionMismatch: boolean;
      compileOk: boolean;
      compileErrorCount: number;
      nonEmptyRungCount: number;
      restoredFrom: 'grid' | 'program';
    }
  | {
      ok: false;
      error: string;
    };

const VALID_CONTACT_TYPES = new Set<string>([
  'CONTACT_NO',
  'CONTACT_NC',
  'CONTACT_PULSE_UP',
  'CONTACT_PULSE_DOWN',
  'CONTACT_CMP',
  'INV',
]);

const VALID_OUTPUT_TYPES = new Set<string>([
  'COIL_OUT',
  'COIL_SET',
  'COIL_RST',
  'COIL_PLS',
  'COIL_PLF',
  'COIL_ALTP',
  'COIL_TMR',
  'COIL_CNT',
  'COIL_ZRST',
  'COIL_CMP',
  'COIL_MOV',
  'COIL_MATH',
  'COIL_INC',
  'COIL_POS',
  'COIL_DSW',
  'COIL_ADPRW',
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isValidCellSymbol(value: unknown): value is GridCellSymbol | null {
  if (value === null) return true;
  if (!isRecord(value) || typeof value.kind !== 'string') return false;
  if (value.kind === 'RET') return true;
  if (value.kind === 'STL') {
    return typeof value.operand === 'string' && value.operand.trim() !== '';
  }
  if (value.kind === 'CONTACT') {
    return (
      isRecord(value.node) &&
      typeof value.node.type === 'string' &&
      VALID_CONTACT_TYPES.has(value.node.type)
    );
  }
  if (value.kind === 'OUTPUT') {
    return (
      isRecord(value.node) &&
      typeof value.node.type === 'string' &&
      VALID_OUTPUT_TYPES.has(value.node.type)
    );
  }
  return false;
}

function isValidRungGrid(value: unknown): value is RungGrid {
  if (!isRecord(value)) return false;
  if (typeof value.rungIndex !== 'number' || !Number.isInteger(value.rungIndex) || value.rungIndex < 0) {
    return false;
  }
  if (typeof value.rows !== 'number' || !Number.isInteger(value.rows) || value.rows < 1 || value.rows > 64) {
    return false;
  }
  if (typeof value.cols !== 'number' || !Number.isInteger(value.cols) || value.cols < 2 || value.cols > 32) {
    return false;
  }
  if (!Array.isArray(value.cells) || value.cells.length !== value.rows) return false;
  if (!Array.isArray(value.hWires) || value.hWires.length !== value.rows) return false;
  if (!Array.isArray(value.vWires) || value.vWires.length !== value.rows) return false;

  for (let r = 0; r < value.rows; r += 1) {
    const cellRow: unknown = value.cells[r];
    const hRow: unknown = value.hWires[r];
    const vRow: unknown = value.vWires[r];
    if (!Array.isArray(cellRow) || cellRow.length !== value.cols) return false;
    if (!Array.isArray(hRow) || hRow.length !== value.cols) return false;
    if (!Array.isArray(vRow) || vRow.length !== value.cols) return false;
    for (let c = 0; c < value.cols; c += 1) {
      if (!isValidCellSymbol(cellRow[c])) return false;
      if (typeof hRow[c] !== 'boolean') return false;
      if (typeof vRow[c] !== 'boolean') return false;
    }
  }
  return true;
}

function isValidLadderGridProgram(value: unknown): value is LadderGridProgram {
  if (!isRecord(value) || !Array.isArray(value.rungs) || value.rungs.length === 0) {
    return false;
  }
  return value.rungs.every(isValidRungGrid);
}

function isValidLadderAstProgram(value: unknown): value is LadderProgram {
  if (!isRecord(value) || !Array.isArray(value.rungs)) return false;
  return value.rungs.every((r) => isRecord(r) && typeof r.rungIndex === 'number' && Array.isArray(r.outputs));
}

function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

/**
 * 將目前階梯圖序列化為標準版本化 JSON 檔案（含無損 2D 柵格與編譯後 AST 備援）。
 */
export function serializeLadderExport(
  questionId: string,
  grid: LadderGridProgram,
  program: LadderProgram,
  exportedAtIso?: string,
): { filename: string; json: string; payload: LadderExportFileV1 } {
  const safeId = questionId.replace(/[^a-zA-Z0-9_-]/g, '') || 'q1';
  const payload: LadderExportFileV1 = {
    schemaVersion: 1,
    questionId: safeId,
    exportedAt: exportedAtIso ?? new Date().toISOString(),
    grid: cloneJson(grid),
    program: cloneJson(program),
  };
  return {
    filename: `laddernet-${safeId}-ladder.json`,
    json: `${JSON.stringify(payload, null, 2)}\n`,
    payload,
  };
}

/**
 * 嚴格校驗並解析使用者匯入之階梯圖 JSON 檔：
 * - 優先無損還原 `grid`（100% 保留並聯、STL 與 5 格定位排版）；
 * - 若僅含合法 `program` AST，自動透過 `astToGrid()` 復原為 12 欄 2D 柵格；
 * - 同步透過 `gridToAst()` 檢核是否可編譯，並偵測跨題檔案（`questionMismatch`）。
 */
export function parseLadderImport(
  rawText: string,
  currentQuestionId: string,
): LadderImportParseResult {
  if (rawText.trim() === '') {
    return { ok: false, error: '檔案內容為空，請選擇有效的 LadderNet 階梯圖 .json 檔。' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return { ok: false, error: 'JSON 語法解析失敗，檔案可能已損毀或非標準 JSON 格式。' };
  }

  if (!isRecord(parsed)) {
    return { ok: false, error: '檔案根節點格式錯誤（須為 JSON 物件）。' };
  }

  if (parsed.schemaVersion !== 1) {
    return {
      ok: false,
      error: `不支援的階梯圖檔案版本（schemaVersion=${String(parsed.schemaVersion ?? '未定義')}，目前支援版本 1）。`,
    };
  }

  if (typeof parsed.questionId !== 'string' || parsed.questionId.trim() === '') {
    return { ok: false, error: '檔案缺少有效題號（questionId），無法匯入。' };
  }

  const sourceQuestionId = parsed.questionId.trim();
  let restoredGrid: LadderGridProgram | null = null;
  let restoredFrom: 'grid' | 'program' = 'grid';

  if (parsed.grid !== undefined) {
    if (!isValidLadderGridProgram(parsed.grid)) {
      return {
        ok: false,
        error: '檔案中的 2D 階梯圖柵格結構（grid）已損毀或維度不符，已中止匯入以保護現有程式。',
      };
    }
    restoredGrid = cloneJson(parsed.grid);
    restoredFrom = 'grid';
  } else if (parsed.program !== undefined) {
    if (!isValidLadderAstProgram(parsed.program)) {
      return {
        ok: false,
        error: '檔案中的階梯圖 AST（program）結構不完整，無法還原。',
      };
    }
    try {
      restoredGrid = astToGrid(parsed.program, DEFAULT_GRID_COLS);
      restoredFrom = 'program';
    } catch {
      return { ok: false, error: '無法將檔案中的 AST 轉換為 2D 階梯圖柵格。' };
    }
  } else {
    return { ok: false, error: '檔案缺少階梯圖資料（grid 或 program），無法匯入。' };
  }

  const compileRes = gridToAst(restoredGrid);
  const nonEmptyRungCount = restoredGrid.rungs.filter((r) => !isRungGridEmpty(r)).length;

  return {
    ok: true,
    grid: restoredGrid,
    program: compileRes.ok ? compileRes.program : null,
    sourceQuestionId,
    questionMismatch: sourceQuestionId !== currentQuestionId,
    compileOk: compileRes.ok,
    compileErrorCount: compileRes.errors.length,
    nonEmptyRungCount,
    restoredFrom,
  };
}
