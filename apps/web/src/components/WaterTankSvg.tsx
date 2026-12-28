import type { PhysicalActionType, Q2PlantSnapshot } from '@laddernet/core-plant';
import { IconDroplet, IconDropletOff } from '@tabler/icons-react';

interface WaterTankSvgProps {
  snapshot: Q2PlantSnapshot;
  isPaused?: boolean;
  highlightedTarget?: string | null;
  highlightHint?: string | null;
  onAction: (
    action: PhysicalActionType,
    target: string,
    value?: string | boolean,
  ) => void;
}

/**
 * 第 2 題滿幅蓄水池 → #1/#2 雙抽水機 → 水塔＋雙球連桿浮球（LS1U / LS1D）動態 SVG。
 * 比例與高度對齊第 1 題大輸送帶（clamp(165px, 20vh, 195px)），單屏 1440×900 清楚無裁切。
 */
export function WaterTankSvg({
  snapshot,
  isPaused = false,
  highlightedTarget = null,
  highlightHint = null,
  onAction,
}: WaterTankSvgProps) {
  const { controls, pumps, waterLevelPct, ls1dLow, ls1uNotFull } = snapshot;
  const reservoirAllow = controls.cos2Position === '2';
  const m1Run = pumps.M1.running;
  const m2Run = pumps.M2.running;
  const autoDrain = controls.autoDrainEnabled === true;

  // 水塔內部 SVG 水柱高度（總高 104px）
  const towerInnerH = 104;
  const towerWaterH = Math.max(0, Math.min(1, waterLevelPct / 100)) * towerInnerH;
  const towerWaterY = 30 + (towerInnerH - towerWaterH);

  // 雙球浮球隨水位微調垂直位移（僅作視覺示意）
  const floatOffsetY = (1 - waterLevelPct / 100) * 14;

  const isLowHighlight = highlightedTarget === 'WATER_LOW';
  const isHighHighlight = highlightedTarget === 'WATER_HIGH';

  return (
    <div className={`water-plant-card ${isPaused ? 'is-paused' : ''}`}>
      <div className="water-plant-header">
        <div className="water-plant-title">
          <strong>蓄水池 · 雙泵 #1/#2 · 水塔浮球</strong>
          <span className={`water-status-chip ${reservoirAllow ? 'is-ok' : 'is-warn'}`}>
            {reservoirAllow ? (
              <>
                <IconDroplet size={12} /> 蓄水池：允許抽水 (COS2=2)
              </>
            ) : (
              <>
                <IconDropletOff size={12} /> 蓄水池：缺水保護 (COS2=1)
              </>
            )}
          </span>
          <span className={`water-level-chip ${ls1dLow ? 'is-low' : !ls1uNotFull ? 'is-full' : 'is-mid'}`}>
            水塔 {Math.round(waterLevelPct)}%
            {ls1dLow ? '（低水位缺水）' : !ls1uNotFull ? '（滿水）' : '（中水位）'}
          </span>
        </div>

        <div className="water-quick-controls">
          <div className={`water-btn-wrap ${isHighHighlight ? 'hw-guide-target-ring' : ''}`}>
            {isHighHighlight && highlightHint && (
              <span className="hw-guide-pointer-label">{highlightHint}</span>
            )}
            <button
              type="button"
              className={`water-preset-btn ${!ls1uNotFull ? 'is-active' : ''}`}
              onClick={() => onAction('SET_SWITCH', 'WATER_LEVEL', 'HIGH')}
            >
              高水位 滿水
            </button>
          </div>
          <button
            type="button"
            className={`water-preset-btn ${ls1uNotFull && !ls1dLow ? 'is-active' : ''}`}
            onClick={() => onAction('SET_SWITCH', 'WATER_LEVEL', 'MID')}
          >
            中水位
          </button>
          <div className={`water-btn-wrap ${isLowHighlight ? 'hw-guide-target-ring' : ''}`}>
            {isLowHighlight && highlightHint && (
              <span className="hw-guide-pointer-label">{highlightHint}</span>
            )}
            <button
              type="button"
              className={`water-preset-btn is-low-btn ${ls1dLow ? 'is-active' : ''}`}
              onClick={() => onAction('SET_SWITCH', 'WATER_LEVEL', 'LOW')}
            >
              低水位 缺水
            </button>
          </div>
          <label className="water-slider-wrap" title="手動拖曳調整水塔水位 0–100%">
            <input
              type="range"
              min={0}
              max={100}
              step={1}
              value={Math.round(waterLevelPct)}
              onChange={(e) =>
                onAction('SET_SWITCH', 'WATER_LEVEL', String(e.target.value))
              }
            />
          </label>
          <button
            type="button"
            className={`water-drain-toggle ${autoDrain ? 'is-active' : ''}`}
            onClick={() => onAction('SET_SWITCH', 'AUTO_DRAIN', !autoDrain)}
            title="開啟後水塔會模擬大樓用水持續下降，觀察自動交替輪換抽水"
          >
            自動用水消耗：{autoDrain ? 'ON' : 'OFF'}
          </button>
        </div>
      </div>

      <svg
        className="water-plant-svg"
        viewBox="0 0 920 164"
        preserveAspectRatio="xMidYMid meet"
        role="img"
        aria-label="兩部抽水機與蓄水池水塔系統動態圖"
      >
        <defs>
          <linearGradient id="q2WaterGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.92" />
            <stop offset="100%" stopColor="#0284c7" stopOpacity="0.95" />
          </linearGradient>
          <linearGradient id="q2WaterEmptyGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#f59e0b" stopOpacity="0.55" />
            <stop offset="100%" stopColor="#b45309" stopOpacity="0.65" />
          </linearGradient>
          <clipPath id="q2TowerClip">
            <rect x="614" y="30" width="212" height="104" rx="4" />
          </clipPath>
        </defs>

        {/* 背景地面線 */}
        <line x1="20" y1="146" x2="900" y2="146" stroke="#334155" strokeWidth="2" />

        {/* === 1. 左側：蓄水池（依 COS2 狀態變化水位） === */}
        <g>
          <rect
            x="40"
            y="60"
            width="196"
            height="84"
            rx="6"
            fill="#0b1322"
            stroke="#475569"
            strokeWidth="2.5"
          />
          <rect
            x="44"
            y={reservoirAllow ? 84 : 128}
            width="188"
            height={reservoirAllow ? 56 : 12}
            rx="3"
            fill={reservoirAllow ? 'url(#q2WaterGrad)' : 'url(#q2WaterEmptyGrad)'}
            style={{ transition: 'all 260ms ease' }}
          />
          {/* 蓄水池浮球指示 */}
          <line x1="68" y1="60" x2="68" y2={reservoirAllow ? 90 : 124} stroke="#94a3b8" strokeWidth="2" />
          <circle
            cx="68"
            cy={reservoirAllow ? 90 : 124}
            r="7"
            fill={reservoirAllow ? '#22c55e' : '#ef4444'}
            stroke="#f8fafc"
            strokeWidth="1.5"
          />
          <text x="138" y="48" textAnchor="middle" fill="#cbd5e1" fontSize="13" fontWeight="700">
            地下蓄水池
          </text>
          <text
            x="138"
            y={reservoirAllow ? 116 : 108}
            textAnchor="middle"
            fill={reservoirAllow ? '#e0f2fe' : '#fde68a'}
            fontSize="12.5"
            fontWeight="700"
          >
            {reservoirAllow ? '水位正常（允許抽水）' : '蓄水池缺水！'}
          </text>
        </g>

        {/* === 2. 管路：蓄水池 → 雙泵 → 水塔 === */}
        {/* 吸入管 */}
        <path
          d="M 236 118 L 288 118 L 288 112 L 320 112"
          fill="none"
          stroke={m1Run ? '#38bdf8' : '#475569'}
          strokeWidth="8"
          strokeLinejoin="round"
        />
        <path
          d="M 236 118 L 288 118 L 288 64 L 320 64"
          fill="none"
          stroke={m2Run ? '#38bdf8' : '#475569'}
          strokeWidth="8"
          strokeLinejoin="round"
        />

        {/* 吐出管 #2 (上方) */}
        <path
          d="M 384 64 L 542 64 L 542 22 L 664 22 L 664 42"
          fill="none"
          stroke="#334155"
          strokeWidth="11"
          strokeLinejoin="round"
        />
        <path
          d="M 384 64 L 542 64 L 542 22 L 664 22 L 664 42"
          fill="none"
          stroke={m2Run ? '#38bdf8' : '#475569'}
          strokeWidth="6"
          strokeLinejoin="round"
          strokeDasharray={m2Run ? '12 8' : undefined}
          className={m2Run && !isPaused ? 'q2-pipe-flow' : ''}
        />

        {/* 吐出管 #1 (下方) */}
        <path
          d="M 384 112 L 568 112 L 568 38 L 634 38 L 634 48"
          fill="none"
          stroke="#334155"
          strokeWidth="11"
          strokeLinejoin="round"
        />
        <path
          d="M 384 112 L 568 112 L 568 38 L 634 38 L 634 48"
          fill="none"
          stroke={m1Run ? '#38bdf8' : '#475569'}
          strokeWidth="6"
          strokeLinejoin="round"
          strokeDasharray={m1Run ? '12 8' : undefined}
          className={m1Run && !isPaused ? 'q2-pipe-flow' : ''}
        />

        {/* 水柱落水動畫 */}
        {m1Run && (
          <line
            x1="634"
            y1="48"
            x2="634"
            y2={Math.max(52, towerWaterY)}
            stroke="#7dd3fc"
            strokeWidth="5"
            strokeDasharray="6 5"
            className={!isPaused ? 'q2-pipe-flow' : ''}
          />
        )}
        {m2Run && (
          <line
            x1="664"
            y1="42"
            x2="664"
            y2={Math.max(46, towerWaterY)}
            stroke="#7dd3fc"
            strokeWidth="5"
            strokeDasharray="6 5"
            className={!isPaused ? 'q2-pipe-flow' : ''}
          />
        )}

        {/* === 3. 抽水機 #2 (上) 與 #1 (下) === */}
        {[
          { id: 'M2', label: '#2 泵', cy: 64, run: m2Run, angle: pumps.M2.angleDeg, th: controls.th2Tripped },
          { id: 'M1', label: '#1 泵', cy: 112, run: m1Run, angle: pumps.M1.angleDeg, th: controls.th1Tripped },
        ].map((p) => (
          <g key={p.id}>
            <circle
              cx="352"
              cy={p.cy}
              r="22"
              fill={p.th ? '#450a0a' : p.run ? '#0c4a6e' : '#1e293b'}
              stroke={p.th ? '#ef4444' : p.run ? '#22d3ee' : '#64748b'}
              strokeWidth="3"
            />
            <g transform={`translate(352, ${p.cy}) rotate(${p.angle})`}>
              <line x1="-13" y1="0" x2="13" y2="0" stroke={p.run ? '#e0f2fe' : '#94a3b8'} strokeWidth="3.5" strokeLinecap="round" />
              <line x1="0" y1="-13" x2="0" y2="13" stroke={p.run ? '#e0f2fe' : '#94a3b8'} strokeWidth="3.5" strokeLinecap="round" />
              <circle cx="0" cy="0" r="4" fill={p.run ? '#38bdf8' : '#64748b'} />
            </g>
            <rect
              x="396"
              y={p.cy - 14}
              width="98"
              height="28"
              rx="6"
              fill={p.th ? 'rgba(185,28,28,0.32)' : p.run ? 'rgba(14,165,233,0.22)' : 'rgba(15,23,42,0.85)'}
              stroke={p.th ? '#ef4444' : p.run ? '#38bdf8' : '#334155'}
              strokeWidth="1.5"
            />
            <text
              x="445"
              y={p.cy + 4}
              textAnchor="middle"
              fill={p.th ? '#fecaca' : p.run ? '#e0f2fe' : '#94a3b8'}
              fontSize="12"
              fontWeight="700"
            >
              {p.th ? `${p.label} 過載` : p.run ? `${p.label} 運轉中` : `${p.label} 停止`}
            </text>
          </g>
        ))}

        {/* === 4. 右側：高架水塔 ＋ 雙球連桿浮球開關 LS1U / LS1D === */}
        <g>
          {/* 水塔鋼架 */}
          <line x1="636" y1="134" x2="622" y2="146" stroke="#475569" strokeWidth="4" />
          <line x1="804" y1="134" x2="818" y2="146" stroke="#475569" strokeWidth="4" />

          {/* 水塔外框 */}
          <rect
            x="612"
            y="28"
            width="216"
            height="108"
            rx="6"
            fill="#0b1322"
            stroke="#64748b"
            strokeWidth="3"
          />

          {/* 水位填色 */}
          <g clipPath="url(#q2TowerClip)">
            <rect
              x="614"
              y={towerWaterY}
              width="212"
              height={towerWaterH}
              fill="url(#q2WaterGrad)"
              style={{ transition: 'y 120ms linear, height 120ms linear' }}
            />
            {/* 波浪反光線 */}
            <line
              x1="614"
              y1={towerWaterY}
              x2="826"
              y2={towerWaterY}
              stroke="#bae6fd"
              strokeWidth="2"
              opacity={waterLevelPct > 2 ? 0.9 : 0}
            />
          </g>

          {/* 高低水位參考虛線 */}
          <line x1="614" y1="40" x2="826" y2="40" stroke="#22c55e" strokeWidth="1.2" strokeDasharray="5 4" opacity="0.7" />
          <text x="622" y="38" fill="#86efac" fontSize="10" fontWeight="700">
            LS1U 90% 滿水
          </text>
          <line x1="614" y1="113" x2="826" y2="113" stroke="#f59e0b" strokeWidth="1.2" strokeDasharray="5 4" opacity="0.8" />
          <text x="622" y="127" fill="#fde68a" fontSize="10" fontWeight="700">
            LS1D 20% 低水位
          </text>

          {/* 雙球連桿浮球開關 */}
          <g transform={`translate(768, 0)`}>
            <rect x="-12" y="16" width="24" height="12" rx="3" fill="#334155" stroke="#94a3b8" strokeWidth="1.5" />
            <line x1="0" y1="28" x2="0" y2={110 + floatOffsetY * 0.3} stroke="#e2e8f0" strokeWidth="2.5" />
            {/* 上浮球 LS1U */}
            <circle
              cx="0"
              cy={42 + floatOffsetY * 0.4}
              r="9"
              fill={ls1uNotFull ? '#f59e0b' : '#22c55e'}
              stroke="#f8fafc"
              strokeWidth="1.8"
            />
            <text
              x="14"
              y={46 + floatOffsetY * 0.4}
              fill={ls1uNotFull ? '#fde68a' : '#86efac'}
              fontSize="10.5"
              fontWeight="700"
            >
              LS1U
            </text>
            {/* 下浮球 LS1D */}
            <circle
              cx="0"
              cy={106 + floatOffsetY * 0.25}
              r="9"
              fill={ls1dLow ? '#ef4444' : '#22c55e'}
              stroke="#f8fafc"
              strokeWidth="1.8"
            />
            <text
              x="14"
              y={110 + floatOffsetY * 0.25}
              fill={ls1dLow ? '#fca5a5' : '#86efac'}
              fontSize="10.5"
              fontWeight="700"
            >
              LS1D
            </text>
          </g>

          {/* 水塔百分比大字顯示 */}
          <text x="698" y="88" textAnchor="middle" fill="#f8fafc" fontSize="22" fontWeight="800">
            {Math.round(waterLevelPct)}%
          </text>
        </g>
      </svg>
    </div>
  );
}
