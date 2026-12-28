import type {
  HmiBitLampElement,
  HmiBitSwitchElement,
  HmiElement,
  HmiSelector3PosElement,
} from '@laddernet/core-plc';
import {
  IconArrowBackUp,
  IconArrowForwardUp,
  IconCircleDot,
  IconEye,
  IconEyeOff,
  IconLayoutGrid,
  IconPlayerTrackNext,
  IconRefresh,
  IconSwitchHorizontal,
  IconTrash,
  IconTypography,
  IconX,
} from '@tabler/icons-react';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type DragEvent as ReactDragEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  HMI_CANVAS_HEIGHT,
  HMI_CANVAS_WIDTH,
  snapTo10,
  useHmiStore,
  type HmiAddElementKind,
} from '../../store/useHmiStore.js';
import { ConfirmModal } from '../ConfirmModal.js';
import { HmiAuditSidebar } from './HmiAuditSidebar.js';
import { HmiPropertyPanel } from './HmiPropertyPanel.js';

interface HmiDesignerProps {
  questionId: string;
  onEnterLadder: () => void;
}

interface TransientDrag {
  mode: 'MOVE' | 'RESIZE';
  elementId: string;
  pointerId: number;
  startClientX: number;
  startClientY: number;
  origX: number;
  origY: number;
  origW: number;
  origH: number;
  curX: number;
  curY: number;
  curW: number;
  curH: number;
}

/**
 * 第 2 題專屬「關卡 2：7 吋 HMI 視覺設計器」（Safeguard #3）：
 * - 支援拖曳移位、右下角縮放手把與 10px 格點對齊；
 * - 拖曳／縮放過程以 local transient state 更新，僅於 pointerUp 提交一次至 useHmiStore（單次拖拉僅佔 1 步 Undo！）；
 * - Delete/Backspace/Ctrl+Z/Ctrl+Y 嚴格排除輸入框焦點與 confirmModalOpen 隔離。
 */
