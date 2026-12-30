import type { PhysicalActionType, Q3PlantSnapshot } from '@laddernet/core-plant';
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
import { IconPower } from '@tabler/icons-react';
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
  /** Phase 5.3：第 3 題滑台即時快照，供圖三經典「位置設定」畫面內嵌縮小版滑台連動動畫 */
  q3Slide?: Q3PlantSnapshot['slide'] | null;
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

const Q3_GREEN_LED_TARGETS = new Set([
  'D124',
  'D120',
  'D121',
  'D122',
  'D123',
  'DD104',
  'DD106',
  'D110',
]);
const Q3_RED_LED_TARGETS = new Set([
  'D135',
  'D136',
  'D137',
  'D138',
  'D141',
  'D142',
  'D143',
  'D100',
  'D102',
  'D108',
]);

function formatQ3ClassicNumber(
  rawValue: number,
  decimals: number | undefined,
): string {
  const dec = decimals ?? 0;
  return dec > 0 ? (rawValue / 10 ** dec).toFixed(dec) : String(rawValue);
}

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

const MINI_RULER_TICKS = [0, 40, 80, 120, 160, 200, 240, 280, 320] as const;

/**
 * 108 官方圖三 HMI 中央內嵌即時連動圖：
 * 灰色伺服馬達 ＋ 黃色聯軸器 ＋ 亮橘色螺旋紋滾珠螺桿 ＋ 紅箭頭白滑台 ＋ 白色刻度尺。
 */
function Q3HmiEmbeddedSlideSvg({ slide }: { slide: Q3PlantSnapshot['slide'] }) {
  const trackX0 = 158;
  const trackX1 = 618;
  const ratio = Math.max(0, Math.min(1, (slide.positionMm + 25) / 355));
  const carriageX = trackX0 + ratio * (trackX1 - trackX0);
  const threadOffset = ((slide.screwAngleDeg % 360) / 360) * 12;

  const mmToX = (mm: number) =>
    trackX0 + Math.max(0, Math.min(1, (mm + 25) / 355)) * (trackX1 - trackX0);

  return (
    <svg
      viewBox="0 0 640 132"
      className="hmi-q3-embedded-slide"
      aria-label={`HMI 內嵌滑台連動圖：${slide.positionMm.toFixed(1)} mm`}
    >
      <defs>
        <pattern
          id="hmiOrangeScrew"
          width="12"
          height="12"
          patternUnits="userSpaceOnUse"
          patternTransform={`translate(${threadOffset.toFixed(1)}, 0)`}
        >
          <rect width="12" height="12" fill="#f97316" />
          <line x1="0" y1="0" x2="6" y2="12" stroke="#ffedd5" strokeWidth="1.8" />
          <line x1="6" y1="0" x2="12" y2="12" stroke="#431407" strokeWidth="2.1" />
        </pattern>
      </defs>

      {/* 上方白色刻度尺（對齊圖三） */}
      <line x1={trackX0} y1="16" x2={trackX1} y2="16" stroke="#e2e8f0" strokeWidth="2" />
      {MINI_RULER_TICKS.map((mm) => {
        const tx = mmToX(mm);
        return (
          <g key={mm} transform={`translate(${tx.toFixed(1)}, 16)`}>
            <line x1="0" y1="0" x2="0" y2="11" stroke="#f8fafc" strokeWidth="1.8" />
            <text
              x="0"
              y="26"
              textAnchor="middle"
              fill="#f8fafc"
              fontSize="13"
              fontWeight="800"
              fontFamily="monospace"
            >
              {mm}
            </text>
          </g>
        );
      })}
      <text x="636" y="42" textAnchor="end" fill="#e0f2fe" fontSize="11.5" fontWeight="800">
        mm
      </text>

      {/* 亮橘色滾珠螺桿 */}
      <rect
        x="148"
        y="74"
        width="484"
        height="16"
        rx="2"
        fill="url(#hmiOrangeScrew)"
        stroke="#431407"
        strokeWidth="1.6"
      />

      {/* 左側經典灰黑伺服馬達（對齊圖三肋條外型與下方電纜） */}
      <rect x="24" y="106" width="12" height="22" fill="#4b5563" stroke="#111827" strokeWidth="1.6" />
      <rect x="10" y="40" width="84" height="68" rx="2" fill="#7c8594" stroke="#111827" strokeWidth="2" />
      <line x1="34" y1="40" x2="34" y2="108" stroke="#1f2937" strokeWidth="1.8" />
      <line x1="58" y1="40" x2="58" y2="108" stroke="#1f2937" strokeWidth="1.8" />
      <line x1="10" y1="54" x2="94" y2="54" stroke="#1f2937" strokeWidth="1.6" />
      <line x1="10" y1="94" x2="94" y2="94" stroke="#1f2937" strokeWidth="1.6" />
      <rect x="94" y="75" width="14" height="14" fill="#9ca3af" stroke="#111827" strokeWidth="1.6" />

      {/* 黃色聯軸器（對齊圖三） */}
      <rect x="108" y="64" width="38" height="36" rx="2" fill="#facc15" stroke="#111827" strokeWidth="2" />
      <rect x="122" y="64" width="10" height="36" fill="#374151" stroke="#111827" strokeWidth="1.4" />
      <circle cx="115" cy="73" r="2.5" fill="#111827" />
      <circle cx="139" cy="91" r="2.5" fill="#111827" />

      {/* 白色滑台 ＋ 紅色向上箭頭（對齊圖三即時移動） */}
      <g transform={`translate(${carriageX.toFixed(1)}, 50)`}>
        <rect
          x="-15"
          y="0"
          width="30"
          height="50"
          rx="2"
          fill="#ffffff"
          stroke={slide.lslActive || slide.lsrActive ? '#dc2626' : '#111827'}
          strokeWidth="2.2"
        />
        <line x1="-15" y1="16" x2="15" y2="16" stroke="#111827" strokeWidth="1.5" />
        <polygon points="0,3 -9,13 9,13" fill="#dc2626" />
      </g>

  // 極限／原點底部微指示
      <circle cx={mmToX(-20)} cy="108" r="5" fill={slide.lslActive ? '#ef4444' : '#1e3a5f'} stroke="#f8fafc" strokeWidth="1.4" />
      <circle cx={mmToX(0)} cy="108" r="5" fill={slide.dogActive ? '#facc15' : '#1e3a5f'} stroke="#f8fafc" strokeWidth="1.4" />
      <circle cx={mmToX(320)} cy="108" r="5" fill={slide.lsrActive ? '#ef4444' : '#1e3a5f'} stroke="#f8fafc" strokeWidth="1.4" />
    </svg>
  );
}

