import {
  evaluateGridPowerFlow,
  isValidOctalAddress,
  parseDeviceAddress,
  type ContactCellNode,
  type GridCellSymbol,
  type GridCompileError,
  type OutputNode,
  type PlcMemory,
} from '@laddernet/core-plc';
import {
  IconAlertCircle,
  IconArrowBackUp,
  IconArrowForwardUp,
  IconCheck,
  IconCode,
  IconEraser,
  IconLine,
  IconPencil,
  IconPlus,
  IconPointer,
  IconRefresh,
  IconTrash,
} from '@tabler/icons-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  suggestOctalCorrection,
  type EditorToolMode,
  type GridCursor,
} from '../store/gridEditOps.js';
import { useLadderStore } from '../store/useWorkspaceStore.js';

interface LadderEditorProps {
  plcMemory: PlcMemory | null;
  isRunning: boolean;
  dslText: string;
  compileError: string | null;
}

type ModalMode =
  | {
      kind: 'CONTACT';
      contactType: 'CONTACT_NO' | 'CONTACT_NC' | 'CONTACT_PULSE_UP' | 'CONTACT_PULSE_DOWN';
      parallelBelow: boolean;
      title: string;
      at?: GridCursor;
    }
  | { kind: 'COIL_OUT'; title: string; at?: GridCursor }
  | { kind: 'APP_INST'; title: string; at?: GridCursor };

type AppInstType = 'SET' | 'RST' | 'TMR' | 'CNT' | 'PLS' | 'PLF' | 'ALTP' | 'ZRST';

type StampTool =
  | 'NONE'
  | 'NO'
  | 'NC'
  | 'PU'
  | 'PD'
  | 'OUT'
  | 'APP';

