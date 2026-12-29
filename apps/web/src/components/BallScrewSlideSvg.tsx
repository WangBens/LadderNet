import type { Q3PlantSnapshot } from '@laddernet/core-plant';
import { toInt16, type PlcMemory } from '@laddernet/core-plc';

interface BallScrewSlideSvgProps {
  snapshot: Q3PlantSnapshot;
  plcMemory: PlcMemory | null;
  pulseAxis?: 1 | 2 | null;
}

const MIN_MM = -25;
const MAX_MM = 330;
const TRACK_X0 = 132;
const TRACK_X1 = 876;

function mmToSvgX(mm: number): number {
  const ratio = (mm - MIN_MM) / (MAX_MM - MIN_MM);
  const clamped = Math.max(0, Math.min(1, ratio));
  return TRACK_X0 + clamped * (TRACK_X1 - TRACK_X0);
}

function readSigned32(mem: PlcMemory | null, base: number): number {
  if (!mem) return 0;
  const lo = (mem.D[base] ?? 0) & 0xffff;
  const hi = (mem.D[base + 1] ?? 0) & 0xffff;
  return (lo | (hi << 16)) | 0;
}

const RULER_TICKS = [-20, 0, 40, 80, 120, 160, 200, 240, 280, 320] as const;

/**
 * 01300 第三題全寬滾珠螺桿伺服定位滑台 SVG 動畫（-25 ～ +330 mm）：
 * - 左側 AC 伺服馬達、聯軸器與依 screwAngleDeg 旋轉的滾珠螺桿螺旋紋；
 * - 滑台載台、DOG 原點感測器 (0..4 mm)、LSL (-20 mm) 與 LSR (+320 mm) 槽型光電 LED；
 * - 即時投影教導位置 A/B/C/D（讀取 D120–D123 並連動 M190–M193 1Hz 閃爍）；
 * - 右上方即時顯示 mm、rpm、方向與軸脈波計數器（D8350 / D8340）。
 */