/**
 * 108 第四題官方圖 4-7 中央嵌入式藍色圓柱錐底「粉料儲料桶」示意圖：
 * 精準對齊 builtin-hmi.json 的 q4_lt1_lamp (y=140)、q4_lt2_lamp (y=212)、q4_lt3_lamp (y=284)，
 * 左側標示 LT1 / LT2 / LT3 位準感測器方塊與標記，下方繪製圓錐排料斗。
 */
function Q4HmiEmbeddedSiloSvg({
  lt1On,
  lt2On,
  lt3On,
}: {
  lt1On: boolean;
  lt2On: boolean;
  lt3On: boolean;
}) {
  return (
    <svg
      viewBox="0 0 320 356"
      className="hmi-q4-embedded-silo"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="q4HmiSiloBody" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#3557a8" />
          <stop offset="32%" stopColor="#5b7ed1" />
          <stop offset="68%" stopColor="#4669bf" />
          <stop offset="100%" stopColor="#284388" />
        </linearGradient>
        <linearGradient id="q4HmiSiloTop" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#698ce0" />
          <stop offset="100%" stopColor="#3b5db3" />
        </linearGradient>
      </defs>

      {/* 圓柱筒身與圓錐料斗外殼 */}
      <path
        d="M 68 42 L 68 274 L 166 346 L 264 274 L 264 42 Z"
        fill="url(#q4HmiSiloBody)"
        stroke="#0f172a"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
      {/* 三段水平分隔線 */}
      <line x1="68" y1="124" x2="264" y2="124" stroke="#1e293b" strokeWidth="1.8" />
      <line x1="68" y1="196" x2="264" y2="196" stroke="#1e293b" strokeWidth="1.8" />
      <line x1="68" y1="274" x2="264" y2="274" stroke="#0f172a" strokeWidth="2.2" />

      {/* 頂部橢圓桶蓋 */}
      <ellipse
        cx="166"
        cy="42"
        rx="98"
        ry="24"
        fill="url(#q4HmiSiloTop)"
        stroke="#0f172a"
        strokeWidth="2.5"
      />

      {/* 左側 LT1 / LT2 / LT3 位準偵測器接頭與文字 */}
      {(
        [
          { label: 'LT1', cy: 88, on: lt1On },
          { label: 'LT2', cy: 160, on: lt2On },
          { label: 'LT3', cy: 232, on: lt3On },
        ] as const
      ).map((s) => (
        <g key={s.label}>
          <rect
            x="48"
            y={s.cy - 9}
            width="20"
            height="18"
            rx="2"
            fill={s.on ? '#16a34a' : '#1e293b'}
            stroke="#0f172a"
            strokeWidth="2"
          />
          <text
            x="40"
            y={s.cy + 6}
            textAnchor="end"
            fill="#0b1726"
            fontSize="19"
            fontWeight="900"
            fontFamily="monospace"
          >
            {s.label}
          </text>
        </g>
      ))}
    </svg>
  );
}

