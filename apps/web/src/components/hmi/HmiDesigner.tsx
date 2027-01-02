import type { HmiElement } from '@laddernet/core-plc';
import {
  IconArrowBackUp,
  IconArrowForwardUp,
  IconBulb,
  IconClick,
  IconDialpad,
  IconEye,
  IconEyeOff,
  IconLetterT,
  IconPlayerTrackNext,
  IconRefresh,
  IconTrash,
  IconX,
} from '@tabler/icons-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { getQuestionUi } from '../../questions/registry.js';
import {
  getDefaultElementSize,
  HMI_CANVAS_H,
  HMI_CANVAS_W,
  snapHmiCoord,
  useHmiStore,
} from '../../store/useHmiStore.js';
import { ConfirmModal } from '../ConfirmModal.js';
import { HmiAuditSidebar } from './HmiAuditSidebar.js';
import { HmiPropertyPanel } from './HmiPropertyPanel.js';

interface HmiDesignerProps {
  questionId: string;
  onEnterLadderStage: () => void;
  /** Phase M1：AI 助教 JUMP_HMI 2.5 秒自動選取與發光高亮目標 */
  tutorHighlightTarget?: { targetId: string; nonce: number } | null;
}

interface DragPreviewState {
  id: string;
  mode: 'MOVE' | 'RESIZE';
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

type PendingConfirmAction = 'LOAD_GOLDEN' | 'SKIP_HMI' | 'CLEAR' | null;

/** 將 HMI 元件轉換為考生易讀的中文名稱，絕不裸露內部時間戳記 ID */
function describeHmiElement(el: HmiElement): string {
  switch (el.kind) {
    case 'BIT_LAMP':
      return `${el.label || el.targetId} 指示燈`;
    case 'BIT_SWITCH':
      return `${el.label || el.targetId} 按鈕`;
    case 'SELECTOR_3POS':
      return `${el.label || el.targetId} 三段切換開關`;
    case 'NUMERIC_DISPLAY':
      return `${el.label || el.targetId} 數值顯示`;
    case 'NUMERIC_INPUT':
      return `${el.label || el.targetId} 數值輸入`;
    case 'PAGE_SWITCH':
      return `${el.label || el.targetPageId} 換頁鈕`;
    case 'TEXT': {
      const snippet = el.text.trim().slice(0, 12);
      return snippet ? `「${snippet}」文字` : '文字標籤';
    }
  }
}

/** 依黃金示範 HMI 元件自動產生描圖參考標籤（確保 1:1 0px 誤差對齊） */
function getGuideZoneLabel(el: HmiElement): string {
  switch (el.kind) {
    case 'BIT_LAMP':
      return el.label || el.targetId;
    case 'BIT_SWITCH':
      return el.label || el.targetId;
    case 'SELECTOR_3POS':
      return el.label || el.targetId;
    case 'NUMERIC_DISPLAY':
      return el.label || el.targetId;
    case 'NUMERIC_INPUT':
      return el.label || el.targetId;
    case 'PAGE_SWITCH':
      return el.label;
    case 'TEXT':
      return '';
  }
}

export function HmiDesigner({
  questionId,
  onEnterLadderStage,
  tutorHighlightTarget = null,
}: HmiDesignerProps) {
  const hmiConfig = useHmiStore((s) => s.hmiConfig);
  const selectedElementId = useHmiStore((s) => s.selectedElementId);
  const hmiAuditResult = useHmiStore((s) => s.hmiAuditResult);
  const hmiStagePassed = useHmiStore((s) => s.hmiStagePassed);
  const showReferenceOverlay = useHmiStore((s) => s.showReferenceOverlay);

  const setSelectedElementId = useHmiStore((s) => s.setSelectedElementId);
  const setShowReferenceOverlay = useHmiStore((s) => s.setShowReferenceOverlay);
  const addElement = useHmiStore((s) => s.addElement);
  const moveElement = useHmiStore((s) => s.moveElement);
  const resizeElement = useHmiStore((s) => s.resizeElement);
  const updateElement = useHmiStore((s) => s.updateElement);
  const removeElement = useHmiStore((s) => s.removeElement);
  const updateScreenMeta = useHmiStore((s) => s.updateScreenMeta);
  const runHmiAudit = useHmiStore((s) => s.runHmiAudit);
  const loadGoldenHmi = useHmiStore((s) => s.loadGoldenHmi);
  const skipHmiAndEnterLadder = useHmiStore((s) => s.skipHmiAndEnterLadder);
  const clearHmi = useHmiStore((s) => s.clearHmi);

  const canvasWrapRef = useRef<HTMLDivElement | null>(null);
  const [canvasScale, setCanvasScale] = useState(0.85);
  const [dragPreview, setDragPreview] = useState<DragPreviewState | null>(null);
  const [confirmAction, setConfirmAction] = useState<PendingConfirmAction>(null);

  const selectedElement = useMemo(
    () => hmiConfig.elements.find((e) => e.id === selectedElementId) ?? null,
    [hmiConfig.elements, selectedElementId],
  );

  // Phase M1：AI 助教觸發 JUMP_HMI 時自動選取對應 targetId 元件並高亮
  const highlightedHmiElId = useMemo(() => {
    if (tutorHighlightTarget === null) return null;
    const key = tutorHighlightTarget.targetId.trim().toUpperCase();
    const matched = hmiConfig.elements.find(
      (e) =>
        e.id.toUpperCase() === key ||
        ('targetId' in e && typeof e.targetId === 'string' && e.targetId.toUpperCase() === key),
    );
    return matched?.id ?? null;
  }, [tutorHighlightTarget, hmiConfig.elements]);

  useEffect(() => {
    if (highlightedHmiElId !== null) {
      setSelectedElementId(highlightedHmiElId);
    }
  }, [highlightedHmiElId, tutorHighlightTarget?.nonce, setSelectedElementId]);

  // 直接讀取該題黃金示範 HMI 元素座標與尺寸，1:1 動態渲染描圖參考框（0px 誤差）
  const goldenGuideElements = useMemo(
    () => getQuestionUi(questionId).goldenHmi?.elements ?? [],
    [questionId],
  );

  // 監測中央畫布容器尺寸，等比縮放 800×480 觸控設計畫布不裁切
  useEffect(() => {
    const wrap = canvasWrapRef.current;
    if (!wrap) return;
    const update = () => {
      const availW = Math.max(320, wrap.clientWidth - 28);
      const availH = Math.max(200, wrap.clientHeight - 28);
      const next = Math.min(availW / HMI_CANVAS_W, availH / HMI_CANVAS_H, 1.05);
      setCanvasScale(Math.max(0.45, next));
    };
    update();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(update);
    ro.observe(wrap);
    return () => ro.disconnect();
  }, []);

  // 拖曳移位／縮放：過程僅更新局部預覽狀態，放開 pointerUp 時才單次寫入 useHmiStore（1 拖曳 = 1 步 zundo Undo！）
  useEffect(() => {
    if (dragPreview === null) return;

    const handleMove = (e: PointerEvent) => {
      const dx = (e.clientX - dragPreview.startClientX) / canvasScale;
      const dy = (e.clientY - dragPreview.startClientY) / canvasScale;
      setDragPreview((prev) => {
        if (prev === null) return null;
        if (prev.mode === 'MOVE') {
          return {
            ...prev,
            curX: snapHmiCoord(prev.origX + dx, HMI_CANVAS_W - prev.origW),
            curY: snapHmiCoord(prev.origY + dy, HMI_CANVAS_H - prev.origH),
          };
        }
        return {
          ...prev,
          curW: snapHmiCoord(prev.origW + dx, HMI_CANVAS_W - prev.origX, 40),
          curH: snapHmiCoord(prev.origH + dy, HMI_CANVAS_H - prev.origY, 24),
        };
      });
    };

    const handleUp = () => {
      setDragPreview((latest) => {
        if (latest !== null) {
          if (
            latest.mode === 'MOVE' &&
            (latest.curX !== latest.origX || latest.curY !== latest.origY)
          ) {
            moveElement(latest.id, latest.curX, latest.curY);
          } else if (
            latest.mode === 'RESIZE' &&
            (latest.curW !== latest.origW || latest.curH !== latest.origH)
          ) {
            resizeElement(latest.id, latest.curW, latest.curH);
          }
        }
        return null;
      });
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
    };
  }, [dragPreview !== null, canvasScale, moveElement, resizeElement]);

  // 鍵盤快捷鍵（Delete / Backspace / Ctrl+Z / Ctrl+Y）：嚴格過濾輸入框與 ConfirmModal 鎖定狀態
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (document.body.dataset.confirmModalOpen === 'true') return;
      const activeEl = document.activeElement;
      const isTyping =
        activeEl instanceof HTMLInputElement ||
        activeEl instanceof HTMLTextAreaElement ||
        activeEl instanceof HTMLSelectElement ||
        (activeEl instanceof HTMLElement && activeEl.isContentEditable);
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

      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedElementId !== null) {
        e.preventDefault();
        removeElement(selectedElementId);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedElementId, removeElement]);

  const startElementDrag = useCallback(
    (e: ReactPointerEvent, el: HmiElement, mode: 'MOVE' | 'RESIZE') => {
      if (e.button !== 0) return;
      e.stopPropagation();
      e.preventDefault();
      setSelectedElementId(el.id);
      const size = getDefaultElementSize(el);
      setDragPreview({
        id: el.id,
        mode,
        startClientX: e.clientX,
        startClientY: e.clientY,
        origX: el.x,
        origY: el.y,
        origW: size.width,
        origH: size.height,
        curX: el.x,
        curY: el.y,
        curW: size.width,
        curH: size.height,
      });
    },
    [setSelectedElementId],
  );

  const hasContent =
    hmiConfig.elements.length > 0 ||
    hmiConfig.candidateName.trim() !== '' ||
    hmiConfig.stationNo.trim() !== '';

  const requestAction = (kind: Exclude<PendingConfirmAction, null>) => {
    if (!hasContent) {
      if (kind === 'LOAD_GOLDEN') {
        loadGoldenHmi(questionId);
      } else if (kind === 'SKIP_HMI') {
        const res = skipHmiAndEnterLadder(questionId);
        if (res.passed) onEnterLadderStage();
      } else {
        clearHmi(questionId);
      }
      return;
    }
    setConfirmAction(kind);
  };

  const executeConfirmedAction = () => {
    const act = confirmAction;
    setConfirmAction(null);
    if (act === 'LOAD_GOLDEN') {
      loadGoldenHmi(questionId);
    } else if (act === 'SKIP_HMI') {
      const res = skipHmiAndEnterLadder(questionId);
      if (res.passed) onEnterLadderStage();
    } else if (act === 'CLEAR') {
      clearHmi(questionId);
    }
  };

  return (
    <main className="workbench-layout hmi-designer-layout">
      {/* 左側＋中央：HMI 工具列、元件庫與 800×480 等比畫布 */}
      <section className="hmi-designer-main">
        <div className="hmi-toolbar">
          <div className="hmi-toolbar-group">
            <strong className="hmi-toolbar-title">7&quot; HMI 視覺設計器 (800×480)</strong>
            <span className="hmi-count-badge">
              {hmiConfig.elements.length} 元件
            </span>
            <button
              type="button"
              className="btn-tool icon-only"
              onClick={() => useHmiStore.temporal.getState().undo()}
              title="復原上一步 (Ctrl+Z)"
              aria-label="復原"
            >
              <IconArrowBackUp size={14} />
            </button>
            <button
              type="button"
              className="btn-tool icon-only"
              onClick={() => useHmiStore.temporal.getState().redo()}
              title="重做下一步 (Ctrl+Y)"
              aria-label="重做"
            >
              <IconArrowForwardUp size={14} />
            </button>
            <button
              type="button"
              className={`btn-secondary ${showReferenceOverlay ? 'btn-active' : ''}`}
              onClick={() => setShowReferenceOverlay(!showReferenceOverlay)}
              title="切換顯示／隱藏官方課本 2-9 配置描圖參考線"
            >
              {showReferenceOverlay ? <IconEye size={14} /> : <IconEyeOff size={14} />}
              描圖參考線
            </button>
          </div>

          <div className="hmi-toolbar-group">
            <button
              type="button"
              className="btn-secondary"
              onClick={() => requestAction('LOAD_GOLDEN')}
              title="載入第 2 題標準 7 吋 HMI 配置（供學習或微調）"
            >
              <IconRefresh size={14} /> 載入示範 HMI
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => requestAction('SKIP_HMI')}
              title="套用標準 7 吋 HMI 並直接進入關卡 3 撰寫階梯圖"
            >
              <IconPlayerTrackNext size={14} /> 套用示範並前進 →
            </button>
            <button
              type="button"
              className="btn-danger-outline"
              disabled={!hasContent}
              onClick={() => requestAction('CLEAR')}
            >
              <IconTrash size={14} /> 清空
            </button>
          </div>
        </div>

        <div className="hmi-workspace-split">
          {/* 左側工具箱 */}
          <aside className="hmi-toolbox" aria-label="HMI 元件庫">
            <div className="hmi-toolbox-title">點擊新增元件</div>
            <button
              type="button"
              className="hmi-tool-card"
              onClick={() => addElement('BIT_LAMP')}
            >
              <IconBulb size={18} className="tool-ico is-lamp" />
              <div>
                <strong>位元指示燈</strong>
                <span>PL1–PL6 / EMS（圓／矩）</span>
              </div>
            </button>
            <button
              type="button"
              className="hmi-tool-card"
              onClick={() => addElement('BIT_SWITCH')}
            >
              <IconClick size={18} className="tool-ico is-sw" />
              <div>
                <strong>位元按鈕開關</strong>
                <span>PB1 / PB2（僅限 M 區）</span>
              </div>
            </button>
            <button
              type="button"
              className="hmi-tool-card"
              onClick={() => addElement('SELECTOR_3POS')}
            >
              <IconDialpad size={18} className="tool-ico is-sel" />
              <div>
                <strong>三段切換開關</strong>
                <span>COS1（1自動 / 0手動 / 2緊急）</span>
              </div>
            </button>
            <button
              type="button"
              className="hmi-tool-card"
              onClick={() => addElement('TEXT')}
            >
              <IconLetterT size={18} className="tool-ico is-txt" />
              <div>
                <strong>靜態文字標籤</strong>
                <span>14 處文字＋姓名／崗位</span>
              </div>
            </button>

            <div className="hmi-toolbox-tips">
              <div className="hmi-tip-head">01300 第二題 HMI 規範</div>
              <ul>
                <li>未動作亮<strong>綠燈</strong>、動作或異常亮<strong>紅燈</strong></li>
                <li>按鈕／COS1 僅限寫入內部 <code>M0–M1023</code></li>
                <li>支援拖曳移位（10px 吸附）、拉右下角縮放與 <code>Del</code> 刪除</li>
              </ul>
            </div>
          </aside>

          {/* 中央 800×480 等比縮放觸控設計畫布 */}
          <div
            ref={canvasWrapRef}
            className="hmi-canvas-stage-wrap"
            onPointerDown={() => setSelectedElementId(null)}
          >
            <div
              className="hmi-canvas-scaled-shell"
              style={{
                width: HMI_CANVAS_W * canvasScale,
                height: HMI_CANVAS_H * canvasScale,
              }}
            >
              <div
                className="hmi-design-canvas"
                style={{
                  width: HMI_CANVAS_W,
                  height: HMI_CANVAS_H,
                  backgroundColor: hmiConfig.backgroundColor ?? '#358999',
                  transform: `scale(${canvasScale})`,
                }}
              >
                {/* 動態 1:1 黃金示範 HMI 描圖參考線（精準對齊每個元件座標、寬高與圓／矩形狀，0px 誤差） */}
                {showReferenceOverlay && goldenGuideElements.length > 0 && (
                  <div className="hmi-ref-overlay" aria-hidden="true">
                    {goldenGuideElements.map((gEl) => {
                      const gSize = getDefaultElementSize(gEl);
                      const isCircle =
                        (gEl.kind === 'BIT_LAMP' && (gEl.shape ?? 'CIRCLE') === 'CIRCLE') ||
                        gEl.kind === 'SELECTOR_3POS';
                      const isText = gEl.kind === 'TEXT';
                      return (
                        <div
                          key={gEl.id}
                          data-guide-target={gEl.id}
                          className={[
                            'hmi-ref-zone',
                            isCircle ? 'is-circle' : '',
                            isText ? 'is-text-zone' : 'is-control-zone',
                          ]
                            .filter(Boolean)
                            .join(' ')}
                          style={{
                            left: gEl.x,
                            top: gEl.y,
                            width: gSize.width,
                            height: gSize.height,
                          }}
                        >
                          {/* Phase 5.1：靜態文字區僅繪製虛線框，絕不繪製底層文字，徹底消除殘影重影 */}
                          {!isText && <span>{getGuideZoneLabel(gEl)}</span>}
                        </div>
                      );
                    })}
                  </div>
                )}

                {hmiConfig.elements.map((el) => {
                  const isSelected = el.id === selectedElementId;
                  const preview =
                    dragPreview !== null && dragPreview.id === el.id ? dragPreview : null;
                  const size = getDefaultElementSize(el);
                  const x = preview ? preview.curX : el.x;
                  const y = preview ? preview.curY : el.y;
                  const width = preview ? preview.curW : size.width;
                  const height = preview ? preview.curH : size.height;

                  return (
                    <div
                      key={el.id}
                      data-element-id={el.id}
                      className={`hmi-design-item ${isSelected ? 'is-selected' : ''} ${preview ? 'is-dragging' : ''} ${highlightedHmiElId === el.id ? 'is-tutor-hmi-highlight' : ''}`}
                      style={{ left: x, top: y, width, height }}
                      onPointerDown={(e) => startElementDrag(e, el, 'MOVE')}
                    >
                      {el.kind === 'TEXT' && (
                        <div
                          className={`hmi-el-text is-design role-${(el.role ?? 'LABEL').toLowerCase()}`}
                          style={{
                            width: '100%',
                            height: '100%',
                            fontSize: el.fontSize ?? 16,
                            color: el.color ?? '#0f172a',
                          }}
                        >
                          {el.text}
                        </div>
                      )}

                      {el.kind === 'BIT_LAMP' && (
                        <div
                          className={`hmi-el-lamp is-design shape-${(el.shape ?? 'CIRCLE').toLowerCase()} tone-${el.offColor.toLowerCase()}`}
                          style={{ width: '100%', height: '100%' }}
                        >
                          <span className="hmi-lamp-lens">
                            <span className="hmi-lamp-gloss" aria-hidden="true" />
                            <span className="hmi-lamp-text">
                              {el.offText || el.label}
                            </span>
                            <span className="hmi-design-dev-tag">{el.device}</span>
                          </span>
                        </div>
                      )}

                      {el.kind === 'BIT_SWITCH' && (
                        <div
                          className={`hmi-el-switch is-design shape-${(el.shape ?? 'RECT').toLowerCase()} tone-${el.offColor.toLowerCase()}`}
                          style={{ width: '100%', height: '100%' }}
                        >
                          <span className="hmi-sw-label">{el.label}</span>
                          <span className="hmi-design-dev-tag">{el.device}</span>
                        </div>
                      )}

                      {el.kind === 'SELECTOR_3POS' && (
                        <div className="hmi-design-selector">
                          <span className="hmi-selector-bezel">
                            <span
                              className="hmi-selector-bar"
                              style={{ transform: 'rotate(-48deg)' }}
                            />
                          </span>
                          <span className="hmi-design-dev-tag">
                            {el.binding.mode === 'PULSE_COUNTER'
                              ? `${el.binding.pulseDevice} 脈衝`
                              : '3-Bit M'}
                          </span>
                        </div>
                      )}

                      {isSelected && (
                        <>
                          <button
                            type="button"
                            className="hmi-item-del-btn"
                            title={`刪除 ${describeHmiElement(el)} (Delete)`}
                            aria-label={`刪除 ${describeHmiElement(el)}`}
                            onPointerDown={(e) => e.stopPropagation()}
                            onClick={(e) => {
                              e.stopPropagation();
                              removeElement(el.id);
                            }}
                          >
                            <IconX size={12} />
                          </button>
                          <span
                            className="hmi-item-resize-handle"
                            title="拖曳縮放尺寸（10px 吸附）"
                            onPointerDown={(e) => startElementDrag(e, el, 'RESIZE')}
                          />
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 右側欄：屬性編輯面板 ＋ 5 項合規審核 */}
      <aside className="hmi-right-sidebar">
        <HmiPropertyPanel
          config={hmiConfig}
          selectedElement={selectedElement}
          onUpdateMeta={updateScreenMeta}
          onUpdateElement={updateElement}
          onMoveElement={moveElement}
          onResizeElement={resizeElement}
          onRemoveElement={removeElement}
        />
        <HmiAuditSidebar
          auditResult={hmiAuditResult}
          hmiStagePassed={hmiStagePassed}
          elementCount={hmiConfig.elements.length}
          onRunAudit={() => {
            runHmiAudit();
          }}
          onEnterLadderStage={onEnterLadderStage}
          onRequestSkipHmi={() => requestAction('SKIP_HMI')}
        />
      </aside>

      <ConfirmModal
        open={confirmAction !== null}
        title={
          confirmAction === 'CLEAR'
            ? '清空目前 HMI 畫布？'
            : confirmAction === 'SKIP_HMI'
              ? '確認套用示範 HMI 並前進關卡 3？'
              : '載入第 2 題示範 HMI？'
        }
        message={
          confirmAction === 'CLEAR'
            ? '將會清空畫布上的所有 HMI 元件與設定（可用 Ctrl+Z 復原）。確定清空嗎？'
            : confirmAction === 'SKIP_HMI'
              ? '目前畫布已有元件，套用標準 7 吋 HMI 範本將會覆蓋現有配置並直接解鎖關卡 3 階梯圖（批改結論卡將柔和標註為示範 HMI）。確定繼續嗎？'
              : '目前畫布已有元件，載入示範 HMI 將覆蓋現有配置（可用 Ctrl+Z 復原）。確定繼續嗎？'
        }
        confirmLabel={
          confirmAction === 'CLEAR'
            ? '確定清空'
            : confirmAction === 'SKIP_HMI'
              ? '套用示範並前進'
              : '確定覆蓋載入'
        }
        danger={confirmAction === 'CLEAR'}
        onCancel={() => setConfirmAction(null)}
        onConfirm={executeConfirmedAction}
      />
    </main>
  );
}
