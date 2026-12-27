import {
  DEFAULT_GRID_COLS,
  describeCommandPreview,
  evaluateGridPowerFlow,
  filterCommandSuggestions,
  formatCellSymbolToCommand,
  getCellSpanOwner,
  getGridSymbolTokens,
  getTimerSpec,
  isRungGridEmpty,
  parseLadderCommand,
  searchLadderGrid,
  type CommandPreviewHint,
  type ContactCellNode,
  type GridCellSymbol,
  type GridCompileError,
  type GridSearchMatch,
  type LadderCommandCatalogEntry,
  type OutputNode,
  type PlcMemory,
} from '@laddernet/core-plc';
import {
  IconAlertCircle,
  IconArrowBackUp,
  IconArrowForwardUp,
  IconCheck,
  IconChevronDown,
  IconChevronUp,
  IconCode,
  IconEraser,
  IconKeyboard,
  IconLine,
  IconLock,
  IconPencil,
  IconPlayerStop,
  IconPlus,
  IconPointer,
  IconRefresh,
  IconSearch,
  IconTrash,
  IconX,
} from '@tabler/icons-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import {
  hasLeftElementOnRow,
  type EditorToolMode,
  type GridCursor,
} from '../store/gridEditOps.js';
import { useLadderStore } from '../store/useWorkspaceStore.js';

interface LadderEditorProps {
  plcMemory: PlcMemory | null;
  isRunning: boolean;
  dslText: string;
  compileError: string | null;
  /** 唯讀電力流監控模式（關卡 3 RUN 運轉中為 true，按下 STOP 後即為 false 解鎖直接編輯） */
  readOnly?: boolean;
  /** 是否因模擬運轉中（RUN）而暫時鎖定編輯（顯示一鍵 STOP 編輯引導） */
  lockedByRunMode?: boolean;
  /** 點擊「停止模擬並編輯」按鈕回呼 */
  onStopSimulation?: () => void;
}

type StampTool = 'NONE' | 'NO' | 'NC' | 'PU' | 'PD' | 'OUT' | 'APP';

interface DragState {
  kind: 'BRANCH' | 'WIRE' | 'ERASE';
  rungIdx: number;
  startRow: number;
  startCol: number;
  curRow: number;
  curCol: number;
}

interface CommandBarPos {
  top: number;
  left: number;
  placeAbove: boolean;
  maxDropdownHeight: number;
}

interface CommandBarState {
  target: GridCursor;
  value: string;
  appOnlyWhenEmpty: boolean;
  activeIdx: number;
  /** 僅於使用者主動以 ↑/↓ 選擇下拉建議時設為 true，防止 Enter 誤覆蓋已輸入內容 */
  userSelectedSuggestion: boolean;
  error: string | null;
  suggestion: string | null;
  badToken: string | null;
  pos: CommandBarPos;
  initialSelectRange: [number, number] | null;
}

function contactGraphic(node: ContactCellNode): { top: string; sym: string } {
  switch (node.type) {
    case 'CONTACT_NO':
      return { top: node.operand, sym: '─┤ ├─' };
    case 'CONTACT_NC':
      return { top: node.operand, sym: '─┤/├─' };
    case 'CONTACT_PULSE_UP':
      return { top: node.operand, sym: '─┤↑├─' };
    case 'CONTACT_PULSE_DOWN':
      return { top: node.operand, sym: '─┤↓├─' };
    case 'INV':
      return { top: 'INV', sym: '─╱─' };
  }
}

function getOutputLiveReadout(output: OutputNode, mem: PlcMemory | null): string | null {
  if (mem === null) return null;
  if (output.type === 'COIL_TMR') {
    const idx = Number.parseInt(output.operand.slice(1), 10);
    const t = mem.T[idx];
    if (!t) return null;
    const spec = getTimerSpec(idx);
    const curSec = (t.accMs / 1000).toFixed(1);
    const targetSec = ((output.preset * spec.unitMs) / 1000).toFixed(1);
    return spec.retentive ? `${curSec}/${targetSec}s` : `${curSec}s`;
  }
  if (output.type === 'COIL_CNT') {
    const idx = Number.parseInt(output.operand.slice(1), 10);
    const c = mem.C[idx];
    if (!c) return null;
    return `${c.acc}/${output.preset}`;
  }
  return null;
}

/** Phase 2.8.5：8 色高對比 STL 步進區間左邊框循環色盤（區隔青色電力流與紅色錯誤框） */
const STL_ZONE_PALETTE: ReadonlyArray<string> = [
  '#f59e0b', // 琥珀橘
  '#10b981', // 翠綠
  '#38bdf8', // 天藍
  '#a855f7', // 紫羅蘭
  '#f43f5e', // 玫紅
  '#14b8a6', // 青綠
  '#eab308', // 金黃
  '#fb7185', // 珊瑚粉
];

interface RungZoneMeta {
  zoneKind: 'MAIN' | 'STL_START' | 'STL_BODY' | 'RET';
  stlState: string | null;
  stlColor: string | null;
  isTrailingBlank: boolean;
}

function findTokenRangeInValue(value: string, token: string): [number, number] | null {
  if (!token) return null;
  const idx = value.toLowerCase().lastIndexOf(token.toLowerCase());
  if (idx < 0) return null;
  return [idx, idx + token.length];
}

