import {
  isValidOctalAddress,
  parseDeviceAddress,
  type ConditionNode,
  type LadderProgram,
  type OutputNode,
  type PlcMemory,
} from '@laddernet/core-plc';
import {
  IconArrowBackUp,
  IconArrowForwardUp,
  IconCode,
  IconPlus,
  IconRefresh,
  IconTrash,
} from '@tabler/icons-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  collectRungCursorTargets,
  isSameCursor,
  suggestOctalCorrection,
  type ContactInsertion,
  type CursorTarget,
} from '../store/ladderAstOps.js';
import { useLadderStore } from '../store/useWorkspaceStore.js';

interface LadderEditorProps {
  plcMemory: PlcMemory | null;
  isRunning: boolean;
  dslText: string;
  compileError: string | null;
}

type ModalMode =
  | { kind: 'CONTACT'; contactType: ContactInsertion['type']; mode: 'SERIES' | 'PARALLEL'; title: string }
  | { kind: 'COIL_OUT'; title: string }
  | { kind: 'APP_INST'; title: string };

type AppInstType = 'SET' | 'RST' | 'TMR' | 'CNT' | 'PLS' | 'PLF' | 'ALTP' | 'ZRST';

function readBitFromMemory(mem: PlcMemory | null, operand: string): boolean {
  if (mem === null) return false;
  const parsed = parseDeviceAddress(operand);
  if (parsed === null) return false;
  switch (parsed.family) {
    case 'X':
      return Boolean(mem.X[parsed.normalized]);
    case 'Y':
      return Boolean(mem.Y[parsed.normalized]);
    case 'M':
      return Boolean(mem.M[parsed.value]);
    case 'S':
      return Boolean(mem.S[parsed.value]);
    case 'T':
      return Boolean(mem.T[parsed.value]?.done);
    case 'C':
      return Boolean(mem.C[parsed.value]?.done);
    case 'D':
      return false;
  }
}

function evalContactActive(node: ConditionNode, mem: PlcMemory | null): boolean {
  if (mem === null) return false;
  switch (node.type) {
    case 'CONTACT_NO':
      return readBitFromMemory(mem, node.operand);
    case 'CONTACT_NC':
      return !readBitFromMemory(mem, node.operand);
    case 'CONTACT_PULSE_UP':
    case 'CONTACT_PULSE_DOWN':
      return readBitFromMemory(mem, node.operand);
    case 'INV':
    case 'SERIES':
    case 'PARALLEL':
      return false;
  }
}

function contactSymbol(node: ConditionNode): string {
  switch (node.type) {
    case 'CONTACT_NO':
      return '─┤ ├─';
    case 'CONTACT_NC':
      return '─┤/├─';
    case 'CONTACT_PULSE_UP':
      return '─┤↑├─';
    case 'CONTACT_PULSE_DOWN':
      return '─┤↓├─';
    case 'INV':
      return '─╱─';
    case 'SERIES':
    case 'PARALLEL':
      return '';
  }
}

function outputLabel(output: OutputNode, mem: PlcMemory | null): { text: string; sub?: string; active: boolean } {
  switch (output.type) {
    case 'COIL_OUT':
      return { text: `( ${output.operand} )`, active: readBitFromMemory(mem, output.operand) };
    case 'COIL_SET':
      return { text: `[SET ${output.operand}]`, active: readBitFromMemory(mem, output.operand) };
    case 'COIL_RST':
      return { text: `[RST ${output.operand}]`, active: false };
    case 'COIL_PLS':
      return { text: `[PLS ${output.operand}]`, active: readBitFromMemory(mem, output.operand) };
    case 'COIL_PLF':
      return { text: `[PLF ${output.operand}]`, active: readBitFromMemory(mem, output.operand) };
    case 'COIL_ALTP':
      return { text: `[ALTP ${output.operand}]`, active: readBitFromMemory(mem, output.operand) };
    case 'COIL_ZRST':
      return { text: `[ZRST ${output.start} ${output.end}]`, active: false };
    case 'COIL_TMR': {
      const idx = Number.parseInt(output.operand.slice(1), 10);
      const t = mem?.T[idx];
      const sub = t
        ? `${(t.accMs / 1000).toFixed(1)}s / ${(output.preset / 10).toFixed(1)}s`
        : `K${output.preset}`;
      return {
        text: `[TMR ${output.operand} K${output.preset}]`,
        sub,
        active: Boolean(t?.done),
      };
    }
    case 'COIL_CNT': {
      const idx = Number.parseInt(output.operand.slice(1), 10);
      const c = mem?.C[idx];
      const sub = c ? `${c.acc} / ${output.preset}` : `K${output.preset}`;
      return {
        text: `[CNT ${output.operand} K${output.preset}]`,
        sub,
        active: Boolean(c?.done),
      };
    }
  }
}

