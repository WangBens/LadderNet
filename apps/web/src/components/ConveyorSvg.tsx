import type { Q1PlantSnapshot } from '@laddernet/core-plant';

interface ConveyorSvgProps {
  snapshot: Q1PlantSnapshot;
}

const SEGMENTS: ReadonlyArray<{
  key: 'M1' | 'M2' | 'M3';
  seg: 1 | 2 | 3;
  x: number;
  width: number;
  label: string;
  durationText: string;
}> = [
  { key: 'M1', seg: 1, x: 24, width: 172, label: 'M1 第一段輸送帶', durationText: '5s 行程' },
  { key: 'M2', seg: 2, x: 214, width: 252, label: 'M2 第二段輸送帶', durationText: '10s 行程' },
  { key: 'M3', seg: 3, x: 484, width: 172, label: 'M3 第三段輸送帶', durationText: '5s 行程' },
];

export function ConveyorSvg({ snapshot }: ConveyorSvgProps) {
  return (
    <div className="conveyor-stage">
      <svg
        viewBox="0 0 680 144"
        className="conveyor-svg"
        role="img"
        aria-label="三段輸送帶即時物理動畫"
      >
        <defs>
          <linearGradient id="beltSurface" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#1e293b" />
            <stop offset="100%" stopColor="#0f172a" />
          </linearGradient>
          <linearGradient id="crateGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#fbbf24" />
            <stop offset="100%" stopColor="#d97706" />
          </linearGradient>
        </defs>

        {/* 背景進料 / 出料標誌 */}
        <text x="24" y="15" fill="#94a3b8" fontSize="10.5" fontFamily="monospace">
          INFEED →
        </text>
        <text x="598" y="15" fill="#94a3b8" fontSize="10.5" fontFamily="monospace">
          → DISCHARGE
        </text>

        {SEGMENTS.map((segInfo) => {
          const motor = snapshot.motors[segInfo.key];
          const isTripped =
            segInfo.key === 'M1'
              ? snapshot.controls.th1Tripped
              : segInfo.key === 'M2'
                ? snapshot.controls.th2Tripped
                : snapshot.controls.th3Tripped;
          const strokeColor = isTripped
            ? '#ef4444'
            : motor.running
              ? '#22d3ee'
              : '#334155';
          const beltDashOffset = -(motor.beltOffset * 1.4);

          return (
            <g key={segInfo.key}>
              {/* 輸送帶主框 */}
              <rect
                x={segInfo.x}
                y={52}
                width={segInfo.width}
                height={32}
                rx={16}
                fill="url(#beltSurface)"
                stroke={strokeColor}
                strokeWidth={motor.running ? 2.5 : 1.5}
              />

              {/* 移動履帶條紋 */}
              <line
                x1={segInfo.x + 17}
                y1={60}
                x2={segInfo.x + segInfo.width - 17}
                y2={60}
                stroke={motor.running ? '#38bdf8' : '#475569'}
                strokeWidth="3"
                strokeDasharray="10 10"
                strokeDashoffset={beltDashOffset}
              />

              {/* 左右滾輪與馬達轉子葉片 */}
              {[segInfo.x + 17, segInfo.x + segInfo.width - 17].map((cx, idx) => (
                <g key={idx} transform={`translate(${cx}, 68)`}>
                  <circle
                    r="10"
                    fill="#0b1120"
                    stroke={motor.running ? '#22d3ee' : '#64748b'}
                    strokeWidth="2"
                  />
                  <g transform={`rotate(${motor.angleDeg})`}>
                    <line x1="-6.5" y1="0" x2="6.5" y2="0" stroke="#94a3b8" strokeWidth="2" />
                    <line x1="0" y1="-6.5" x2="0" y2="6.5" stroke="#94a3b8" strokeWidth="2" />
                  </g>
                </g>
              ))}

              {/* 馬達狀態標籤 */}
              <rect
                x={segInfo.x + 8}
                y={94}
                width={segInfo.width - 16}
                height={40}
                rx={6}
                fill="#0f172a"
                stroke={isTripped ? '#ef4444' : motor.running ? '#0ea5e9' : '#1e293b'}
                strokeWidth="1.2"
              />
              <text
                x={segInfo.x + segInfo.width / 2}
                y={110}
                textAnchor="middle"
                fill={motor.running ? '#38bdf8' : '#cbd5e1'}
                fontSize="11.5"
                fontWeight="700"
              >
                {segInfo.label}
              </text>
              <text
                x={segInfo.x + segInfo.width / 2}
                y={126}
                textAnchor="middle"
                fill={isTripped ? '#f87171' : motor.running ? '#34d399' : '#64748b'}
                fontSize="10.5"
                fontFamily="monospace"
              >
                {isTripped
                  ? 'OVERLOAD TRIP'
                  : motor.running
                    ? `RUN (${segInfo.durationText})`
                    : `STOP (${segInfo.durationText})`}
              </text>
            </g>
          );
        })}

        {/* 工件物件動畫 */}
        {snapshot.items.map((item) => {
          const segInfo = SEGMENTS[item.segment - 1];
          if (segInfo === undefined) return null;
          const usableW = segInfo.width - 26;
          const boxX = segInfo.x + 6 + (Math.min(100, item.progress) / 100) * usableW;
          return (
            <g key={item.id} transform={`translate(${boxX}, 26)`}>
              <rect
                width="20"
                height="22"
                rx="3"
                fill="url(#crateGrad)"
                stroke="#fef3c7"
                strokeWidth="1"
              />
              <line x1="3" y1="11" x2="17" y2="11" stroke="#92400e" strokeWidth="1.5" />
            </g>
          );
        })}
      </svg>
    </div>
  );
}