export function LadderEditor({
  plcMemory,
  isRunning,
  dslText,
  compileError,
  readOnly = false,
  lockedByRunMode = false,
  onStopSimulation,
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
  const clearProgram = useLadderStore((s) => s.clearProgram);

  const [stampTool, setStampTool] = useState<StampTool>('NONE');
  const [cmdBar, setCmdBar] = useState<CommandBarState | null>(null);
  const [showDslDrawer, setShowDslDrawer] = useState(false);
  const [dragState, setDragState] = useState<DragState | null>(null);
  const [convertNotice, setConvertNotice] = useState<string | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchIdx, setSearchIdx] = useState(0);

  const editorRef = useRef<HTMLDivElement | null>(null);
  const cmdInputRef = useRef<HTMLInputElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const cellRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const rungBandRefs = useRef<Map<number, HTMLDivElement>>(new Map());
  const didMountRef = useRef(false);
  const cmdBarWasOpenRef = useRef(false);
  const convertTimerRef = useRef<number | null>(null);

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

  const handleCommandInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>): void => {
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

  // GX Works2 全域快捷鍵＋游標直打英文字母 A-Z（唯讀模式下完全停用編輯鍵盤事件）
  useEffect(() => {
    if (readOnly) return undefined;
    const onKeyDown = (e: KeyboardEvent): void => {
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

      // Ctrl + 方向鍵：GX Works2 連續畫橫線／縱線（禁止使用 Alt + 方向鍵）
      if (e.ctrlKey && !e.altKey) {
        if (e.key === 'ArrowRight') {
          e.preventDefault();
          ctrlArrowDraw('RIGHT');
          return;
        }
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          ctrlArrowDraw('LEFT');
          return;
        }
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          ctrlArrowDraw('DOWN');
          return;
        }
        if (e.key === 'ArrowUp') {
          e.preventDefault();
          ctrlArrowDraw('UP');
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
    ctrlArrowDraw,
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

  const jumpToError = (err: GridCompileError): void => {
    setCursor({ rungIdx: err.rungIndex, row: err.row, col: err.col });
    const el = cellRefs.current.get(`${err.rungIndex}:${err.row}:${err.col}`);
    el?.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' });
  };

  const selectToolMode = (mode: EditorToolMode): void => {
    setToolMode(mode);
    if (mode !== 'SELECT') {
      setStampTool('NONE');
    }
  };

  const curRungForToolbar = grid.rungs[cursor.rungIdx];
  const toolbarLeftExists = hasLeftElementOnRow(curRungForToolbar, cursor.row, cursor.col);

  return (
    <div className={`ladder-editor ${readOnly ? 'is-readonly' : ''}`} ref={editorRef} tabIndex={readOnly ? -1 : 0}>
      {/* 工具列：RUN 鎖定唯讀模式顯示一鍵 STOP 編輯提示、搜尋與 DSL */}
      {readOnly ? (
        <div className={`ladder-toolbar readonly-bar ${lockedByRunMode ? 'is-run-locked' : ''}`}>
          <div className="ladder-tool-group">
            <span className="readonly-monitor-pill">
              <IconLock size={13} />
              {lockedByRunMode
                ? '模擬運轉中，請按【停止模擬 (STOP)】後即可直接編輯階梯圖（即時電力流監控中）'
                : '唯讀階梯圖電力流監控'}
            </span>
            {lockedByRunMode && onStopSimulation && (
              <button
                type="button"
                className="btn-stop-to-edit"
                onClick={onStopSimulation}
              >
                <IconPlayerStop size={13} /> 停止模擬並編輯
              </button>
            )}
          </div>
          <div className="ladder-tool-group">
            <button
              type="button"
              className={`btn-secondary ${searchOpen ? 'btn-active' : ''}`}
              onClick={openSearchBar}
              title="搜尋軟元件、指令或註解（Ctrl+F）"
            >
              <IconSearch size={13} /> 搜尋 <kbd>⌃F</kbd>
            </button>
            <button
              type="button"
              className={`btn-secondary ${showDslDrawer ? 'btn-active' : ''}`}
              onClick={() => setShowDslDrawer(!showDslDrawer)}
            >
              <IconCode size={13} /> DSL
            </button>
          </div>
        </div>
      ) : (
      <div className="ladder-toolbar">
        <div className="ladder-tool-group">
          <button
            type="button"
            className={`btn-convert ${dirtyRungIndices.length > 0 ? 'is-dirty' : ''}`}
            onClick={triggerF4Convert}
            title="執行 gridToAst() 嚴格拓樸驗證並寫入模擬引擎（快捷鍵 F4）"
          >
            <IconCheck size={14} /> <kbd>F4</kbd> 轉換
            {dirtyRungIndices.length > 0 && (
              <span className="dirty-count">{dirtyRungIndices.length}</span>
            )}
          </button>

          <div className="mode-pill-group">
            <button
              type="button"
              className={`btn-mode ${toolMode === 'SELECT' && stampTool === 'NONE' ? 'is-active' : ''}`}
              onClick={() => {
                selectToolMode('SELECT');
                setStampTool('NONE');
              }}
              title="選取游標 / 直接鍵盤打字輸入指令 / 往右下拖曳拉出並聯分支"
            >
              <IconPointer size={13} /> 選取/直打
            </button>
            <button
              type="button"
              className={`btn-mode ${toolMode === 'WIRE' ? 'is-active' : ''}`}
              onClick={() => selectToolMode('WIRE')}
              title="劃線筆：按住滑鼠拖曳畫出橫線／縱線"
            >
              <IconPencil size={13} /> 劃線筆
            </button>
            <button
              type="button"
              className={`btn-mode ${toolMode === 'ERASE' ? 'is-active' : ''}`}
              onClick={() => selectToolMode('ERASE')}
              title="橡皮擦：按住滑鼠拖曳刪除元件、橫線與縱線"
            >
              <IconEraser size={13} /> 橡皮擦
            </button>
          </div>

          <button
            type="button"
            className={`btn-tool ${stampTool === 'NO' ? 'is-stamped' : ''}`}
            onClick={() => {
              selectToolMode('SELECT');
              openCommandBar(toolbarLeftExists ? 'AND ' : 'LD ');
            }}
            onContextMenu={(e) => {
              e.preventDefault();
              selectToolMode('SELECT');
              setStampTool(stampTool === 'NO' ? 'NONE' : 'NO');
            }}
            title="開啟浮動指令條輸入常開接點（右鍵切換點放模式）"
          >
            <kbd>F5</kbd> ┤ ├─
          </button>
          <button
            type="button"
            className={`btn-tool ${stampTool === 'NC' ? 'is-stamped' : ''}`}
            onClick={() => {
              selectToolMode('SELECT');
              openCommandBar(toolbarLeftExists ? 'ANI ' : 'LDI ');
            }}
          >
            <kbd>F6</kbd> ┤/├─
          </button>
          <button
            type="button"
            className="btn-tool"
            onClick={() => openCommandBar('OR ')}
          >
            <kbd>⇧F5</kbd> 並聯常開
          </button>
          <button
            type="button"
            className="btn-tool"
            onClick={() => openCommandBar('ORI ')}
          >
            <kbd>⇧F6</kbd> 並聯常閉
          </button>
          <button
            type="button"
            className="btn-tool"
            onClick={() => openCommandBar(toolbarLeftExists ? 'ANDP ' : 'LDP ')}
          >
            ┤↑├─
          </button>
          <button
            type="button"
            className="btn-tool"
            onClick={() => openCommandBar(toolbarLeftExists ? 'ANDF ' : 'LDF ')}
          >
            ┤↓├─
          </button>
          <button type="button" className="btn-tool" onClick={() => openCommandBar('OUT ')}>
            <kbd>F7</kbd> ( )
          </button>
          <button
            type="button"
            className="btn-tool"
            onClick={() => openCommandBar('', { appOnlyWhenEmpty: true })}
            title="展開全部應用指令清單（SET / RST / OUT T / OUT C / PLS / PLF / ALTP / ZRST）"
          >
            <kbd>F8</kbd> 應用
          </button>
          <button
            type="button"
            className="btn-tool"
            onClick={() => openCommandBar('STL ')}
            title="插入三菱 FX 步進狀態接點 [STL S0–S99]"
          >
            [STL]
          </button>
          <button
            type="button"
            className="btn-tool"
            onClick={() => {
              const parsed = parseLadderCommand('RET');
              if (parsed.ok) applyCommand(parsed.command);
            }}
            title="插入步進結束指令 [RET]（返回主母線）"
          >
            [RET]
          </button>
        </div>

        <div className="ladder-tool-group">
          <button
            type="button"
            className="btn-tool"
            onClick={() => {
              setHWire(cursor.rungIdx, cursor.row, cursor.col, true);
              const r = grid.rungs[cursor.rungIdx];
              if (r) setCursor({ ...cursor, col: Math.min(cursor.col + 1, r.cols - 1) });
            }}
            title="F9：於游標處畫水平橫線"
          >
            <IconLine size={13} /> <kbd>F9</kbd> 橫線
          </button>
          <button
            type="button"
            className="btn-tool"
            onClick={() => setVWire(cursor.rungIdx, cursor.row, cursor.col, true)}
            title="Shift+F9：於游標左側畫垂直縱線"
          >
            <kbd>⇧F9</kbd> 左縱線
          </button>
          <button
            type="button"
            className="btn-tool"
            onClick={() => setHWire(cursor.rungIdx, cursor.row, cursor.col, false)}
            title="Ctrl+F9：刪除游標處水平橫線"
          >
            <kbd>⌃F9</kbd> 刪橫
          </button>
          <button
            type="button"
            className="btn-tool"
            onClick={() => setVWire(cursor.rungIdx, cursor.row, cursor.col, false)}
            title="Ctrl+F10：刪除游標左側垂直縱線"
          >
            <kbd>⌃F10</kbd> 刪縱
          </button>
          <button type="button" className="btn-tool" onClick={() => deleteAtCursor()}>
            <kbd>Del</kbd>
          </button>
          <button type="button" className="btn-tool" onClick={triggerUndo} title="Ctrl+Z 復原（50 步）">
            <IconArrowBackUp size={13} />
          </button>
          <button type="button" className="btn-tool" onClick={triggerRedo} title="Ctrl+Y 重做">
            <IconArrowForwardUp size={13} />
          </button>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => addRowToRung(cursor.rungIdx)}
            title="於目前游標階梯底部新增 1 列"
          >
            <IconPlus size={13} /> 補列
          </button>
          <button type="button" className="btn-secondary" onClick={() => addRung(cursor.rungIdx)}>
            <IconPlus size={13} /> 階梯
          </button>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => {
              setCmdBar(null);
              loadGoldenProgram();
              editorRef.current?.focus();
            }}
            title="載入第 1 題黃金示範程式（傳統輔助繼電器寫法）"
          >
            <IconRefresh size={13} /> 示範程式（傳統型）
          </button>
          <button
            type="button"
            className="btn-secondary btn-stl-demo"
            onClick={() => {
              setCmdBar(null);
              loadGoldenStlProgram();
              editorRef.current?.focus();
            }}
            title="載入第 1 題黃金示範程式（三菱 FX 步進階梯圖 STL/RET，7 色步進狀態）"
          >
            <IconRefresh size={13} /> 示範程式（步進 STL）
          </button>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => {
              setCmdBar(null);
              clearProgram();
              editorRef.current?.focus();
            }}
          >
            <IconTrash size={13} /> 清空
          </button>
          <button
            type="button"
            className={`btn-secondary ${searchOpen ? 'btn-active' : ''}`}
            onClick={openSearchBar}
            title="頁內搜尋軟元件、指令或階梯註解（Ctrl+F）"
          >
            <IconSearch size={13} /> 搜尋
          </button>
          <button
            type="button"
            className={`btn-secondary ${showDslDrawer ? 'btn-active' : ''}`}
            onClick={() => setShowDslDrawer(!showDslDrawer)}
          >
            <IconCode size={13} /> DSL
          </button>
        </div>
      </div>
      )}

      {/* 狀態提示列 */}
      {isRunning && dirtyRungIndices.length > 0 && (
        <div className="dirty-monitor-banner">
          程式已修改，按 <strong>F4 轉換</strong> 寫入後更新監控（未轉換灰底階梯已暫停電力流高亮，避免與執行中 VM 狀態錯位）。
        </div>
      )}
      {convertNotice !== null && <div className="convert-ok-bar">{convertNotice}</div>}
      {compileError !== null && (
        <div className="compile-error-bar">編譯錯誤：{compileError}</div>
      )}

      {/* 2D GX Works2 12 欄無縫點狀柵格主畫布（含頂部欄號 1..12、多詞元跨格方塊、多色 STL 左邊框與 [END ]） */}
      <div className="ladder-body">
        {/* Phase 2.10：專屬頁內 Ctrl+F 浮動搜尋列（定位於畫布右上角，絕不遮擋上方工具列按鈕） */}
        {searchOpen && (
          <div className="gx-search-bar" role="search" aria-label="階梯圖頁內搜尋">
            <IconSearch size={14} className="gx-search-icon" />
            <input
              ref={searchInputRef}
              type="text"
              className="gx-search-input"
              value={searchQuery}
              placeholder="搜尋軟元件 (X0/C1/T0)、指令 (STL/SET/ZRST) 或註解..."
              spellCheck={false}
              autoComplete="off"
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setSearchIdx(0);
              }}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                if (e.key === 'Escape') {
                  e.preventDefault();
                  closeSearchBar();
                } else if (e.key === 'Enter' || e.key === 'ArrowDown') {
                  e.preventDefault();
                  if (searchMatches.length > 0) {
                    setSearchIdx((prev) =>
                      e.shiftKey
                        ? (prev - 1 + searchMatches.length) % searchMatches.length
                        : (prev + 1) % searchMatches.length,
                    );
                  }
                } else if (e.key === 'ArrowUp') {
                  e.preventDefault();
                  if (searchMatches.length > 0) {
                    setSearchIdx(
                      (prev) => (prev - 1 + searchMatches.length) % searchMatches.length,
                    );
                  }
                }
              }}
            />
            <span
              className={`gx-search-count ${searchQuery.trim() !== '' && searchMatches.length === 0 ? 'is-empty' : ''}`}
            >
              {searchQuery.trim() === ''
                ? 'Ctrl+F'
                : searchMatches.length > 0
                  ? `${safeSearchIdx + 1} / ${searchMatches.length}`
                  : '0 / 0'}
            </span>
            <button
              type="button"
              className="gx-search-nav-btn"
              disabled={searchMatches.length === 0}
              title="上一筆（Shift+Enter / ↑）"
              onClick={() =>
                setSearchIdx(
                  (prev) => (prev - 1 + searchMatches.length) % searchMatches.length,
                )
              }
            >
              <IconChevronUp size={13} />
            </button>
            <button
              type="button"
              className="gx-search-nav-btn"
              disabled={searchMatches.length === 0}
              title="下一筆（Enter / ↓）"
              onClick={() => setSearchIdx((prev) => (prev + 1) % searchMatches.length)}
            >
              <IconChevronDown size={13} />
            </button>
            <button
              type="button"
              className="gx-search-nav-btn"
              title="關閉搜尋列（Esc）"
              onClick={closeSearchBar}
            >
              <IconX size={13} />
            </button>
          </div>
        )}

        <div className={`ladder-rungs mode-${readOnly ? 'select' : toolMode.toLowerCase()}`}>
          <div className="gx-sheet">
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

            {grid.rungs.map((rung, rungIdx) => {
              const meta = rungZoneMeta[rungIdx]!;
              const isRetRung = meta.zoneKind === 'RET';
              const isStlHeaderRung = meta.zoneKind === 'STL_START';
              const isStlBodyRung = meta.zoneKind === 'STL_BODY';
              const isTrailingBlank = meta.isTrailingBlank;

              if (readOnly && isTrailingBlank) return null;

              const isDirty = dirtySet.has(rungIdx);
              const rungHasError = gridErrors.some((e) => e.rungIndex === rungIdx);
              const rungFlow = powerFlow?.rungs[rungIdx] ?? null;

              const leftRailLive =
                isRunning &&
                !isDirty &&
                !isRetRung &&
                (!isStlBodyRung || rungFlow?.energizedJunctions[0]?.[0] === true);
              const rightRailLive = isRunning && !isDirty && !isRetRung;

              const bandStyle =
                meta.stlColor !== null
                  ? ({ '--stl-color': meta.stlColor } as CSSProperties)
                  : undefined;
              const commentMatched = searchMatchCommentRungs.has(rungIdx);
              const commentCurrent =
                activeSearchMatch?.kind === 'COMMENT' &&
                activeSearchMatch.rungIdx === rungIdx;

              return (
                <div
                  key={rungIdx}
                  ref={(el) => {
                    if (el) rungBandRefs.current.set(rungIdx, el);
                    else rungBandRefs.current.delete(rungIdx);
                  }}
                  style={bandStyle}
                  className={[
                    'gx-rung-band',
                    isDirty ? 'is-dirty' : '',
                    rungHasError ? 'has-error' : '',
                    isTrailingBlank ? 'is-blank-tail' : '',
                    isStlHeaderRung ? 'is-stl-header' : '',
                    isStlBodyRung ? 'is-stl-member' : '',
                    meta.stlColor !== null ? 'has-stl-accent' : '',
                    isRetRung ? 'is-ret-rung' : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                >
                  {/* 僅當階梯具註解時嵌入精簡單行淡色註解列，不佔多餘高度 */}
                  {!isTrailingBlank && rung.comment && (
                    <div
                      className={`gx-inline-comment-row ${commentMatched ? 'is-search-match' : ''} ${commentCurrent ? 'is-search-current' : ''}`}
                    >
                      <div className="gx-gutter-comment-spacer" />
                      <div className={`gx-rail left ${leftRailLive ? 'is-live' : ''}`} />
                      <div className="gx-inline-comment">; {rung.comment}</div>
                      <div className={`gx-rail right ${rightRailLive ? 'is-live' : ''}`} />
                      {!readOnly && <div className="gx-row-actions-spacer" />}
                    </div>
                  )}

                  <div className="gx-rung-main">
                    {/* 左側連續 Gutter：比照 GX Works2 僅於第 0 列顯示行號（並聯子列留白）與 STL 色標 */}
                    <div className="gx-gutter" aria-hidden="true">
                      {Array.from({ length: rung.rows }, (_, r) => (
                        <div key={r} className={`gx-gutter-slot ${r === 0 ? 'is-head' : ''}`}>
                          {r === 0 && (
                            <>
                              <span className="gx-gutter-num">
                                {String(rungIdx).padStart(2, '0')}
                              </span>
                              {isStlHeaderRung && meta.stlState !== null && (
                                <span className="gx-gutter-stl-tag">{meta.stlState}</span>
                              )}
                              {isRetRung && <span className="gx-gutter-ret-tag">RET</span>}
                              {rungHasError ? (
                                <span className="gx-gutter-dot is-err" title="轉換錯誤" />
                              ) : isDirty ? (
                                <span className="gx-gutter-dot is-dirty" title="未轉換（按 F4）" />
                              ) : null}
                            </>
                          )}
                        </div>
                      ))}
                    </div>

                    {/* 連續貫穿到底之左母線 */}
                    <div className={`gx-rail left ${leftRailLive ? 'is-live' : ''}`} />

                    {/* 12 欄（或自動擴欄）無縫點狀柵格矩陣，多詞元指令各詞佔 1 格 */}
                    <div
                      className="gx-grid-matrix"
                      style={{ gridTemplateColumns: `repeat(${rung.cols}, minmax(60px, 1fr))` }}
                    >
                      {isTrailingBlank && !readOnly && (
                        <div className="gx-blank-tail-ghost" aria-hidden="true">
                          <IconKeyboard size={12} /> 空白編輯列 · 直接輸入簡寫（x0、y0、t0 k10、stl s0、ret）或按 Ctrl+F 搜尋
                        </div>
                      )}

                      {Array.from({ length: rung.rows }, (_, r) => {
                        const outCol = rung.cols - 1;
                        const rowOutSym = rung.cells[r]?.[outCol] ?? null;
                        const rowOutTokens =
                          rowOutSym?.kind === 'OUTPUT'
                            ? getGridSymbolTokens(rowOutSym)
                            : null;
                        const rowOutSpan = rowOutTokens?.span ?? 1;
                        const rowOutStartCol = outCol - rowOutSpan + 1;
                        const canMergeRowOutput =
                          rowOutSym?.kind === 'OUTPUT' &&
                          rowOutSpan > 1 &&
                          rowOutStartCol >=
                            (r === 0 && rung.cells[0]?.[0]?.kind === 'STL' ? 2 : 0) &&
                          Array.from(
                            { length: rowOutSpan - 1 },
                            (_, k) => rung.cells[r]?.[rowOutStartCol + k] === null,
                          ).every(Boolean);

                        const rowHasMergedStl =
                          r === 0 &&
                          rung.cells[0]?.[0]?.kind === 'STL' &&
                          rung.cols >= 2 &&
                          rung.cells[0]?.[1] === null;

                        const renderedCells: ReactNode[] = [];

                        for (let c = 0; c < rung.cols; c += 1) {
                          if (rowHasMergedStl && c === 0) {
                            const stlSym = rung.cells[0]![0]!;
                            const stlTokens = getGridSymbolTokens(stlSym);
                            const isCursorHere =
                              !readOnly &&
                              cursor.rungIdx === rungIdx &&
                              cursor.row === 0 &&
                              (cursor.col === 0 || cursor.col === 1);
                            const stlErr =
                              errorByCellKey.get(`${rungIdx}:0:0`) ??
                              errorByCellKey.get(`${rungIdx}:0:1`);
                            const cellLive = rungFlow?.energizedCells[0]?.[0] === true;
                            const isMatch = searchMatchCellKeys.has(`${rungIdx}:0:0`);
                            const isCurrentMatch =
                              activeSearchMatch?.kind === 'SYMBOL' &&
                              activeSearchMatch.rungIdx === rungIdx &&
                              activeSearchMatch.row === 0 &&
                              activeSearchMatch.col === 0;

                            renderedCells.push(
                              <div
                                key="0-0-stl"
                                ref={(el) => {
                                  const k0 = `${rungIdx}:0:0`;
                                  const k1 = `${rungIdx}:0:1`;
                                  if (el) {
                                    cellRefs.current.set(k0, el);
                                    cellRefs.current.set(k1, el);
                                  } else {
                                    cellRefs.current.delete(k0);
                                    cellRefs.current.delete(k1);
                                  }
                                }}
                                style={{ gridColumn: 'span 2' }}
                                className={[
                                  'gx-cell gx-multi-cell is-stl-span',
                                  isCursorHere ? 'is-cursor' : '',
                                  stlErr ? 'is-error' : '',
                                  cellLive ? 'is-energized' : '',
                                  isMatch ? 'is-search-match' : '',
                                  isCurrentMatch ? 'is-search-current' : '',
                                ]
                                  .filter(Boolean)
                                  .join(' ')}
                                title={
                                  stlErr
                                    ? `${stlErr.code}: ${stlErr.message}`
                                    : `[STL ${stlTokens.tokens[1]}] 雙欄步進接點 · 雙擊編輯`
                                }
                                onPointerDown={() => {
                                  if (!readOnly) handleCellPointerDown(rungIdx, 0, 0, stlSym, false);
                                }}
                                onDoubleClick={() => {
                                  if (!readOnly) handleCellDoubleClick(rungIdx, 0, 0, stlSym, false);
                                }}
                              >
                                <div
                                  className={`gx-token-box span-2 is-stl-box ${cellLive ? 'is-live' : ''}`}
                                >
                                  <span className="gx-tok-cell is-mnemonic">
                                    <span className="gx-tok-text">{stlTokens.tokens[0]}</span>
                                  </span>
                                  <span className="gx-tok-cell is-operand">
                                    <span className="gx-tok-text">{stlTokens.tokens[1]}</span>
                                  </span>
                                </div>
                              </div>,
                            );
                            c += 1;
                            continue;
                          }

                          if (
                            canMergeRowOutput &&
                            c === rowOutStartCol &&
                            rowOutSym?.kind === 'OUTPUT' &&
                            rowOutTokens
                          ) {
                            const span = rowOutTokens.span;
                            const hasLeftVWire =
                              rowOutStartCol >= 1 &&
                              r < rung.rows - 1 &&
                              rung.vWires[r]?.[rowOutStartCol] === true;
                            const leftVLive =
                              rungFlow?.energizedVWires[r]?.[rowOutStartCol] === true;
                            const isCursorHere =
                              !readOnly &&
                              cursor.rungIdx === rungIdx &&
                              cursor.row === r &&
                              cursor.col >= rowOutStartCol &&
                              cursor.col <= outCol;
                            let spanErr: GridCompileError | undefined;
                            for (let k = rowOutStartCol; k <= outCol; k += 1) {
                              const found = errorByCellKey.get(`${rungIdx}:${r}:${k}`);
                              if (found) {
                                spanErr = found;
                                break;
                              }
                            }
                            const cellLive = rungFlow?.energizedCells[r]?.[outCol] === true;
                            const liveReadout = getOutputLiveReadout(rowOutSym.node, plcMemory);
                            const isMatch = searchMatchCellKeys.has(`${rungIdx}:${r}:${outCol}`);
                            const isCurrentMatch =
                              activeSearchMatch?.kind === 'SYMBOL' &&
                              activeSearchMatch.rungIdx === rungIdx &&
                              activeSearchMatch.row === r &&
                              activeSearchMatch.col === outCol;

                            renderedCells.push(
                              <div
                                key={`${r}-${rowOutStartCol}-outspan`}
                                ref={(el) => {
                                  for (let k = rowOutStartCol; k <= outCol; k += 1) {
                                    const key = `${rungIdx}:${r}:${k}`;
                                    if (el) cellRefs.current.set(key, el);
                                    else cellRefs.current.delete(key);
                                  }
                                }}
                                style={{ gridColumn: `span ${span}` }}
                                className={[
                                  'gx-cell gx-multi-cell is-out-col',
                                  isCursorHere ? 'is-cursor' : '',
                                  spanErr ? 'is-error' : '',
                                  cellLive ? 'is-energized' : '',
                                  isMatch ? 'is-search-match' : '',
                                  isCurrentMatch ? 'is-search-current' : '',
                                ]
                                  .filter(Boolean)
                                  .join(' ')}
                                title={
                                  spanErr
                                    ? `${spanErr.code}: ${spanErr.message}`
                                    : `${rowOutTokens.tokens.join(' ')}（佔 ${span} 欄）· 雙擊編輯`
                                }
                                onPointerDown={() => {
                                  if (!readOnly) handleCellPointerDown(rungIdx, r, outCol, rowOutSym, false);
                                }}
                                onPointerEnter={() => {
                                  if (!readOnly) handleCellPointerEnter(rungIdx, r, outCol);
                                }}
                                onDoubleClick={() => {
                                  if (!readOnly) handleCellDoubleClick(rungIdx, r, outCol, rowOutSym, true);
                                }}
                              >
                                {hasLeftVWire && (
                                  <span
                                    className={`gx-vwire ${leftVLive ? 'is-live' : ''}`}
                                    aria-hidden="true"
                                  />
                                )}
                                <div
                                  className={`gx-token-box span-${span} ${cellLive ? 'is-live' : ''}`}
                                >
                                  {rowOutTokens.tokens.map((tok, tokIdx) => (
                                    <span
                                      key={tokIdx}
                                      className={`gx-tok-cell ${tokIdx === 0 ? 'is-mnemonic' : 'is-operand'}`}
                                    >
                                      <span className="gx-tok-text">{tok}</span>
                                      {tokIdx === 1 && liveReadout !== null && (
                                        <span className="gx-tok-live">{liveReadout}</span>
                                      )}
                                    </span>
                                  ))}
                                </div>
                              </div>,
                            );
                            c = outCol;
                            continue;
                          }

                          const sym = rung.cells[r]?.[c] ?? null;
                          const hasHWire = rung.hWires[r]?.[c] === true;
                          const hasVWire =
                            c >= 1 && r < rung.rows - 1 && rung.vWires[r]?.[c] === true;
                          const isOutCol = c === outCol;
                          const isCursor =
                            !readOnly &&
                            cursor.rungIdx === rungIdx &&
                            cursor.row === r &&
                            cursor.col === c;
                          const cellError = errorByCellKey.get(`${rungIdx}:${r}:${c}`);

                          const hLive = rungFlow?.energizedHWires[r]?.[c] === true;
                          const vLive = rungFlow?.energizedVWires[r]?.[c] === true;
                          const cellLive = rungFlow?.energizedCells[r]?.[c] === true;
                          const leftJLive = rungFlow?.energizedJunctions[r]?.[c] === true;
                          const isMatch = searchMatchCellKeys.has(`${rungIdx}:${r}:${c}`);
                          const isCurrentMatch =
                            activeSearchMatch?.kind === 'SYMBOL' &&
                            activeSearchMatch.rungIdx === rungIdx &&
                            activeSearchMatch.row === r &&
                            activeSearchMatch.col === c;

                          const inBranchPreview =
                            !readOnly &&
                            dragState !== null &&
                            dragState.kind === 'BRANCH' &&
                            dragState.rungIdx === rungIdx &&
                            (dragState.curRow !== dragState.startRow ||
                              dragState.curCol !== dragState.startCol) &&
                            r >= Math.min(dragState.startRow, dragState.curRow) &&
                            r <= Math.max(dragState.startRow, dragState.curRow) &&
                            c >= Math.min(dragState.startCol, dragState.curCol) &&
                            c <= Math.max(dragState.startCol, dragState.curCol);

                          renderedCells.push(
                            <div
                              key={`${r}-${c}`}
                              ref={(el) => {
                                const key = `${rungIdx}:${r}:${c}`;
                                if (el) cellRefs.current.set(key, el);
                                else cellRefs.current.delete(key);
                              }}
                              className={[
                                'gx-cell',
                                isOutCol ? 'is-out-col' : '',
                                isCursor ? 'is-cursor' : '',
                                cellError ? 'is-error' : '',
                                cellLive ? 'is-energized' : '',
                                inBranchPreview ? 'is-branch-preview' : '',
                                isMatch ? 'is-search-match' : '',
                                isCurrentMatch ? 'is-search-current' : '',
                              ]
                                .filter(Boolean)
                                .join(' ')}
                              title={
                                cellError
                                  ? `${cellError.code}: ${cellError.message}`
                                  : readOnly
                                    ? `R${rungIdx} (${r}, 欄 ${c + 1})`
                                    : `R${rungIdx} (${r}, 欄 ${c + 1}) · 直接鍵盤打字（如 x0 / y0 / t0 k10）或雙擊編輯`
                              }
                              onPointerDown={() => {
                                if (!readOnly) handleCellPointerDown(rungIdx, r, c, sym, hasHWire);
                              }}
                              onPointerEnter={() => {
                                if (!readOnly) handleCellPointerEnter(rungIdx, r, c);
                              }}
                              onDoubleClick={() => {
                                if (!readOnly) handleCellDoubleClick(rungIdx, r, c, sym, isOutCol);
                              }}
                            >
                              {hasVWire && (
                                <span
                                  className={`gx-vwire ${vLive ? 'is-live' : ''}`}
                                  aria-hidden="true"
                                />
                              )}

                              {sym === null && hasHWire && (
                                <span
                                  className={`gx-hwire ${hLive ? 'is-live' : ''}`}
                                  aria-hidden="true"
                                />
                              )}

                              {sym?.kind === 'STL' && (
                                <div className={`gx-stl-cell ${cellLive ? 'is-live' : ''}`}>
                                  <span className="gx-stl-tag">STL</span>
                                  <span className="gx-stl-op">{sym.operand}</span>
                                </div>
                              )}

                              {sym?.kind === 'RET' && (
                                <div className="gx-ret-cell">
                                  <span>[ RET ]</span>
                                </div>
                              )}

                              {sym?.kind === 'CONTACT' && (() => {
                                const g = contactGraphic(sym.node);
                                return (
                                  <div className={`gx-contact ${cellLive ? 'is-live' : ''}`}>
                                    <span
                                      className={`gx-lead left ${leftJLive ? 'is-live' : ''}`}
                                    />
                                    <div className="gx-contact-core">
                                      <span className="gx-op">{g.top}</span>
                                      <span className="gx-sym">{g.sym}</span>
                                    </div>
                                    <span
                                      className={`gx-lead right ${cellLive ? 'is-live' : ''}`}
                                    />
                                  </div>
                                );
                              })()}

                              {sym?.kind === 'OUTPUT' && (() => {
                                const tokMeta = getGridSymbolTokens(sym);
                                const liveReadout = getOutputLiveReadout(sym.node, plcMemory);
                                return sym.node.type === 'COIL_OUT' ? (
                                  <div className={`gx-coil-single ${cellLive ? 'is-live' : ''}`}>
                                    <span className={`gx-lead left ${leftJLive ? 'is-live' : ''}`} />
                                    <span className="gx-coil-oval">({sym.node.operand})</span>
                                    <span className={`gx-lead right ${cellLive ? 'is-live' : ''}`} />
                                  </div>
                                ) : (
                                  <div className={`gx-output ${cellLive ? 'is-live' : ''}`}>
                                    <span className="gx-out-main">
                                      [{tokMeta.tokens.join(' ')}]
                                    </span>
                                    {liveReadout !== null && (
                                      <span className="gx-out-sub">{liveReadout}</span>
                                    )}
                                  </div>
                                );
                              })()}
                            </div>,
                          );
                        }

                        return renderedCells;
                      })}
                    </div>

                    {/* 連續貫穿到底之右母線 */}
                    <div className={`gx-rail right ${rightRailLive ? 'is-live' : ''}`} />

                    {/* 輸出欄右外緣專屬預留邊距：懸停浮現 +列 / × 微按鈕，絕不遮擋輸出方塊文字 */}
                    {!readOnly && (
                      <div className="gx-row-actions">
                        <button
                          type="button"
                          className="gx-micro-btn"
                          onClick={() => addRowToRung(rungIdx)}
                          title="於此階梯底部補 1 列"
                          aria-label={`階梯 R${rungIdx} 補列`}
                        >
                          +列
                        </button>
                        {grid.rungs.length > 1 && !isTrailingBlank && (
                          <button
                            type="button"
                            className="gx-micro-btn is-del"
                            onClick={() => deleteRung(rungIdx)}
                            title="刪除此階梯"
                            aria-label={`刪除階梯 R${rungIdx}`}
                          >
                            <IconX size={11} />
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}

            {/* GX Works2 經典 [END ] 結尾列 */}
            <div className="gx-end-band" aria-hidden="true">
              <div className="gx-gutter">
                <div className="gx-gutter-slot is-end">END</div>
              </div>
              <div className={`gx-rail left ${isRunning ? 'is-live' : ''}`} />
              <div
                className="gx-grid-matrix gx-end-matrix"
                style={{ gridTemplateColumns: `repeat(${maxGridCols}, minmax(60px, 1fr))` }}
              >
                <div
                  className="gx-end-wire-span"
                  style={{ gridColumn: `1 / span ${Math.max(1, maxGridCols - 1)}` }}
                >
                  <span className={`gx-hwire ${isRunning ? 'is-live' : ''}`} />
                </div>
                <div className="gx-end-cell">
                  <span className={`gx-lead left ${isRunning ? 'is-live' : ''}`} />
                  <span className="gx-end-box">[END&nbsp;&nbsp;]</span>
                  <span className={`gx-lead right ${isRunning ? 'is-live' : ''}`} />
                </div>
              </div>
              <div className={`gx-rail right ${isRunning ? 'is-live' : ''}`} />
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

      {/* 底部 F4 轉換錯誤輸出視窗（點擊錯誤即可跳轉游標） */}
      {gridErrors.length > 0 && (
        <div className="gx-error-console" role="region" aria-label="F4 轉換錯誤輸出視窗">
          <div className="gx-error-console-header">
            <span>
              <IconAlertCircle size={14} /> F4 轉換失敗（共 {gridErrors.length} 處拓樸／語法錯誤，點擊可跳轉游標）
            </span>
          </div>
          <div className="gx-error-console-list">
            {gridErrors.map((err, idx) => (
              <button
                key={idx}
                type="button"
                className="gx-error-row"
                onClick={() => jumpToError(err)}
              >
                <span className="gx-err-loc">
                  [R{String(err.rungIndex).padStart(2, '0')} · 列{err.row} · 欄{err.col}]
                </span>
                <code>{err.code}</code>
                <span>{err.message}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Phase 2.6：GX Works2 風格游標浮動指令條 ＋ 即時自動補全下拉選單 */}
      {cmdBar !== null && (
        <div
          ref={popoverRef}
          className={`gx-command-popover ${cmdBar.pos.placeAbove ? 'is-above' : ''} ${cmdBar.error ? 'has-error' : ''}`}
          style={{ top: cmdBar.pos.top, left: cmdBar.pos.left }}
          role="dialog"
          aria-label="GX Works2 指令直打輸入條"
        >
          <div className="gx-cmd-header">
            <span className="gx-cmd-loc">
              <IconKeyboard size={13} /> R{String(cmdBar.target.rungIdx).padStart(2, '0')} ({cmdBar.target.row}, {cmdBar.target.col})
            </span>
            <span className="gx-cmd-keys">
              <kbd>Tab</kbd> 補全 · <kbd>Enter</kbd> 寫入 · <kbd>Esc</kbd> 取消
            </span>
          </div>

          <div className="gx-cmd-input-row">
            <input
              ref={cmdInputRef}
              type="text"
              className="gx-cmd-input"
              value={cmdBar.value}
              spellCheck={false}
              autoComplete="off"
              placeholder="輸入簡寫或指令，如 x0、y0、t0 k50、or y0、stl s0"
              onChange={(e) => {
                const nextVal = e.target.value;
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
                );
              }}
              onKeyDown={handleCommandInputKeyDown}
            />
            <button
              type="button"
              className="gx-cmd-submit-btn"
              onClick={submitCommandBar}
              title="確認寫入 (Enter)"
            >
              寫入
            </button>
          </div>

          {commandPreview !== null && (
            <div className={`gx-cmd-preview kind-${commandPreview.kind.toLowerCase()}`}>
              <span className="gx-cmd-preview-badge">{commandPreview.badge}</span>
              <span className="gx-cmd-preview-text">{commandPreview.text}</span>
            </div>
          )}

          {cmdBar.error !== null && (
            <div className="gx-cmd-error" role="alert">
              <IconAlertCircle size={14} className="gx-cmd-err-icon" />
              <span className="gx-cmd-err-text">{cmdBar.error}</span>
              {cmdBar.suggestion !== null && cmdBar.badToken !== null && (
                <button
                  type="button"
                  className="gx-cmd-fix-btn"
                  onClick={applyQuickOctalFix}
                >
                  改為 {cmdBar.suggestion}
                </button>
              )}
            </div>
          )}

          {visibleSuggestions.length > 0 && (
            <div
              className="gx-cmd-dropdown"
              style={{ maxHeight: cmdBar.pos.maxDropdownHeight }}
              role="listbox"
              aria-label="指令自動補全建議"
            >
              {visibleSuggestions.map((entry, idx) => {
                const isActive = idx === Math.min(cmdBar.activeIdx, visibleSuggestions.length - 1);
                return (
                  <button
                    key={entry.keyword}
                    type="button"
                    role="option"
                    aria-selected={isActive}
                    className={`gx-cmd-option ${isActive ? 'is-active' : ''}`}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      applySuggestionToInput(entry);
                    }}
                  >
                    <span className="gx-opt-kw">{entry.keyword}</span>
                    <span className="gx-opt-sym">{entry.symbol}</span>
                    <span className="gx-opt-desc">{entry.description}</span>
                    <span className="gx-opt-ex">{entry.example}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