function renderConditionTree(
  node: ConditionNode,
  rungIdx: number,
  path: number[],
  cursor: CursorTarget,
  onSelect: (target: CursorTarget) => void,
  plcMemory: PlcMemory | null,
  isRunning: boolean,
): React.ReactNode {
  if (node.type === 'SERIES') {
    return (
      <div className="ld-series">
        {node.children.map((child, idx) => (
          <div key={idx} className="ld-series-item">
            {renderConditionTree(
              child,
              rungIdx,
              [...path, idx],
              cursor,
              onSelect,
              plcMemory,
              isRunning,
            )}
          </div>
        ))}
      </div>
    );
  }

  if (node.type === 'PARALLEL') {
    return (
      <div className="ld-parallel">
        {node.children.map((child, idx) => (
          <div key={idx} className="ld-parallel-branch">
            {renderConditionTree(
              child,
              rungIdx,
              [...path, idx],
              cursor,
              onSelect,
              plcMemory,
              isRunning,
            )}
          </div>
        ))}
      </div>
    );
  }

  const target: CursorTarget = { kind: 'COND', rungIdx, path };
  const selected = isSameCursor(cursor, target);
  const energized = isRunning && evalContactActive(node, plcMemory);

  return (
    <button
      type="button"
      className={`ld-cell ${selected ? 'is-cursor' : ''} ${energized ? 'is-energized' : ''}`}
      onClick={() => onSelect(target)}
    >
      <span className="ld-operand">{'operand' in node ? node.operand : 'INV'}</span>
      <span className="ld-symbol">{contactSymbol(node)}</span>
    </button>
  );
}

