import {
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';

export type FloatWaterPreset = 'HIGH' | 'MID' | 'LOW';

interface DualFloatRodSwitchProps {
  waterLevelPct: number;
  ls1uNotFull: boolean;
  ls1dLow: boolean;
  onSelectLevel: (preset: FloatWaterPreset) => void;
  highlightedTarget?: string | null;
  callout?: ReactNode;
}

/**
 * 01300 第二題「水塔水位開關（雙球連桿液位浮球組）」擬真手撥元件（對齊圖 1、圖 2）：
 * - 可直接點擊或上下拖動「上水位浮球 LS1U」與「下水位浮球 LS1D」，模擬考場用手撥球測試；
 * - 嚴格遵守物理水位一致約束（上球浮起必帶動下球浮起為滿水；下球落下必為低水位缺水）；
 * - 邊界防呆 #3：於單一 pointerUp 分流「拖曳 (>=6px)」vs「點擊 (<6px)」，絕不雙重觸發。
 */
export function DualFloatRodSwitch({
  waterLevelPct,
  ls1uNotFull,
  ls1dLow,
  onSelectLevel,
  highlightedTarget = null,
  callout,
}: DualFloatRodSwitchProps) {
  const dragRef = useRef<{
    ball: 'UPPER' | 'LOWER';
    startY: number;
    pointerId: number;
  } | null>(null);
  const [dragDelta, setDragDelta] = useState<{
    ball: 'UPPER' | 'LOWER';
    dy: number;
  } | null>(null);

  const isHl =
    highlightedTarget === 'WATER_HIGH' ||
    highlightedTarget === 'WATER_MID' ||
    highlightedTarget === 'WATER_LOW';

  // 依據實體水位計算兩顆浮球於連桿上下限位擋環之間的自然位置
  // 上球範圍：浮起(滿水) y=35，落下(未滿水) y=49
  const upperBaseY = ls1uNotFull ? 49 : 35;
  // 下球範圍：浮起(有水) y=76，落下(缺水) y=90
  const lowerBaseY = ls1dLow ? 90 : 76;

  const upperY =
    dragDelta?.ball === 'UPPER'
      ? Math.max(34, Math.min(50, upperBaseY + dragDelta.dy))
      : upperBaseY;
  const lowerY =
    dragDelta?.ball === 'LOWER'
      ? Math.max(75, Math.min(91, lowerBaseY + dragDelta.dy))
      : lowerBaseY;

  // 背景水位線高度（滿水蓋過上球、中水在兩球間、低水低於下球）
  const waterLineY = 104 - (Math.max(0, Math.min(100, waterLevelPct)) / 100) * 76;

  const handleBallDown = (
    ball: 'UPPER' | 'LOWER',
    e: ReactPointerEvent<SVGGElement>,
  ) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault();
    e.stopPropagation();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore synthetic test pointer errors
    }
    dragRef.current = { ball, startY: e.clientY, pointerId: e.pointerId };
    setDragDelta({ ball, dy: 0 });
  };

  const handleBallMove = (e: ReactPointerEvent<SVGGElement>) => {
    const active = dragRef.current;
    if (active === null || active.pointerId !== e.pointerId) return;
    const dy = e.clientY - active.startY;
    setDragDelta({ ball: active.ball, dy });
  };

  const finishBallInteraction = (e: ReactPointerEvent<SVGGElement>, cancelled: boolean) => {
    const active = dragRef.current;
    if (active === null || active.pointerId !== e.pointerId) return;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }
    const dy = e.clientY - active.startY;
    dragRef.current = null;
    setDragDelta(null);
    if (cancelled) return;

    if (Math.abs(dy) >= 6) {
      // 拖曳手勢：向上為負 dy、向下為正 dy
      if (active.ball === 'UPPER') {
        onSelectLevel(dy < 0 ? 'HIGH' : 'MID');
      } else {
        onSelectLevel(dy > 0 ? 'LOW' : 'MID');
      }
      return;
    }

    // 短按點擊（僅在 pointerUp 單次觸發，避免 click + pointerUp 重複事件）
    if (active.ball === 'UPPER') {
      onSelectLevel(ls1uNotFull ? 'HIGH' : 'MID');
    } else {
      onSelectLevel(ls1dLow ? 'MID' : 'LOW');
    }
  };

  const levelTag = !ls1uNotFull ? '滿水' : ls1dLow ? '缺水' : '中水';

  return (
    <div
      className={`hw-dual-float ${isHl ? 'hw-guide-target-ring' : ''}`}
      title="水塔水位開關（雙球連桿浮球）：直接點擊或上下拖動上球 LS1U／下球 LS1D 模擬考場手撥測試"
    >
      {callout}
      <div className="hw-float-head">
        <span className="hw-float-title">水塔水位開關</span>
        <span
          className={`hw-float-badge ${
            !ls1uNotFull ? 'is-high' : ls1dLow ? 'is-low' : 'is-mid'
          }`}
        >
          {levelTag} {Math.round(waterLevelPct)}%
        </span>
      </div>

      <svg
        viewBox="0 0 116 112"
        className="hw-float-svg"
        role="group"
        aria-label="可手撥雙球連桿水塔浮球開關"
      >
        <defs>
          <linearGradient id="floatBallUpGrad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#fde68a" />
            <stop offset="55%" stopColor="#f59e0b" />
            <stop offset="100%" stopColor="#92400e" />
          </linearGradient>
          <linearGradient id="floatBallOkGrad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#a7f3d0" />
            <stop offset="55%" stopColor="#10b981" />
            <stop offset="100%" stopColor="#065f46" />
          </linearGradient>
          <linearGradient id="floatBallLowGrad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#fecaca" />
            <stop offset="55%" stopColor="#ef4444" />
            <stop offset="100%" stopColor="#991b1b" />
          </linearGradient>
        </defs>

        {/* 水槽背景與動態液面 */}
        <rect x="4" y="18" width="108" height="90" rx="5" fill="#09111f" stroke="#334155" strokeWidth="1.4" />
        <rect
          x="5"
          y={waterLineY}
          width="106"
          height={Math.max(2, 107 - waterLineY)}
          rx="3"
          fill={ls1dLow ? 'rgba(245, 158, 11, 0.24)' : 'rgba(56, 189, 248, 0.24)'}
        />
        <line
          x1="5"
          y1={waterLineY}
          x2="111"
          y2={waterLineY}
          stroke={ls1dLow ? '#f59e0b' : '#38bdf8'}
          strokeWidth="1.4"
          strokeDasharray="4 2"
        />

        {/* 頂部法蘭頭與固定座（對齊圖 2 漏斗頭＋黑固定板） */}
        <polygon points="36,3 54,3 50,12 40,12" fill="#94a3b8" stroke="#1e293b" strokeWidth="1.2" />
        <rect x="26" y="12" width="38" height="5" rx="1.5" fill="#cbd5e1" stroke="#0f172a" strokeWidth="1.2" />

        {/* 中心不鏽鋼連桿 */}
        <rect x="43" y="17" width="4" height="87" fill="#cbd5e1" stroke="#334155" strokeWidth="0.8" />

        {/* 4 顆限位擋環（對齊圖 1：上球上下限位、下球上下限位） */}
        <rect x="38" y="21" width="14" height="4" rx="1" fill="#e2e8f0" stroke="#0f172a" strokeWidth="1" />
        <rect x="38" y="58" width="14" height="4" rx="1" fill="#e2e8f0" stroke="#0f172a" strokeWidth="1" />
        <rect x="38" y="63" width="14" height="4" rx="1" fill="#e2e8f0" stroke="#0f172a" strokeWidth="1" />
        <rect x="38" y="100" width="14" height="4" rx="1" fill="#e2e8f0" stroke="#0f172a" strokeWidth="1" />

        {/* 可手撥上浮球 LS1U */}
        <g
          className="hw-float-ball-hit"
          onPointerDown={(e) => handleBallDown('UPPER', e)}
          onPointerMove={handleBallMove}
          onPointerUp={(e) => finishBallInteraction(e, false)}
          onPointerCancel={(e) => finishBallInteraction(e, true)}
        >
          <rect x="24" y={upperY - 12} width="84" height="24" fill="transparent" />
          <ellipse
            cx="45"
            cy={upperY}
            rx="12"
            ry="9.5"
            fill={ls1uNotFull ? 'url(#floatBallUpGrad)' : 'url(#floatBallOkGrad)'}
            stroke="#f8fafc"
            strokeWidth="1.4"
          />
          <line x1="33" y1={upperY} x2="57" y2={upperY} stroke="#0f172a" strokeWidth="1.2" opacity="0.65" />
          <rect
            x="59"
            y={upperY - 10.5}
            width="50"
            height="22"
            rx="4"
            fill="rgba(9, 17, 31, 0.92)"
            stroke="rgba(148, 163, 184, 0.38)"
            strokeWidth="0.8"
          />
          <text x="63" y={upperY - 1} fill="#e2e8f0" fontSize="9.5" fontWeight="800" fontFamily="monospace">
            LS1U
          </text>
          <text
            x="63"
            y={upperY + 9}
            fill={ls1uNotFull ? '#fde047' : '#6ee7b7'}
            fontSize="8.8"
            fontWeight="800"
          >
            {ls1uNotFull ? '落(未滿)' : '浮(滿水)'}
          </text>
        </g>

        {/* 可手撥下浮球 LS1D */}
        <g
          className="hw-float-ball-hit"
          onPointerDown={(e) => handleBallDown('LOWER', e)}
          onPointerMove={handleBallMove}
          onPointerUp={(e) => finishBallInteraction(e, false)}
          onPointerCancel={(e) => finishBallInteraction(e, true)}
        >
          <rect x="24" y={lowerY - 12} width="84" height="24" fill="transparent" />
          <ellipse
            cx="45"
            cy={lowerY}
            rx="12"
            ry="9.5"
            fill={ls1dLow ? 'url(#floatBallLowGrad)' : 'url(#floatBallOkGrad)'}
            stroke="#f8fafc"
            strokeWidth="1.4"
          />
          <line x1="33" y1={lowerY} x2="57" y2={lowerY} stroke="#0f172a" strokeWidth="1.2" opacity="0.65" />
          <rect
            x="59"
            y={lowerY - 10.5}
            width="50"
            height="22"
            rx="4"
            fill="rgba(9, 17, 31, 0.92)"
            stroke="rgba(148, 163, 184, 0.38)"
            strokeWidth="0.8"
          />
          <text x="63" y={lowerY - 1} fill="#e2e8f0" fontSize="9.5" fontWeight="800" fontFamily="monospace">
            LS1D
          </text>
          <text
            x="63"
            y={lowerY + 9}
            fill={ls1dLow ? '#fca5a5' : '#6ee7b7'}
            fontSize="8.8"
            fontWeight="800"
          >
            {ls1dLow ? '落(缺水)' : '浮(有水)'}
          </text>
        </g>
      </svg>
    </div>
  );
}
