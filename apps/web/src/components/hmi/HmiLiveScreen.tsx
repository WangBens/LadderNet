import type { PhysicalActionType } from '@laddernet/core-plant';
import type {
  HmiBitLampElement,
  HmiBitSwitchElement,
  HmiColor,
  HmiNumericDisplayElement,
  HmiNumericInputElement,
  HmiPageSwitchElement,
  HmiRuntimeSnapshot,
  HmiScreenConfig,
  HmiSelector3PosElement,
  HmiTextElement,
} from '@laddernet/core-plc';
import { IconAlertTriangle, IconPower } from '@tabler/icons-react';
import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { getDefaultElementSize } from '../../store/useHmiStore.js';

export type HmiHighlightTarget =
  | 'HMI_PB1'
  | 'HMI_PB2'
  | 'HMI_COS1'
  | 'HMI_JOG_PARAMS'
  | 'HMI_MOVE_STEP'
  | 'HMI_JOG_PLUS'
  | 'HMI_JOG_MINUS'
  | 'HMI_HOME'
  | 'HMI_SAVE'
  | 'HMI_START'
  | 'HMI_STOP';

interface HmiLiveScreenProps {
  config: HmiScreenConfig;
  snapshot: HmiRuntimeSnapshot | null;
  powered: boolean;
  interactive?: boolean;
  /** 關卡 0 自動暫停模式下保證 HMI 觸發按鈕最小有效按壓脈寬（≥ 160ms） */
  minMomentaryPulseMs?: number;
  highlightedTarget?: string | null;
  highlightHint?: string | null;
  onAction?: (
    action: PhysicalActionType,
    target: string,
    value?: string | boolean | number,
  ) => void;
}

const COS1_META: ReadonlyArray<{
  pos: '1' | '0' | '2';
  angleDeg: number;
  shortLabel: string;
}> = [
  { pos: '1', angleDeg: -48, shortLabel: '1 自動' },
  { pos: '0', angleDeg: 0, shortLabel: '0 手動' },
  { pos: '2', angleDeg: 48, shortLabel: '2 緊急' },
];

/** 勞動部 108 第三題 3 組官方監評參數速填 */
const Q3_OFFICIAL_PRESETS: ReadonlyArray<{
  id: string;
  label: string;
  registers: ReadonlyArray<[string, number]>;
}> = [
  {
    id: 'p1',
    label: '監評1組',
    registers: [
      ['D100', 60],
      ['D102', 105],
      ['D108', 30],
      ['D121', 500],
      ['D122', 1200],
      ['D123', 3000],
      ['D135', 90],
      ['D136', 30],
      ['D137', 60],
      ['D138', 90],
      ['D141', 80],
      ['D142', 60],
      ['D143', 120],
    ],
  },
  {
    id: 'p2',
    label: '監評2組',
    registers: [
      ['D100', 75],
      ['D102', 120],
      ['D108', 40],
      ['D121', 1400],
      ['D122', 800],
      ['D123', 2200],
      ['D135', 60],
      ['D136', 60],
      ['D137', 30],
      ['D138', 90],
      ['D141', 60],
      ['D142', 100],
      ['D143', 120],
    ],
  },
  {
    id: 'p3',
    label: '監評3組',
    registers: [
      ['D100', 90],
      ['D102', 150],
      ['D108', 20],
      ['D121', 2800],
      ['D122', 2000],
      ['D123', 800],
      ['D135', 30],
      ['D136', 30],
      ['D137', 90],
      ['D138', 60],
      ['D141', 80],
      ['D142', 120],
      ['D143', 60],
    ],
  },
];

function colorClass(c: HmiColor | 'OFF'): string {
  return `tone-${c.toLowerCase()}`;
}

function matchesHighlightTarget(
  highlightedTarget: string | null,
  elTargetId: string,
): boolean {
  if (!highlightedTarget) return false;
  if (highlightedTarget === `HMI_${elTargetId}`) return true;
  if (highlightedTarget === 'HMI_JOG_PLUS' && elTargetId === 'JOG+') return true;
  if (highlightedTarget === 'HMI_JOG_MINUS' && elTargetId === 'JOG-') return true;
  if (
    highlightedTarget === 'HMI_JOG_PARAMS' &&
    (elTargetId === 'D100' || elTargetId === 'D102' || elTargetId === 'D108')
  ) {
    return true;
  }
  return false;
}