/**
 * 共享 7 吋觸控人機介面即時螢幕（800×480 等比縮放，零裁切）：
 * - 完整支援第 2 題自繪單頁 HMI 與第 3 題「圖三經典藍底黑框綠/紅 LED ＋ 內嵌滑台圖 ＋ 白底紅頭警報視窗」雙頁 HMI；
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
  q3Slide = null,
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
  const isQ3Classic = config.questionId === 'q3';
  const isQ4Classic = config.questionId === 'q4';
  const isQ3MultiPage = isQ3Classic && (config.pages?.length ?? 0) > 1;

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
    // 數值輸入完全隔離鍵盤事件，禁止 Backspace/Enter/數字冒泡至外部快捷鍵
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
    <div
      className={`hmi-hardware-frame ${powered ? 'is-powered' : 'is-offline'} ${isQ3Classic ? 'is-q3-classic' : ''} ${isQ4Classic ? 'is-q4-classic' : ''}`}
    >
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
            {powered ? 'DC 24V ON' : 'STANDBY'}
          </span>
        </div>
      </div>

      <div
        ref={bezelRef}
        className="hmi-live-bezel"
        style={{ aspectRatio: `${config.width} / ${config.height}` }}
      >
        <div
          className={`hmi-live-stage ${isQ3Classic ? 'is-q3-classic-stage' : ''} ${isQ4Classic ? 'is-q4-classic-stage' : ''}`}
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
              {/* 圖三經典「位置設定」畫面中央內嵌縮小版即時滑台連動圖 */}
              {isQ3Classic && activePageId === 'pos_setup' && q3Slide && (
                <div className="hmi-q3-embedded-slide-wrap">
                  <Q3HmiEmbeddedSlideSvg slide={q3Slide} />
                </div>
              )}

              {/* 圖 4-7 經典第四題畫面中央嵌入式圓柱錐底粉料儲料桶 */}
              {isQ4Classic && (
                <div className="hmi-q4-embedded-silo-wrap">
                  <Q4HmiEmbeddedSiloSvg
                    lt1On={snapshot?.lamps.LT1?.active ?? false}
                    lt2On={snapshot?.lamps.LT2?.active ?? false}
                    lt3On={snapshot?.lamps.LT3?.active ?? false}
                  />
                </div>
              )}

              {visibleElements.map((el) => {
                const size = getDefaultElementSize(el);

                if (el.kind === 'TEXT') {
                  const textEl: HmiTextElement = el;
                  const isClassicBadge = isQ3Classic && textEl.id.endsWith('_badge');
                  return (
                    <div
                      key={textEl.id}
                      className={`hmi-el-text role-${(textEl.role ?? 'LABEL').toLowerCase()} ${
                        isClassicBadge ? 'is-q3-page-badge' : ''
                      }`}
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
                        className={`hmi-el-switch ${isQ3Classic ? 'is-q3-classic-btn' : ''} shape-${shape.toLowerCase()} ${colorClass(tone)} ${pressed ? 'is-pressed' : ''}`}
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
                        className={`hmi-el-page-switch ${isQ3Classic ? 'is-q3-classic-page' : ''}`}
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
                  const isModeBadge = disp.displayMap !== undefined;
                  const text = isModeBadge
                    ? (numSt?.formattedText ?? '---')
                    : (isQ3Classic || isQ4Classic) && numSt
                      ? formatQ3ClassicNumber(numSt.rawValue, disp.decimals)
                      : (numSt?.formattedText ?? '---');
                  const blinking = numSt?.blinking ?? false;
                  const ledTone =
                    isQ4Classic
                      ? 'is-led-green is-q4-led'
                      : isQ3Classic && !isModeBadge
                        ? Q3_GREEN_LED_TARGETS.has(disp.targetId)
                          ? 'is-led-green'
                          : 'is-led-red'
                        : '';
                  return (
                    <div
                      key={disp.id}
                      className={`hmi-el-num-card is-display ${isModeBadge ? 'is-mode-badge' : ''} ${ledTone} ${blinking ? 'is-blinking' : ''}`}
                      style={{
                        left: disp.x,
                        top: disp.y,
                        width: size.width,
                        height: size.height,
                      }}
                      title={`${disp.label || disp.targetId}（監控 ${disp.is32Bit ? 'D' : ''}${disp.register}${disp.unit ? ` ${disp.unit}` : ''}${disp.blinkBit ? ` · 閃爍 ${disp.blinkBit}` : ''}）`}
                    >
                      {!isQ4Classic && disp.label && (
                        <span className="hmi-num-caption">{disp.label}</span>
                      )}
                      <span className="hmi-num-lcd">{text}</span>
                      {isQ4Classic && disp.unit === '秒' && (
                        <span className="hmi-q4-sec-unit" aria-hidden="true">
                          秒
                        </span>
                      )}
                    </div>
                  );
                }

                if (el.kind === 'NUMERIC_INPUT') {
                  const inp: HmiNumericInputElement = el;
                  const numSt = snapshot?.numerics?.[inp.targetId];
                  const rawVal = numSt?.rawValue ?? inp.defaultValue ?? 0;
                  const text = isQ3Classic
                    ? formatQ3ClassicNumber(rawVal, inp.decimals)
                    : (numSt?.formattedText ?? String(rawVal));
                  const blinking = numSt?.blinking ?? false;
                  const isEditing = editingInputId === inp.id;
                  const hl = matchesHighlightTarget(highlightedTarget, inp.targetId);
                  const ledTone = isQ3Classic
                    ? Q3_GREEN_LED_TARGETS.has(inp.targetId)
                      ? 'is-led-green'
                      : Q3_RED_LED_TARGETS.has(inp.targetId)
                        ? 'is-led-red'
                        : 'is-led-red'
                    : '';
                  return (
                    <div
                      key={inp.id}
                      className={`hmi-el-num-card is-input ${ledTone} ${blinking ? 'is-blinking' : ''} ${isEditing ? 'is-editing' : ''} ${hl ? 'hw-guide-target-ring is-hmi-hl' : ''}`}
                      style={{
                        left: inp.x,
                        top: inp.y,
                        width: size.width,
                        height: size.height,
                      }}
                      onClick={() => {
                        if (!isEditing) beginNumericEdit(inp, rawVal);
                      }}
                      title={`點擊修改 ${inp.label}（寫入 ${inp.register}${inp.unit ? ` ${inp.unit}` : ''} · 按 Enter 套用、Esc 取消）`}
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
                    <div
                      className="hmi-selector-detents"
                      role="group"
                      aria-label={`${sel.targetId} 三段切換`}
                    >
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

              {/* 跨頁警報視窗（圖三白底紅頭黑字，固定於中左區且 pointer-events: none，絕不遮擋右側 JOG+/JOG-） */}
              {activeAlarms.length > 0 && (
                <div
                  className={`hmi-alarm-banner-overlay ${isQ3Classic ? 'is-classic-dialog' : ''}`}
                  role="alert"
                  aria-live="assertive"
                >
                  {activeAlarms.map((alm) => (
                    <div key={alm.id} className="hmi-classic-alarm-box">
                      <div className="hmi-classic-alarm-head">警報視窗</div>
                      <div className="hmi-classic-alarm-body">{alm.message}</div>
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
