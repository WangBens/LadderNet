import type { PhysicalActionType } from '@laddernet/core-plant';
import type {
  HmiBitLampElement,
  HmiBitSwitchElement,
  HmiColor,
  HmiRuntimeSnapshot,
  HmiScreenConfig,
  HmiSelector3PosElement,
  HmiTextElement,
} from '@laddernet/core-plc';
import { IconPower } from '@tabler/icons-react';
import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { getDefaultElementSize } from '../../store/useHmiStore.js';

export type HmiHighlightTarget = 'HMI_PB1' | 'HMI_PB2' | 'HMI_COS1';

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
    value?: string | boolean,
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

function colorClass(c: HmiColor | 'OFF'): string {
  return `tone-${c.toLowerCase()}`;
}

/**
 * 共享 7 吋觸控人機介面即時螢幕（800×480 等比縮放，零裁切）：
 * - 關卡 4（模擬操作台）直接渲染考生於關卡 2 設計的 `hmiConfig`；
 * - 關卡 0（題目動作導覽）渲染官方標準黃金 HMI；
 * - 當外部 DC 24V 未供電或 NFB OFF 時黑屏離線且操作無效。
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

  const isTargetHighlighted = (targetId: string): boolean =>
    highlightedTarget === `HMI_${targetId}`;

  return (
    <div className={`hmi-hardware-frame ${powered ? 'is-powered' : 'is-offline'}`}>
      <div className="hmi-frame-top-strip">
        <span className="hmi-frame-brand">GOT 7&quot; TOUCH HMI</span>
        <span className={`hmi-frame-pwr-led ${powered ? 'on' : 'off'}`}>
          {powered ? 'DC 24V ON' : 'OFFLINE'}
        </span>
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
              {config.elements.map((el) => {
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
                  const hl = isTargetHighlighted(sw.targetId);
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

                if (el.kind !== 'SELECTOR_3POS') {
                  return null;
                }

                const sel: HmiSelector3PosElement = el;
                const curPos = snapshot?.selectors[sel.targetId] ?? sel.initialPosition;
                const meta =
                  COS1_META.find((m) => m.pos === curPos) ?? COS1_META[0]!;
                const hl = isTargetHighlighted(sel.targetId);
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
            </>
          )}
        </div>
      </div>
    </div>
  );
}
