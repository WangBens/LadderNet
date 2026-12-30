import type { Q3PlantSnapshot } from '@laddernet/core-plant';
import { toInt16, type PlcMemory } from '@laddernet/core-plc';

interface BallScrewSlideSvgProps {
  snapshot: Q3PlantSnapshot;
  plcMemory: PlcMemory | null;
  pulseAxis?: 1 | 2 | null;
}

const MIN_MM = -25;
const MAX_MM = 330;
const TRACK_X0 = 198;
const TRACK_X1 = 918;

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
 * - Phase 5.3：顯著放大左側擬真 AC 伺服馬達（散熱鰭片、法蘭、航插接頭、旋轉編碼軸心與 RDY/RUN 雙燈）與黃色彈性聯軸器；
 * - 亮橘色螺旋紋滾珠螺桿（對齊 108 官方圖三視覺）搭配即時滑台與紅箭頭指針；
 * - 即時投影教導位置 A/B/C/D（讀取 D120–D123 並連動 M190–M193 1Hz 閃爍）與 LSL/DOG/LSR 槽型光電感測器。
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
        viewBox="0 0 960 144"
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
            <rect width="14" height="14" fill="#ea7b3b" />
            <line x1="0" y1="0" x2="7" y2="14" stroke="#fed7aa" strokeWidth="2.2" />
            <line x1="7" y1="0" x2="14" y2="14" stroke="#7c2d12" strokeWidth="2.4" />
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

        {/* 基座導軌床台 */}
        <rect
          x="176"
          y="85"
          width="768"
          height="20"
          rx="4"
          fill="url(#railMetal)"
          stroke="#475569"
          strokeWidth="1.4"
        />
        {/* 亮橘色滾珠螺桿軸心與動態螺旋紋 */}
        <rect
          x="164"
          y="66"
          width="766"
          height="13"
          rx="3"
          fill="url(#ballScrewThreads)"
          stroke="#9a3412"
          strokeWidth="1.2"
        />
        {/* 左端與右端軸承支撐座 */}
        <rect x="172" y="54" width="16" height="48" rx="2" fill="#475569" stroke="#94a3b8" strokeWidth="1.2" />
        <rect x="926" y="54" width="16" height="48" rx="2" fill="#475569" stroke="#94a3b8" strokeWidth="1.2" />

        {/* === 放大擬真 AC 伺服馬達本體（左：x=12..132, y=24..116）=== */}
        <g aria-label="AC 伺服馬達本體">
          {/* 下方動力／編碼器出線護套 */}
          <rect x="34" y="114" width="14" height="18" rx="2" fill="#334155" stroke="#64748b" strokeWidth="1.2" />
          <rect x="54" y="114" width="10" height="14" rx="2" fill="#1e293b" stroke="#64748b" strokeWidth="1.1" />
          {/* 頂部航插接頭 */}
          <rect x="28" y="16" width="18" height="11" rx="2" fill="#334155" stroke="#94a3b8" strokeWidth="1.1" />
          <rect x="52" y="18" width="14" height="9" rx="2" fill="#1e293b" stroke="#94a3b8" strokeWidth="1.1" />
          {/* 後端編碼器外罩 */}
          <rect x="10" y="34" width="22" height="76" rx="4" fill="#1e293b" stroke="#64748b" strokeWidth="1.6" />
          {/* 主機殼（深灰金屬 ＋ 散熱鰭片線條） */}
          <rect
            x="30"
            y="28"
            width="86"
            height="88"
            rx="5"
            fill="url(#servoBodyGrad)"
            stroke={slide.servoReady ? '#22c55e' : '#64748b'}
            strokeWidth="2"
          />
          <line x1="34" y1="38" x2="112" y2="38" stroke="#64748b" strokeWidth="1.4" opacity="0.55" />
          <line x1="34" y1="44" x2="112" y2="44" stroke="#0f172a" strokeWidth="1.4" opacity="0.7" />
          <line x1="34" y1="100" x2="112" y2="100" stroke="#64748b" strokeWidth="1.4" opacity="0.55" />
          <line x1="34" y1="106" x2="112" y2="106" stroke="#0f172a" strokeWidth="1.4" opacity="0.7" />

          {/* 銘牌區與即時雙 LED（RDY / RUN） */}
          <rect x="38" y="51" width="70" height="42" rx="4" fill="#0f172a" stroke="#475569" strokeWidth="1.1" />
          <text x="73" y="64" textAnchor="middle" fill="#e2e8f0" fontSize="10.5" fontWeight="900" fontFamily="monospace">
            AC SERVO
          </text>
          <text x="73" y="75" textAnchor="middle" fill="#94a3b8" fontSize="8.5" fontWeight="700" fontFamily="monospace">
            100W · 2000p
          </text>
          {/* RDY LED */}
          <circle cx="49" cy="85" r="3.4" fill={slide.servoReady ? '#22c55e' : '#334155'} stroke="#0f172a" strokeWidth="1" />
          <text x="55" y="88" fill={slide.servoReady ? '#86efac' : '#64748b'} fontSize="8" fontWeight="800" fontFamily="monospace">
            RDY
          </text>
          {/* RUN LED */}
          <circle cx="81" cy="85" r="3.4" fill={isMoving ? '#38bdf8' : '#334155'} stroke="#0f172a" strokeWidth="1" />
          <text x="87" y="88" fill={isMoving ? '#7dd3fc' : '#64748b'} fontSize="8" fontWeight="800" fontFamily="monospace">
            RUN
          </text>

          {/* 旋轉編碼器相位指針圓盤（貼近馬達後側） */}
          <g transform={`translate(21, 72) rotate(${(slide.screwAngleDeg % 360).toFixed(1)})`}>
            <circle cx="0" cy="0" r="7.5" fill="#0f172a" stroke="#94a3b8" strokeWidth="1.3" />
            <line x1="0" y1="0" x2="0" y2="-6.5" stroke={isMoving ? '#38bdf8' : '#fbbf24'} strokeWidth="2.2" strokeLinecap="round" />
          </g>

          {/* 右側安裝法蘭盤與固定螺栓 */}
          <rect x="116" y="25" width="12" height="94" rx="2" fill="#64748b" stroke="#cbd5e1" strokeWidth="1.2" />
          <circle cx="122" cy="34" r="2.3" fill="#1e293b" />
          <circle cx="122" cy="110" r="2.3" fill="#1e293b" />
          {/* 馬達輸出軸 */}
          <rect x="128" y="67" width="12" height="11" fill="#cbd5e1" stroke="#475569" strokeWidth="1" />
        </g>

        {/* === 放大黃色彈性聯軸器（對齊圖三）=== */}
        <g aria-label="聯軸器">
          <rect x="139" y="57" width="26" height="31" rx="4" fill="#facc15" stroke="#854d0e" strokeWidth="1.6" />
          <rect x="148" y="57" width="8" height="31" fill="#1e293b" />
          <line
            x1="152"
            y1="57"
            x2="152"
            y2="88"
            stroke="#fde047"
            strokeWidth="2.2"
            strokeDasharray={isMoving ? '4 3' : '6 3'}
            strokeDashoffset={((slide.screwAngleDeg % 360) / 18).toFixed(1)}
          />
          <circle cx="144" cy="64" r="2" fill="#1e293b" />
          <circle cx="160" cy="81" r="2" fill="#1e293b" />
        </g>

        {/* 教導點位旗標 A / B / C / D（讀取 D120–D123 與 M190–M193 1Hz 閃爍） */}
        {taughtMarkers.map((mk) => {
          if (!mk.show) return null;
          const mx = mmToSvgX(mk.mm);
          return (
            <g key={mk.id} transform={`translate(${mx.toFixed(1)}, 8)`}>
              <line x1="0" y1="18" x2="0" y2="42" stroke={mk.blink ? '#f59e0b' : '#38bdf8'} strokeWidth="1.4" strokeDasharray="3 2" />
              <rect
                x="-19"
                y="0"
                width="38"
                height="18"
                rx="4"
                fill={mk.blink ? '#f59e0b' : '#0f172a'}
                stroke={mk.blink ? '#fef08a' : '#38bdf8'}
                strokeWidth="1.3"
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
          { id: 'LSL', x: lslX, active: slide.lslActive, tone: '#ef4444' },
          { id: 'DOG', x: dogX, active: slide.dogActive, tone: '#f59e0b' },
          { id: 'LSR', x: lsrX, active: slide.lsrActive, tone: '#ef4444' },
        ].map((s) => (
          <g key={s.id} transform={`translate(${s.x.toFixed(1)}, 104)`}>
            <rect
              x="-14"
              y="0"
              width="28"
              height="16"
              rx="3"
              fill={s.active ? s.tone : '#1e293b'}
              stroke={s.active ? '#ffffff' : '#64748b'}
              strokeWidth="1.2"
            />
            <text
              x="0"
              y="11.5"
              textAnchor="middle"
              fill={s.active ? '#ffffff' : '#cbd5e1'}
              fontSize="9"
              fontWeight="900"
              fontFamily="monospace"
            >
              {s.id}
            </text>
          </g>
        ))}

        {/* 滑台移動載台與紅色箭頭指標 */}
        <g transform={`translate(${carriageX.toFixed(1)}, 38)`}>
          <rect
            x="-25"
            y="8"
            width="50"
            height="34"
            rx="4"
            fill={isMoving ? '#0369a1' : '#f1f5f9'}
            stroke={slide.lslActive || slide.lsrActive ? '#ef4444' : '#334155'}
            strokeWidth="2"
          />
          <polygon points="0,11 -6,18 6,18" fill="#dc2626" />
          <rect x="-20" y="21" width="40" height="15" rx="2" fill="#090e1a" />
          <text x="0" y="32" textAnchor="middle" fill="#4ade80" fontSize="9.5" fontWeight="900" fontFamily="monospace">
            {slide.positionMm.toFixed(1)}
          </text>
          {/* 光電遮光片 */}
          <rect x="-3" y="42" width="6" height="24" rx="1" fill="#fbbf24" />
        </g>

        {/* 底部毫米刻度尺 */}
        <line x1={TRACK_X0} y1="128" x2={TRACK_X1} y2="128" stroke="#475569" strokeWidth="1.2" />
        {RULER_TICKS.map((mm) => {
          const tx = mmToSvgX(mm);
          return (
            <g key={mm} transform={`translate(${tx.toFixed(1)}, 128)`}>
              <line x1="0" y1="-4" x2="0" y2="4" stroke={mm === 0 ? '#fbbf24' : '#64748b'} strokeWidth={mm === 0 ? 2 : 1.2} />
              <text
                x="0"
                y="14"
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