export function BallScrewSlideSvg({
  snapshot,
  plcMemory,
  pulseAxis = 2,
}: BallScrewSlideSvgProps) {
  const { slide, loads } = snapshot;
  const carriageX = mmToSvgX(slide.positionMm);
  const lslX = mmToSvgX(-20);
  const dogX = mmToSvgX(2);
  const lsrX = mmToSvgX(320);

  const pulseRegBase = pulseAxis === 1 ? 8340 : 8350;
  const pulseCount = readSigned32(plcMemory, pulseRegBase);

  const taughtMarkers = [
    {
      id: 'A',
      mm: plcMemory ? toInt16(plcMemory.D[120] ?? 0) / 10 : 0,
      blink: Boolean(plcMemory?.M[190]),
      show: true,
    },
    {
      id: 'B',
      mm: plcMemory ? toInt16(plcMemory.D[121] ?? 0) / 10 : 0,
      blink: Boolean(plcMemory?.M[191]),
      show: (plcMemory?.D[121] ?? 0) > 0,
    },
    {
      id: 'C',
      mm: plcMemory ? toInt16(plcMemory.D[122] ?? 0) / 10 : 0,
      blink: Boolean(plcMemory?.M[192]),
      show: (plcMemory?.D[122] ?? 0) > 0,
    },
    {
      id: 'D',
      mm: plcMemory ? toInt16(plcMemory.D[123] ?? 0) / 10 : 0,
      blink: Boolean(plcMemory?.M[193]),
      show: (plcMemory?.D[123] ?? 0) > 0,
    },
  ];

  const threadOffset = ((slide.screwAngleDeg % 360) / 360) * 14;
  const dirLabel =
    slide.direction === 'RIGHT'
      ? '▶ 右行 (+)'
      : slide.direction === 'LEFT'
        ? '◀ 左行 (-)'
        : '■ 停止';

  return (
    <div className="q3-slide-stage" aria-label="滾珠螺桿伺服滑台即時定位動畫">
      <div className="q3-slide-telemetry-bar">
        <div className="q3-slide-title-group">
          <strong>伺服定位滑台（10 mm/rev · 2000 p/rev）</strong>
          <span className={`q3-slide-dir-pill is-${slide.direction.toLowerCase()}`}>
            {dirLabel}
          </span>
        </div>
        <div className="q3-slide-readouts">
          <span className="q3-readout-chip is-pos">
            位置 <strong>{slide.positionMm.toFixed(1)}</strong> mm
          </span>
          <span className="q3-readout-chip is-rpm">
            轉速 <strong>{Math.round(slide.rpm)}</strong> rpm
          </span>
          <span className="q3-readout-chip">
            D{pulseRegBase} <strong>{pulseCount}</strong> p
          </span>
          <span className={`q3-readout-chip ${loads.MC1 && slide.servoReady ? 'is-ready' : 'is-off'}`}>
            {slide.servoReady ? 'RDY ON' : loads.MC1 ? 'MC1 ON' : 'SERVO OFF'}
          </span>
        </div>
      </div>

      <svg
        viewBox="0 0 920 156"
        className="q3-slide-svg"
        role="img"
        aria-label={`滑台目前位置 ${slide.positionMm.toFixed(1)} mm`}
      >
        <defs>
          <pattern
            id="ballScrewThreads"
            width="14"
            height="14"
            patternUnits="userSpaceOnUse"
            patternTransform={`translate(${threadOffset.toFixed(2)}, 0)`}
          >
            <rect width="14" height="14" fill="#64748b" />
            <line x1="0" y1="0" x2="7" y2="14" stroke="#cbd5e1" strokeWidth="2.4" />
            <line x1="7" y1="0" x2="14" y2="14" stroke="#334155" strokeWidth="2.4" />
          </pattern>
          <linearGradient id="railMetal" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#334155" />
            <stop offset="50%" stopColor="#1e293b" />
            <stop offset="100%" stopColor="#0f172a" />
          </linearGradient>
        </defs>

        {/* 基座導軌床台 */}
        <rect x="108" y="88" width="796" height="22" rx="4" fill="url(#railMetal)" stroke="#475569" strokeWidth="1.5" />
        {/* 滾珠螺桿軸心與動態螺紋 */}
        <rect x="106" y="71" width="788" height="12" rx="3" fill="url(#ballScrewThreads)" stroke="#475569" strokeWidth="1" />
        {/* 左端軸承座 ＋ 右端軸承座 */}
        <rect x="104" y="60" width="16" height="44" rx="2" fill="#475569" stroke="#94a3b8" strokeWidth="1.2" />
        <rect x="886" y="60" width="16" height="44" rx="2" fill="#475569" stroke="#94a3b8" strokeWidth="1.2" />

        {/* 左側 AC 伺服馬達本體 ＋ 聯軸器 */}
        <rect x="12" y="48" width="72" height="58" rx="6" fill="#1e293b" stroke={slide.servoReady ? '#22c55e' : '#64748b'} strokeWidth="2" />
        <line x1="22" y1="56" x2="72" y2="56" stroke="#334155" strokeWidth="2" />
        <line x1="22" y1="98" x2="72" y2="98" stroke="#334155" strokeWidth="2" />
        <text x="48" y="74" textAnchor="middle" fill="#e2e8f0" fontSize="11" fontWeight="900" fontFamily="monospace">
          SERVO
        </text>
        <text x="48" y="88" textAnchor="middle" fill={slide.servoReady ? '#6ee7b7' : '#94a3b8'} fontSize="9.5" fontWeight="800" fontFamily="monospace">
          {slide.servoReady ? 'READY' : 'OFF'}
        </text>
        {/* 聯軸器 */}
        <rect x="84" y="68" width="20" height="18" rx="3" fill="#0ea5e9" stroke="#bae6fd" strokeWidth="1.2" />
        <line
          x1="94"
          y1="68"
          x2="94"
          y2="86"
          stroke="#082f49"
          strokeWidth="2.5"
          strokeDasharray={slide.direction !== 'STOP' ? '3 2' : undefined}
        />

        {/* 教導點位旗標 A / B / C / D（讀取 D120–D123 與 M190–M193 1Hz 閃爍） */}
        {taughtMarkers.map((mk) => {
          if (!mk.show) return null;
          const mx = mmToSvgX(mk.mm);
          return (
            <g key={mk.id} transform={`translate(${mx.toFixed(1)}, 14)`}>
              <line x1="0" y1="18" x2="0" y2="42" stroke={mk.blink ? '#f59e0b' : '#38bdf8'} strokeWidth="1.5" strokeDasharray="3 2" />
              <rect
                x="-19"
                y="0"
                width="38"
                height="18"
                rx="4"
                fill={mk.blink ? '#f59e0b' : '#0f172a'}
                stroke={mk.blink ? '#fef08a' : '#38bdf8'}
                strokeWidth="1.4"
              />
              <text
                x="0"
                y="12.5"
                textAnchor="middle"
                fill={mk.blink ? '#090e1a' : '#bae6fd'}
                fontSize="10"
                fontWeight="900"
                fontFamily="monospace"
              >
                {mk.id}:{Math.round(mk.mm)}
              </text>
            </g>
          );
        })}

        {/* 槽型光電感測器：LSL (-20mm) / DOG (0..4mm) / LSR (+320mm) */}
        {[
          { id: 'LSL', x: lslX, active: slide.lslActive, tone: '#ef4444', sub: '-20' },
          { id: 'DOG', x: dogX, active: slide.dogActive, tone: '#f59e0b', sub: '0' },
          { id: 'LSR', x: lsrX, active: slide.lsrActive, tone: '#ef4444', sub: '320' },
        ].map((s) => (
          <g key={s.id} transform={`translate(${s.x.toFixed(1)}, 108)`}>
            <rect
              x="-14"
              y="0"
              width="28"
              height="18"
              rx="3"
              fill={s.active ? s.tone : '#1e293b'}
              stroke={s.active ? '#ffffff' : '#64748b'}
              strokeWidth="1.3"
            />
            <text
              x="0"
              y="12.5"
              textAnchor="middle"
              fill={s.active ? '#ffffff' : '#cbd5e1'}
              fontSize="9.5"
              fontWeight="900"
              fontFamily="monospace"
            >
              {s.id}
            </text>
          </g>
        ))}

        {/* 滑台移動載台與紅色指針 */}
        <g transform={`translate(${carriageX.toFixed(1)}, 42)`}>
          <rect
            x="-26"
            y="8"
            width="52"
            height="34"
            rx="5"
            fill={slide.direction !== 'STOP' ? '#0284c7' : '#1e293b'}
            stroke={slide.lslActive || slide.lsrActive ? '#ef4444' : '#38bdf8'}
            strokeWidth="2.2"
          />
          <rect x="-18" y="14" width="36" height="14" rx="2" fill="#090e1a" />
          <text x="0" y="24.5" textAnchor="middle" fill="#e0f2fe" fontSize="9.5" fontWeight="900" fontFamily="monospace">
            {slide.positionMm.toFixed(1)}
          </text>
          {/* 光電遮光片 */}
          <rect x="-3" y="42" width="6" height="24" rx="1" fill="#fbbf24" />
        </g>

        {/* 底部毫米刻度尺 */}
        <line x1={TRACK_X0} y1="136" x2={TRACK_X1} y2="136" stroke="#475569" strokeWidth="1.2" />
        {RULER_TICKS.map((mm) => {
          const tx = mmToSvgX(mm);
          return (
            <g key={mm} transform={`translate(${tx.toFixed(1)}, 136)`}>
              <line x1="0" y1="-4" x2="0" y2="4" stroke={mm === 0 ? '#fbbf24' : '#64748b'} strokeWidth={mm === 0 ? 2 : 1.2} />
              <text
                x="0"
                y="15"
                textAnchor="middle"
                fill={mm === 0 ? '#fde68a' : '#94a3b8'}
                fontSize="9.5"
                fontWeight={mm === 0 ? 800 : 600}
                fontFamily="monospace"
              >
                {mm}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