interface DragState {
  kind: 'BRANCH' | 'WIRE' | 'ERASE';
  rungIdx: number;
  startRow: number;
  startCol: number;
  curRow: number;
  curCol: number;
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

function outputGraphic(
  output: OutputNode,
  mem: PlcMemory | null,
): { main: string; sub?: string } {
  switch (output.type) {
    case 'COIL_OUT':
      return { main: `( ${output.operand} )` };
    case 'COIL_SET':
      return { main: `[SET ${output.operand}]` };
    case 'COIL_RST':
      return { main: `[RST ${output.operand}]` };
    case 'COIL_PLS':
      return { main: `[PLS ${output.operand}]` };
    case 'COIL_PLF':
      return { main: `[PLF ${output.operand}]` };
    case 'COIL_ALTP':
      return { main: `[ALTP ${output.operand}]` };
    case 'COIL_ZRST':
      return { main: `[ZRST ${output.start} ${output.end}]` };
    case 'COIL_TMR': {
      const idx = Number.parseInt(output.operand.slice(1), 10);
      const t = mem?.T[idx];
      return {
        main: `[TMR ${output.operand}]`,
        sub: t
          ? `${(t.accMs / 1000).toFixed(1)}s / ${(output.preset / 10).toFixed(1)}s`
          : `K${output.preset}`,
      };
    }
    case 'COIL_CNT': {
      const idx = Number.parseInt(output.operand.slice(1), 10);
      const c = mem?.C[idx];
      return {
        main: `[CNT ${output.operand}]`,
        sub: c ? `${c.acc} / ${output.preset}` : `K${output.preset}`,
      };
    }
  }
}

export function LadderEditor({
  plcMemory,
  isRunning,
  dslText,
  compileError,
}: LadderEditorProps) {
  const grid = useLadderStore((s) => s.grid);
  const dirtyRungIndices = useLadderStore((s) => s.dirtyRungIndices);
  const gridErrors = useLadderStore((s) => s.gridErrors);
  const cursor = useLadderStore((s) => s.cursor);
  const toolMode = useLadderStore((s) => s.toolMode);

  const setCursor = useLadderStore((s) => s.setCursor);
  const setToolMode = useLadderStore((s) => s.setToolMode);
  const placeContact = useLadderStore((s) => s.placeContact);
  const insertParallelBelow = useLadderStore((s) => s.insertParallelBelow);
  const placeOutput = useLadderStore((s) => s.placeOutput);
  const dragParallelBranch = useLadderStore((s) => s.dragParallelBranch);
  const setHWire = useLadderStore((s) => s.setHWire);
  const setVWire = useLadderStore((s) => s.setVWire);
  const ctrlArrowDraw = useLadderStore((s) => s.ctrlArrowDraw);
  const deleteAtCursor = useLadderStore((s) => s.deleteAtCursor);
  const addRowToRung = useLadderStore((s) => s.addRowToRung);
  const addRung = useLadderStore((s) => s.addRung);
  const deleteRung = useLadderStore((s) => s.deleteRung);
  const convertF4 = useLadderStore((s) => s.convertF4);
  const markAllDirtyAfterHistory = useLadderStore((s) => s.markAllDirtyAfterHistory);
  const loadGoldenProgram = useLadderStore((s) => s.loadGoldenProgram);
  const clearProgram = useLadderStore((s) => s.clearProgram);

  const [stampTool, setStampTool] = useState<StampTool>('NONE');
  const [modal, setModal] = useState<ModalMode | null>(null);
  const [operandInput, setOperandInput] = useState('X0');
  const [endOperandInput, setEndOperandInput] = useState('M10');
  const [presetInput, setPresetInput] = useState('50');
  const [appInstType, setAppInstType] = useState<AppInstType>('SET');
  const [showDslDrawer, setShowDslDrawer] = useState(false);
  const [dragState, setDragState] = useState<DragState | null>(null);
  const [convertNotice, setConvertNotice] = useState<string | null>(null);

  const editorRef = useRef<HTMLDivElement | null>(null);
  const modalInputRef = useRef<HTMLInputElement | null>(null);
  const cellRefs = useRef<Map<string, HTMLDivElement>>(new Map());

  const dirtySet = useMemo(() => new Set(dirtyRungIndices), [dirtyRungIndices]);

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

  const openContactModal = useCallback(
    (
      contactType: 'CONTACT_NO' | 'CONTACT_NC' | 'CONTACT_PULSE_UP' | 'CONTACT_PULSE_DOWN',
      parallelBelow: boolean,
      title: string,
      at?: GridCursor,
    ) => {
      setOperandInput('X0');
      setModal({ kind: 'CONTACT', contactType, parallelBelow, title, at });
    },
    [],
  );

  const openCoilOutModal = useCallback((at?: GridCursor) => {
    setOperandInput('Y0');
    setModal({ kind: 'COIL_OUT', title: '插入輸出線圈 (F7 OUT)', at });
  }, []);

  const openAppModal = useCallback((at?: GridCursor) => {
    setAppInstType('SET');
    setOperandInput('M0');
    setEndOperandInput('M10');
    setPresetInput('50');
    setModal({ kind: 'APP_INST', title: '插入應用指令 (F8)', at });
  }, []);

  const triggerF4Convert = useCallback(() => {
    const ok = convertF4();
    if (ok) {
      setConvertNotice('F4 轉換成功：階梯圖已驗證並寫入模擬引擎');
      window.setTimeout(() => setConvertNotice(null), 2600);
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

  useEffect(() => {
    if (modal !== null) {
      window.setTimeout(() => modalInputRef.current?.focus(), 0);
    }
  }, [modal]);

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

  // GX Works2 經典快捷鍵：全面對 F4-F10（含 Shift/Ctrl）與 Ctrl+方向鍵 呼叫 e.preventDefault()，禁用 Alt+方向鍵
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent): void => {
      if (modal !== null) {
        if (e.key === 'Escape') {
          e.preventDefault();
          setModal(null);
        }
        return;
      }

      const activeEl = document.activeElement;
      const isTypingField =
        activeEl instanceof HTMLInputElement ||
        activeEl instanceof HTMLTextAreaElement ||
        activeEl instanceof HTMLSelectElement;
      if (isTypingField) return;

      // F4 ~ F10 全面攔截瀏覽器預設行為
      if (e.key === 'F4') {
        e.preventDefault();
        triggerF4Convert();
        return;
      }
      if (e.key === 'F5' && !e.shiftKey && !e.ctrlKey) {
        e.preventDefault();
        openContactModal('CONTACT_NO', false, '插入常開接點 (F5 LD/AND)');
        return;
      }
      if (e.key === 'F6' && !e.shiftKey && !e.ctrlKey) {
        e.preventDefault();
        openContactModal('CONTACT_NC', false, '插入常閉接點 (F6 LDI/ANI)');
        return;
      }
      if (e.key === 'F5' && e.shiftKey) {
        e.preventDefault();
        openContactModal('CONTACT_NO', true, '新增並聯常開分支 (Shift+F5 OR)');
        return;
      }
      if (e.key === 'F6' && e.shiftKey) {
        e.preventDefault();
        openContactModal('CONTACT_NC', true, '新增並聯常閉分支 (Shift+F6 ORI)');
        return;
      }
      if (e.key === 'F7') {
        e.preventDefault();
        openCoilOutModal();
        return;
      }
      if (e.key === 'F8') {
        e.preventDefault();
        openAppModal();
        return;
      }
      if (e.key === 'F9') {
        e.preventDefault();
        if (e.ctrlKey) {
          // Ctrl + F9：刪除水平橫線
          setHWire(cursor.rungIdx, cursor.row, cursor.col, false);
        } else if (e.shiftKey) {
          // Shift + F9：游標左側畫縱線
          setVWire(cursor.rungIdx, cursor.row, cursor.col, true);
        } else {
          // F9：畫水平橫線並右移游標
          setHWire(cursor.rungIdx, cursor.row, cursor.col, true);
          const curRung = grid.rungs[cursor.rungIdx];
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
          // Ctrl + F10：刪除游標左側縱線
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

      // 若按著 Alt，不攔截方向鍵（完全保留給瀏覽器）
      if (e.altKey) return;

      const inEditor =
        editorRef.current !== null &&
        (editorRef.current.contains(activeEl) || activeEl === document.body);
      if (!inEditor) return;

      const curRung = grid.rungs[cursor.rungIdx];
      if (!curRung) return;

      if (e.key === 'ArrowRight') {
        e.preventDefault();
        setCursor({ ...cursor, col: Math.min(cursor.col + 1, curRung.cols - 1) });
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setCursor({ ...cursor, col: Math.max(cursor.col - 1, 0) });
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
      } else if (e.key === 'Delete') {
        e.preventDefault();
        deleteAtCursor();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    modal,
    grid,
    cursor,
    triggerF4Convert,
    openContactModal,
    openCoilOutModal,
    openAppModal,
    setHWire,
    setVWire,
    setCursor,
    ctrlArrowDraw,
    deleteAtCursor,
    triggerUndo,
    triggerRedo,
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

    // 點放符號模式（選取工具列符號後點擊空白格即開啟輸入並自動連線）
    if (stampTool !== 'NONE') {
      if (stampTool === 'NO') {
        openContactModal('CONTACT_NO', false, '點放常開接點 (F5)', target);
      } else if (stampTool === 'NC') {
        openContactModal('CONTACT_NC', false, '點放常閉接點 (F6)', target);
      } else if (stampTool === 'PU') {
        openContactModal('CONTACT_PULSE_UP', false, '點放上升沿脈波接點 (LDP/ANDP)', target);
      } else if (stampTool === 'PD') {
        openContactModal('CONTACT_PULSE_DOWN', false, '點放下降沿脈波接點 (LDF/ANDF)', target);
      } else if (stampTool === 'OUT') {
        openCoilOutModal(target);
      } else if (stampTool === 'APP') {
        openAppModal(target);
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

  const jumpToError = (err: GridCompileError): void => {
    setCursor({ rungIdx: err.rungIndex, row: err.row, col: err.col });
    const el = cellRefs.current.get(`${err.rungIndex}:${err.row}:${err.col}`);
    el?.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' });
  };

  // 即時八進位與操作數校驗（維持 X8 -> 建議 X10 防呆）
  const modalValidationError = (() => {
    if (modal === null) return null;
    const norm = operandInput.trim().toUpperCase();
    if (norm === '') return '請輸入軟元件位址';

    const octalHint = suggestOctalCorrection(norm);
    if ((norm.startsWith('X') || norm.startsWith('Y')) && !isValidOctalAddress(norm)) {
      return `非法八進位位址 ${norm}（三菱 FX 無 8/9${octalHint ? `，建議改為 ${octalHint}` : ''}）`;
    }

    const parsed = parseDeviceAddress(norm);
    if (parsed === null) {
      return `不支援的軟元件位址：${norm}（支援 X0–X37、Y0–Y37、M0–M255、M8000–M8014、T0–T63、C0–C63、S0–S99）`;
    }

    if (modal.kind === 'CONTACT') {
      return parsed.family === 'D' ? '資料暫存器 D 不可作為位元接點' : null;
    }

    if (modal.kind === 'COIL_OUT') {
      return parsed.isSpecial || !['Y', 'M', 'S'].includes(parsed.family)
        ? `OUT 線圈僅允許 Y / M / S（不可寫入 ${norm}）`
        : null;
    }

    if (appInstType === 'TMR') {
      if (parsed.family !== 'T') return 'TMR 計時器必須使用 T0–T63';
      const k = Number(presetInput);
      return !Number.isInteger(k) || k < 0 || k > 32767 ? '設定值 K 必須為 0~32767 整數' : null;
    }
    if (appInstType === 'CNT') {
      if (parsed.family !== 'C') return 'CNT 計數器必須使用 C0–C63';
      const k = Number(presetInput);
      return !Number.isInteger(k) || k < 0 || k > 32767 ? '設定值 K 必須為 0~32767 整數' : null;
    }
    if (appInstType === 'ZRST') {
      const endNorm = endOperandInput.trim().toUpperCase();
      const endParsed = parseDeviceAddress(endNorm);
      if (parsed.isSpecial || parsed.family === 'X') return `ZRST 不支援起始元件 ${norm}`;
      if (endParsed === null || endParsed.isSpecial || endParsed.family !== parsed.family) {
        return `ZRST 結束元件 ${endNorm} 必須與 ${norm} 同類型且合法`;
      }
      if (parsed.value > endParsed.value) return 'ZRST 起始位址不可大於結束位址';
      return null;
    }
    if (appInstType === 'RST') {
      return parsed.isSpecial || parsed.family === 'X' ? `RST 不支援 ${norm}` : null;
    }
    if (appInstType === 'PLS' || appInstType === 'PLF') {
      return parsed.isSpecial || !['Y', 'M'].includes(parsed.family)
        ? `${appInstType} 僅允許 Y / M`
        : null;
    }
    return parsed.isSpecial || !['Y', 'M', 'S'].includes(parsed.family)
      ? `${appInstType} 僅允許 Y / M / S`
      : null;
  })();

  const handleModalSubmit = (e: React.FormEvent): void => {
    e.preventDefault();
    if (modal === null || modalValidationError !== null) return;
    const op = operandInput.trim().toUpperCase();

    if (modal.kind === 'CONTACT') {
      const contact: ContactCellNode = { type: modal.contactType, operand: op };
      if (modal.parallelBelow) {
        insertParallelBelow(contact, modal.at);
      } else {
        placeContact(contact, modal.at);
      }
    } else if (modal.kind === 'COIL_OUT') {
      placeOutput({ type: 'COIL_OUT', operand: op }, modal.at);
    } else {
      let outNode: OutputNode;
      switch (appInstType) {
        case 'SET':
          outNode = { type: 'COIL_SET', operand: op };
          break;
        case 'RST':
          outNode = { type: 'COIL_RST', operand: op };
          break;
        case 'TMR':
          outNode = { type: 'COIL_TMR', operand: op, preset: Number(presetInput) };
          break;
        case 'CNT':
          outNode = { type: 'COIL_CNT', operand: op, preset: Number(presetInput) };
          break;
        case 'PLS':
          outNode = { type: 'COIL_PLS', operand: op };
          break;
        case 'PLF':
          outNode = { type: 'COIL_PLF', operand: op };
          break;
        case 'ALTP':
          outNode = { type: 'COIL_ALTP', operand: op };
          break;
        case 'ZRST':
          outNode = {
            type: 'COIL_ZRST',
            start: op,
            end: endOperandInput.trim().toUpperCase(),
          };
          break;
      }
      placeOutput(outNode, modal.at);
    }
    setModal(null);
  };

  const selectToolMode = (mode: EditorToolMode): void => {
    setToolMode(mode);
    if (mode !== 'SELECT') {
      setStampTool('NONE');
    }
  };

  return (
    <div className="ladder-editor" ref={editorRef} tabIndex={0}>
      {/* 第一列工具列：F4 轉換 + 游標/劃線筆/橡皮擦模式 + 符號工具 */}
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
              title="選取游標 / 按住既有接點往右下拖曳拉出並聯分支"
            >
              <IconPointer size={13} /> 選取/拖曳並聯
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
              openContactModal('CONTACT_NO', false, '插入常開接點 (F5 LD/AND)');
            }}
            onContextMenu={(e) => {
              e.preventDefault();
              selectToolMode('SELECT');
              setStampTool(stampTool === 'NO' ? 'NONE' : 'NO');
            }}
            title="點擊於游標插入常開接點（右鍵切換點放模式）"
          >
            <kbd>F5</kbd> ┤ ├─
          </button>
          <button
            type="button"
            className={`btn-tool ${stampTool === 'NC' ? 'is-stamped' : ''}`}
            onClick={() => {
              selectToolMode('SELECT');
              openContactModal('CONTACT_NC', false, '插入常閉接點 (F6 LDI/ANI)');
            }}
          >
            <kbd>F6</kbd> ┤/├─
          </button>
          <button
            type="button"
            className="btn-tool"
            onClick={() => openContactModal('CONTACT_NO', true, '新增並聯常開分支 (Shift+F5 OR)')}
          >
            <kbd>⇧F5</kbd> 並聯常開
          </button>
          <button
            type="button"
            className="btn-tool"
            onClick={() => openContactModal('CONTACT_NC', true, '新增並聯常閉分支 (Shift+F6 ORI)')}
          >
            <kbd>⇧F6</kbd> 並聯常閉
          </button>
          <button
            type="button"
            className="btn-tool"
            onClick={() => openContactModal('CONTACT_PULSE_UP', false, '插入上升沿脈波 (LDP/ANDP)')}
          >
            ┤↑├─
          </button>
          <button
            type="button"
            className="btn-tool"
            onClick={() => openContactModal('CONTACT_PULSE_DOWN', false, '插入下降沿脈波 (LDF/ANDF)')}
          >
            ┤↓├─
          </button>
          <button type="button" className="btn-tool" onClick={() => openCoilOutModal()}>
            <kbd>F7</kbd> ( )
          </button>
          <button type="button" className="btn-tool" onClick={() => openAppModal()}>
            <kbd>F8</kbd> 應用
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
          <button type="button" className="btn-secondary" onClick={() => addRung(cursor.rungIdx)}>
            <IconPlus size={13} /> 階梯
          </button>
          <button type="button" className="btn-secondary" onClick={loadGoldenProgram}>
            <IconRefresh size={13} /> 示範程式
          </button>
          <button type="button" className="btn-secondary" onClick={clearProgram}>
            <IconTrash size={13} /> 清空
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

      {/* 2D GX Works2 點狀柵格主畫布 */}
      <div className="ladder-body">
        <div className={`ladder-rungs mode-${toolMode.toLowerCase()}`}>
          {grid.rungs.map((rung, rungIdx) => {
            const isDirty = dirtySet.has(rungIdx);
            const rungHasError = gridErrors.some((e) => e.rungIndex === rungIdx);
            const rungFlow = powerFlow?.rungs[rungIdx] ?? null;

            return (
              <div
                key={rungIdx}
                className={`gx-rung ${isDirty ? 'is-dirty' : ''} ${rungHasError ? 'has-error' : ''}`}
              >
                <div className="gx-rung-header">
                  <div className="gx-rung-title">
                    <span className="ld-rung-num">R{String(rungIdx).padStart(2, '0')}</span>
                    {isDirty && <span className="badge-dirty">未轉換 · 按 F4</span>}
                    {rungHasError && <span className="badge-err">轉換錯誤</span>}
                    {rung.comment && <span className="ld-rung-comment">// {rung.comment}</span>}
                  </div>
                  <div className="gx-rung-actions">
                    <button
                      type="button"
                      className="btn-mini"
                      onClick={() => addRowToRung(rungIdx)}
                      title="於本階梯底部新增 1 列"
                    >
                      + 補列
                    </button>
                    {grid.rungs.length > 1 && (
                      <button
                        type="button"
                        className="btn-mini"
                        onClick={() => deleteRung(rungIdx)}
                        title="刪除此階梯"
                      >
                        刪除
                      </button>
                    )}
                  </div>
                </div>

                <div className="gx-rung-canvas">
                  <div className={`gx-rail left ${isRunning && !isDirty ? 'is-live' : ''}`} />

                  <div
                    className="gx-grid-matrix"
                    style={{ gridTemplateColumns: `repeat(${rung.cols}, minmax(64px, 1fr))` }}
                  >
                    {Array.from({ length: rung.rows }, (_, r) =>
                      Array.from({ length: rung.cols }, (__, c) => {
                        const sym = rung.cells[r]?.[c] ?? null;
                        const hasHWire = rung.hWires[r]?.[c] === true;
                        const hasVWire = c >= 1 && r < rung.rows - 1 && rung.vWires[r]?.[c] === true;
                        const isOutCol = c === rung.cols - 1;
                        const isCursor =
                          cursor.rungIdx === rungIdx &&
                          cursor.row === r &&
                          cursor.col === c;
                        const cellError = errorByCellKey.get(`${rungIdx}:${r}:${c}`);

                        const hLive = rungFlow?.energizedHWires[r]?.[c] === true;
                        const vLive = rungFlow?.energizedVWires[r]?.[c] === true;
                        const cellLive = rungFlow?.energizedCells[r]?.[c] === true;
                        const leftJLive = rungFlow?.energizedJunctions[r]?.[c] === true;

                        // 判斷是否處於拖曳並聯分支預覽區域
                        const inBranchPreview =
                          dragState !== null &&
                          dragState.kind === 'BRANCH' &&
                          dragState.rungIdx === rungIdx &&
                          (dragState.curRow !== dragState.startRow ||
                            dragState.curCol !== dragState.startCol) &&
                          r >= Math.min(dragState.startRow, dragState.curRow) &&
                          r <= Math.max(dragState.startRow, dragState.curRow) &&
                          c >= Math.min(dragState.startCol, dragState.curCol) &&
                          c <= Math.max(dragState.startCol, dragState.curCol);

                        return (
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
                            ]
                              .filter(Boolean)
                              .join(' ')}
                            title={
                              cellError
                                ? `${cellError.code}: ${cellError.message}`
                                : `R${rungIdx} (${r}, ${c})`
                            }
                            onPointerDown={() =>
                              handleCellPointerDown(rungIdx, r, c, sym, hasHWire)
                            }
                            onPointerEnter={() => handleCellPointerEnter(rungIdx, r, c)}
                            onDoubleClick={() => {
                              if (isOutCol) openCoilOutModal({ rungIdx, row: r, col: c });
                              else
                                openContactModal(
                                  'CONTACT_NO',
                                  false,
                                  '編輯常開接點 (F5)',
                                  { rungIdx, row: r, col: c },
                                );
                            }}
                          >
                            {/* 左側垂直分支導線（從本列中線向下延伸至下一列中線） */}
                            {hasVWire && (
                              <span
                                className={`gx-vwire ${vLive ? 'is-live' : ''}`}
                                aria-hidden="true"
                              />
                            )}

                            {/* 水平導線 */}
                            {sym === null && hasHWire && (
                              <span
                                className={`gx-hwire ${hLive ? 'is-live' : ''}`}
                                aria-hidden="true"
                              />
                            )}

                            {/* 接點元件 */}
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

                            {/* 輸出線圈／應用指令 */}
                            {sym?.kind === 'OUTPUT' && (() => {
                              const g = outputGraphic(sym.node, plcMemory);
                              return (
                                <div className={`gx-output ${cellLive ? 'is-live' : ''}`}>
                                  <span className="gx-out-main">{g.main}</span>
                                  {g.sub !== undefined && (
                                    <span className="gx-out-sub">{g.sub}</span>
                                  )}
                                </div>
                              );
                            })()}
                          </div>
                        );
                      }),
                    )}
                  </div>

                  <div className={`gx-rail right ${isRunning && !isDirty ? 'is-live' : ''}`} />
                </div>
              </div>
            );
          })}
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

      {/* 元件與應用指令輸入視窗 */}
      {modal !== null && (
        <div className="modal-backdrop" onClick={() => setModal(null)}>
          <form
            className="modal-card"
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleModalSubmit}
          >
            <h3>{modal.title}</h3>

            {modal.kind === 'APP_INST' && (
              <label className="field-label">
                <span>應用指令類型</span>
                <select
                  value={appInstType}
                  onChange={(e) => {
                    const next = e.target.value as AppInstType;
                    setAppInstType(next);
                    if (next === 'TMR') setOperandInput('T0');
                    else if (next === 'CNT') setOperandInput('C0');
                    else setOperandInput('M0');
                  }}
                >
                  <option value="SET">SET（鎖定置位）</option>
                  <option value="RST">RST（復位清除）</option>
                  <option value="TMR">TMR（100ms 計時器）</option>
                  <option value="CNT">CNT（上升沿計數器）</option>
                  <option value="PLS">PLS（上升沿單週期脈波）</option>
                  <option value="PLF">PLF（下降沿單週期脈波）</option>
                  <option value="ALTP">ALTP（上升沿交替輸出）</option>
                  <option value="ZRST">ZRST（區間復位）</option>
                </select>
              </label>
            )}

            <label className="field-label">
              <span>
                {modal.kind === 'APP_INST' && appInstType === 'ZRST'
                  ? '起始軟元件'
                  : '軟元件位址（X/Y 採八進位）'}
              </span>
              <input
                ref={modalInputRef}
                type="text"
                value={operandInput}
                onChange={(e) => setOperandInput(e.target.value)}
                placeholder="例如 X0, X10, Y0, M0, T0, C0"
              />
            </label>

            {modal.kind === 'APP_INST' && (appInstType === 'TMR' || appInstType === 'CNT') && (
              <label className="field-label">
                <span>
                  常數設定值 K（{appInstType === 'TMR' ? 'K50 = 5.0 秒' : '計數次數'}）
                </span>
                <input
                  type="number"
                  min={0}
                  max={32767}
                  value={presetInput}
                  onChange={(e) => setPresetInput(e.target.value)}
                />
              </label>
            )}

            {modal.kind === 'APP_INST' && appInstType === 'ZRST' && (
              <label className="field-label">
                <span>結束軟元件</span>
                <input
                  type="text"
                  value={endOperandInput}
                  onChange={(e) => setEndOperandInput(e.target.value)}
                  placeholder="例如 M10 或 Y17"
                />
              </label>
            )}

            {modalValidationError !== null && (
              <div className="field-error">{modalValidationError}</div>
            )}

            <div className="modal-actions">
              <button type="button" className="btn-secondary" onClick={() => setModal(null)}>
                取消 (Esc)
              </button>
              <button
                type="submit"
                className="btn-primary"
                disabled={modalValidationError !== null}
              >
                確認寫入 (Enter)
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
