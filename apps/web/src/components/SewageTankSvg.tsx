import type {
  PhysicalActionType,
  Q6PlantSnapshot,
} from '@laddernet/core-plant';
import { Q6_LEVEL_THRESHOLDS } from '@laddernet/core-plant';
import {
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';

interface SewageTankSvgProps {
  snapshot: Q6PlantSnapshot;
  highlightedTarget?: string | null;
  waterCallout?: ReactNode;
  onAction: (
    action: PhysicalActionType,
    target: string,
    value?: string | boolean | number,
  ) => void;
}

const SENSOR_LEVELS = [
  { id: 'PXS6' as const, code: 6 as const, label: 'S6', pct: Q6_LEVEL_THRESHOLDS.PXS6, desc: '切斷SV' },
  { id: 'PXS5' as const, code: 5 as const, label: 'S5', pct: Q6_LEVEL_THRESHOLDS.PXS5, desc: 'BZ斷續響' },
  { id: 'PXS4' as const, code: 4 as const, label: 'S4', pct: Q6_LEVEL_THRESHOLDS.PXS4, desc: 'M2 100%' },
  { id: 'PXS3' as const, code: 3 as const, label: 'S3', pct: Q6_LEVEL_THRESHOLDS.PXS3, desc: 'M2 40%' },
  { id: 'PXS2' as const, code: 2 as const, label: 'S2', pct: Q6_LEVEL_THRESHOLDS.PXS2, desc: 'M1運轉' },
  { id: 'PXS1' as const, code: 1 as const, label: 'S1', pct: Q6_LEVEL_THRESHOLDS.PXS1, desc: 'M1/M2停' },
] as const;

const SLIDER_TICKS: ReadonlyArray<{
  code: 0 | 1 | 2 | 3 | 4 | 5 | 6;
  label: string;
  pct: number;
  high?: boolean;
}> = [
  { code: 6, label: 'S6', pct: Q6_LEVEL_THRESHOLDS.PXS6, high: true },
  { code: 5, label: 'S5', pct: Q6_LEVEL_THRESHOLDS.PXS5, high: true },
  { code: 4, label: 'S4', pct: Q6_LEVEL_THRESHOLDS.PXS4 },
  { code: 3, label: 'S3', pct: Q6_LEVEL_THRESHOLDS.PXS3 },
  { code: 2, label: 'S2', pct: Q6_LEVEL_THRESHOLDS.PXS2 },
  { code: 1, label: 'S1', pct: Q6_LEVEL_THRESHOLDS.PXS1 },
  { code: 0, label: '0', pct: 5 },
];

/**
 * 01300 第六題「污水池排放控制」放大版官方架構動畫 ＋ 最右側直式上下拖曳水位拉桿：
 * - 左側階梯雙泵（上 M1 3HP 連「緩啟動器」；下 M2 1HP 連「變頻器」；右側「PLC」控制虛線相連）與左側排水槽
 * - 中央污水池、正上方「污水入口」與 SV 電磁閥注入動畫、池中央垂直 0–6「水位訊息」刻度
 * - 右側液位連通導管／斜線浮柱，其右側由下而上垂直對齊 6 顆近接開關 PXS1–PXS6
 * - 最右側緊鄰 PXS1–PXS6 設置 Pointer Events 直式上下拖曳拉桿（支援拖拉與點擊刻度），無舊版 JIG/FLUID 或水平按鍵列
 */
export function SewageTankSvg({
  snapshot,
  highlightedTarget = null,
  waterCallout,
  onAction,
}: SewageTankSvgProps) {
  const { controls, loads, pxsActive } = snapshot;
  const powerOn = controls.nfbOn;
  const svOpen = powerOn && loads.PL3;
  const m1Active = snapshot.m1State !== 'STOP';
  const m1Running = snapshot.m1State === 'RUNNING';
  const m2Active = snapshot.m2SpeedMode !== 'STOP';
  const m2High = snapshot.m2SpeedMode === 'HIGH_100';
  const smcPct = Math.round(snapshot.smcProgress * 100);
  const clampedPct = Math.max(0, Math.min(100, snapshot.waterLevelPct));

  // 污水池繪圖垂直座標系（tankTop=122..waterFloor=242，下方保留 16px 專放「水位訊息」標籤零重疊）
  const tankTop = 122;
  const waterFloor = 242;
  const tankBottom = 258;
  const tankH = waterFloor - tankTop;
  const levelY = (pct: number) => waterFloor - (Math.max(0, Math.min(100, pct)) / 100) * tankH;
  const waterY = levelY(clampedPct);
  const waterH = tankBottom - waterY;

  const isWaterHighlighted = highlightedTarget === 'WATER_LEVEL';
  const cosStateLabel = !powerOn
    ? 'NFB 斷電'
    : controls.pb6EmsLatched
      ? 'EMS 急停'
      : controls.smcOverload || controls.invOverload
        ? '過載跳脫'
        : controls.cosPosition === '0'
          ? 'COS=0 停機 (M8034)'
          : controls.cosPosition === '1'
            ? 'COS=1 手動操作'
            : 'COS=2 自動運轉';
  const stateTone = !powerOn
    ? 'is-poweroff'
    : controls.pb6EmsLatched || controls.smcOverload || controls.invOverload
      ? 'is-danger'
      : controls.cosPosition === '0'
        ? ''
        : controls.cosPosition === '2'
          ? 'is-open'
          : 'is-close';

  // 直式上下拖曳水位拉桿 Pointer Events 狀態
  const trackRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef<boolean>(false);
  const [isDragging, setIsDragging] = useState<boolean>(false);

  const applyPctFromClientY = (clientY: number) => {
    const el = trackRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.height <= 0) return;
    const ratio = (rect.bottom - clientY) / rect.height;
    const nextPct = Math.max(0, Math.min(100, Math.round(ratio * 100)));
    onAction('SET_SWITCH', 'WATER_LEVEL', nextPct);
  };

  const handleTrackPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault();
    draggingRef.current = true;
    setIsDragging(true);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore synthetic events
    }
    applyPctFromClientY(e.clientY);
  };

  const handleTrackPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    e.preventDefault();
    applyPctFromClientY(e.clientY);
  };

  const stopDragging = (e?: ReactPointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    setIsDragging(false);
    if (e) {
      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {
        // ignore
      }
    }
  };

  const handleSliderKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowUp' || e.key === 'ArrowRight') {
      e.preventDefault();
      onAction('SET_SWITCH', 'WATER_LEVEL', Math.min(100, Math.round(clampedPct + 5)));
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') {
      e.preventDefault();
      onAction('SET_SWITCH', 'WATER_LEVEL', Math.max(0, Math.round(clampedPct - 5)));
    } else if (e.key === 'Home') {
      e.preventDefault();
      onAction('SET_SWITCH', 'WATER_LEVEL', 0);
    } else if (e.key === 'End') {
      e.preventDefault();
      onAction('SET_SWITCH', 'WATER_LEVEL', 100);
    }
  };

  const waterFillUrl = clampedPct >= Q6_LEVEL_THRESHOLDS.PXS5 ? 'url(#q6-water-high)' : 'url(#q6-water-normal)';

  return (
    <div className="q6-tank-stage">
      {/* 精簡單行狀態列（僅保留系統標題、模式與水位碼，完全移除舊版 JIG/FLUID 與水平按鍵列） */}
      <div className="q6-tank-telemetry-bar">
        <div className="q6-tank-title-group">
          <strong>污水池排放系統</strong>
          <span className={`q5-state-pill ${stateTone}`}>{cosStateLabel}</span>
          <span className="q5-tele-chip">
            水位碼 <b>{snapshot.waterLevelCode}</b>（{Math.round(clampedPct)}%）
          </span>
        </div>
        {!isWaterHighlighted && (
          <span className="q6-slider-micro-hint">上下拖曳右側拉桿或點擊刻度調整水位</span>
        )}
      </div>

      {/* 主視覺橫排：左側放大版官方系統架構 SVG ＋ 最右側直式上下拖曳水位拉桿 */}
      <div className="q6-tank-visual-row">
        <svg
          viewBox="0 0 980 266"
          className="q6-tank-svg"
          role="img"
          aria-label={`污水池排放系統：水位 ${Math.round(clampedPct)}%（訊息碼 ${snapshot.waterLevelCode}），M1 ${snapshot.m1State}，M2 ${snapshot.m2SpeedMode} (${snapshot.invActualFreqHz.toFixed(1)}Hz)`}
        >
          <defs>
            <linearGradient id="q6-water-normal" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#0ea5e9" stopOpacity="0.88" />
              <stop offset="100%" stopColor="#0c4a6e" stopOpacity="0.96" />
            </linearGradient>
            <linearGradient id="q6-water-high" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#f59e0b" stopOpacity="0.88" />
              <stop offset="100%" stopColor="#92400e" stopOpacity="0.96" />
            </linearGradient>
            <pattern
              id="q6-concrete-hatch"
              width="6"
              height="6"
              patternUnits="userSpaceOnUse"
            >
              <rect width="6" height="6" fill="#1e293b" />
              <circle cx="2" cy="2" r="0.8" fill="#64748b" />
              <circle cx="5" cy="4.5" r="0.8" fill="#475569" />
            </pattern>
            <pattern
              id="q6-column-hatch"
              width="8"
              height="8"
              patternUnits="userSpaceOnUse"
              patternTransform="rotate(45)"
            >
              <rect width="8" height="8" fill="#0f2942" />
              <line x1="0" y1="0" x2="0" y2="8" stroke="#38bdf8" strokeWidth="2.4" strokeOpacity="0.6" />
            </pattern>
            <pattern
              id="q6-column-hatch-high"
              width="8"
              height="8"
              patternUnits="userSpaceOnUse"
              patternTransform="rotate(45)"
            >
              <rect width="8" height="8" fill="#451a03" />
              <line x1="0" y1="0" x2="0" y2="8" stroke="#fbbf24" strokeWidth="2.4" strokeOpacity="0.72" />
            </pattern>
            <marker
              id="q6-arrow-ctrl"
              viewBox="0 0 10 10"
              refX="8"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto-start-reverse"
            >
              <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="#94a3b8" />
            </marker>
            <marker
              id="q6-arrow-ctrl-on"
              viewBox="0 0 10 10"
              refX="8"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto-start-reverse"
            >
              <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="#38bdf8" />
            </marker>
            <clipPath id="q6-tank-inner-clip">
              <rect x="292" y={tankTop} width="368" height={tankBottom - tankTop} />
            </clipPath>
          </defs>

          {/* === 1. 左側排水槽（接收 M1 / M2 倒 U 字出水管） === */}
          <g>
            <rect
              x="14"
              y="186"
              width="154"
              height="70"
              rx="4"
              fill="#07111e"
              stroke="#475569"
              strokeWidth="1.8"
            />
            <rect
              x="16"
              y="222"
              width="150"
              height="32"
              fill={m1Active || m2Active ? 'rgba(14, 165, 233, 0.36)' : 'rgba(30, 58, 95, 0.28)'}
            />
            <line
              x1="16"
              y1="222"
              x2="166"
              y2="222"
              stroke={m1Active || m2Active ? '#38bdf8' : '#334155'}
              strokeWidth="1.6"
            />
            <text x="91" y="246" textAnchor="middle" fill="#94a3b8" fontSize="11" fontWeight="800">
              排水槽（排放口）
            </text>
            {/* 排水管噴流水柱動畫 */}
            {m1Active && (
              <line
                x1="54"
                y1="186"
                x2="54"
                y2="222"
                stroke={m1Running ? '#22c55e' : '#f59e0b'}
                strokeWidth="4.5"
                strokeDasharray="6 4"
                className={`q6-pipe-flow ${m1Running ? '' : 'is-slow'}`}
              />
            )}
            {m2Active && (
              <line
                x1="118"
                y1="186"
                x2="118"
                y2="222"
                stroke={m2High ? '#22c55e' : '#38bdf8'}
                strokeWidth="4.5"
                strokeDasharray="6 4"
                className={`q6-pipe-flow ${m2High ? '' : 'is-slow'}`}
              />
            )}
          </g>

          {/* === 2. 中央污水池槽體（U 形深槽 x=290..662, y=122..256） === */}
          <g>
            {/* 地面／池壁延伸頂線（左至排水槽、中開槽、右接連通導管） */}
            <line x1="14" y1="186" x2="290" y2="186" stroke="#64748b" strokeWidth="2.4" />
            {/* 污水池內腔背景 */}
            <rect
              x="290"
              y={tankTop}
              width="372"
              height={tankBottom - tankTop + 2}
              fill="#070d19"
            />
            {/* 動態液面 */}
            <g clipPath="url(#q6-tank-inner-clip)">
              <rect
                x="292"
                y={waterY}
                width="368"
                height={Math.max(0, waterH)}
                fill={waterFillUrl}
              />
              <line
                x1="292"
                y1={waterY}
                x2="660"
                y2={waterY}
                stroke={clampedPct >= Q6_LEVEL_THRESHOLDS.PXS5 ? '#fde047' : '#7dd3fc'}
                strokeWidth="2.4"
              />
            </g>
            {/* U 形剛性池壁（左壁、底壁、右壁） */}
            <path
              d={`M 290 ${tankTop - 2} L 290 ${tankBottom + 2} L 662 ${tankBottom + 2} L 662 ${tankTop - 2}`}
              fill="none"
              stroke="#94a3b8"
              strokeWidth="2.6"
            />
          </g>

          {/* === 3. M1 (泵) 吸水管與出水管（吸水管直入池底右側 x=362；出水管倒 U 排入左側排水槽 x=54） === */}
          <g>
            {/* M1 吸水管（由池底右側向上直通 M1 右下法蘭） */}
            <path
              d="M 362 246 L 362 36 L 284 36"
              fill="none"
              stroke="#334155"
              strokeWidth="8.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M 362 246 L 362 36 L 284 36"
              fill="none"
              stroke={m1Running ? '#22c55e' : m1Active ? '#f59e0b' : '#1e293b'}
              strokeWidth="4.2"
              strokeDasharray={m1Active ? '9 6' : undefined}
              className={m1Active ? `q6-pipe-flow ${m1Running ? '' : 'is-slow'}` : undefined}
            />
            {/* M1 出水管（倒 U 形由 M1 上方彎向左側排水槽 x=54） */}
            <path
              d="M 244 22 L 244 12 Q 244 8 238 8 L 60 8 Q 54 8 54 14 L 54 186"
              fill="none"
              stroke="#334155"
              strokeWidth="8.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M 244 22 L 244 12 Q 244 8 238 8 L 60 8 Q 54 8 54 14 L 54 186"
              fill="none"
              stroke={m1Running ? '#22c55e' : m1Active ? '#f59e0b' : '#1e293b'}
              strokeWidth="4.2"
              strokeDasharray={m1Active ? '9 6' : undefined}
              className={m1Active ? `q6-pipe-flow ${m1Running ? '' : 'is-slow'}` : undefined}
            />
            {/* 吸/排管方向小箭頭 */}
            <polygon points="362,152 357,162 367,162" fill={m1Active ? '#86efac' : '#64748b'} />
            <polygon points="54,116 49,106 59,106" fill={m1Active ? '#86efac' : '#64748b'} />
          </g>

          {/* === 4. M2 (泵) 吸水管與出水管（吸水管直入池底左側 x=322；出水管倒 U 排入左側排水槽 x=118） === */}
          <g>
            {/* M2 吸水管（緊鄰 M1 吸水管左側，深入池底左側） */}
            <path
              d="M 322 246 L 322 158 L 264 158"
              fill="none"
              stroke="#334155"
              strokeWidth="8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M 322 246 L 322 158 L 264 158"
              fill="none"
              stroke={m2High ? '#22c55e' : m2Active ? '#38bdf8' : '#1e293b'}
              strokeWidth="4"
              strokeDasharray={m2Active ? '9 6' : undefined}
              className={m2Active ? `q6-pipe-flow ${m2High ? '' : 'is-slow'}` : undefined}
            />
            {/* M2 出水管（倒 U 形由 M2 左上彎入左側排水槽 x=118） */}
            <path
              d="M 222 146 L 222 134 Q 222 128 216 128 L 124 128 Q 118 128 118 134 L 118 186"
              fill="none"
              stroke="#334155"
              strokeWidth="8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M 222 146 L 222 134 Q 222 128 216 128 L 124 128 Q 118 128 118 134 L 118 186"
              fill="none"
              stroke={m2High ? '#22c55e' : m2Active ? '#38bdf8' : '#1e293b'}
              strokeWidth="4"
              strokeDasharray={m2Active ? '9 6' : undefined}
              className={m2Active ? `q6-pipe-flow ${m2High ? '' : 'is-slow'}` : undefined}
            />
            <polygon points="322,192 317,202 327,202" fill={m2Active ? '#7dd3fc' : '#64748b'} />
            <polygon points="118,162 113,152 123,152" fill={m2Active ? '#7dd3fc' : '#64748b'} />
          </g>

          {/* === 5. 上方平台 M1 (泵 3HP) 與 下方平台 M2 (泵 1HP) 本體 === */}
          <g>
            {/* M1 混凝土階梯機座 */}
            <rect
              x="212"
              y="56"
              width="86"
              height="10"
              fill="url(#q6-concrete-hatch)"
              stroke="#64748b"
              strokeWidth="1.4"
            />
            <polygon points="240,56 270,56 264,46 246,46" fill="#334155" stroke="#64748b" strokeWidth="1.2" />
            <circle
              cx="255"
              cy="34"
              r="21"
              fill="#0f172a"
              stroke={
                controls.smcOverload
                  ? '#ef4444'
                  : m1Running
                    ? '#22c55e'
                    : m1Active
                      ? '#f59e0b'
                      : '#64748b'
              }
              strokeWidth="2.6"
            />
            <g transform={`translate(255, 34) rotate(${snapshot.m1AngleDeg})`} opacity={m1Active ? 0.45 : 0.2}>
              <line x1="-14" y1="0" x2="14" y2="0" stroke={m1Running ? '#4ade80' : '#fbbf24'} strokeWidth="2.6" />
              <line x1="0" y1="-14" x2="0" y2="14" stroke={m1Running ? '#4ade80' : '#fbbf24'} strokeWidth="2.6" />
            </g>
            <text x="255" y="31" textAnchor="middle" fill="#f8fafc" fontSize="11.5" fontWeight="900" fontFamily="monospace">
              M1
            </text>
            <text x="255" y="44" textAnchor="middle" fill={m1Running ? '#86efac' : m1Active ? '#fde68a' : '#cbd5e1'} fontSize="9.5" fontWeight="800">
              (泵)
            </text>

            {/* M2 混凝土下層平台機座（緊鄰污水池左緣） */}
            <rect
              x="196"
              y="177"
              width="86"
              height="10"
              fill="url(#q6-concrete-hatch)"
              stroke="#64748b"
              strokeWidth="1.4"
            />
            <polygon points="224,177 254,177 248,167 230,167" fill="#334155" stroke="#64748b" strokeWidth="1.2" />
            <circle
              cx="239"
              cy="155"
              r="20"
              fill="#0f172a"
              stroke={
                controls.invOverload
                  ? '#ef4444'
                  : m2High
                    ? '#22c55e'
                    : m2Active
                      ? '#38bdf8'
                      : '#64748b'
              }
              strokeWidth="2.6"
            />
            <g transform={`translate(239, 155) rotate(${snapshot.m2AngleDeg})`} opacity={m2Active ? 0.45 : 0.2}>
              <line x1="-13" y1="0" x2="13" y2="0" stroke={m2High ? '#4ade80' : '#38bdf8'} strokeWidth="2.6" />
              <line x1="0" y1="-13" x2="0" y2="13" stroke={m2High ? '#4ade80' : '#38bdf8'} strokeWidth="2.6" />
            </g>
            <text x="239" y="152" textAnchor="middle" fill="#f8fafc" fontSize="11.5" fontWeight="900" fontFamily="monospace">
              M2
            </text>
            <text x="239" y="165" textAnchor="middle" fill={m2High ? '#86efac' : m2Active ? '#7dd3fc' : '#cbd5e1'} fontSize="9.5" fontWeight="800">
              (泵)
            </text>
          </g>

          {/* === 6. 右側控制架構方塊：緩啟動器 (SMC) ＋ 變頻器 (INV) ＋ PLC 虛線控制連結 === */}
          <g>
            {/* 緩啟動器方塊（M1 右側，附即時 3s 啟動進度與旁路 X7 狀態） */}
            <rect
              x="426"
              y="8"
              width="228"
              height="52"
              rx="6"
              fill="#0d1526"
              stroke={
                controls.smcOverload
                  ? '#ef4444'
                  : m1Running
                    ? '#22c55e'
                    : m1Active
                      ? '#f59e0b'
                      : '#475569'
              }
              strokeWidth="1.8"
            />
            <text x="436" y="24" fill="#f1f5f9" fontSize="11.5" fontWeight="900">
              緩啟動器 (SMC)
            </text>
            <text
              x="644"
              y="24"
              textAnchor="end"
              fill={controls.smcOverload ? '#fca5a5' : snapshot.smcBypassClosed ? '#7dd3fc' : '#94a3b8'}
              fontSize="9.5"
              fontWeight="800"
              fontFamily="monospace"
            >
              {controls.smcOverload ? 'OL 跳脫' : snapshot.smcBypassClosed ? '旁路 X7 ON' : '3s 緩啟'}
            </text>
            {/* 3s 進度條 */}
            <rect x="436" y="31" width="124" height="12" rx="3" fill="#060b14" stroke="#1e293b" strokeWidth="1" />
            <rect
              x="437"
              y="32"
              width={Math.round((122 * smcPct) / 100)}
              height="10"
              rx="2"
              fill={m1Running ? '#22c55e' : '#f59e0b'}
            />
            <text x="498" y="40.5" textAnchor="middle" fill="#f8fafc" fontSize="8.8" fontWeight="900" fontFamily="monospace">
              {smcPct}%
            </text>
            {/* MC1 / R 小燈 */}
            <circle cx="572" cy="37" r="3.5" fill={loads.MC1 ? '#22c55e' : '#334155'} />
            <text x="579" y="40.5" fill={loads.MC1 ? '#86efac' : '#94a3b8'} fontSize="9" fontFamily="monospace">MC1</text>
            <circle cx="614" cy="37" r="3.5" fill={loads.SMC_START ? '#f59e0b' : '#334155'} />
            <text x="621" y="40.5" fill={loads.SMC_START ? '#fde68a' : '#94a3b8'} fontSize="9" fontFamily="monospace">R</text>
            <text x="436" y="54.5" fill="#94a3b8" fontSize="8.8" fontFamily="monospace">
              {m1Running ? 'M1 額定全速運轉' : m1Active ? 'M1 斜坡緩啟動中...' : loads.MC1 ? 'MC1 投入待命' : '待機停止'}
            </text>

            {/* 緩啟動器 ←← M1 控制虛線箭頭 */}
            <line
              x1="426"
              y1="34"
              x2="284"
              y2="34"
              stroke={m1Active ? '#38bdf8' : '#94a3b8'}
              strokeWidth="1.6"
              strokeDasharray="5 4"
              markerEnd={m1Active ? 'url(#q6-arrow-ctrl-on)' : 'url(#q6-arrow-ctrl)'}
            />

            {/* 變頻器方塊（M2 上方，附即時頻率 0.0 / 24.0 / 60.0 Hz 與 FWD/SPS 燈號） */}
            <rect
              x="148"
              y="72"
              width="174"
              height="48"
              rx="6"
              fill="#0d1526"
              stroke={
                controls.invOverload
                  ? '#ef4444'
                  : m2High
                    ? '#22c55e'
                    : m2Active
                      ? '#38bdf8'
                      : '#475569'
              }
              strokeWidth="1.8"
            />
            <text x="157" y="88" fill="#f1f5f9" fontSize="11.5" fontWeight="900">
              變頻器 (INV)
            </text>
            <rect x="242" y="77" width="73" height="21" rx="3" fill="#05080f" stroke="#1e293b" strokeWidth="1" />
            <text
              x="310"
              y="91.5"
              textAnchor="end"
              fill={controls.invOverload ? '#ef4444' : m2Active ? '#fb923c' : '#64748b'}
              fontSize="12.5"
              fontWeight="900"
              fontFamily="monospace"
            >
              {snapshot.invActualFreqHz.toFixed(1)}
              <tspan fontSize="8" fill="#94a3b8">Hz</tspan>
            </text>
            <circle cx="161" cy="108" r="3.5" fill={loads.MC2 ? '#22c55e' : '#334155'} />
            <text x="168" y="111.5" fill={loads.MC2 ? '#86efac' : '#94a3b8'} fontSize="8.8" fontFamily="monospace">MC2</text>
            <circle cx="204" cy="108" r="3.5" fill={loads.INV_FWD ? '#38bdf8' : '#334155'} />
            <text x="211" y="111.5" fill={loads.INV_FWD ? '#7dd3fc' : '#94a3b8'} fontSize="8.8" fontFamily="monospace">FWD</text>
            <circle cx="250" cy="108" r="3.5" fill={loads.INV_SPS ? '#f59e0b' : '#334155'} />
            <text x="257" y="111.5" fill={loads.INV_SPS ? '#fde68a' : '#94a3b8'} fontSize="8.8" fontFamily="monospace">SPS</text>

            {/* 變頻器 ↓ M2 控制虛線箭頭 */}
            <line
              x1="239"
              y1="120"
              x2="239"
              y2="132"
              stroke={m2Active ? '#38bdf8' : '#94a3b8'}
              strokeWidth="1.6"
              strokeDasharray="4 3"
              markerEnd={m2Active ? 'url(#q6-arrow-ctrl-on)' : 'url(#q6-arrow-ctrl)'}
            />

            {/* PLC 核心方塊（位於緩啟動器下方、變頻器右側，分別以虛線連結兩者） */}
            <rect
              x="534"
              y="76"
              width="106"
              height="32"
              rx="5"
              fill="#111c33"
              stroke={powerOn ? '#38bdf8' : '#475569'}
              strokeWidth="1.6"
            />
            <text x="587" y="96" textAnchor="middle" fill="#e2e8f0" fontSize="12" fontWeight="900" fontFamily="monospace">
              PLC
            </text>
            {/* PLC ↑ 緩啟動器 垂直虛線 */}
            <line
              x1="587"
              y1="76"
              x2="587"
              y2="60"
              stroke="#94a3b8"
              strokeWidth="1.5"
              strokeDasharray="4 3"
            />
            {/* PLC ← 變頻器 水平虛線箭頭 */}
            <line
              x1="534"
              y1="92"
              x2="326"
              y2="92"
              stroke="#94a3b8"
              strokeWidth="1.5"
              strokeDasharray="5 4"
              markerEnd="url(#q6-arrow-ctrl)"
            />
          </g>

          {/* === 7. 中央正上方「污水入口」與 SV 電磁閥 === */}
          <g>
            <text x="434" y="84" textAnchor="middle" fill="#cbd5e1" fontSize="10.5" fontWeight="800">
              污水入口
            </text>
            {/* 進水管與閥門符號 SV */}
            <line x1="434" y1="88" x2="434" y2="104" stroke="#64748b" strokeWidth="5.5" />
            <polygon
              points="426,104 442,104 434,112"
              fill={svOpen ? '#0ea5e9' : '#1e293b'}
              stroke={svOpen ? '#7dd3fc' : '#94a3b8'}
              strokeWidth="1.4"
            />
            <polygon
              points="426,120 442,120 434,112"
              fill={svOpen ? '#0ea5e9' : '#1e293b'}
              stroke={svOpen ? '#7dd3fc' : '#94a3b8'}
              strokeWidth="1.4"
            />
            {/* 電磁閥線圈方塊 */}
            <line x1="434" y1="112" x2="448" y2="112" stroke="#94a3b8" strokeWidth="1.5" />
            <rect
              x="448"
              y="104"
              width="28"
              height="16"
              rx="2.5"
              fill={svOpen ? 'rgba(245, 158, 11, 0.28)' : '#0f172a'}
              stroke={svOpen ? '#fbbf24' : '#94a3b8'}
              strokeWidth="1.4"
            />
            <text
              x="462"
              y="115.5"
              textAnchor="middle"
              fill={svOpen ? '#fde68a' : '#cbd5e1'}
              fontSize="9.5"
              fontWeight="900"
              fontFamily="monospace"
            >
              SV
            </text>
            {/* 開閥注水動畫箭頭／水柱 */}
            <line x1="434" y1="120" x2="434" y2="132" stroke={svOpen ? '#38bdf8' : '#475569'} strokeWidth="4.5" />
            {svOpen ? (
              <line
                x1="434"
                y1="132"
                x2="434"
                y2={Math.max(136, waterY)}
                stroke="#38bdf8"
                strokeWidth="5"
                strokeDasharray="7 5"
                className="q6-pipe-flow"
              />
            ) : (
              <polygon points="434,140 429,132 439,132" fill="#475569" />
            )}
          </g>

          {/* === 8. 池內「水位訊息」垂直刻度 (0–6) ＋ 右側液位連通導管／浮柱 ＋ 6 顆近接開關 PXS1–PXS6 === */}
          <g>
            {/* 緊貼污水池右側壁之垂直連通導管／斜線浮柱 */}
            <rect
              x="662"
              y={tankTop - 8}
              width="22"
              height={tankBottom - tankTop + 10}
              fill="#060c18"
              stroke="#94a3b8"
              strokeWidth="2"
            />
            <rect
              x="664"
              y={waterY}
              width="18"
              height={Math.max(0, waterH)}
              fill={
                clampedPct >= Q6_LEVEL_THRESHOLDS.PXS5
                  ? 'url(#q6-column-hatch-high)'
                  : 'url(#q6-column-hatch)'
              }
            />
            <line
              x1="663"
              y1={waterY}
              x2="683"
              y2={waterY}
              stroke={clampedPct >= Q6_LEVEL_THRESHOLDS.PXS5 ? '#fbbf24' : '#38bdf8'}
              strokeWidth="2.8"
            />

            {/* 池中央垂直雙向箭頭軸與底部獨立「水位訊息」標籤（與 0 刻度零重疊） */}
            <line x1="518" y1={tankTop + 4} x2="518" y2={waterFloor + 1} stroke="#475569" strokeWidth="1.2" />
            <text x="518" y={tankBottom - 3} textAnchor="middle" fill="#cbd5e1" fontSize="9.8" fontWeight="800">
              水位訊息
            </text>

            {/* 0 刻度徽章 */}
            {(() => {
              const y0 = levelY(4);
              const isCode0 = snapshot.waterLevelCode === 0;
              return (
                <g>
                  <rect
                    x="507"
                    y={y0 - 7}
                    width="22"
                    height="14"
                    rx="3"
                    fill={isCode0 ? '#0284c7' : '#0f172a'}
                    stroke={isCode0 ? '#7dd3fc' : '#334155'}
                    strokeWidth="1.2"
                  />
                  <text
                    x="518"
                    y={y0 + 3.5}
                    textAnchor="middle"
                    fill={isCode0 ? '#ffffff' : '#94a3b8'}
                    fontSize="9.5"
                    fontWeight="900"
                    fontFamily="monospace"
                  >
                    0
                  </text>
                </g>
              );
            })()}

            {/* S1–S6 水平對齊參考虛線、池內訊息碼方塊與右側 PXS1–PXS6 近接開關符號 */}
            {SENSOR_LEVELS.map((s) => {
              const sy = levelY(s.pct);
              const active = pxsActive[s.id];
              const isCurrentCode = snapshot.waterLevelCode === s.code;
              const isHigh = s.code >= 5;
              const accent = isHigh ? '#fbbf24' : '#22c55e';
              return (
                <g key={s.id}>
                  {/* 貫穿污水池與連通導管對齊近接開關的水平虛線 */}
                  <line
                    x1="292"
                    y1={sy}
                    x2="692"
                    y2={sy}
                    stroke={active ? (isHigh ? 'rgba(251,191,36,0.52)' : 'rgba(56,189,248,0.45)') : 'rgba(148,163,184,0.22)'}
                    strokeWidth="1"
                    strokeDasharray="4 3"
                  />
                  {/* 池內「水位訊息」1–6 數值方塊 */}
                  <rect
                    x="507"
                    y={sy - 7}
                    width="22"
                    height="14"
                    rx="3"
                    fill={isCurrentCode ? (isHigh ? '#d97706' : '#0284c7') : active ? '#1e3a5f' : '#0f172a'}
                    stroke={isCurrentCode ? '#ffffff' : active ? '#38bdf8' : '#334155'}
                    strokeWidth={isCurrentCode ? '1.5' : '1'}
                  />
                  <text
                    x="518"
                    y={sy + 3.5}
                    textAnchor="middle"
                    fill={isCurrentCode || active ? '#ffffff' : '#94a3b8'}
                    fontSize="9.5"
                    fontWeight="900"
                    fontFamily="monospace"
                  >
                    {s.code}
                  </text>

                  {/* 導管右側近接開關本體符號（感應頭貼齊連通導管右壁） */}
                  {highlightedTarget === s.id && (
                    <rect
                      x="682"
                      y={sy - 11}
                      width="288"
                      height="22"
                      rx="6"
                      fill="rgba(251, 191, 36, 0.16)"
                      stroke="#fbbf24"
                      strokeWidth="2"
                      className="tutor-svg-highlight-ring"
                    />
                  )}
                  <rect
                    x="688"
                    y={sy - 4.5}
                    width="20"
                    height="9"
                    rx="2"
                    fill={active ? (isHigh ? '#78350f' : '#064e3b') : '#1e293b'}
                    stroke={highlightedTarget === s.id ? '#fbbf24' : active ? accent : '#64748b'}
                    strokeWidth={highlightedTarget === s.id ? '2.2' : '1.4'}
                  />
                  <circle
                    cx="716"
                    cy={sy}
                    r="4"
                    fill={active ? accent : '#334155'}
                  />

                  {/* PXS 編號、水位階段與動作說明 */}
                  <text
                    x="726"
                    y={sy + 3.5}
                    fill={active ? (isHigh ? '#fde68a' : '#86efac') : '#cbd5e1'}
                    fontSize="10.5"
                    fontWeight="900"
                    fontFamily="monospace"
                  >
                    {s.id}
                  </text>
                  <text
                    x="764"
                    y={sy + 3.5}
                    fill={active ? '#f8fafc' : '#94a3b8'}
                    fontSize="10"
                    fontWeight="700"
                  >
                    ({s.label}) {s.desc}
                  </text>

                  {/* 即時 ON / OFF 狀態燈牌 */}
                  <rect
                    x="924"
                    y={sy - 7.5}
                    width="42"
                    height="15"
                    rx="7.5"
                    fill={active ? (isHigh ? 'rgba(217,119,6,0.34)' : 'rgba(16,185,129,0.28)') : '#0f172a'}
                    stroke={active ? accent : '#334155'}
                    strokeWidth="1.1"
                  />
                  <text
                    x="945"
                    y={sy + 3.2}
                    textAnchor="middle"
                    fill={active ? (isHigh ? '#fef08a' : '#6ee7b7') : '#64748b'}
                    fontSize="9"
                    fontWeight="900"
                    fontFamily="monospace"
                  >
                    {active ? 'ON' : 'OFF'}
                  </text>
                </g>
              );
            })}

            {/* 導管右側上方標題提示 */}
            <text x="692" y="106" fill="#94a3b8" fontSize="10" fontWeight="800">
              近接開關（水位上升對應動作）
            </text>
          </g>
        </svg>

        {/* === 最右側緊鄰 PXS1–PXS6：直式上下拖曳水位拉桿（Pointer Events，支援拖拉與點擊刻度） === */}
        <div
          data-guide-target="WATER_LEVEL"
          className={`q6-vslider-panel ${isWaterHighlighted ? 'hw-guide-target-ring' : ''} ${isDragging ? 'is-dragging' : ''}`}
          aria-label="直式水位拖曳拉桿"
        >
          {waterCallout}
          <div className="q6-vslider-head">
            <span className="q6-vslider-title">水位拉桿</span>
            <strong className={`q6-vslider-readout ${clampedPct >= Q6_LEVEL_THRESHOLDS.PXS5 ? 'is-high' : ''}`}>
              {snapshot.waterLevelCode === 0 ? '0' : `S${snapshot.waterLevelCode}`}
            </strong>
          </div>

          <div className="q6-vslider-body">
            {/* 可拖曳垂直軌道 */}
            <div
              ref={trackRef}
              role="slider"
              tabIndex={0}
              aria-label="調整污水池水位高度"
              aria-orientation="vertical"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(clampedPct)}
              aria-valuetext={`水位碼 ${snapshot.waterLevelCode}（${Math.round(clampedPct)}%）`}
              className="q6-vslider-track"
              onPointerDown={handleTrackPointerDown}
              onPointerMove={handleTrackPointerMove}
              onPointerUp={stopDragging}
              onPointerCancel={stopDragging}
              onLostPointerCapture={stopDragging}
              onKeyDown={handleSliderKeyDown}
            >
              <div className="q6-vslider-rail" aria-hidden="true" />
              <div
                className={`q6-vslider-fill ${clampedPct >= Q6_LEVEL_THRESHOLDS.PXS5 ? 'is-high' : ''}`}
                style={{ height: `${clampedPct}%` }}
                aria-hidden="true"
              />
              <div
                className={`q6-vslider-thumb ${clampedPct >= Q6_LEVEL_THRESHOLDS.PXS5 ? 'is-high' : ''}`}
                style={{ bottom: `${clampedPct}%` }}
                aria-hidden="true"
              >
                <span className="q6-vslider-thumb-grip" />
              </div>
            </div>

            {/* 與軌道 0..S6 垂直對齊之可點擊刻度標籤 */}
            <div className="q6-vslider-ticks" aria-label="水位刻度快選">
              {SLIDER_TICKS.map((t) => {
                const isActive = snapshot.waterLevelCode === t.code;
                return (
                  <button
                    key={t.code}
                    type="button"
                    className={`q6-vslider-tick ${isActive ? 'is-active' : ''} ${t.high ? 'is-high' : ''}`}
                    style={{ bottom: `${t.pct}%` }}
                    onClick={() => onAction('SET_SWITCH', 'WATER_LEVEL', String(t.code))}
                    title={`點擊直接定位水位至 ${t.label}（訊息碼 ${t.code}）`}
                  >
                    {t.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
