import type { PhysicalActionType } from '@laddernet/core-plant';
import type {
  HmiBitLampElement,
  HmiBitSwitchElement,
  HmiColor,
  HmiRuntimeSnapshot,
  HmiScreenConfig,
  HmiSelector3PosElement,
} from '@laddernet/core-plc';
import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { HMI_CANVAS_HEIGHT, HMI_CANVAS_WIDTH } from '../../store/useHmiStore.js';

interface HmiLiveScreenProps {
  config: HmiScreenConfig;
  snapshot: HmiRuntimeSnapshot | null;
  powered: boolean;
  /** 動作導覽發光框選目標（HMI_PB1 / HMI_PB2 / HMI_COS1） */
  highlightedTarget?: string | null;
  highlightHint?: string | null;
  /** 觸發型按鈕最小有效按壓脈寬（ms，防快速點擊漏掃描，對齊 PlantPanel） */
  minMomentaryPulseMs?: number;
  onAction: (
    action: PhysicalActionType,
    target: string,
    value?: string | boolean,
  ) => void;
}

function hmiColorHex(color: HmiColor | 'OFF' | undefined): string {
  switch (color) {
    case 'RED':
      return '#ef4444';
    case 'GREEN':
      return '#22c55e';
    case 'AMBER':
      return '#f59e0b';
    case 'BLUE':
      return '#3b82f6';
    case 'GRAY':
      return '#64748b';
    default:
      return '#1e293b';
  }
}

/**
 * 共享即時 7 吋 HMI 觸控螢幕（Safeguard #3）：
 * - 以 ResizeObserver 嚴格維持 800×480 等比縮放，內嵌於關卡 4 / 關卡 0 門板零裁切不跑版；
 * - 未獲外掛 DC 24V POWER 供電或 NFB OFF 時真實黑畫面斷電，所有操作無效；
 * - PB1/PB2 觸發型按鈕強制 setPointerCapture ＋ 最少 160ms 保底脈寬防止漏抓上升緣。
 */