export function HmiDesigner({ questionId, onEnterLadder }: HmiDesignerProps) {
  const hmiConfig = useHmiStore((s) => s.hmiConfig);
  const selectedElementId = useHmiStore((s) => s.selectedElementId);
  const hmiAuditResult = useHmiStore((s) => s.hmiAuditResult);
  const hmiStagePassed = useHmiStore((s) => s.hmiStagePassed);
  const showReferenceOverlay = useHmiStore((s) => s.showReferenceOverlay);

  const addElement = useHmiStore((s) => s.addElement);
  const moveElement = useHmiStore((s) => s.moveElement);
  const resizeElement = useHmiStore((s) => s.resizeElement);
  const updateElement = useHmiStore((s) => s.updateElement);
  const removeElement = useHmiStore((s) => s.removeElement);
  const selectElement = useHmiStore((s) => s.selectElement);
  const updateScreenMeta = useHmiStore((s) => s.updateScreenMeta);
  const setShowReferenceOverlay = useHmiStore((s) => s.setShowReferenceOverlay);
  const runHmiAudit = useHmiStore((s) => s.runHmiAudit);
  const loadGoldenHmi = useHmiStore((s) => s.loadGoldenHmi);
  const skipHmiAndEnterLadder = useHmiStore((s) => s.skipHmiAndEnterLadder);
  const clearHmi = useHmiStore((s) => s.clearHmi);

  const canvasViewportRef = useRef<HTMLDivElement | null>(null);
  const canvasSurfaceRef = useRef<HTMLDivElement | null>(null);
  const [canvasScale, setCanvasScale] = useState(0.8);
  const [drag, setDrag] = useState<TransientDrag | null>(null);
  const [confirmKind, setConfirmKind] = useState<'CLEAR' | 'LOAD_GOLDEN' | 'SKIP' | null>(null);

  // 自適應等比縮放 800×480 畫布符合中央工作區
  useEffect(() => {
    const vp = canvasViewportRef.current;
    if (!vp) return;
    const recalc = () => {
      const availW = Math.max(320, vp.clientWidth - 28);
      const availH = Math.max(200, vp.clientHeight - 28);
      const s = Math.min(availW / HMI_CANVAS_WIDTH, availH / HMI_CANVAS_HEIGHT, 1.05);
      setCanvasScale(Math.max(0.4, s));
    };
    recalc();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(recalc);
    ro.observe(vp);
    return () => ro.disconnect();
  }, []);

  // 鍵盤快捷鍵（嚴格過濾輸入框焦點與 ConfirmModal 開啟狀態）
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (document.body.dataset.confirmModalOpen === 'true') return;
      const active = document.activeElement;
      const isTyping =
        active instanceof HTMLInputElement ||
        active instanceof HTMLTextAreaElement ||
        active instanceof HTMLSelectElement ||
        (active instanceof HTMLElement && active.isContentEditable);
      if (isTyping) return;

      if ((e.ctrlKey || e.metaKey) && !e.altKey) {
        const lower = e.key.toLowerCase();
        if (lower === 'z' && !e.shiftKey) {
          e.preventDefault();
          useHmiStore.temporal.getState().undo();
          return;
        }
        if (lower === 'y' || (lower === 'z' && e.shiftKey)) {
          e.preventDefault();
          useHmiStore.temporal.getState().redo();
          return;
        }
      }

      if (e.key === 'Escape') {
        selectElement(null);
      } else if (
        (e.key === 'Delete' || e.key === 'Backspace') &&
        selectedElementId !== null
      ) {
        e.preventDefault();
        removeElement(selectedElementId);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedElementId, removeElement, selectElement]);

  const startMove = (e: ReactPointerEvent<HTMLDivElement>, el: HmiElement) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    selectElement(el.id);
    const defaultW = el.kind === 'TEXT' ? 120 : el.kind === 'SELECTOR_3POS' ? 112 : 76;
    const defaultH = el.kind === 'TEXT' ? 28 : el.kind === 'SELECTOR_3POS' ? 112 : el.kind === 'BIT_SWITCH' ? 48 : 76;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    setDrag({
      mode: 'MOVE',
      elementId: el.id,
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX: el.x,
      origY: el.y,
      origW: el.width ?? defaultW,
      origH: el.height ?? defaultH,
      curX: el.x,
      curY: el.y,
      curW: el.width ?? defaultW,
      curH: el.height ?? defaultH,
    });
  };

  const startResize = (e: ReactPointerEvent<HTMLDivElement>, el: HmiElement) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    selectElement(el.id);
    const defaultW = el.kind === 'TEXT' ? 120 : el.kind === 'SELECTOR_3POS' ? 112 : 76;
    const defaultH = el.kind === 'TEXT' ? 28 : el.kind === 'SELECTOR_3POS' ? 112 : el.kind === 'BIT_SWITCH' ? 48 : 76;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    setDrag({
      mode: 'RESIZE',
      elementId: el.id,
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX: el.x,
      origY: el.y,
      origW: el.width ?? defaultW,
      origH: el.height ?? defaultH,
      curX: el.x,
      curY: el.y,
      curW: el.width ?? defaultW,
      curH: el.height ?? defaultH,
    });
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!drag || e.pointerId !== drag.pointerId) return;
    const dx = (e.clientX - drag.startClientX) / canvasScale;
    const dy = (e.clientY - drag.startClientY) / canvasScale;
    if (drag.mode === 'MOVE') {
      const nextX = Math.max(0, Math.min(HMI_CANVAS_WIDTH - 24, snapTo10(drag.origX + dx)));
      const nextY = Math.max(0, Math.min(HMI_CANVAS_HEIGHT - 20, snapTo10(drag.origY + dy)));
      setDrag((prev) => (prev ? { ...prev, curX: nextX, curY: nextY } : null));
    } else {
      const nextW = Math.max(48, Math.min(HMI_CANVAS_WIDTH - drag.origX, snapTo10(drag.origW + dx)));
      const nextH = Math.max(32, Math.min(HMI_CANVAS_HEIGHT - drag.origY, snapTo10(drag.origH + dy)));
      setDrag((prev) => (prev ? { ...prev, curW: nextW, curH: nextH } : null));
    }
  };

  // Safeguard #3：僅在 pointerUp 時一次性提交至 useHmiStore（單次拖拉／縮放只佔 1 步 Undo！）
  const commitDrag = useCallback(() => {
    if (!drag) return;
    if (drag.mode === 'MOVE') {
      if (drag.curX !== drag.origX || drag.curY !== drag.origY) {
        moveElement(drag.elementId, drag.curX, drag.curY);
      }
    } else if (drag.curW !== drag.origW || drag.curH !== drag.origH) {
      resizeElement(drag.elementId, drag.curW, drag.curH);
    }
    setDrag(null);
  }, [drag, moveElement, resizeElement]);

  const handleDropAdd = (e: ReactDragEvent<HTMLDivElement>) => {
    e.preventDefault();
    const kind = e.dataTransfer.getData('application/laddernet-hmi') as HmiAddElementKind | '';
    if (!kind || !canvasSurfaceRef.current) return;
    const rect = canvasSurfaceRef.current.getBoundingClientRect();
    const x = (e.clientX - rect.left) / canvasScale - 30;
    const y = (e.clientY - rect.top) / canvasScale - 20;
    addElement(kind, { x, y });
  };

  const selectedElement =
    hmiConfig.elements.find((e) => e.id === selectedElementId) ?? null;
  const hasElements = hmiConfig.elements.length > 0;

  const handleConfirmAction = () => {
    const k = confirmKind;
    setConfirmKind(null);
    if (k === 'CLEAR') clearHmi(questionId);
    else if (k === 'LOAD_GOLDEN') loadGoldenHmi(questionId);
    else if (k === 'SKIP') {
      const res = skipHmiAndEnterLadder(questionId);
      if (res.passed) onEnterLadder();
    }
  };

  return (
    <main className="hmi-designer-shell">
      {/* 頂部工具列 */}
      <div className="hmi-toolbar">
        <div className="hmi-toolbar-left">
          <strong className="hmi-toolbar-title">7 吋 HMI 視覺設計器（800×480）</strong>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => useHmiStore.temporal.getState().undo()}
            title="復原上一步（Ctrl+Z）"
          >
            <IconArrowBackUp size={14} /> 復原
          </button>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => useHmiStore.temporal.getState().redo()}
            title="重做（Ctrl+Y）"
          >
            <IconArrowForwardUp size={14} /> 重做
          </button>
          <button
            type="button"
            className={`btn-secondary ${showReferenceOverlay ? 'btn-active' : ''}`}
            onClick={() => setShowReferenceOverlay(!showReferenceOverlay)}
            title="顯示／隱藏官方 2-9 版面相對位置描圖輔助線"
          >
            {showReferenceOverlay ? <IconEye size={14} /> : <IconEyeOff size={14} />}
            描圖輔助線
          </button>
        </div>

        <div className="hmi-toolbar-right">
          <button
            type="button"
            className="btn-primary"
            onClick={() =>
              hasElements ? setConfirmKind('LOAD_GOLDEN') : loadGoldenHmi(questionId)
            }
          >
            <IconRefresh size={14} /> 載入第 2 題示範 HMI
          </button>
          <button
            type="button"
            className="btn-skip-wiring"
            onClick={() => {
              if (hasElements) {
                setConfirmKind('SKIP');
              } else {
                const res = skipHmiAndEnterLadder(questionId);
                if (res.passed) onEnterLadder();
              }
            }}
          >
            <IconPlayerTrackNext size={14} /> 跳過 HMI（套用範本）→
          </button>
          <button
            type="button"
            className="btn-secondary"
            disabled={!hasElements}
            onClick={() => setConfirmKind('CLEAR')}
          >
            <IconTrash size={14} /> 清空畫布
          </button>
        </div>
      </div>

      {/* 三欄設計主體：左工具箱 ｜ 中央 800×480 畫布 ｜ 右屬性＋5項審核 */}
      <div className="hmi-workspace-grid">
        <aside className="hmi-toolbox">
          <div className="hmi-toolbox-title">
            <IconLayoutGrid size={14} /> 元件工具箱
          </div>
          {(
            [
              { kind: 'TEXT', label: '靜態文字', desc: '標題 / 標籤 / 姓名崗位', icon: <IconTypography size={18} /> },
              { kind: 'BIT_LAMP', label: '位元指示燈', desc: 'PL1–PL6 / EMS（綠/紅）', icon: <IconCircleDot size={18} /> },
              { kind: 'BIT_SWITCH', label: '位元按鈕', desc: 'PB1 / PB2（僅限 M 區）', icon: <IconLayoutGrid size={18} /> },
              { kind: 'SELECTOR_3POS', label: '三段切換開關', desc: 'COS1（1 / 0 / 2 模式）', icon: <IconSwitchHorizontal size={18} /> },
            ] as const
          ).map((item) => (
            <button
              key={item.kind}
              type="button"
              draggable
              className="hmi-tool-card"
              onDragStart={(e) => {
                e.dataTransfer.setData('application/laddernet-hmi', item.kind);
                e.dataTransfer.effectAllowed = 'copy';
              }}
              onClick={() => addElement(item.kind)}
            >
              <span className="hmi-tool-icon">{item.icon}</span>
              <div>
                <strong>{item.label}</strong>
                <small>{item.desc}</small>
              </div>
            </button>
          ))}

          <div className="hmi-toolbox-meta">
            <div className="hmi-toolbox-title">畫面統計</div>
            <p>
              目前元件：<strong>{hmiConfig.elements.length}</strong> 個
            </p>
            <p>
              文字標籤：
              <strong>
                {hmiConfig.elements.filter((e) => e.kind === 'TEXT' && e.text.trim() !== '').length}
              </strong>{' '}
              / 14 處
            </p>
            <p>
              指示燈：
              <strong>{hmiConfig.elements.filter((e) => e.kind === 'BIT_LAMP').length}</strong> / 7 顆
            </p>
            <p>
              按鈕：
              <strong>{hmiConfig.elements.filter((e) => e.kind === 'BIT_SWITCH').length}</strong> / 2 顆
            </p>
          </div>
        </aside>

        <section
          ref={canvasViewportRef}
          className="hmi-canvas-viewport"
          onClick={() => selectElement(null)}
        >
          <div
            className="hmi-canvas-frame"
            style={{
              width: `${Math.round(HMI_CANVAS_WIDTH * canvasScale)}px`,
              height: `${Math.round(HMI_CANVAS_HEIGHT * canvasScale)}px`,
            }}
          >
            <div
              ref={canvasSurfaceRef}
              className="hmi-canvas-surface"
              style={{
                width: `${HMI_CANVAS_WIDTH}px`,
                height: `${HMI_CANVAS_HEIGHT}px`,
                transform: `scale(${canvasScale})`,
                transformOrigin: 'top left',
                backgroundColor: hmiConfig.backgroundColor ?? '#358999',
              }}
              onDragOver={(e) => {
                e.preventDefault();
                e.dataTransfer.dropEffect = 'copy';
              }}
              onDrop={handleDropAdd}
              onPointerMove={handlePointerMove}
              onPointerUp={commitDrag}
              onPointerCancel={commitDrag}
            >
              {/* 官方 2-9 半透明相對位置描圖輔助線 */}
              {showReferenceOverlay && (
                <div className="hmi-ref-overlay" aria-hidden="true">
                  <div className="hmi-ref-box" style={{ left: 42, top: 44, width: 112, height: 110 }}>
                    PL5 蓄水池
                  </div>
                  <div className="hmi-ref-box" style={{ left: 42, top: 178, width: 112, height: 110 }}>
                    PL6 水塔
                  </div>
                  <div className="hmi-ref-box" style={{ left: 42, top: 312, width: 112, height: 110 }}>
                    EMS
                  </div>
                  <div className="hmi-ref-box" style={{ left: 196, top: 72, width: 280, height: 145 }}>
                    運轉指示（PL1 / PL2）
                  </div>
                  <div className="hmi-ref-box" style={{ left: 196, top: 248, width: 280, height: 145 }}>
                    過載指示（PL3 / PL4）
                  </div>
                  <div className="hmi-ref-box" style={{ left: 496, top: 32, width: 266, height: 78 }}>
                    題目名稱＋姓名崗位
                  </div>
                  <div className="hmi-ref-box" style={{ left: 500, top: 132, width: 256, height: 172 }}>
                    COS1（1 自動 / 0 手動 / 2 緊急）
                  </div>
                  <div className="hmi-ref-box" style={{ left: 496, top: 322, width: 264, height: 108 }}>
                    PB1 警報 OFF ／ PB2 手動操作
                  </div>
                </div>
              )}

              {hmiConfig.elements.map((el) => {
                const isSelected = selectedElementId === el.id;
                const isDraggingThis = drag?.elementId === el.id;
                const left = isDraggingThis ? drag.curX : el.x;
                const top = isDraggingThis ? drag.curY : el.y;
                const w = isDraggingThis ? drag.curW : el.width;
                const h = isDraggingThis ? drag.curH : el.height;

                return (
                  <div
                    key={el.id}
                    className={`hmi-canvas-item kind-${el.kind.toLowerCase()} ${isSelected ? 'is-selected' : ''}`}
                    style={{
                      left,
                      top,
                      ...(w !== undefined ? { width: w } : {}),
                      ...(h !== undefined ? { height: h } : {}),
                    }}
                    onPointerDown={(e) => startMove(e, el)}
                    onClick={(e) => {
                      e.stopPropagation();
                      selectElement(el.id);
                    }}
                  >
                    {el.kind === 'TEXT' && (
                      <span
                        className="hmi-item-text"
                        style={{
                          color: el.color ?? '#0b1120',
                          fontSize: `${el.fontSize ?? 16}px`,
                        }}
                      >
                        {el.text}
                      </span>
                    )}

                    {el.kind === 'BIT_LAMP' && (() => {
                      const l = el as HmiBitLampElement;
                      return (
                        <div
                          className={`hmi-item-lamp ${l.shape === 'RECT' ? 'is-rect' : 'is-circle'}`}
                          style={{
                            width: w ?? 74,
                            height: h ?? 74,
                            background: l.offColor === 'GREEN' ? '#22c55e' : '#ef4444',
                          }}
                        >
                          <strong>{l.offText || l.label}</strong>
                          <small>{l.device}</small>
                        </div>
                      );
                    })()}

                    {el.kind === 'BIT_SWITCH' && (() => {
                      const s = el as HmiBitSwitchElement;
                      return (
                        <div
                          className="hmi-item-switch"
                          style={{
                            width: w ?? 90,
                            height: h ?? 48,
                            background: s.offColor === 'GREEN' ? '#16a34a' : '#dc2626',
                            borderRadius: s.shape === 'CIRCLE' ? '999px' : '8px',
                          }}
                        >
                          <strong>{s.label}</strong>
                          <small>{s.device}</small>
                        </div>
                      );
                    })()}

                    {el.kind === 'SELECTOR_3POS' && (() => {
                      const sel = el as HmiSelector3PosElement;
                      return (
                        <div
                          className="hmi-item-selector"
                          style={{ width: w ?? 112, height: h ?? 112 }}
                        >
                          <div className="hmi-item-sel-labels">1 · 0 · 2</div>
                          <div className="hmi-item-sel-knob" />
                          <small>
                            {sel.targetId}（
                            {sel.binding.mode === 'PULSE_COUNTER'
                              ? `${sel.binding.pulseDevice} 脈`
                              : '3-Bit'}
                            ）
                          </small>
                        </div>
                      );
                    })()}

                    {isSelected && (
                      <>
                        <button
                          type="button"
                          className="hmi-item-del"
                          aria-label={`刪除 ${el.kind}`}
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.stopPropagation();
                            removeElement(el.id);
                          }}
                        >
                          <IconX size={11} />
                        </button>
                        {el.kind !== 'TEXT' && (
                          <div
                            className="hmi-item-resize"
                            onPointerDown={(e) => startResize(e, el)}
                            title="拖曳調整尺寸（10px 格點對齊）"
                          />
                        )}
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        <aside className="hmi-right-sidebar">
          <HmiPropertyPanel
            config={hmiConfig}
            selectedElement={selectedElement}
            onUpdateElement={updateElement}
            onRemoveElement={removeElement}
            onUpdateScreenMeta={updateScreenMeta}
          />
          <HmiAuditSidebar
            auditResult={hmiAuditResult}
            hmiStagePassed={hmiStagePassed}
            onRunAudit={() => runHmiAudit(questionId)}
            onEnterLadder={onEnterLadder}
          />
        </aside>
      </div>

      <ConfirmModal
        open={confirmKind !== null}
        title={
          confirmKind === 'CLEAR'
            ? '確認清空 HMI 畫布？'
            : confirmKind === 'LOAD_GOLDEN'
              ? '確認載入示範 HMI 並覆蓋目前設計？'
              : '確認跳過 HMI 並套用範本進入寫程式？'
        }
        message={
          confirmKind === 'CLEAR'
            ? `將移除目前畫布上全部 ${hmiConfig.elements.length} 個 HMI 元件，此操作可按 Ctrl+Z 復原。`
            : confirmKind === 'LOAD_GOLDEN'
              ? `將以第 2 題標準 14 處文字 / 7 燈 / 2 鈕 / COS1 示範配置覆蓋目前設計。`
              : `將以標準示範 HMI 覆蓋並自動通過 5/5 審核進入關卡 3 撰寫階梯圖。`
        }
        confirmLabel={
          confirmKind === 'CLEAR'
            ? '確認清空'
            : confirmKind === 'LOAD_GOLDEN'
              ? '確認覆蓋載入'
              : '確認覆蓋並跳過'
        }
        danger={confirmKind === 'CLEAR'}
        onConfirm={handleConfirmAction}
        onCancel={() => setConfirmKind(null)}
      />
    </main>
  );
}