export function LadderEditor({
  plcMemory,
  isRunning,
  dslText,
  compileError,
}: LadderEditorProps) {
  const program = useLadderStore((s) => s.program);
  const cursor = useLadderStore((s) => s.cursor);
  const setCursor = useLadderStore((s) => s.setCursor);
  const insertContact = useLadderStore((s) => s.insertContact);
  const setOutputAtCursor = useLadderStore((s) => s.setOutputAtCursor);
  const deleteAtCursor = useLadderStore((s) => s.deleteAtCursor);
  const addRung = useLadderStore((s) => s.addRung);
  const loadGoldenProgram = useLadderStore((s) => s.loadGoldenProgram);
  const clearProgram = useLadderStore((s) => s.clearProgram);

  const [modal, setModal] = useState<ModalMode | null>(null);
  const [operandInput, setOperandInput] = useState('X0');
  const [endOperandInput, setEndOperandInput] = useState('M10');
  const [presetInput, setPresetInput] = useState('50');
  const [appInstType, setAppInstType] = useState<AppInstType>('SET');
  const [showDslDrawer, setShowDslDrawer] = useState(false);

  const editorRef = useRef<HTMLDivElement | null>(null);
  const modalInputRef = useRef<HTMLInputElement | null>(null);

  const openContactModal = useCallback(
    (contactType: ContactInsertion['type'], mode: 'SERIES' | 'PARALLEL', title: string) => {
      setOperandInput('X0');
      setModal({ kind: 'CONTACT', contactType, mode, title });
    },
    [],
  );

  const openCoilOutModal = useCallback(() => {
    setOperandInput('Y0');
    setModal({ kind: 'COIL_OUT', title: '插入輸出線圈 (F7 OUT)' });
  }, []);

  const openAppModal = useCallback(() => {
    setAppInstType('SET');
    setOperandInput('M0');
    setEndOperandInput('M10');
    setPresetInput('50');
    setModal({ kind: 'APP_INST', title: '插入應用指令 (F8)' });
  }, []);

  useEffect(() => {
    if (modal !== null) {
      window.setTimeout(() => modalInputRef.current?.focus(), 0);
    }
  }, [modal]);

  const moveCursorHorizontal = useCallback(
    (delta: -1 | 1, prog: LadderProgram, cur: CursorTarget) => {
      const rung = prog.rungs[cur.rungIdx];
      if (!rung) return;
      const list = collectRungCursorTargets(rung, cur.rungIdx);
      const idx = list.findIndex((t) => isSameCursor(t, cur));
      if (idx < 0) {
        if (list[0]) setCursor(list[0]);
        return;
      }
      const next = list[idx + delta];
      if (next) setCursor(next);
    },
    [setCursor],
  );

  const moveCursorVertical = useCallback(
    (delta: -1 | 1, prog: LadderProgram, cur: CursorTarget) => {
      const nextRungIdx = cur.rungIdx + delta;
      const nextRung = prog.rungs[nextRungIdx];
      if (!nextRung) return;
      const list = collectRungCursorTargets(nextRung, nextRungIdx);
      if (list[0]) setCursor(list[0]);
    },
    [setCursor],
  );

  // 嚴格對齊 AGENT_RULES.md §2.5 之 GX Works2 傳統階梯圖快捷鍵，並呼叫 e.preventDefault() 防止 F5 刷新瀏覽器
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

      // F5~F8 與 Shift+F5/F6 攔截瀏覽器預設行為（例如 F5 重整頁面）
      if (e.key === 'F5' && !e.shiftKey) {
        e.preventDefault();
        openContactModal('CONTACT_NO', 'SERIES', '插入常開接點 (F5 LD/AND)');
        return;
      }
      if (e.key === 'F6' && !e.shiftKey) {
        e.preventDefault();
        openContactModal('CONTACT_NC', 'SERIES', '插入常閉接點 (F6 LDI/ANI)');
        return;
      }
      if (e.key === 'F5' && e.shiftKey) {
        e.preventDefault();
        openContactModal('CONTACT_NO', 'PARALLEL', '新增並聯常開分支 (Shift+F5 OR)');
        return;
      }
      if (e.key === 'F6' && e.shiftKey) {
        e.preventDefault();
        openContactModal('CONTACT_NC', 'PARALLEL', '新增並聯常閉分支 (Shift+F6 ORI)');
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

      // 方向鍵、Delete 與 Ctrl+Z/Y 僅於焦點在編輯器區域或未在其他元件時生效
      if (e.ctrlKey && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) {
          useLadderStore.temporal.getState().redo();
        } else {
          useLadderStore.temporal.getState().undo();
        }
        return;
      }
      if (e.ctrlKey && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        useLadderStore.temporal.getState().redo();
        return;
      }

      const inEditor =
        editorRef.current !== null &&
        (editorRef.current.contains(activeEl) || activeEl === document.body);
      if (!inEditor) return;

      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        moveCursorHorizontal(-1, program, cursor);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        moveCursorHorizontal(1, program, cursor);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        moveCursorVertical(-1, program, cursor);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        moveCursorVertical(1, program, cursor);
      } else if (e.key === 'Delete') {
        e.preventDefault();
        deleteAtCursor();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    modal,
    program,
    cursor,
    openContactModal,
    openCoilOutModal,
    openAppModal,
    moveCursorHorizontal,
    moveCursorVertical,
    deleteAtCursor,
  ]);

  // 即時八進位與操作數校驗
  const modalValidationError = (() => {
    if (modal === null) return null;
    const norm = operandInput.trim().toUpperCase();
    if (norm === '') return '請輸入軟元件位址';

    const octalHint = suggestOctalCorrection(norm);
    if (
      (norm.startsWith('X') || norm.startsWith('Y')) &&
      !isValidOctalAddress(norm)
    ) {
      return `非法八進位位址 ${norm}（三菱 FX 無 8/9${octalHint ? `，建議改為 ${octalHint}` : ''}）`;
    }

    const parsed = parseDeviceAddress(norm);
    if (parsed === null) {
      return `不支援的軟元件位址：${norm}（支援 X0–X37、Y0–Y37、M0–M255、M8000–M8014、T0–T63、C0–C63、S0–S99）`;
    }

    if (modal.kind === 'CONTACT') {
      if (parsed.family === 'D') return '資料暫存器 D 不可作為位元接點';
      return null;
    }

    if (modal.kind === 'COIL_OUT') {
      if (parsed.isSpecial || !['Y', 'M', 'S'].includes(parsed.family)) {
        return `OUT 線圈僅允許 Y / M / S（不可寫入 ${norm}）`;
      }
      return null;
    }

    // APP_INST
    if (appInstType === 'TMR') {
      if (parsed.family !== 'T') return 'TMR 計時器必須使用 T0–T63';
      const k = Number(presetInput);
      if (!Number.isInteger(k) || k < 0 || k > 32767) return '設定值 K 必須為 0~32767 整數';
      return null;
    }
    if (appInstType === 'CNT') {
      if (parsed.family !== 'C') return 'CNT 計數器必須使用 C0–C63';
      const k = Number(presetInput);
      if (!Number.isInteger(k) || k < 0 || k > 32767) return '設定值 K 必須為 0~32767 整數';
      return null;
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
      if (parsed.isSpecial || parsed.family === 'X') return `RST 不支援 ${norm}`;
      return null;
    }
    if (appInstType === 'PLS' || appInstType === 'PLF') {
      if (parsed.isSpecial || !['Y', 'M'].includes(parsed.family)) {
        return `${appInstType} 僅允許 Y / M`;
      }
      return null;
    }
    if (parsed.isSpecial || !['Y', 'M', 'S'].includes(parsed.family)) {
      return `${appInstType} 僅允許 Y / M / S`;
    }
    return null;
  })();

  const handleModalSubmit = (e: React.FormEvent): void => {
    e.preventDefault();
    if (modal === null || modalValidationError !== null) return;
    const op = operandInput.trim().toUpperCase();

    if (modal.kind === 'CONTACT') {
      insertContact({ type: modal.contactType, operand: op }, modal.mode);
    } else if (modal.kind === 'COIL_OUT') {
      setOutputAtCursor({ type: 'COIL_OUT', operand: op });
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
      setOutputAtCursor(outNode);
    }
    setModal(null);
  };

  return (
    <div className="ladder-editor" ref={editorRef} tabIndex={0}>
      {/* GX Works2 傳統快捷鍵備用工具列 */}
      <div className="ladder-toolbar">
        <div className="ladder-tool-group">
          <button
            type="button"
            className="btn-tool"
            onClick={() => openContactModal('CONTACT_NO', 'SERIES', '插入常開接點 (F5 LD/AND)')}
          >
            <kbd>F5</kbd> ┤ ├─ 常開
          </button>
          <button
            type="button"
            className="btn-tool"
            onClick={() => openContactModal('CONTACT_NC', 'SERIES', '插入常閉接點 (F6 LDI/ANI)')}
          >
            <kbd>F6</kbd> ┤/├─ 常閉
          </button>
          <button
            type="button"
            className="btn-tool"
            onClick={() =>
              openContactModal('CONTACT_NO', 'PARALLEL', '新增並聯常開分支 (Shift+F5 OR)')
            }
          >
            <kbd>⇧F5</kbd> 並聯常開
          </button>
          <button
            type="button"
            className="btn-tool"
            onClick={() =>
              openContactModal('CONTACT_NC', 'PARALLEL', '新增並聯常閉分支 (Shift+F6 ORI)')
            }
          >
            <kbd>⇧F6</kbd> 並聯常閉
          </button>
          <button type="button" className="btn-tool" onClick={openCoilOutModal}>
            <kbd>F7</kbd> ( ) 線圈
          </button>
          <button type="button" className="btn-tool" onClick={openAppModal}>
            <kbd>F8</kbd> 應用指令
          </button>
          <button type="button" className="btn-tool" onClick={deleteAtCursor}>
            <kbd>Del</kbd> 刪除
          </button>
          <button
            type="button"
            className="btn-tool"
            onClick={() => useLadderStore.temporal.getState().undo()}
            title="Ctrl+Z 復原（支援 50 步歷程）"
          >
            <IconArrowBackUp size={14} /> 復原
          </button>
          <button
            type="button"
            className="btn-tool"
            onClick={() => useLadderStore.temporal.getState().redo()}
            title="Ctrl+Y 重做"
          >
            <IconArrowForwardUp size={14} /> 重做
          </button>
        </div>

        <div className="ladder-tool-group">
          <button
            type="button"
            className="btn-secondary"
            onClick={() => addRung(cursor.rungIdx)}
          >
            <IconPlus size={14} /> 新增階梯
          </button>
          <button type="button" className="btn-secondary" onClick={loadGoldenProgram}>
            <IconRefresh size={14} /> 載入示範程式
          </button>
          <button type="button" className="btn-secondary" onClick={clearProgram}>
            <IconTrash size={14} /> 清空程式
          </button>
          <button
            type="button"
            className={`btn-secondary ${showDslDrawer ? 'btn-active' : ''}`}
            onClick={() => setShowDslDrawer(!showDslDrawer)}
          >
            <IconCode size={14} /> PLC-DSL
          </button>
        </div>
      </div>

      {compileError !== null && (
        <div className="compile-error-bar">編譯錯誤：{compileError}</div>
      )}

      <div className="ladder-body">
        <div className="ladder-rungs">
          {program.rungs.map((rung, rungIdx) => (
            <div key={rungIdx} className="ld-rung">
              <div className="ld-rung-meta">
                <span className="ld-rung-num">R{String(rungIdx).padStart(2, '0')}</span>
                {rung.comment && <span className="ld-rung-comment">// {rung.comment}</span>}
              </div>

              <div className="ld-rung-rail">
                <div className={`ld-power-rail left ${isRunning ? 'is-live' : ''}`} />

                <div className="ld-condition-area">
                  {rung.condition === null ? (
                    <button
                      type="button"
                      className={`ld-cell ld-direct ${
                        isSameCursor(cursor, { kind: 'EMPTY_COND', rungIdx })
                          ? 'is-cursor'
                          : ''
                      } ${isRunning ? 'is-energized' : ''}`}
                      onClick={() => setCursor({ kind: 'EMPTY_COND', rungIdx })}
                    >
                      <span className="ld-operand">M8000</span>
                      <span className="ld-symbol">─────</span>
                    </button>
                  ) : (
                    renderConditionTree(
                      rung.condition,
                      rungIdx,
                      [],
                      cursor,
                      setCursor,
                      plcMemory,
                      isRunning,
                    )
                  )}
                </div>

                <div className="ld-connector-line" />

                <div className="ld-outputs-col">
                  {rung.outputs.map((branch, branchIdx) => {
                    const outTarget: CursorTarget = {
                      kind: 'OUTPUT',
                      rungIdx,
                      branchIdx,
                    };
                    const outInfo = outputLabel(branch.output, plcMemory);
                    const selected = isSameCursor(cursor, outTarget);

                    return (
                      <div key={branchIdx} className="ld-output-branch">
                        {branch.condition !== undefined && (
                          <div className="ld-branch-cond">
                            {renderConditionTree(
                              branch.condition,
                              rungIdx,
                              [-1 - branchIdx],
                              cursor,
                              () => setCursor(outTarget),
                              plcMemory,
                              isRunning,
                            )}
                          </div>
                        )}
                        <button
                          type="button"
                          className={`ld-coil ${selected ? 'is-cursor' : ''} ${
                            isRunning && outInfo.active ? 'is-energized' : ''
                          }`}
                          onClick={() => setCursor(outTarget)}
                        >
                          <span className="ld-coil-text">{outInfo.text}</span>
                          {outInfo.sub !== undefined && (
                            <span className="ld-coil-sub">{outInfo.sub}</span>
                          )}
                        </button>
                      </div>
                    );
                  })}
                </div>

                <div className={`ld-power-rail right ${isRunning ? 'is-live' : ''}`} />
              </div>
            </div>
          ))}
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
              <span>{modal.kind === 'APP_INST' && appInstType === 'ZRST' ? '起始軟元件' : '軟元件位址（X/Y 採八進位）'}</span>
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
                <span>常數設定值 K（{appInstType === 'TMR' ? 'K50 = 5.0 秒' : '計數次數'}）</span>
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
