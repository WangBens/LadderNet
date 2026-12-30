import type { Q3PlantSnapshot } from '@laddernet/core-plant';
import { toInt16, type PlcMemory } from '@laddernet/core-plc';

interface BallScrewSlideSvgProps {
  snapshot: Q3PlantSnapshot;
  plcMemory: PlcMemory | null;
  pulseAxis?: 1 | 2 | null;
}

const MIN_MM = -25;
const MAX_MM = 330;
const TRACK_X0 = 216;
const TRACK_X1 = 970;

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
 * 01300 第三題飽滿放大版滾珠螺桿伺服定位滑台 SVG 動畫（Phase 6.2.2）：
 * - viewBox 1000×146 緊裁左右邊距（核心圖形涵蓋 x=4..994 ≥ 99%），顯著放大 AC SERVO 馬達、黃色聯軸器、亮橘色螺桿、載台與尺規；
 * - 狀態膠囊精簡併入頂角單行 20px 狀態列。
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

  const threadOffset = ((slide.screwAngleDeg % 360) / 360) * 16;
  const isMoving = slide.direction !== 'STOP';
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
          <span
            className={`q3-readout-chip ${
              loads.MC1 && slide.servoReady ? 'is-ready' : 'is-idle'
            }`}
          >
            {slide.servoReady ? 'RDY ON' : loads.MC1 ? 'MC1 ON' : 'SERVO OFF'}
          </span>
        </div>
      </div>

      <svg
        viewBox="0 0 1000 146"
        className="q3-slide-svg"
        preserveAspectRatio="xMidYMid meet"
        role="img"
        aria-label={`滑台目前位置 ${slide.positionMm.toFixed(1)} mm`}
      >
        <defs>
          <pattern
            id="ballScrewThreads"
            width="16"
            height="16"
            patternUnits="userSpaceOnUse"
            patternTransform={`translate(${threadOffset.toFixed(2)}, 0)`}
          >
            <rect width="16" height="16" fill="#ea7b3b" />
            <line x1="0" y1="0" x2="8" y2="16" stroke="#fed7aa" strokeWidth="2.6" />
            <line x1="8" y1="0" x2="16" y2="16" stroke="#7c2d12" strokeWidth="2.8" />
          </pattern>
          <linearGradient id="servoBodyGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#475569" />
            <stop offset="45%" stopColor="#2c3748" />
            <stop offset="100%" stopColor="#161f2e" />
          </linearGradient>
          <linearGradient id="railMetal" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#334155" />
            <stop offset="50%" stopColor="#1e293b" />
            <stop offset="100%" stopColor="#0f172a" />
          </linearGradient>
        </defs>

        <rect x="0" y="0" width="1000" height="146" fill="#09111f" rx="6" />
        {/* 基座導軌床台 */}
        <rect
          x="188"
          y="82"
          width="806"
          height="22"
          rx="4"
          fill="url(#railMetal)"
          stroke="#475569"
          strokeWidth="1.6"
        />
        {/* 放大亮橘色滾珠螺桿軸心與動態螺旋紋 */}
        <rect
          x="184"
          y="58"
          width="802"
          height="18"
          rx="3"
          fill="url(#ballScrewThreads)"
          stroke="#9a3412"
          strokeWidth="1.4"
        />
        {/* 左端與右端軸承支撐座 */}
        <rect x="188" y="45" width="19" height="56" rx="2" fill="#475569" stroke="#94a3b8" strokeWidth="1.4" />
        <rect x="976" y="45" width="19" height="56" rx="2" fill="#475569" stroke="#94a3b8" strokeWidth="1.4" />

        {/* === 顯著放大擬真 AC 伺服馬達本體（x=4..148, y=14..124）=== */}
        <g aria-label="AC 伺服馬達本體">
          <rect x="34" y="118" width="16" height="16" rx="2" fill="#334155" stroke="#64748b" strokeWidth="1.3" />
          <rect x="56" y="118" width="12" height="13" rx="2" fill="#1e293b" stroke="#64748b" strokeWidth="1.2" />
          <rect x="30" y="8" width="22" height="12" rx="2" fill="#334155" stroke="#94a3b8" strokeWidth="1.2" />
          <rect x="58" y="10" width="16" height="10" rx="2" fill="#1e293b" stroke="#94a3b8" strokeWidth="1.2" />
          <rect x="4" y="25" width="26" height="84" rx="4" fill="#1e293b" stroke="#64748b" strokeWidth="1.8" />
          <rect
            x="28"
            y="19"
            width="98"
            height="96"
            rx="5"
            fill="url(#servoBodyGrad)"
            stroke={slide.servoReady ? '#22c55e' : '#64748b'}
            strokeWidth="2.4"
          />
          <line x1="33" y1="30" x2="121" y2="30" stroke="#64748b" strokeWidth="1.6" opacity="0.55" />
          <line x1="33" y1="37" x2="121" y2="37" stroke="#0f172a" strokeWidth="1.6" opacity="0.7" />
          <line x1="33" y1="97" x2="121" y2="97" stroke="#64748b" strokeWidth="1.6" opacity="0.55" />
          <line x1="33" y1="104" x2="121" y2="104" stroke="#0f172a" strokeWidth="1.6" opacity="0.7" />

          <rect x="37" y="44" width="80" height="47" rx="4" fill="#0f172a" stroke="#475569" strokeWidth="1.3" />
          <text x="77" y="59" textAnchor="middle" fill="#e2e8f0" fontSize="12" fontWeight="900" fontFamily="monospace">
            AC SERVO
          </text>
          <text x="77" y="72" textAnchor="middle" fill="#94a3b8" fontSize="10" fontWeight="700" fontFamily="monospace">
            100W · 2000p
          </text>
          <circle cx="49" cy="83" r="4" fill={slide.servoReady ? '#22c55e' : '#334155'} stroke="#0f172a" strokeWidth="1" />
          <text x="56" y="86.5" fill={slide.servoReady ? '#86efac' : '#64748b'} fontSize="9.5" fontWeight="800" fontFamily="monospace">
            RDY
          </text>
          <circle cx="85" cy="83" r="4" fill={isMoving ? '#38bdf8' : '#334155'} stroke="#0f172a" strokeWidth="1" />
          <text x="92" y="86.5" fill={isMoving ? '#7dd3fc' : '#64748b'} fontSize="9.5" fontWeight="800" fontFamily="monospace">
            RUN
          </text>

          <g transform={`translate(17, 67) rotate(${(slide.screwAngleDeg % 360).toFixed(1)})`}>
            <circle cx="0" cy="0" r="9" fill="#0f172a" stroke="#94a3b8" strokeWidth="1.5" />
            <line x1="0" y1="0" x2="0" y2="-8" stroke={isMoving ? '#38bdf8' : '#fbbf24'} strokeWidth="2.5" strokeLinecap="round" />
          </g>

          <rect x="126" y="16" width="13" height="102" rx="2" fill="#64748b" stroke="#cbd5e1" strokeWidth="1.4" />
          <circle cx="132.5" cy="27" r="2.6" fill="#1e293b" />
          <circle cx="132.5" cy="107" r="2.6" fill="#1e293b" />
          <rect x="139" y="60" width="14" height="14" fill="#cbd5e1" stroke="#475569" strokeWidth="1.1" />
        </g>

        {/* === 放大黃色彈性聯軸器 === */}
        <g aria-label="聯軸器">
          <rect x="153" y="48" width="32" height="38" rx="4" fill="#facc15" stroke="#854d0e" strokeWidth="1.9" />
          <rect x="164" y="48" width="10" height="38" fill="#1e293b" />
          <line
            x1="169"
            y1="48"
            x2="169"
            y2="86"
            stroke="#fde047"
            strokeWidth="2.5"
            strokeDasharray={isMoving ? '4 3' : '6 3'}
            strokeDashoffset={((slide.screwAngleDeg % 360) / 18).toFixed(1)}
          />
          <circle cx="159" cy="56" r="2.3" fill="#1e293b" />
          <circle cx="179" cy="78" r="2.3" fill="#1e293b" />
        </g>

        {/* 教導點位旗標 A / B / C / D */}
        {taughtMarkers.map((mk) => {
          if (!mk.show) return null;
          const mx = mmToSvgX(mk.mm);
          return (
            <g key={mk.id} transform={`translate(${mx.toFixed(1)}, 4)`}>
              <line x1="0" y1="20" x2="0" y2="39" stroke={mk.blink ? '#f59e0b' : '#38bdf8'} strokeWidth="1.6" strokeDasharray="3 2" />
              <rect
                x="-24"
                y="0"
                width="48"
                height="20"
                rx="4"
                fill={mk.blink ? '#f59e0b' : '#0f172a'}
                stroke={mk.blink ? '#fef08a' : '#38bdf8'}
                strokeWidth="1.5"
              />
              <text
                x="0"
                y="14"
                textAnchor="middle"
                fill={mk.blink ? '#090e1a' : '#bae6fd'}
                fontSize="11.5"
                fontWeight="900"
                fontFamily="monospace"
              >
                {mk.id}:{Math.round(mk.mm)}
              </text>
            </g>
          );
        })}

        {/* 槽型光電感測器：LSL / DOG / LSR */}
        {[
          { id: 'LSL', x: lslX, active: slide.lslActive, tone: '#ef4444' },
          { id: 'DOG', x: dogX, active: slide.dogActive, tone: '#f59e0b' },
          { id: 'LSR', x: lsrX, active: slide.lsrActive, tone: '#ef4444' },
        ].map((s) => (
          <g key={s.id} transform={`translate(${s.x.toFixed(1)}, 103)`}>
            <rect
              x="-17"
              y="0"
              width="34"
              height="18"
              rx="3"
              fill={s.active ? s.tone : '#1e293b'}
              stroke={s.active ? '#ffffff' : '#64748b'}
              strokeWidth="1.4"
            />
            <text
              x="0"
              y="12.5"
              textAnchor="middle"
              fill={s.active ? '#ffffff' : '#cbd5e1'}
              fontSize="10.5"
              fontWeight="900"
              fontFamily="monospace"
            >
              {s.id}
            </text>
          </g>
        ))}

        {/* 放大滑台移動載台與紅色箭頭指標 */}
        <g transform={`translate(${carriageX.toFixed(1)}, 30)`}>
          <rect
            x="-30"
            y="8"
            width="60"
            height="38"
            rx="4"
            fill={isMoving ? '#0369a1' : '#f1f5f9'}
            stroke={slide.lslActive || slide.lsrActive ? '#ef4444' : '#334155'}
            strokeWidth="2.4"
          />
          <polygon points="0,11 -7,20 7,20" fill="#dc2626" />
          <rect x="-24" y="23" width="48" height="17" rx="2" fill="#090e1a" />
          <text x="0" y="35.5" textAnchor="middle" fill="#4ade80" fontSize="11.5" fontWeight="900" fontFamily="monospace">
            {slide.positionMm.toFixed(1)}
          </text>
          <rect x="-4" y="46" width="8" height="24" rx="1" fill="#fbbf24" />
        </g>

        {/* 底部放大毫米刻度尺 */}
        <line x1={TRACK_X0} y1="127" x2={TRACK_X1} y2="127" stroke="#475569" strokeWidth="1.5" />
        {RULER_TICKS.map((mm) => {
          const tx = mmToSvgX(mm);
          return (
            <g key={mm} transform={`translate(${tx.toFixed(1)}, 127)`}>
              <line x1="0" y1="-4.5" x2="0" y2="4.5" stroke={mm === 0 ? '#fbbf24' : '#64748b'} strokeWidth={mm === 0 ? 2.4 : 1.4} />
              <text
                x="0"
                y="15.5"
                textAnchor="middle"
                fill={mm === 0 ? '#fde68a' : '#e2e8f0'}
                fontSize="11.5"
                fontWeight={mm === 0 ? 900 : 700}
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
