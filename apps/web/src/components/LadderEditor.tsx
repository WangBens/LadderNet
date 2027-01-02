import {
  DEFAULT_GRID_COLS,
  describeCommandPreview,
  evaluateGridPowerFlow,
  filterCommandSuggestions,
  formatCellSymbolToCommand,
  getCellSpanOwner,
  isReservedByMultiCellSpan,
  isRungGridEmpty,
  parseLadderCommand,
  searchLadderGrid,
  type CommandPreviewHint,
  type GridCellSymbol,
  type GridCompileError,
  type GridSearchMatch,
  type LadderCommandCatalogEntry,
  type PlcMemory,
} from '@laddernet/core-plc';
import { IconAlertCircle, IconInfoCircle } from '@tabler/icons-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent as ReactChangeEvent,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import {
  hasLeftElementOnRow,
  type ArrowDirection,
  type EditorToolMode,
  type GridCursor,
} from '../store/gridEditOps.js';
import { useLadderStore } from '../store/useWorkspaceStore.js';
import {
  parseLadderImport,
  serializeLadderExport,
  type LadderImportParseResult,
} from '../utils/ladderFileCodec.js';
import { ConfirmModal } from './ConfirmModal.js';
import { LadderCommandBar } from './ladder/LadderCommandBar.js';
import { LadderRungRow } from './ladder/LadderRungRow.js';
import { LadderSearchBar } from './ladder/LadderSearchBar.js';
import { LadderToolbar } from './ladder/LadderToolbar.js';
import {
  findTokenRangeInValue,
  STL_ZONE_PALETTE,
  type CommandBarPos,
  type CommandBarState,
  type DragState,
  type RungZoneMeta,
  type StampTool,
} from './ladder/ladderHelpers.js';

interface LadderEditorProps {
  questionId?: string;
  plcMemory: PlcMemory | null;
  isRunning: boolean;
  dslText: string;
  compileError: string | null;
  /** Phase 4.2：全站軟元件實體註解映象（由外部接線＋HMI 動態反推） */
  deviceComments?: Record<string, string>;
  /** 唯讀電力流監控模式（關卡 3 RUN 運轉中為 true，按下 STOP 後即為 false 解鎖直接編輯） */
  readOnly?: boolean;
  /** 是否因模擬運轉中（RUN）而暫時鎖定編輯（顯示一鍵 STOP 編輯引導） */
  lockedByRunMode?: boolean;
  /** 點擊「停止模擬並編輯」按鈕回呼 */
  onStopSimulation?: () => void;
  /** Phase M1：AI 助教 JUMP_LADDER 2.5 秒定位與發光高亮目標階號 */
  tutorHighlightedRung?: { rungIndex: number; nonce: number } | null;
}