/**
 * 共享 7 吋觸控人機介面即時螢幕（800×480 等比縮放，零裁切）：
 * - 完整支援第 2 題自繪單頁 HMI（位元燈／按鈕／三段開關）與第 3 題內建雙頁數值 HMI
 *   （NUMERIC_DISPLAY / NUMERIC_INPUT / PAGE_SWITCH / 1Hz 閃爍 / 跨頁不擋操作警報條）。
 * - 當外部 DC 24V 未供電或 NFB OFF 時黑屏離線且所有操作無效。
 */
export function HmiLiveScreen({
  config,
  snapshot,
  powered,
  interactive = true,
  minMomentaryPulseMs = 160,
  highlightedTarget = null,
  highlightHint = null,
  onAction,
}: HmiLiveScreenProps) {
  const bezelRef = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState(0.5);
  const [editingInputId, setEditingInputId] = useState<string | null>(null);
  const [draftValue, setDraftValue] = useState('');

  const pressStartRef = useRef<Record<string, number>>({});
  const releaseTimersRef = useRef<Record<string, number | null>>({});

  useEffect(() => {
    const timers = releaseTimersRef.current;
    return () => {
      for (const key of Object.keys(timers)) {
        const id = timers[key];
        if (id !== null && id !== undefined) {
          window.clearTimeout(id);
        }
      }
    };
  }, []);

  useEffect(() => {
    if (!powered) {
      setEditingInputId(null);
    }
  }, [powered]);

  useEffect(() => {
    const el = bezelRef.current;
    if (!el) return;
    const updateScale = () => {
      const w = el.clientWidth;
      if (w > 0 && config.width > 0) {
        setScale(w / config.width);
      }
    };
    updateScale();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(updateScale);
    ro.observe(el);
    return () => ro.disconnect();
  }, [config.width]);

  const scheduleRelease = (targetId: string) => {
    const start = pressStartRef.current[targetId] ?? 0;
    const elapsed = performance.now() - start;
    const remaining = Math.max(0, minMomentaryPulseMs - elapsed);
    const existing = releaseTimersRef.current[targetId];
    if (existing !== null && existing !== undefined) {
      window.clearTimeout(existing);
      releaseTimersRef.current[targetId] = null;
    }
    if (remaining <= 10) {
      onAction?.('RELEASE', targetId);
    } else {
      releaseTimersRef.current[targetId] = window.setTimeout(() => {
        releaseTimersRef.current[targetId] = null;
        onAction?.('RELEASE', targetId);
      }, remaining);
    }
  };

  const makeSwitchHandlers = (sw: HmiBitSwitchElement, isPressed: boolean) => {
    if (!interactive || !powered || !onAction) return {};
    if (sw.mode === 'TOGGLE') {
      return {
        onClick: () => onAction('PRESS', sw.targetId),
      };
    }
    return {
      onPointerDown: (e: ReactPointerEvent<HTMLButtonElement>) => {
        if (e.button !== 0 && e.pointerType === 'mouse') return;
        e.preventDefault();
        const existing = releaseTimersRef.current[sw.targetId];
        if (existing !== null && existing !== undefined) {
          window.clearTimeout(existing);
          releaseTimersRef.current[sw.targetId] = null;
        }
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // ignore synthetic pointer capture errors
        }
        pressStartRef.current[sw.targetId] = performance.now();
        if (!isPressed) onAction('PRESS', sw.targetId);
      },
      onPointerUp: (e: ReactPointerEvent<HTMLButtonElement>) => {
        try {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
          }
        } catch {
          // ignore
        }
        scheduleRelease(sw.targetId);
      },
      onPointerCancel: () => {
        if (isPressed) scheduleRelease(sw.targetId);
      },
      onLostPointerCapture: () => {
        if (isPressed) scheduleRelease(sw.targetId);
      },
      onBlur: () => {
        if (isPressed) scheduleRelease(sw.targetId);
      },
    };
  };

  const activePageId = snapshot?.activePageId ?? config.pages?.[0]?.id;
  const visibleElements = config.elements.filter(
    (el) => !el.pageId || !activePageId || el.pageId === activePageId,
  );
  const activeAlarms = (snapshot?.alarms ?? []).filter((a) => a.active);
  const isQ3MultiPage = config.questionId === 'q3' && (config.pages?.length ?? 0) > 1;

  const beginNumericEdit = (el: HmiNumericInputElement, rawValue: number) => {
    if (!interactive || !powered || !onAction) return;
    const dec = el.decimals ?? 0;
    const initial = dec > 0 ? (rawValue / 10 ** dec).toFixed(dec) : String(rawValue);
    setEditingInputId(el.id);
    setDraftValue(initial);
  };

  const commitNumericEdit = (el: HmiNumericInputElement) => {
    const trimmed = draftValue.trim();
    setEditingInputId(null);
    if (trimmed === '' || !onAction) return;
    const parsedFloat = Number(trimmed);
    if (!Number.isFinite(parsedFloat)) return;
    const dec = el.decimals ?? 0;
    let rawInt = Math.round(parsedFloat * 10 ** dec);
    if (el.min !== undefined) rawInt = Math.max(el.min, rawInt);
    if (el.max !== undefined) rawInt = Math.min(el.max, rawInt);
    onAction('SET_REGISTER', el.targetId, rawInt);
  };

  const handleNumericKeyDown = (
    e: ReactKeyboardEvent<HTMLInputElement>,
    el: HmiNumericInputElement,
  ) => {
    // 邊界防呆 #3：數值輸入完全隔離鍵盤事件，禁止 Backspace/Enter/數字冒泡至外部快捷鍵
    e.stopPropagation();
    if (e.key === 'Enter') {
      e.preventDefault();
      commitNumericEdit(el);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setEditingInputId(null);
    }
  };

  const applyQ3Preset = (presetId: string) => {
    if (!interactive || !powered || !onAction) return;
    const preset = Q3_OFFICIAL_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    for (const [reg, val] of preset.registers) {
      onAction('SET_REGISTER', reg, val);
    }
  };

  return (
    <div className={`hmi-hardware-frame ${powered ? 'is-powered' : 'is-offline'}`}>
      <div className="hmi-frame-top-strip">
        <span className="hmi-frame-brand">
          GOT 7&quot; TOUCH HMI
          {isQ3MultiPage && activePageId && (
            <span className="hmi-frame-page-pill">
              {config.pages?.find((p) => p.id === activePageId)?.title ?? ''}
            </span>
          )}
        </span>

        <div className="hmi-frame-right-tools">
          {isQ3MultiPage && interactive && powered && (
            <div
              className={`hmi-q3-preset-bar ${highlightedTarget === 'HMI_JOG_PARAMS' ? 'is-highlighted' : ''}`}
              role="group"
              aria-label="勞動部官方監評參數速填"
            >
              {Q3_OFFICIAL_PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className="hmi-q3-preset-btn"
                  onClick={() => applyQ3Preset(p.id)}
                  title={`一鍵帶入 108 試題${p.label}速度／位置／停留時間參數`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          )}
          <span className={`hmi-frame-pwr-led ${powered ? 'on' : 'off'}`}>
            {powered ? 'DC 24V ON' : 'OFFLINE'}
          </span>
        </div>
      </div>

      <div
        ref={bezelRef}
        className="hmi-live-bezel"
        style={{ aspectRatio: `${config.width} / ${config.height}` }}
      >
        <div
          className="hmi-live-stage"
          style={{
            width: config.width,
            height: config.height,
            backgroundColor: powered ? (config.backgroundColor ?? '#358999') : '#060a10',
            transform: `scale(${scale})`,
          }}
        >
          {!powered ? (
            <div className="hmi-offline-screen" role="status">
              <IconPower size={44} />
              <strong>HMI 尚未供電（OFFLINE）</strong>
              <span>請確認 NFB ON 且已將外掛 DC 24V POWER 接至 HMI 24V / 0V</span>
            </div>
          ) : (
            <>
              {visibleElements.map((el) => {
                const size = getDefaultElementSize(el);

                if (el.kind === 'TEXT') {
                  const textEl: HmiTextElement = el;
                  return (
                    <div
                      key={textEl.id}
                      className={`hmi-el-text role-${(textEl.role ?? 'LABEL').toLowerCase()}`}
                      style={{
                        left: textEl.x,
                        top: textEl.y,
                        width: size.width,
                        height: size.height,
                        fontSize: textEl.fontSize ?? 16,
                        color: textEl.color ?? '#0f172a',
                      }}
                    >
                      {textEl.text}
                    </div>
                  );
                }

                if (el.kind === 'BIT_LAMP') {
                  const lamp: HmiBitLampElement = el;
                  const st = snapshot?.lamps[lamp.targetId];
                  const active = st?.active ?? false;
                  const tone = st?.color ?? lamp.offColor;
                  const text = st?.text ?? lamp.offText ?? lamp.label;
                  const shape = lamp.shape ?? 'CIRCLE';
                  return (
                    <div
                      key={lamp.id}
                      className={`hmi-el-lamp shape-${shape.toLowerCase()} ${colorClass(tone)} ${active ? 'is-active' : 'is-normal'}`}
                      style={{
                        left: lamp.x,
                        top: lamp.y,
                        width: size.width,
                        height: size.height,
                      }}
                      title={`${lamp.targetId}（監控 ${lamp.device}${lamp.invert ? ' 反相' : ''}）`}
                    >
                      <span className="hmi-lamp-lens">
                        <span className="hmi-lamp-gloss" aria-hidden="true" />
                        <span className="hmi-lamp-text">{text}</span>
                      </span>
                    </div>
                  );
                }

                if (el.kind === 'BIT_SWITCH') {
                  const sw: HmiBitSwitchElement = el;
                  const pressed = snapshot?.switches[sw.targetId] ?? false;
                  const tone = pressed ? sw.onColor : sw.offColor;
                  const shape = sw.shape ?? 'RECT';
                  const hl = matchesHighlightTarget(highlightedTarget, sw.targetId);
                  return (
                    <div
                      key={sw.id}
                      className={`hmi-el-slot ${hl ? 'hw-guide-target-ring is-hmi-hl' : ''}`}
                      style={{
                        left: sw.x,
                        top: sw.y,
                        width: size.width,
                        height: size.height,
                      }}
                    >
                      {hl && highlightHint && (
                        <span className="hmi-guide-callout" role="status">
                          {highlightHint}
                        </span>
                      )}
                      <button
                        type="button"
                        className={`hmi-el-switch shape-${shape.toLowerCase()} ${colorClass(tone)} ${pressed ? 'is-pressed' : ''}`}
                        disabled={!interactive || !powered}
                        aria-pressed={pressed}
                        title={`${sw.label}（寫入 ${sw.device} · ${sw.mode === 'MOMENTARY' ? '觸發型' : '交替型'}）`}
                        {...makeSwitchHandlers(sw, pressed)}
                      >
                        <span className="hmi-sw-label">{sw.label}</span>
                      </button>
                    </div>
                  );
                }

                if (el.kind === 'PAGE_SWITCH') {
                  const ps: HmiPageSwitchElement = el;
                  return (
                    <div
                      key={ps.id}
                      className="hmi-el-slot"
                      style={{
                        left: ps.x,
                        top: ps.y,
                        width: size.width,
                        height: size.height,
                      }}
                    >
                      <button
                        type="button"
                        className="hmi-el-page-switch"
                        disabled={!interactive || !powered}
                        onClick={() => onAction?.('PRESS', ps.targetId)}
                        title={`手動切換至「${ps.label}」`}
                      >
                        {ps.label}
                      </button>
                    </div>
                  );
                }

                if (el.kind === 'NUMERIC_DISPLAY') {
                  const disp: HmiNumericDisplayElement = el;
                  const numSt = snapshot?.numerics?.[disp.targetId];
                  const text = numSt?.formattedText ?? '---';
                  const blinking = numSt?.blinking ?? false;
                  const isModeBadge = disp.displayMap !== undefined;
                  return (
                    <div
                      key={disp.id}
                      className={`hmi-el-num-card is-display ${isModeBadge ? 'is-mode-badge' : ''} ${blinking ? 'is-blinking' : ''}`}
                      style={{
                        left: disp.x,
                        top: disp.y,
                        width: size.width,
                        height: size.height,
                      }}
                      title={`${disp.label}（監控 ${disp.is32Bit ? 'D' : ''}${disp.register}${disp.blinkBit ? ` · 閃爍 ${disp.blinkBit}` : ''}）`}
                    >
                      <span className="hmi-num-caption">{disp.label}</span>
                      <span className="hmi-num-lcd">{text}</span>
                    </div>
                  );
                }

                if (el.kind === 'NUMERIC_INPUT') {
                  const inp: HmiNumericInputElement = el;
                  const numSt = snapshot?.numerics?.[inp.targetId];
                  const rawVal = numSt?.rawValue ?? inp.defaultValue ?? 0;
                  const text = numSt?.formattedText ?? String(rawVal);
                  const blinking = numSt?.blinking ?? false;
                  const isEditing = editingInputId === inp.id;
                  const hl = matchesHighlightTarget(highlightedTarget, inp.targetId);
                  return (
                    <div
                      key={inp.id}
                      className={`hmi-el-num-card is-input ${blinking ? 'is-blinking' : ''} ${isEditing ? 'is-editing' : ''} ${hl ? 'hw-guide-target-ring is-hmi-hl' : ''}`}
                      style={{
                        left: inp.x,
                        top: inp.y,
                        width: size.width,
                        height: size.height,
                      }}
                      onClick={() => {
                        if (!isEditing) beginNumericEdit(inp, rawVal);
                      }}
                      title={`點擊修改 ${inp.label}（寫入 ${inp.register} · 按 Enter 套用、Esc 取消）`}
                    >
                      <span className="hmi-num-caption">{inp.label}</span>
                      {isEditing ? (
                        <input
                          type="text"
                          inputMode="decimal"
                          autoFocus
                          className="hmi-num-inline-input"
                          value={draftValue}
                          aria-label={inp.label}
                          onChange={(e) => setDraftValue(e.target.value)}
                          onKeyDown={(e) => handleNumericKeyDown(e, inp)}
                          onBlur={() => commitNumericEdit(inp)}
                          onClick={(e) => e.stopPropagation()}
                        />
                      ) : (
                        <button
                          type="button"
                          className="hmi-num-lcd is-editable"
                          disabled={!interactive || !powered}
                          onClick={(e) => {
                            e.stopPropagation();
                            beginNumericEdit(inp, rawVal);
                          }}
                        >
                          {text}
                        </button>
                      )}
                    </div>
                  );
                }

                if (el.kind !== 'SELECTOR_3POS') {
                  return null;
                }

                const sel: HmiSelector3PosElement = el;
                const curPos = snapshot?.selectors[sel.targetId] ?? sel.initialPosition;
                const meta =
                  COS1_META.find((m) => m.pos === curPos) ?? COS1_META[0]!;
                const hl = matchesHighlightTarget(highlightedTarget, sel.targetId);
                const cycleNext = () => {
                  if (!interactive || !powered || !onAction) return;
                  const idx = COS1_META.findIndex((m) => m.pos === curPos);
                  const next = COS1_META[(idx + 1) % COS1_META.length]!;
                  onAction('SET_SWITCH', sel.targetId, next.pos);
                };

                return (
                  <div
                    key={sel.id}
                    className={`hmi-el-slot hmi-el-selector-wrap ${hl ? 'hw-guide-target-ring is-hmi-hl' : ''}`}
                    style={{
                      left: sel.x,
                      top: sel.y,
                      width: size.width,
                      height: size.height,
                    }}
                  >
                    {hl && highlightHint && (
                      <span className="hmi-guide-callout" role="status">
                        {highlightHint}
                      </span>
                    )}
                    <button
                      type="button"
                      className="hmi-selector-knob"
                      disabled={!interactive || !powered}
                      onClick={cycleNext}
                      title={`${sel.targetId}：目前 ${meta.shortLabel}（點擊旋鈕循環切換，或點下方 1/0/2 直接定位）`}
                    >
                      <span className="hmi-selector-bezel">
                        <span
                          className="hmi-selector-bar"
                          style={{ transform: `rotate(${meta.angleDeg}deg)` }}
                        />
                      </span>
                    </button>
                    <div className="hmi-selector-detents" role="group" aria-label={`${sel.targetId} 三段切換`}>
                      {COS1_META.map((opt) => (
                        <button
                          key={opt.pos}
                          type="button"
                          disabled={!interactive || !powered}
                          className={`hmi-detent-btn ${curPos === opt.pos ? 'is-active' : ''}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            onAction?.('SET_SWITCH', sel.targetId, opt.pos);
                          }}
                          title={`切換 ${sel.targetId} 至 ${opt.shortLabel}`}
                        >
                          {opt.pos}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}

              {/* 邊界防呆 #3：跨頁浮動紅底警報條（固定於頂部安全區且 pointer-events: none，絕不遮擋下方 JOG+/JOG-） */}
              {activeAlarms.length > 0 && (
                <div
                  className="hmi-alarm-banner-overlay"
                  role="alert"
                  aria-live="assertive"
                >
                  {activeAlarms.map((alm) => (
                    <div key={alm.id} className="hmi-alarm-chip">
                      <IconAlertTriangle size={18} />
                      <strong>{alm.message}</strong>
                      <span className="hmi-alarm-bit">{alm.bit}</span>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
