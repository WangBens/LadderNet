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
  { key: 'M1', seg: 1, x: 24, width: 224, label: 'M1 第一段輸送帶', durationText: '5s' },
  { key: 'M2', seg: 2, x: 268, width: 384, label: 'M2 第二段輸送帶', durationText: '10s' },
  { key: 'M3', seg: 3, x: 672, width: 224, label: 'M3 第三段輸送帶', durationText: '5s' },
];

export function ConveyorSvg({ snapshot }: ConveyorSvgProps) {
  return (
    <div className="conveyor-stage">
      <svg
        viewBox="0 0 920 176"
        preserveAspectRatio="xMidYMid meet"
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
            <stop offset="0%" stopColor="#fcd34d" />
            <stop offset="55%" stopColor="#f59e0b" />
            <stop offset="100%" stopColor="#b45309" />
          </linearGradient>
        </defs>

        {/* 背景進料 / 出料標誌 */}
        <text
          x="26"
          y="20"
          fill="#94a3b8"
          fontSize="13"
          fontWeight="700"
          fontFamily="monospace"
        >
          INFEED →
        </text>
        <text
          x="894"
          y="20"
          textAnchor="end"
          fill="#94a3b8"
          fontSize="13"
          fontWeight="700"
          fontFamily="monospace"
        >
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
          const beltDashOffset = -(motor.beltOffset * 1.85);

          return (
            <g key={segInfo.key}>
              {/* 輸送帶主框 */}
              <rect
                x={segInfo.x}
                y={64}
                width={segInfo.width}
                height={44}
                rx={22}
                fill="url(#beltSurface)"
                stroke={strokeColor}
                strokeWidth={motor.running ? 3 : 2}
              />

              {/* 移動履帶條紋 */}
              <line
                x1={segInfo.x + 24}
                y1={75}
                x2={segInfo.x + segInfo.width - 24}
                y2={75}
                stroke={motor.running ? '#38bdf8' : '#475569'}
                strokeWidth="4"
                strokeDasharray="14 12"
                strokeDashoffset={beltDashOffset}
              />

              {/* 左右滾輪與馬達轉子葉片 */}
              {[segInfo.x + 24, segInfo.x + segInfo.width - 24].map((cx, idx) => (
                <g key={idx} transform={`translate(${cx}, 86)`}>
                  <circle
                    r="14"
                    fill="#0b1120"
                    stroke={motor.running ? '#22d3ee' : '#64748b'}
                    strokeWidth="2.5"
                  />
                  <g transform={`rotate(${motor.angleDeg})`}>
                    <line x1="-9" y1="0" x2="9" y2="0" stroke="#cbd5e1" strokeWidth="2.4" />
                    <line x1="0" y1="-9" x2="0" y2="9" stroke="#cbd5e1" strokeWidth="2.4" />
                  </g>
                </g>
              ))}

              {/* 馬達狀態標籤卡片 */}
              <rect
                x={segInfo.x + 8}
                y={117}
                width={segInfo.width - 16}
                height={52}
                rx={8}
                fill="#0f172a"
                stroke={isTripped ? '#ef4444' : motor.running ? '#0ea5e9' : '#1e293b'}
                strokeWidth="1.5"
              />
              <text
                x={segInfo.x + segInfo.width / 2}
                y={138}
                textAnchor="middle"
                fill={motor.running ? '#38bdf8' : '#e2e8f0'}
                fontSize="15"
                fontWeight="800"
              >
                {segInfo.label}
              </text>
              <text
                x={segInfo.x + segInfo.width / 2}
                y={159}
                textAnchor="middle"
                fill={isTripped ? '#f87171' : motor.running ? '#34d399' : '#94a3b8'}
                fontSize="13.5"
                fontWeight="700"
                fontFamily="monospace"
              >
                {isTripped
                  ? 'OVERLOAD TRIP'
                  : motor.running
                    ? `RUN · ${segInfo.durationText} 行程`
                    : `STOP · ${segInfo.durationText} 行程`}
              </text>
            </g>
          );
        })}

        {/* 放大立體工件物件動畫 */}
        {snapshot.items.map((item) => {
          const segInfo = SEGMENTS[item.segment - 1];
          if (segInfo === undefined) return null;
          const usableW = segInfo.width - 42;
          const boxX = segInfo.x + 6 + (Math.min(100, item.progress) / 100) * usableW;
          return (
            <g key={item.id} transform={`translate(${boxX}, 30)`}>
              <rect
                width="30"
                height="30"
                rx="4"
                fill="url(#crateGrad)"
                stroke="#fef3c7"
                strokeWidth="1.5"
              />
              <line x1="4" y1="15" x2="26" y2="15" stroke="#78350f" strokeWidth="2" />
              <line x1="15" y1="4" x2="15" y2="15" stroke="#fde68a" strokeWidth="1.4" opacity="0.7" />
            </g>
          );
        })}
      </svg>
    </div>
  );
}