export function LadderEditor({
  questionId = 'q1',
  plcMemory,
  isRunning,
  dslText,
  compileError,
  deviceComments,
  readOnly = false,
  lockedByRunMode = false,
  onStopSimulation,
  tutorHighlightedRung = null,
}: LadderEditorProps) {
  const grid = useLadderStore((s) => s.grid);
  const dirtyRungIndices = useLadderStore((s) => s.dirtyRungIndices);
  const gridErrors = useLadderStore((s) => s.gridErrors);
  const cursor = useLadderStore((s) => s.cursor);
  const toolMode = useLadderStore((s) => s.toolMode);

  const setCursor = useLadderStore((s) => s.setCursor);
  const setToolMode = useLadderStore((s) => s.setToolMode);
  const applyCommand = useLadderStore((s) => s.applyCommand);
  const dragParallelBranch = useLadderStore((s) => s.dragParallelBranch);
  const setHWire = useLadderStore((s) => s.setHWire);
  const setVWire = useLadderStore((s) => s.setVWire);
  const ctrlArrowDraw = useLadderStore((s) => s.ctrlArrowDraw);
  const backspaceAtCursor = useLadderStore((s) => s.backspaceAtCursor);
  const deleteAtCursor = useLadderStore((s) => s.deleteAtCursor);
  const addRowToRung = useLadderStore((s) => s.addRowToRung);
  const addRung = useLadderStore((s) => s.addRung);
  const deleteRung = useLadderStore((s) => s.deleteRung);
  const convertF4 = useLadderStore((s) => s.convertF4);
  const markAllDirtyAfterHistory = useLadderStore((s) => s.markAllDirtyAfterHistory);
  const loadGoldenProgram = useLadderStore((s) => s.loadGoldenProgram);
  const loadGoldenStlProgram = useLadderStore((s) => s.loadGoldenStlProgram);
  const importGridProgram = useLadderStore((s) => s.importGridProgram);
  const clearProgram = useLadderStore((s) => s.clearProgram);
  const compiledProgram = useLadderStore((s) => s.compiledProgram);

  const [stampTool, setStampTool] = useState<StampTool>('NONE');
  const [cmdBar, setCmdBar] = useState<CommandBarState | null>(null);
  const [showDslDrawer, setShowDslDrawer] = useState(false);
  const [showDeviceComments, setShowDeviceComments] = useState(false);
  const [dragState, setDragState] = useState<DragState | null>(null);
  const [convertNotice, setConvertNotice] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [pendingImport, setPendingImport] = useState<
    Extract<LadderImportParseResult, { ok: true }> | null
  >(null);
  const [wireFeedback, setWireFeedback] = useState<string | null>(null);
  const [focusedErrorIdx, setFocusedErrorIdx] = useState<number | null>(null);
  const [focusedErrorPulseKey, setFocusedErrorPulseKey] = useState(0);
  const [clearConfirmOpen, setClearConfirmOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchIdx, setSearchIdx] = useState(0);

  const editorRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cmdInputRef = useRef<HTMLInputElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const cellRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const rungBandRefs = useRef<Map<number, HTMLDivElement>>(new Map());
  const didMountRef = useRef(false);
  const cmdBarWasOpenRef = useRef(false);
  const convertTimerRef = useRef<number | null>(null);
  const wireFeedbackTimerRef = useRef<number | null>(null);

  const showWireFeedback = useCallback((msg: string) => {
    setWireFeedback(msg);
    if (wireFeedbackTimerRef.current !== null) {
      window.clearTimeout(wireFeedbackTimerRef.current);
    }
    wireFeedbackTimerRef.current = window.setTimeout(() => {
      setWireFeedback(null);
      wireFeedbackTimerRef.current = null;
    }, 2400);
  }, []);

  useEffect(() => {
    return () => {
      if (wireFeedbackTimerRef.current !== null) {
        window.clearTimeout(wireFeedbackTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (gridErrors.length === 0) {
      setFocusedErrorIdx(null);
    } else if (focusedErrorIdx !== null && focusedErrorIdx >= gridErrors.length) {
      setFocusedErrorIdx(0);
    }
  }, [gridErrors, focusedErrorIdx]);

  // Phase M1：AI 助教觸發 JUMP_LADDER 時嚴格依 nonce 僅執行一次游標定位與捲動置中
  const lastTutorJumpNonceRef = useRef<number | null>(null);
  const tutorRungIndex = tutorHighlightedRung?.rungIndex ?? null;
  const tutorRungNonce = tutorHighlightedRung?.nonce ?? null;
  useEffect(() => {
    if (tutorRungIndex === null || tutorRungNonce === null) return;
    if (lastTutorJumpNonceRef.current === tutorRungNonce) return;
    lastTutorJumpNonceRef.current = tutorRungNonce;
    const safeIdx = Math.max(0, Math.min(tutorRungIndex, grid.rungs.length - 1));
    if (!readOnly) {
      setCursor({ rungIdx: safeIdx, row: 0, col: 0 });
    }
    const timer = window.setTimeout(() => {
      rungBandRefs.current
        .get(safeIdx)
        ?.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
    }, 70);
    return () => window.clearTimeout(timer);
  }, [tutorRungIndex, tutorRungNonce, grid.rungs.length, readOnly, setCursor]);

  const handleCtrlArrowDraw = useCallback(
    (dir: ArrowDirection) => {
      const rung = grid.rungs[cursor.rungIdx];
      if (!rung) return;
      const r = Math.max(0, Math.min(cursor.row, rung.rows - 1));
      const c = Math.max(0, Math.min(cursor.col, rung.cols - 1));
      const outCol = rung.cols - 1;
      const hasStl = rung.cells[0]?.[0]?.kind === 'STL';
      const minVCol = hasStl ? 2 : 1;

      // 判定無法拉線／收線之具體原因並給予白話提示，不再靜默無回應
      let blockedMsg: string | null = null;
      if (dir === 'RIGHT') {
        if (c >= outCol) {
          blockedMsg = '輸出欄（最右欄）不可畫水平橫線';
        } else if (
          rung.cells[r]?.[c] !== null ||
          isReservedByMultiCellSpan(rung, r, c) !== null
        ) {
          blockedMsg = '該格已有元件，無法覆蓋水平橫線';
        }
      } else if (dir === 'LEFT') {
        if (c <= 0) {
          blockedMsg = '已達最左欄，無法再向左拉橫線';
        } else {
          const targetCol = c - 1;
          if (
            rung.cells[r]?.[targetCol] !== null ||
            isReservedByMultiCellSpan(rung, r, targetCol) !== null
          ) {
            blockedMsg = '左側格已有元件，無法覆蓋水平橫線';
          }
        }
      } else if (dir === 'DOWN') {
        if (c === 0) {
          blockedMsg = '左母線（第 1 欄）不可拉縱線';
        } else if (c < minVCol) {
          blockedMsg = '[STL] 步進接點延伸格不可拉縱線';
        }
      } else if (dir === 'UP') {
        if (r <= 0) {
          blockedMsg = '已達本階梯最頂列，無法再向上拉縱線';
        } else if (c === 0) {
          blockedMsg = '左母線（第 1 欄）不可拉縱線';
        } else if (c < minVCol) {
          blockedMsg = '[STL] 步進接點延伸格不可拉縱線';
        }
      }

      ctrlArrowDraw(dir);
      if (blockedMsg !== null) {
        showWireFeedback(blockedMsg);
      }
    },
    [grid.rungs, cursor, ctrlArrowDraw, showWireFeedback],
  );

  const dirtySet = useMemo(() => new Set(dirtyRungIndices), [dirtyRungIndices]);

  const maxGridCols = useMemo(
    () =>
      grid.rungs.reduce((acc, r) => Math.max(acc, r.cols), DEFAULT_GRID_COLS),
    [grid.rungs],
  );

  // Phase 2.10：頁內專屬 Ctrl+F 搜尋匹配結果（編輯模式與 RUN 監控模式皆可用）
  const searchMatches = useMemo<GridSearchMatch[]>(
    () => (searchOpen ? searchLadderGrid(grid, searchQuery) : []),
    [grid, searchOpen, searchQuery],
  );
  const safeSearchIdx =
    searchMatches.length > 0
      ? ((searchIdx % searchMatches.length) + searchMatches.length) % searchMatches.length
      : 0;
  const activeSearchMatch: GridSearchMatch | null =
    searchMatches.length > 0 ? (searchMatches[safeSearchIdx] ?? null) : null;

  const searchMatchCellKeys = useMemo(() => {
    const s = new Set<string>();
    for (const m of searchMatches) {
      if (m.kind === 'SYMBOL') {
        s.add(`${m.rungIdx}:${m.row}:${m.col}`);
      }
    }
    return s;
  }, [searchMatches]);

  const searchMatchCommentRungs = useMemo(() => {
    const s = new Set<number>();
    for (const m of searchMatches) {
      if (m.kind === 'COMMENT') {
        s.add(m.rungIdx);
      }
    }
    return s;
  }, [searchMatches]);

  // 模擬切換至 RUN 唯讀時自動關閉浮動指令條
  useEffect(() => {
    if (readOnly) {
      setCmdBar(null);
      setDragState(null);
    }
  }, [readOnly]);

  const openSearchBar = useCallback(() => {
    setCmdBar(null);
    setSearchOpen(true);
    window.setTimeout(() => {
      const inp = searchInputRef.current;
      if (inp) {
        inp.focus();
        inp.select();
      }
    }, 0);
  }, []);

  const closeSearchBar = useCallback(() => {
    setSearchOpen(false);
    window.setTimeout(() => editorRef.current?.focus(), 0);
  }, []);

  const jumpToSearchMatch = useCallback(
    (match: GridSearchMatch | null) => {
      if (match === null) return;
      if (!readOnly) {
        setCursor({ rungIdx: match.rungIdx, row: match.row, col: match.col });
      }
      if (match.kind === 'COMMENT') {
        rungBandRefs.current
          .get(match.rungIdx)
          ?.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
      } else {
        cellRefs.current
          .get(`${match.rungIdx}:${match.row}:${match.col}`)
          ?.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' });
      }
    },
    [readOnly, setCursor],
  );

  useEffect(() => {
    if (!searchOpen || activeSearchMatch === null) return;
    jumpToSearchMatch(activeSearchMatch);
  }, [searchOpen, activeSearchMatch, jumpToSearchMatch]);

  // 全域攔截 Ctrl/Cmd + F 啟用階梯圖專屬頁內搜尋（編輯與 RUN 監控皆可用）
  useEffect(() => {
    const handleFindShortcut = (e: KeyboardEvent): void => {
      if (document.body.dataset.confirmModalOpen === 'true') return;
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        openSearchBar();
      }
    };
    window.addEventListener('keydown', handleFindShortcut);
    return () => window.removeEventListener('keydown', handleFindShortcut);
  }, [openSearchBar]);

  const errorByCellKey = useMemo(() => {
    const map = new Map<string, GridCompileError>();
    for (const err of gridErrors) {
      map.set(`${err.rungIndex}:${err.row}:${err.col}`, err);
    }
    return map;
  }, [gridErrors]);

  // 拓樸電力流監控（未轉換灰底 Rung 暫停電力流高亮，避免與執行中 VM 狀態錯位）
  const powerFlow = useMemo(() => {
    if (!isRunning || plcMemory === null) return null;
    return evaluateGridPowerFlow(grid, plcMemory, dirtySet);
  }, [grid, plcMemory, isRunning, dirtySet]);

  const visibleSuggestions = useMemo<LadderCommandCatalogEntry[]>(() => {
    if (cmdBar === null) return [];
    return filterCommandSuggestions(cmdBar.value, {
      appOnlyWhenEmpty: cmdBar.appOnlyWhenEmpty,
    }).slice(0, 10);
  }, [cmdBar?.value, cmdBar?.appOnlyWhenEmpty]);

  const commandPreview = useMemo<CommandPreviewHint | null>(() => {
    if (cmdBar === null || cmdBar.error !== null) return null;
    return describeCommandPreview(cmdBar.value);
  }, [cmdBar?.value, cmdBar?.error]);

  // Phase 2.8.5：計算每條階梯所屬 STL 區間與專屬循環左邊框顏色
  const rungZoneMeta = useMemo<RungZoneMeta[]>(() => {
    const colorMap = new Map<string, string>();
    let nextColorIdx = 0;
    let activeStl: string | null = null;

    return grid.rungs.map((rung, idx) => {
      const headSym = rung.cells[0]?.[0] ?? null;
      const isTrailingBlank = idx === grid.rungs.length - 1 && isRungGridEmpty(rung);

      if (headSym?.kind === 'RET') {
        activeStl = null;
        return { zoneKind: 'RET', stlState: null, stlColor: null, isTrailingBlank };
      }
      if (headSym?.kind === 'STL') {
        if (!colorMap.has(headSym.operand)) {
          colorMap.set(
            headSym.operand,
            STL_ZONE_PALETTE[nextColorIdx % STL_ZONE_PALETTE.length]!,
          );
          nextColorIdx += 1;
        }
        activeStl = headSym.operand;
        return {
          zoneKind: 'STL_START',
          stlState: headSym.operand,
          stlColor: colorMap.get(headSym.operand) ?? null,
          isTrailingBlank,
        };
      }
      if (activeStl !== null && !isTrailingBlank) {
        return {
          zoneKind: 'STL_BODY',
          stlState: activeStl,
          stlColor: colorMap.get(activeStl) ?? null,
          isTrailingBlank,
        };
      }
      return { zoneKind: 'MAIN', stlState: null, stlColor: null, isTrailingBlank };
    });
  }, [grid.rungs]);

  // 計算浮動指令條相對於視窗之錨點座標（優先緊貼游標格正下方，僅於貼近視窗最底緣 < 120px 時翻轉至上方）
  const computeCommandBarPos = useCallback((target: GridCursor): CommandBarPos => {
    const key = `${target.rungIdx}:${target.row}:${target.col}`;
    const cellEl = cellRefs.current.get(key);
    const popoverWidth = 420;
    const flipThresholdBelow = 120;
    const chromeHeight = 72;

    if (cellEl) {
      const rect = cellEl.getBoundingClientRect();
      const maxLeft = Math.max(12, window.innerWidth - popoverWidth - 12);
      const left = Math.max(12, Math.min(rect.left, maxLeft));
      const spaceBelow = window.innerHeight - rect.bottom - 8;
      const spaceAbove = rect.top - 8;
      const placeAbove = spaceBelow < flipThresholdBelow && spaceAbove > spaceBelow;
      const avail = placeAbove ? spaceAbove : spaceBelow;
      const maxDropdownHeight = Math.max(76, Math.min(220, Math.floor(avail - chromeHeight)));
      return {
        top: placeAbove ? Math.max(10, rect.top - 4) : rect.bottom + 4,
        left,
        placeAbove,
        maxDropdownHeight,
      };
    }

    return {
      top: Math.max(100, Math.min(280, window.innerHeight / 3)),
      left: Math.max(16, (window.innerWidth - popoverWidth) / 2),
      placeAbove: false,
      maxDropdownHeight: 200,
    };
  }, []);

  const openCommandBar = useCallback(
    (
      initialValue: string,
      options?: {
        target?: GridCursor;
        appOnlyWhenEmpty?: boolean;
        selectRange?: [number, number] | null;
      },
    ) => {
      const target = options?.target ?? cursor;
      const key = `${target.rungIdx}:${target.row}:${target.col}`;
      const cellEl = cellRefs.current.get(key);
      cellEl?.scrollIntoView({ block: 'nearest', inline: 'nearest' });

      const pos = computeCommandBarPos(target);
      setCmdBar({
        target,
        value: initialValue,
        appOnlyWhenEmpty: options?.appOnlyWhenEmpty ?? false,
        activeIdx: 0,
        userSelectedSuggestion: false,
        error: null,
        suggestion: null,
        badToken: null,
        pos,
        initialSelectRange: options?.selectRange ?? null,
      });
    },
    [cursor, computeCommandBarPos],
  );

  const closeCommandBar = useCallback(() => {
    setCmdBar(null);
    window.setTimeout(() => editorRef.current?.focus(), 0);
  }, []);

  // 僅於浮動指令條由關閉轉開啟時於下一事件循環聚焦輸入框（避免同步 focus 截獲同一鍵擊之 char/keypress 事件造成首字重複）
  useEffect(() => {
    const isOpen = cmdBar !== null;
    if (isOpen && !cmdBarWasOpenRef.current) {
      const selectRange = cmdBar.initialSelectRange;
      const timerId = window.setTimeout(() => {
        const input = cmdInputRef.current;
        if (!input) return;
        input.focus();
        if (selectRange !== null) {
          input.setSelectionRange(selectRange[0], selectRange[1]);
        } else {
          const end = input.value.length;
          input.setSelectionRange(end, end);
        }
      }, 0);
      cmdBarWasOpenRef.current = true;
      return () => window.clearTimeout(timerId);
    }
    cmdBarWasOpenRef.current = isOpen;
    return undefined;
  }, [cmdBar]);

  // 點擊浮動指令條外部自動關閉
  useEffect(() => {
    if (cmdBar === null) return;
    const handleOutsidePointerDown = (e: PointerEvent): void => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setCmdBar(null);
      }
    };
    window.addEventListener('pointerdown', handleOutsidePointerDown);
    return () => window.removeEventListener('pointerdown', handleOutsidePointerDown);
  }, [cmdBar]);

  // 游標跨階梯或換行移動時自動捲動追蹤（跳過首次掛載避免頁面跳動）
  useEffect(() => {
    if (!didMountRef.current) {
      didMountRef.current = true;
      return;
    }
    const key = `${cursor.rungIdx}:${cursor.row}:${cursor.col}`;
    cellRefs.current.get(key)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [cursor]);

  const triggerF4Convert = useCallback(() => {
    setCmdBar(null);
    const res = convertF4();
    if (convertTimerRef.current !== null) {
      window.clearTimeout(convertTimerRef.current);
      convertTimerRef.current = null;
    }
    if (res.ok) {
      setImportError(null);
      setConvertNotice(
        res.isEmpty
          ? 'Convert OK / 空程式轉換完成（請撰寫至少 1 條階梯並按 F4 解鎖關卡 3）'
          : 'Convert OK / 轉換完成（已自動壓縮為最省空間排版，按 Ctrl+Z 可還原）',
      );
      convertTimerRef.current = window.setTimeout(() => {
        setConvertNotice(null);
        convertTimerRef.current = null;
      }, 3600);
    } else {
      setConvertNotice(null);
    }
  }, [convertF4]);

  const applyParsedImport = useCallback(
    (parsed: Extract<LadderImportParseResult, { ok: true }>) => {
      setImportError(null);
      setCmdBar(null);
      const res = importGridProgram(parsed.grid);
      if (convertTimerRef.current !== null) {
        window.clearTimeout(convertTimerRef.current);
        convertTimerRef.current = null;
      }
      if (res.ok) {
        setConvertNotice(
          res.isEmpty
            ? '已匯入空白階梯圖（請撰寫至少 1 條階梯並按 F4 轉換）'
            : `已匯入階梯圖（共 ${parsed.nonEmptyRungCount} 階 · 已自動完成轉換檢查）`,
        );
        convertTimerRef.current = window.setTimeout(() => {
          setConvertNotice(null);
          convertTimerRef.current = null;
        }, 4200);
      } else {
        setConvertNotice(null);
        setImportError(
          `已載入階梯圖柵格，但偵測到 ${parsed.compileErrorCount} 處拓樸／語法錯誤（請依下方錯誤列修正並按 F4 轉換）。`,
        );
      }
      editorRef.current?.focus();
    },
    [importGridProgram],
  );

  const handleExportLadder = useCallback(() => {
    setImportError(null);
    const { filename, json } = serializeLadderExport(
      questionId,
      grid,
      compiledProgram,
    );
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    if (convertTimerRef.current !== null) {
      window.clearTimeout(convertTimerRef.current);
    }
    setConvertNotice(`已匯出階梯圖檔案：${filename}`);
    convertTimerRef.current = window.setTimeout(() => {
      setConvertNotice(null);
      convertTimerRef.current = null;
    }, 3200);
  }, [questionId, grid, compiledProgram]);

  const handleImportFileChange = useCallback(
    async (e: ReactChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      try {
        const text = await file.text();
        const parsed = parseLadderImport(text, questionId);
        if (!parsed.ok) {
          setConvertNotice(null);
          setImportError(`匯入失敗：${parsed.error}`);
          return;
        }
        const currentNonEmpty = grid.rungs.some((r) => !isRungGridEmpty(r));
        if (parsed.questionMismatch || currentNonEmpty) {
          setPendingImport(parsed);
        } else {
          applyParsedImport(parsed);
        }
      } catch {
        setConvertNotice(null);
        setImportError('無法讀取所選檔案，請確認檔案權限與格式。');
      }
    },
    [questionId, grid.rungs, applyParsedImport],
  );

  const triggerUndo = useCallback(() => {
    useLadderStore.temporal.getState().undo();
    markAllDirtyAfterHistory();
  }, [markAllDirtyAfterHistory]);

  const triggerRedo = useCallback(() => {
    useLadderStore.temporal.getState().redo();
    markAllDirtyAfterHistory();
  }, [markAllDirtyAfterHistory]);

  // 全域放開滑鼠結束拖曳拉線
  useEffect(() => {
    if (dragState === null) return;
    const handlePointerUp = (): void => {
      if (
        dragState.kind === 'BRANCH' &&
        (dragState.curRow !== dragState.startRow || dragState.curCol !== dragState.startCol)
      ) {
        dragParallelBranch(
          dragState.rungIdx,
          dragState.startRow,
          dragState.startCol,
          dragState.curRow,
          dragState.curCol,
        );
      }
      setDragState(null);
    };
    window.addEventListener('pointerup', handlePointerUp);
    return () => window.removeEventListener('pointerup', handlePointerUp);
  }, [dragState, dragParallelBranch]);

  const applySuggestionToInput = useCallback((entry: LadderCommandCatalogEntry) => {
    setCmdBar((prev) =>
      prev === null
        ? null
        : {
            ...prev,
            value: entry.insertText,
            activeIdx: 0,
            userSelectedSuggestion: false,
            error: null,
            suggestion: null,
            badToken: null,
          },
    );
    window.setTimeout(() => {
      const input = cmdInputRef.current;
      if (input) {
        input.focus();
        const len = entry.insertText.length;
        input.setSelectionRange(len, len);
      }
    }, 0);
  }, []);

  const submitCommandBar = useCallback(() => {
    if (cmdBar === null) return;
    const parsed = parseLadderCommand(cmdBar.value);
    if (!parsed.ok) {
      const badToken = parsed.error.badToken ?? null;
      const suggestion = parsed.error.suggestion ?? null;
      // 錯誤保留原輸入不關閉，反白出錯詞元方便直接修改後再按 Enter
      setCmdBar((prev) =>
        prev === null
          ? null
          : {
              ...prev,
              error: parsed.error.message,
              suggestion,
              badToken,
              userSelectedSuggestion: false,
            },
      );
      window.setTimeout(() => {
        const input = cmdInputRef.current;
        if (!input) return;
        input.focus();
        const range = badToken ? findTokenRangeInValue(cmdBar.value, badToken) : null;
        if (range) {
          input.setSelectionRange(range[0], range[1]);
        } else {
          const end = cmdBar.value.length;
          input.setSelectionRange(end, end);
        }
      }, 0);
      return;
    }

    const applied = applyCommand(parsed.command, cmdBar.target);
    if (!applied.ok) {
      setCmdBar((prev) =>
        prev === null
          ? null
          : {
              ...prev,
              error: applied.error,
              suggestion: null,
              badToken: null,
            },
      );
      window.setTimeout(() => cmdInputRef.current?.focus(), 0);
      return;
    }

    setCmdBar(null);
    window.setTimeout(() => editorRef.current?.focus(), 0);
  }, [cmdBar, applyCommand]);

  const applyQuickOctalFix = useCallback(() => {
    if (cmdBar === null || cmdBar.suggestion === null || cmdBar.badToken === null) return;
    const range = findTokenRangeInValue(cmdBar.value, cmdBar.badToken);
    if (!range) return;
    const fixed =
      cmdBar.value.slice(0, range[0]) + cmdBar.suggestion + cmdBar.value.slice(range[1]);
    setCmdBar((prev) =>
      prev === null
        ? null
        : {
            ...prev,
            value: fixed,
            error: null,
            suggestion: null,
            badToken: null,
          },
    );
    window.setTimeout(() => {
      const input = cmdInputRef.current;
      if (input) {
        input.focus();
        input.setSelectionRange(fixed.length, fixed.length);
      }
    }, 0);
  }, [cmdBar]);

  const handleCommandInputKeyDown = (e: ReactKeyboardEvent<HTMLInputElement>): void => {
    // 邊界防呆 #2：防止中文注音／拼音等輸入法組字選字按 Enter 時提前送出
    if (e.nativeEvent.isComposing || e.keyCode === 229) {
      return;
    }
    if (cmdBar === null) return;

    if (e.key === 'Escape') {
      e.preventDefault();
      closeCommandBar();
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (visibleSuggestions.length > 0) {
        setCmdBar((prev) =>
          prev === null
            ? null
            : {
                ...prev,
                activeIdx: (prev.activeIdx + 1) % visibleSuggestions.length,
                userSelectedSuggestion: true,
              },
        );
      }
      return;
    }

    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (visibleSuggestions.length > 0) {
        setCmdBar((prev) =>
          prev === null
            ? null
            : {
                ...prev,
                activeIdx:
                  (prev.activeIdx - 1 + visibleSuggestions.length) % visibleSuggestions.length,
                userSelectedSuggestion: true,
              },
        );
      }
      return;
    }

    if (e.key === 'Tab') {
      e.preventDefault();
      if (visibleSuggestions.length > 0) {
        const safeIdx = Math.min(cmdBar.activeIdx, visibleSuggestions.length - 1);
        const picked = visibleSuggestions[safeIdx];
        if (picked) applySuggestionToInput(picked);
      }
      return;
    }

    if (e.key === 'Enter') {
      e.preventDefault();
      const trimmed = cmdBar.value.replace(/\u3000/g, ' ').trim();
      const hasWhitespace = /\s/.test(trimmed);

      // 邊界防呆 #2：只要輸入已含空白／操作數，或使用者未以 ↑/↓ 主動選取補全項，按 Enter 一律直接解析送出
      if (cmdBar.userSelectedSuggestion && !hasWhitespace && visibleSuggestions.length > 0) {
        const safeIdx = Math.min(cmdBar.activeIdx, visibleSuggestions.length - 1);
        const picked = visibleSuggestions[safeIdx];
        if (picked && picked.keyword !== 'INV' && picked.keyword !== 'RET') {
          applySuggestionToInput(picked);
          return;
        }
      }
      submitCommandBar();
    }
  };

  // GX Works2 全域快捷鍵＋游標直打英文字母 A-Z（唯讀模式或確認視窗開啟時完全停用）
  useEffect(() => {
    if (readOnly) return undefined;
    const onKeyDown = (e: KeyboardEvent): void => {
      if (document.body.dataset.confirmModalOpen === 'true') return;
      if (e.isComposing || e.keyCode === 229) return;

      // 若浮動指令條已開啟但焦點尚在切換中（極速連打保護），將英數空白／Enter 轉入指令條避免掉字
      if (cmdBar !== null) {
        if (e.key === 'Escape') {
          e.preventDefault();
          closeCommandBar();
          return;
        }
        if (e.key === 'Enter' && document.activeElement !== cmdInputRef.current) {
          e.preventDefault();
          submitCommandBar();
          return;
        }
        if (
          document.activeElement !== cmdInputRef.current &&
          !e.ctrlKey &&
          !e.altKey &&
          !e.metaKey &&
          /^[a-zA-Z0-9 ]$/.test(e.key)
        ) {
          e.preventDefault();
          const ch = e.key;
          setCmdBar((prev) =>
            prev === null
              ? null
              : {
                  ...prev,
                  value: prev.value + ch,
                  error: null,
                  suggestion: null,
                  badToken: null,
                  userSelectedSuggestion: false,
                },
          );
        }
        return;
      }

      const activeEl = document.activeElement;
      const isTypingField =
        activeEl instanceof HTMLInputElement ||
        activeEl instanceof HTMLTextAreaElement ||
        activeEl instanceof HTMLSelectElement ||
        (activeEl instanceof HTMLElement && activeEl.isContentEditable);
      if (isTypingField) return;

      const curRung = grid.rungs[cursor.rungIdx];
      const leftExists = hasLeftElementOnRow(curRung, cursor.row, cursor.col);

      // F4 ~ F10 全面攔截瀏覽器預設行為
      if (e.key === 'F4') {
        e.preventDefault();
        triggerF4Convert();
        return;
      }
      if (e.key === 'F5' && !e.shiftKey && !e.ctrlKey) {
        e.preventDefault();
        openCommandBar(leftExists ? 'AND ' : 'LD ');
        return;
      }
      if (e.key === 'F6' && !e.shiftKey && !e.ctrlKey) {
        e.preventDefault();
        openCommandBar(leftExists ? 'ANI ' : 'LDI ');
        return;
      }
      if (e.key === 'F5' && e.shiftKey) {
        e.preventDefault();
        openCommandBar('OR ');
        return;
      }
      if (e.key === 'F6' && e.shiftKey) {
        e.preventDefault();
        openCommandBar('ORI ');
        return;
      }
      if (e.key === 'F7') {
        e.preventDefault();
        openCommandBar('OUT ');
        return;
      }
      if (e.key === 'F8') {
        // 邊界防呆 #3：按 F8 開啟空字串浮動輸入條並直接展開全部 8 個應用指令清單
        e.preventDefault();
        openCommandBar('', { appOnlyWhenEmpty: true });
        return;
      }
      if (e.key === 'F9') {
        e.preventDefault();
        if (e.ctrlKey) {
          setHWire(cursor.rungIdx, cursor.row, cursor.col, false);
        } else if (e.shiftKey) {
          setVWire(cursor.rungIdx, cursor.row, cursor.col, true);
        } else {
          setHWire(cursor.rungIdx, cursor.row, cursor.col, true);
          if (curRung) {
            setCursor({
              ...cursor,
              col: Math.min(cursor.col + 1, curRung.cols - 1),
            });
          }
        }
        return;
      }
      if (e.key === 'F10') {
        e.preventDefault();
        if (e.ctrlKey) {
          setVWire(cursor.rungIdx, cursor.row, cursor.col, false);
        }
        return;
      }

      // Ctrl + Z / Ctrl + Y（50 步 Undo/Redo）
      if (e.ctrlKey && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) triggerRedo();
        else triggerUndo();
        return;
      }
      if (e.ctrlKey && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        triggerRedo();
        return;
      }

      // Ctrl + 方向鍵：GX Works2 連續畫橫線／縱線（含不合法位置白話回饋，禁止使用 Alt + 方向鍵）
      if (e.ctrlKey && !e.altKey) {
        if (e.key === 'ArrowRight') {
          e.preventDefault();
          handleCtrlArrowDraw('RIGHT');
          return;
        }
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          handleCtrlArrowDraw('LEFT');
          return;
        }
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          handleCtrlArrowDraw('DOWN');
          return;
        }
        if (e.key === 'ArrowUp') {
          e.preventDefault();
          handleCtrlArrowDraw('UP');
          return;
        }
      }

      if (e.altKey || e.metaKey) return;

      const inEditor =
        editorRef.current !== null &&
        (editorRef.current.contains(activeEl) || activeEl === document.body);
      if (!inEditor || !curRung) return;

      // Phase 2.6 核心：游標處直接打英文字母 A–Z（無 Ctrl/Alt/Meta）即彈出浮動指令條
      if (!e.ctrlKey && /^[a-zA-Z]$/.test(e.key)) {
        e.preventDefault();
        openCommandBar(e.key);
        return;
      }

      if (e.key === 'ArrowRight') {
        e.preventDefault();
        const curOwner = getCellSpanOwner(curRung, cursor.row, cursor.col);
        const stepCol =
          curOwner !== null && curOwner.span > 1
            ? Math.min(curOwner.endCol + 1, curRung.cols - 1)
            : Math.min(cursor.col + 1, curRung.cols - 1);
        const destOwner = getCellSpanOwner(curRung, cursor.row, stepCol);
        setCursor({
          ...cursor,
          col: destOwner !== null && destOwner.span > 1 ? destOwner.anchorCol : stepCol,
        });
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        const curOwner = getCellSpanOwner(curRung, cursor.row, cursor.col);
        const stepCol =
          curOwner !== null && curOwner.span > 1
            ? Math.max(curOwner.startCol - 1, 0)
            : Math.max(cursor.col - 1, 0);
        const destOwner = getCellSpanOwner(curRung, cursor.row, stepCol);
        setCursor({
          ...cursor,
          col: destOwner !== null && destOwner.span > 1 ? destOwner.anchorCol : stepCol,
        });
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (cursor.row + 1 < curRung.rows) {
          setCursor({ ...cursor, row: cursor.row + 1 });
        } else if (cursor.rungIdx + 1 < grid.rungs.length) {
          setCursor({ rungIdx: cursor.rungIdx + 1, row: 0, col: cursor.col });
        }
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (cursor.row > 0) {
          setCursor({ ...cursor, row: cursor.row - 1 });
        } else if (cursor.rungIdx > 0) {
          const prevRung = grid.rungs[cursor.rungIdx - 1]!;
          setCursor({
            rungIdx: cursor.rungIdx - 1,
            row: prevRung.rows - 1,
            col: Math.min(cursor.col, prevRung.cols - 1),
          });
        }
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        backspaceAtCursor();
      } else if (e.key === 'Delete') {
        e.preventDefault();
        deleteAtCursor();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    cmdBar,
    grid,
    cursor,
    closeCommandBar,
    triggerF4Convert,
    openCommandBar,
    setHWire,
    setVWire,
    setCursor,
    handleCtrlArrowDraw,
    backspaceAtCursor,
    deleteAtCursor,
    triggerUndo,
    triggerRedo,
    readOnly,
  ]);

  const handleCellPointerDown = (
    rungIdx: number,
    row: number,
    col: number,
    sym: GridCellSymbol | null,
    hasHWire: boolean,
  ): void => {
    const target: GridCursor = { rungIdx, row, col };
    setCursor(target);

    if (toolMode === 'WIRE') {
      const rung = grid.rungs[rungIdx];
      if (rung && col < rung.cols - 1 && sym === null) {
        setHWire(rungIdx, row, col, true);
      }
      setDragState({
        kind: 'WIRE',
        rungIdx,
        startRow: row,
        startCol: col,
        curRow: row,
        curCol: col,
      });
      return;
    }

    if (toolMode === 'ERASE') {
      deleteAtCursor(target);
      setDragState({
        kind: 'ERASE',
        rungIdx,
        startRow: row,
        startCol: col,
        curRow: row,
        curCol: col,
      });
      return;
    }

    // 點放符號模式：點擊格即於該格正下方開啟預填之浮動指令條
    if (stampTool !== 'NONE') {
      const rung = grid.rungs[rungIdx];
      const leftExists = hasLeftElementOnRow(rung, row, col);
      if (stampTool === 'NO') {
        openCommandBar(leftExists ? 'AND ' : 'LD ', { target });
      } else if (stampTool === 'NC') {
        openCommandBar(leftExists ? 'ANI ' : 'LDI ', { target });
      } else if (stampTool === 'PU') {
        openCommandBar(leftExists ? 'ANDP ' : 'LDP ', { target });
      } else if (stampTool === 'PD') {
        openCommandBar(leftExists ? 'ANDF ' : 'LDF ', { target });
      } else if (stampTool === 'OUT') {
        openCommandBar('OUT ', { target });
      } else if (stampTool === 'APP') {
        openCommandBar('', { target, appOnlyWhenEmpty: true });
      }
      return;
    }

    // SELECT 模式下於既有接點或橫線上按住往右下拖曳：啟動並聯分支預覽
    if (sym !== null || hasHWire) {
      setDragState({
        kind: 'BRANCH',
        rungIdx,
        startRow: row,
        startCol: col,
        curRow: row,
        curCol: col,
      });
    }
  };

  const handleCellPointerEnter = (rungIdx: number, row: number, col: number): void => {
    if (dragState === null || dragState.rungIdx !== rungIdx) return;

    if (dragState.kind === 'WIRE') {
      if (row === dragState.curRow && col !== dragState.curCol) {
        const minC = Math.min(dragState.curCol, col);
        const maxC = Math.max(dragState.curCol, col);
        for (let c = minC; c <= maxC; c += 1) {
          setHWire(rungIdx, row, c, true);
        }
      } else if (col === dragState.curCol && row !== dragState.curRow && col >= 1) {
        const minR = Math.min(dragState.curRow, row);
        const maxR = Math.max(dragState.curRow, row);
        for (let r = minR; r < maxR; r += 1) {
          setVWire(rungIdx, r, col, true);
        }
      }
      setDragState({ ...dragState, curRow: row, curCol: col });
      return;
    }

    if (dragState.kind === 'ERASE') {
      if (row !== dragState.curRow && col === dragState.curCol && col >= 1) {
        const minR = Math.min(dragState.curRow, row);
        const maxR = Math.max(dragState.curRow, row);
        for (let r = minR; r < maxR; r += 1) {
          setVWire(rungIdx, r, col, false);
        }
      } else {
        deleteAtCursor({ rungIdx, row, col });
      }
      setDragState({ ...dragState, curRow: row, curCol: col });
      return;
    }

    if (dragState.kind === 'BRANCH') {
      setDragState({ ...dragState, curRow: row, curCol: col });
    }
  };

  const handleCellDoubleClick = (
    rungIdx: number,
    row: number,
    col: number,
    sym: GridCellSymbol | null,
    isOutCol: boolean,
  ): void => {
    const target: GridCursor = { rungIdx, row, col };
    setCursor(target);
    if (sym !== null) {
      const cmdText = formatCellSymbolToCommand(sym, col);
      const firstSpace = cmdText.indexOf(' ');
      const selectRange: [number, number] | null =
        firstSpace >= 0 ? [firstSpace + 1, cmdText.length] : [0, cmdText.length];
      openCommandBar(cmdText, { target, selectRange });
      return;
    }
    if (isOutCol) {
      openCommandBar('OUT ', { target });
    } else {
      const leftExists = hasLeftElementOnRow(grid.rungs[rungIdx], row, col);
      openCommandBar(leftExists ? 'AND ' : 'LD ', { target });
    }
  };

  const jumpToError = (err: GridCompileError, errIdx: number): void => {
    setCursor({ rungIdx: err.rungIndex, row: err.row, col: err.col });
    setFocusedErrorIdx(errIdx);
    setFocusedErrorPulseKey((k) => k + 1);
    const cellEl = cellRefs.current.get(`${err.rungIndex}:${err.row}:${err.col}`);
    const targetEl = cellEl ?? rungBandRefs.current.get(err.rungIndex);
    targetEl?.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' });
    editorRef.current?.focus({ preventScroll: true });
  };

  const hasProgramContent = useMemo(
    () => grid.rungs.some((r) => !isRungGridEmpty(r)),
    [grid.rungs],
  );

  const nonEmptyRungCount = useMemo(
    () => grid.rungs.filter((r) => !isRungGridEmpty(r)).length,
    [grid.rungs],
  );

  const focusedErrorCellKey = useMemo(() => {
    if (focusedErrorIdx === null) return null;
    const err = gridErrors[focusedErrorIdx];
    return err ? `${err.rungIndex}:${err.row}:${err.col}` : null;
  }, [focusedErrorIdx, gridErrors]);

  const selectToolMode = (mode: EditorToolMode): void => {
    setToolMode(mode);
    if (mode !== 'SELECT') {
      setStampTool('NONE');
    }
  };

  const curRungForToolbar = grid.rungs[cursor.rungIdx];
  const toolbarLeftExists = hasLeftElementOnRow(curRungForToolbar, cursor.row, cursor.col);

  const plcPoweredLive =
    isRunning && plcMemory?.powered !== false && plcMemory?.M[8000] !== false;

  return (
    <div className={`ladder-editor ${readOnly ? 'is-readonly' : ''}`} ref={editorRef} tabIndex={readOnly ? -1 : 0}>
      <LadderToolbar
        questionId={questionId}
        readOnly={readOnly}
        lockedByRunMode={lockedByRunMode}
        onStopSimulation={onStopSimulation}
        dirtyCount={dirtyRungIndices.length}
        toolMode={toolMode}
        stampTool={stampTool}
        toolbarLeftExists={toolbarLeftExists}
        cursor={cursor}
        currentRungCols={curRungForToolbar?.cols ?? DEFAULT_GRID_COLS}
        searchOpen={searchOpen}
        showDslDrawer={showDslDrawer}
        showDeviceComments={showDeviceComments}
        hasProgramContent={hasProgramContent}
        onTriggerF4={triggerF4Convert}
        onSelectToolMode={selectToolMode}
        onSetStampTool={setStampTool}
        onOpenCommandBar={openCommandBar}
        onApplyRet={() => {
          const parsed = parseLadderCommand('RET');
          if (parsed.ok) applyCommand(parsed.command);
        }}
        onInsertHWire={() => {
          setHWire(cursor.rungIdx, cursor.row, cursor.col, true);
          const r = grid.rungs[cursor.rungIdx];
          if (r) setCursor({ ...cursor, col: Math.min(cursor.col + 1, r.cols - 1) });
        }}
        onInsertVWire={() => setVWire(cursor.rungIdx, cursor.row, cursor.col, true)}
        onDeleteHWire={() => setHWire(cursor.rungIdx, cursor.row, cursor.col, false)}
        onDeleteVWire={() => setVWire(cursor.rungIdx, cursor.row, cursor.col, false)}
        onDeleteAtCursor={() => deleteAtCursor()}
        onUndo={triggerUndo}
        onRedo={triggerRedo}
        onAddRow={() => addRowToRung(cursor.rungIdx)}
        onAddRung={() => addRung(cursor.rungIdx)}
        onLoadGolden={() => {
          setCmdBar(null);
          loadGoldenProgram();
          editorRef.current?.focus();
        }}
        onLoadGoldenStl={() => {
          setCmdBar(null);
          setImportError(null);
          loadGoldenStlProgram();
          editorRef.current?.focus();
        }}
        onExportLadder={handleExportLadder}
        onRequestImportLadder={() => {
          setCmdBar(null);
          fileInputRef.current?.click();
        }}
        onClearProgram={() => {
          setCmdBar(null);
          if (hasProgramContent) {
            setClearConfirmOpen(true);
          }
        }}
        onOpenSearch={openSearchBar}
        onToggleDsl={() => setShowDslDrawer(!showDslDrawer)}
        onToggleDeviceComments={() => setShowDeviceComments((v) => !v)}
      />

      <input
        ref={fileInputRef}
        type="file"
        accept=".json,application/json"
        style={{ display: 'none' }}
        aria-hidden="true"
        onChange={handleImportFileChange}
      />

      {/* 狀態提示列 */}
      {isRunning && dirtyRungIndices.length > 0 && (
        <div className="dirty-monitor-banner">
          程式已修改，按 <strong>F4 轉換</strong> 寫入後更新監控（未轉換灰底階梯已暫停電力流高亮，避免與執行中 VM 狀態錯位）。
        </div>
      )}
      {convertNotice !== null && <div className="convert-ok-bar">{convertNotice}</div>}
      {importError !== null && (
        <div className="compile-error-bar" role="alert">
          {importError}
        </div>
      )}
      {compileError !== null && (
        <div className="compile-error-bar">編譯錯誤：{compileError}</div>
      )}

      {/* 2D GX Works2 12 欄無縫點狀柵格主畫布（含頂部欄號 1..12、多詞元跨格方塊、多色 STL 左邊框與 [END ]） */}
      <div className="ladder-body">

        {searchOpen && (
          <LadderSearchBar
            inputRef={searchInputRef}
            query={searchQuery}
            matchCount={searchMatches.length}
            safeIdx={safeSearchIdx}
            onQueryChange={(next) => {
              setSearchQuery(next);
              setSearchIdx(0);
            }}
            onPrev={() =>
              setSearchIdx(
                (prev) => (prev - 1 + searchMatches.length) % searchMatches.length,
              )
            }
            onNext={() =>
              setSearchIdx((prev) => (prev + 1) % searchMatches.length)
            }
            onClose={closeSearchBar}
          />
        )}

        <div className={`ladder-rungs mode-${readOnly ? 'select' : toolMode.toLowerCase()}`}>
          <div className={`gx-sheet ${showDeviceComments ? 'show-comments' : ''}`}>
            {/* GX Works2 頂部 1-based 欄號表頭（1 .. 12） */}
            <div className="gx-col-header-row" aria-hidden="true">
              <div className="gx-col-header-gutter">行</div>
              <div className="gx-col-header-rail" />
              <div
                className="gx-col-header-matrix"
                style={{ gridTemplateColumns: `repeat(${maxGridCols}, minmax(60px, 1fr))` }}
              >
                {Array.from({ length: maxGridCols }, (_, idx) => (
                  <div key={idx} className="gx-col-header-cell">
                    {idx + 1}
                  </div>
                ))}
              </div>
              <div className="gx-col-header-rail" />
              {!readOnly && <div className="gx-col-header-actions" />}
            </div>

            {grid.rungs.map((rung, rungIdx) => (
              <LadderRungRow
                key={rungIdx}
                rung={rung}
                rungIdx={rungIdx}
                meta={rungZoneMeta[rungIdx]!}
                readOnly={readOnly}
                plcPoweredLive={plcPoweredLive}
                plcMemory={plcMemory}
                showDeviceComments={showDeviceComments}
                deviceComments={deviceComments}
                isDirty={dirtySet.has(rungIdx)}
                rungHasError={gridErrors.some((e) => e.rungIndex === rungIdx)}
                rungFlow={powerFlow?.rungs[rungIdx] ?? null}
                cursor={cursor}
                dragState={dragState}
                errorByCellKey={errorByCellKey}
                focusedErrorCellKey={focusedErrorCellKey}
                focusedErrorPulseKey={focusedErrorPulseKey}
                isTutorHighlighted={
                  tutorHighlightedRung !== null &&
                  tutorHighlightedRung.rungIndex === rungIdx
                }
                searchMatchCellKeys={searchMatchCellKeys}
                commentMatched={searchMatchCommentRungs.has(rungIdx)}
                activeSearchMatch={activeSearchMatch}
                canDeleteRung={grid.rungs.length > 1}
                rungBandRefs={rungBandRefs}
                cellRefs={cellRefs}
                handleCellPointerDown={handleCellPointerDown}
                handleCellPointerEnter={handleCellPointerEnter}
                handleCellDoubleClick={handleCellDoubleClick}
                addRowToRung={addRowToRung}
                deleteRung={deleteRung}
              />
            ))}

            {/* GX Works2 經典 [END ] 結尾列 */}
            <div className="gx-end-band" aria-hidden="true">
              <div className="gx-gutter">
                <div className="gx-gutter-slot is-end">END</div>
              </div>
              <div className={`gx-rail left ${plcPoweredLive ? 'is-live' : ''}`} />
              <div
                className="gx-grid-matrix gx-end-matrix"
                style={{ gridTemplateColumns: `repeat(${maxGridCols}, minmax(60px, 1fr))` }}
              >
                <div
                  className="gx-end-wire-span"
                  style={{ gridColumn: `1 / span ${Math.max(1, maxGridCols - 1)}` }}
                >
                  <span className={`gx-hwire ${plcPoweredLive ? 'is-live' : ''}`} />
                </div>
                <div className="gx-end-cell">
                  <span className={`gx-lead left ${plcPoweredLive ? 'is-live' : ''}`} />
                  <span className="gx-end-box">[END&nbsp;&nbsp;]</span>
                  <span className={`gx-lead right ${plcPoweredLive ? 'is-live' : ''}`} />
                </div>
              </div>
              <div className={`gx-rail right ${plcPoweredLive ? 'is-live' : ''}`} />
              {!readOnly && <div className="gx-row-actions-spacer" />}
            </div>
          </div>
        </div>

        {showDslDrawer && (
          <aside className="dsl-drawer">
            <div className="dsl-drawer-header">
              <strong>PLC-DSL 指令表</strong>
              <span>{dslText ? `${dslText.split('\n').length} Steps` : '編譯失敗'}</span>
            </div>
            <pre className="dsl-pre">{dslText || compileError}</pre>
          </aside>
        )}
      </div>

      {/* 底部 F4 轉換錯誤輸出視窗（點擊錯誤自動跳轉游標＋置中捲動＋紅框脈衝定位） */}
      {gridErrors.length > 0 && (
        <div className="gx-error-console" role="region" aria-label="F4 轉換錯誤輸出視窗">
          <div className="gx-error-console-header">
            <span>
              <IconAlertCircle size={14} /> F4 轉換失敗（共 {gridErrors.length} 處拓樸／語法錯誤，點擊即可自動捲動定位）
            </span>
          </div>
          <div className="gx-error-console-list">
            {gridErrors.map((err, idx) => {
              const isFocused = focusedErrorIdx === idx;
              return (
                <button
                  key={idx}
                  type="button"
                  className={`gx-error-row ${isFocused ? 'is-focused' : ''}`}
                  onClick={() => jumpToError(err, idx)}
                >
                  <span className="gx-err-loc">
                    [R{String(err.rungIndex).padStart(2, '0')} · 列{err.row} · 欄{err.col + 1}]
                  </span>
                  <code>{err.code}</code>
                  <span className="gx-err-msg">{err.message}</span>
                  {isFocused && <span className="gx-err-focus-pill">定位中</span>}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* 畫布底部常駐極細快捷鍵提示列 ＋ Ctrl+方向鍵拉線無效回饋 */}
      {!readOnly && (
        <div className="gx-shortcut-footer" role="status" aria-live="polite">
          <div className="gx-shortcut-hints">
            <span><kbd>F5</kbd> 常開</span>
            <span><kbd>F6</kbd> 常閉</span>
            <span><kbd>Shift+F5/F6</kbd> 並聯</span>
            <span><kbd>F7</kbd> 線圈</span>
            <span><kbd>Ctrl+方向鍵</kbd> 拉/收線</span>
            <span><kbd>Backspace</kbd> 退刪</span>
            <span><kbd>F4</kbd> 轉換</span>
            <span><kbd>Ctrl+F</kbd> 搜尋</span>
          </div>
          {wireFeedback !== null && (
            <div className="gx-wire-feedback">
              <IconInfoCircle size={13} />
              <span>{wireFeedback}</span>
            </div>
          )}
        </div>
      )}

      <ConfirmModal
        open={clearConfirmOpen}
        title="確認清空階梯圖？"
        message={`將清除目前全部 ${nonEmptyRungCount} 條階梯與編譯結果（清空後若後悔仍可按 Ctrl+Z 復原）。`}
        confirmLabel="確認清空階梯圖"
        danger
        onConfirm={() => {
          setClearConfirmOpen(false);
          setCmdBar(null);
          setImportError(null);
          clearProgram();
          editorRef.current?.focus();
        }}
        onCancel={() => {
          setClearConfirmOpen(false);
          editorRef.current?.focus();
        }}
      />

      <ConfirmModal
        open={pendingImport !== null}
        title={
          pendingImport?.questionMismatch
            ? '跨題階梯圖匯入確認'
            : '確認匯入階梯圖並覆蓋目前程式？'
        }
        message={
          pendingImport === null
            ? ''
            : pendingImport.questionMismatch && hasProgramContent
              ? `此檔案原屬於題目「${pendingImport.sourceQuestionId.toUpperCase()}」，與目前題目「${questionId.toUpperCase()}」不同；匯入將覆蓋畫布上現有的 ${nonEmptyRungCount} 條階梯（檔案含 ${pendingImport.nonEmptyRungCount} 階），確定要匯入嗎？`
              : pendingImport.questionMismatch
                ? `此檔案原屬於題目「${pendingImport.sourceQuestionId.toUpperCase()}」，與目前題目「${questionId.toUpperCase()}」不同（檔案含 ${pendingImport.nonEmptyRungCount} 階），仍要匯入嗎？`
                : `畫布目前已有 ${nonEmptyRungCount} 條階梯，匯入此檔案（含 ${pendingImport.nonEmptyRungCount} 階）將覆蓋現有程式並重設示範標記。`
        }
        confirmLabel="確認匯入覆蓋"
        danger={Boolean(pendingImport?.questionMismatch)}
        onConfirm={() => {
          const next = pendingImport;
          setPendingImport(null);
          if (next !== null) {
            applyParsedImport(next);
          }
        }}
        onCancel={() => {
          setPendingImport(null);
          editorRef.current?.focus();
        }}
      />

      {cmdBar !== null && (
        <LadderCommandBar
          cmdBar={cmdBar}
          popoverRef={popoverRef}
          inputRef={cmdInputRef}
          commandPreview={commandPreview}
          visibleSuggestions={visibleSuggestions}
          onValueChange={(nextVal) =>
            setCmdBar((prev) =>
              prev === null
                ? null
                : {
                    ...prev,
                    value: nextVal,
                    activeIdx: 0,
                    userSelectedSuggestion: false,
                    error: null,
                    suggestion: null,
                    badToken: null,
                  },
            )
          }
          onInputKeyDown={handleCommandInputKeyDown}
          onSubmit={submitCommandBar}
          onQuickOctalFix={applyQuickOctalFix}
          onSelectSuggestion={applySuggestionToInput}
        />
      )}
    </div>
  );
}