export function HmiLiveScreen({
  config,
  snapshot,
  powered,
  highlightedTarget = null,
  highlightHint = null,
  minMomentaryPulseMs = 160,
  onAction,
}: HmiLiveScreenProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState(0.5);
  const [pressedLocal, setPressedLocal] = useState<Record<string, boolean>>({});
  const pressStartRef = useRef<Record<string, number>>({});
  const releaseTimersRef = useRef<Record<string, number>>({});

  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    const updateScale = () => {
      const w = el.clientWidth;
      if (w > 0) {
        setScale(w / HMI_CANVAS_WIDTH);
      }
    };
    updateScale();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => updateScale());
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const timers = releaseTimersRef.current;
    return () => {
      for (const id of Object.values(timers)) {
        window.clearTimeout(id);
      }
    };
  }, []);

  const handleMomentaryDown = (
    e: ReactPointerEvent<HTMLButtonElement>,
    sw: HmiBitSwitchElement,
  ) => {
    if (!powered) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    const pendingTimer = releaseTimersRef.current[sw.targetId];
    if (pendingTimer !== undefined) {
      window.clearTimeout(pendingTimer);
      delete releaseTimersRef.current[sw.targetId];
    }
    pressStartRef.current[sw.targetId] = Date.now();
    setPressedLocal((p) => ({ ...p, [sw.targetId]: true }));
    onAction('PRESS', sw.targetId);
  };

  const handleMomentaryUp = (sw: HmiBitSwitchElement) => {
    if (!powered) return;
    const started = pressStartRef.current[sw.targetId] ?? Date.now();
    const elapsed = Date.now() - started;
    const wait = Math.max(0, minMomentaryPulseMs - elapsed);
    const commitRelease = () => {
      delete releaseTimersRef.current[sw.targetId];
      setPressedLocal((p) => ({ ...p, [sw.targetId]: false }));
      onAction('RELEASE', sw.targetId);
    };
    if (wait === 0) {
      commitRelease();
    } else if (releaseTimersRef.current[sw.targetId] === undefined) {
      releaseTimersRef.current[sw.targetId] = window.setTimeout(commitRelease, wait);
    }
  };

  const handleSelectorClick = (sel: HmiSelector3PosElement, nextPos: string) => {
    if (!powered) return;
    onAction('SET_SWITCH', sel.targetId, nextPos);
  };

  const handleSelectorCycle = (sel: HmiSelector3PosElement) => {
    if (!powered) return;
    const order = sel.positions;
    const current = snapshot?.selectors[sel.targetId] ?? sel.initialPosition;
    const idx = Math.max(0, order.indexOf(current));
    const nextPos = order[(idx + 1) % order.length] ?? order[0]!;
    onAction('SET_SWITCH', sel.targetId, nextPos);
  };

  const bg = powered ? (config.backgroundColor ?? '#358999') : '#06090f';

  return (
    <div className={`hmi-bezel ${powered ? 'is-online' : 'is-offline'}`}>
      <div className="hmi-bezel-top">
        <span className="hmi-bezel-brand">7&quot; TOUCH HMI</span>
        <div className="hmi-bezel-leds">
          <span className={`hmi-bezel-led ${powered ? 'is-pwr-on' : ''}`}>
            PWR
          </span>
          <span className={`hmi-bezel-led ${powered ? 'is-com-on' : ''}`}>
            {powered ? 'RUN' : 'OFFLINE'}
          </span>
        </div>
      </div>

      <div ref={hostRef} className="hmi-screen-viewport">
        <div
          className="hmi-screen-stage"
          style={
            {
              width: `${HMI_CANVAS_WIDTH}px`,
              height: `${HMI_CANVAS_HEIGHT}px`,
              transform: `scale(${scale})`,
              transformOrigin: 'top left',
              background: bg,
            } as CSSProperties
          }
        >
          {!powered ? (
            <div className="hmi-blackout-overlay" role="status">
              <div className="hmi-blackout-badge">NO DC 24V POWER</div>
              <p>HMI 離線斷電（請確認 NFB 送電與外掛 DC 24V POWER 供電）</p>
            </div>
          ) : (
            config.elements.map((el) => {
              if (el.kind === 'TEXT') {
                return (
                  <div
                    key={el.id}
                    className={`hmi-live-text role-${(el.role ?? 'LABEL').toLowerCase()}`}
                    style={{
                      left: el.x,
                      top: el.y,
                      color: el.color ?? '#0b1120',
                      fontSize: `${el.fontSize ?? (el.role === 'TITLE' ? 21 : 15)}px`,
                    }}
                  >
                    {el.text}
                  </div>
                );
              }

              if (el.kind === 'BIT_LAMP') {
                const lamp = el as HmiBitLampElement;
                const rt = snapshot?.lamps[lamp.targetId];
                const isActive = rt?.active === true;
                const colorKey = rt?.color ?? (isActive ? lamp.onColor : lamp.offColor);
                const bgHex = hmiColorHex(colorKey);
                const labelTxt =
                  rt?.text ??
                  (isActive ? lamp.onText ?? lamp.label : lamp.offText ?? lamp.label);
                const w = lamp.width ?? 74;
                const h = lamp.height ?? 74;
                const isRect = lamp.shape === 'RECT';

                return (
                  <div
                    key={el.id}
                    className={`hmi-live-lamp ${isActive ? 'is-active' : 'is-normal'} ${isRect ? 'is-rect' : 'is-circle'}`}
                    style={{
                      left: lamp.x,
                      top: lamp.y,
                      width: w,
                      height: h,
                      background: `radial-gradient(circle at 32% 28%, #ffffff55 0%, ${bgHex} 52%, #00000055 100%)`,
                      boxShadow: isActive
                        ? `0 0 20px ${bgHex}, inset 0 2px 6px rgba(255,255,255,0.45)`
                        : `0 0 8px rgba(34,197,94,0.42), inset 0 2px 5px rgba(255,255,255,0.35)`,
                    }}
                    title={`${lamp.targetId}（${lamp.device}）`}
                  >
                    <span>{labelTxt}</span>
                  </div>
                );
              }

              if (el.kind === 'BIT_SWITCH') {
                const sw = el as HmiBitSwitchElement;
                const isPressed =
                  pressedLocal[sw.targetId] === true ||
                  snapshot?.switches[sw.targetId] === true;
                const bgHex = hmiColorHex(isPressed ? sw.onColor : sw.offColor);
                const isGuideHit = highlightedTarget === `HMI_${sw.targetId}`;
                const w = sw.width ?? 90;
                const h = sw.height ?? 48;

                return (
                  <div
                    key={el.id}
                    className={`hmi-live-switch-wrap ${isGuideHit ? 'is-guide-target' : ''}`}
                    style={{ left: sw.x, top: sw.y, width: w, height: h }}
                  >
                    {isGuideHit && highlightHint && (
                      <span className="hmi-guide-hint">{highlightHint}</span>
                    )}
                    <button
                      type="button"
                      className={`hmi-live-switch ${isPressed ? 'is-pressed' : ''}`}
                      style={{
                        background: bgHex,
                        borderRadius: sw.shape === 'CIRCLE' ? '999px' : '8px',
                      }}
                      onPointerDown={(e) => {
                        if (sw.mode === 'TOGGLE') {
                          e.currentTarget.setPointerCapture?.(e.pointerId);
                          onAction('PRESS', sw.targetId);
                        } else {
                          handleMomentaryDown(e, sw);
                        }
                      }}
                      onPointerUp={() => {
                        if (sw.mode === 'MOMENTARY') handleMomentaryUp(sw);
                      }}
                      onPointerCancel={() => {
                        if (sw.mode === 'MOMENTARY') handleMomentaryUp(sw);
                      }}
                      title={`${sw.targetId}（寫入 ${sw.device}）`}
                    >
                      {sw.label}
                    </button>
                  </div>
                );
              }

              // SELECTOR_3POS (COS1)
              const sel = el as HmiSelector3PosElement;
              const curPos = snapshot?.selectors[sel.targetId] ?? sel.initialPosition;
              const angle = curPos === '1' ? -42 : curPos === '2' ? 42 : 0;
              const isGuideHit = highlightedTarget === `HMI_${sel.targetId}`;
              const w = sel.width ?? 112;
              const h = sel.height ?? 112;

              return (
                <div
                  key={el.id}
                  className={`hmi-live-selector-wrap ${isGuideHit ? 'is-guide-target' : ''}`}
                  style={{ left: sel.x, top: sel.y, width: w, height: h }}
                >
                  {isGuideHit && highlightHint && (
                    <span className="hmi-guide-hint">{highlightHint}</span>
                  )}
                  <div className="hmi-sel-pos-row">
                    {sel.positions.map((posKey) => (
                      <button
                        key={posKey}
                        type="button"
                        className={`hmi-sel-pos-btn ${curPos === posKey ? 'is-active' : ''}`}
                        onClick={() => handleSelectorClick(sel, posKey)}
                        title={`切換 ${sel.targetId} 至段位 ${posKey}`}
                      >
                        {posKey}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    className="hmi-sel-dial"
                    onClick={() => handleSelectorCycle(sel)}
                    aria-label={`切換 ${sel.targetId} 三段開關（目前位置 ${curPos}）`}
                    title={`點擊輪切 ${sel.targetId}（目前：${curPos}）`}
                  >
                    <span
                      className="hmi-sel-pointer"
                      style={{ transform: `rotate(${angle}deg)` }}
                    />
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
