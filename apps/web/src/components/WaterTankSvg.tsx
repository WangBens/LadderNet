import type { PhysicalActionType, Q2PlantSnapshot } from '@laddernet/core-plant';
import { IconDroplet, IconDropletOff } from '@tabler/icons-react';

interface WaterTankSvgProps {
  snapshot: Q2PlantSnapshot;
  highlightedTarget?: string | null;
  highlightHint?: string | null;
  onAction: (
    action: PhysicalActionType,
    target: string,
    value?: string | boolean,
  ) => void;
}

/**
 * 01300 第二題「兩部抽水機控制」飽滿放大版寬幅動態水塔／雙泵／蓄水池 SVG（Phase 6.2.2）：
 * - viewBox 1000×156 幾乎零左右邊距（核心圖形涵蓋 x=4..996 ≥ 99%），放大蓄水池、#1/#2 雙泵、水塔與 LS1U/LS1D 狀態卡；
 * - 支援直接點擊水塔內 LS1U / LS1D 浮球連動切換液位，下方附 26px 緊湊水位測試列。
 */
export function WaterTankSvg({
  snapshot,
  highlightedTarget = null,
  highlightHint = null,
  onAction,
}: WaterTankSvgProps) {
  const { controls, pumps, waterLevelPct, ls1uNotFull, ls1dLow } = snapshot;
  const ls1uEmpty = ls1uNotFull;
  const ls1dEmpty = ls1dLow;
  const reservoirAllowPump = controls.cos2Position === '2';

  const towerYTop = 22;
  const towerH = 114;
  const waterH = Math.max(5, (waterLevelPct / 100) * towerH);
  const waterTopY = towerYTop + towerH - waterH;

  // 雙球浮球隨液面平滑移動（範圍限制在水塔內部）
  const upperBallY = Math.max(towerYTop + 15, Math.min(towerYTop + 36, waterTopY - 2));
  const lowerBallY = Math.max(towerYTop + 62, Math.min(towerYTop + 98, waterTopY + 38));

  const reservoirWaterH = reservoirAllowPump ? 72 : 20;
  const reservoirWaterY = 122 - reservoirWaterH;

  const isHl = (id: string) => highlightedTarget === id;
  const renderCallout = (id: string) =>
    highlightedTarget === id && highlightHint ? (
      <span className="hw-guide-callout" role="status">
        {highlightHint}
      </span>
    ) : null;

  const levelBand =
    waterLevelPct >= 90 ? 'HIGH' : waterLevelPct <= 20 ? 'LOW' : 'MID';

  return (
    <div className="water-tank-stage">
      <svg
        viewBox="0 0 1000 156"
        className="water-tank-svg"
        preserveAspectRatio="xMidYMid meet"
        role="img"
        aria-label="蓄水池、兩部抽水機與高架水塔即時動態模擬"
      >
        <defs>
          <linearGradient id="q2WaterGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.92" />
            <stop offset="100%" stopColor="#0369a1" stopOpacity="0.96" />
          </linearGradient>
          <linearGradient id="q2WaterLowGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#f59e0b" stopOpacity="0.88" />
            <stop offset="100%" stopColor="#b45309" stopOpacity="0.96" />
          </linearGradient>
          <linearGradient id="q2TankWall" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#334155" />
            <stop offset="50%" stopColor="#1e293b" />
            <stop offset="100%" stopColor="#334155" />
          </linearGradient>
        </defs>

        {/* 背景工業面板與地坪線 */}
        <rect x="0" y="0" width="1000" height="156" fill="#09111f" rx="6" />
        <line x1="6" y1="147" x2="994" y2="147" stroke="#1e293b" strokeWidth="2" />

        {/* === 左段（x=6..256）：放大蓄水池（COS2 控制） === */}
        <g>
          <text
            x="131"
            y="17"
            textAnchor="middle"
            fill="#e2e8f0"
            fontSize="14"
            fontWeight="800"
          >
            蓄水池（COS2 液位）
          </text>
          <rect
            x="6"
            y="24"
            width="250"
            height="99"
            rx="5"
            fill="#0d1729"
            stroke={reservoirAllowPump ? '#38bdf8' : '#ef4444'}
            strokeWidth="2.8"
          />
          <rect
            x="9"
            y={reservoirWaterY}
            width="244"
            height={reservoirWaterH + 1}
            rx="2"
            fill={reservoirAllowPump ? 'url(#q2WaterGrad)' : 'url(#q2WaterLowGrad)'}
          />
          <line x1="48" y1="24" x2="48" y2={reservoirWaterY + 5} stroke="#cbd5e1" strokeWidth="2.4" />
          <circle
            cx="48"
            cy={reservoirWaterY + 8}
            r="8.5"
            fill={reservoirAllowPump ? '#22c55e' : '#ef4444'}
            stroke="#f8fafc"
            strokeWidth="1.8"
          />
          <text
            x="144"
            y={reservoirAllowPump ? 84 : 72}
            textAnchor="middle"
            fill="#f8fafc"
            fontSize="14"
            fontWeight="800"
            opacity="0.92"
          >
            {reservoirAllowPump ? '水量充足' : '低水位缺水'}
          </text>
          <rect
            x="14"
            y="128"
            width="234"
            height="23"
            rx="4"
            fill={reservoirAllowPump ? 'rgba(16,185,129,0.22)' : 'rgba(239,68,68,0.26)'}
            stroke={reservoirAllowPump ? '#10b981' : '#ef4444'}
            strokeWidth="1.3"
          />
          <text
            x="131"
            y="144"
            textAnchor="middle"
            fill={reservoirAllowPump ? '#6ee7b7' : '#fecaca'}
            fontSize="13"
            fontWeight="800"
          >
            {reservoirAllowPump ? 'COS2=2 允許抽水' : 'COS2=1 蓄水池缺水'}
          </text>
        </g>

        {/* === 進水管路 === */}
        <path
          d="M 256 108 L 310 108 M 284 108 L 284 46 L 310 46"
          fill="none"
          stroke={reservoirAllowPump ? '#38bdf8' : '#475569'}
          strokeWidth="7"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* #1 泵出水管（上方） */}
        <path
          d="M 366 46 L 564 46 L 564 34 L 606 34"
          fill="none"
          stroke="#334155"
          strokeWidth="9.5"
          strokeLinejoin="round"
        />
        <path
          d="M 366 46 L 564 46 L 564 34 L 606 34"
          fill="none"
          stroke={pumps.M1.running ? '#38bdf8' : '#1e293b'}
          strokeWidth="4.8"
          strokeDasharray={pumps.M1.running ? '12 7' : undefined}
          className={pumps.M1.running ? 'pipe-flow-active' : ''}
          strokeLinejoin="round"
        />

        {/* #2 泵出水管（下方） */}
        <path
          d="M 366 108 L 578 108 L 578 48 L 606 48"
          fill="none"
          stroke="#334155"
          strokeWidth="9.5"
          strokeLinejoin="round"
        />
        <path
          d="M 366 108 L 578 108 L 578 48 L 606 48"
          fill="none"
          stroke={pumps.M2.running ? '#38bdf8' : '#1e293b'}
          strokeWidth="4.8"
          strokeDasharray={pumps.M2.running ? '12 7' : undefined}
          className={pumps.M2.running ? 'pipe-flow-active' : ''}
          strokeLinejoin="round"
        />

        {/* === 中段（x=306..562）：放大 #1 / #2 抽水機與狀態卡 === */}
        {(
          [
            {
              key: 'M1' as const,
              cy: 46,
              title: '#1 抽水機 (MC1)',
              running: pumps.M1.running,
              angle: pumps.M1.angleDeg,
              tripped: controls.th1Tripped,
              cbOff: !controls.cb1On,
              forced: controls.forceMc1Closed,
            },
            {
              key: 'M2' as const,
              cy: 108,
              title: '#2 抽水機 (MC2)',
              running: pumps.M2.running,
              angle: pumps.M2.angleDeg,
              tripped: controls.th2Tripped,
              cbOff: !controls.cb2On,
              forced: controls.forceMc2Closed,
            },
          ] as const
        ).map((pump) => (
          <g key={pump.key} transform={`translate(336, ${pump.cy})`}>
            <circle
              cx="0"
              cy="0"
              r="26"
              fill={pump.running ? '#0c4a6e' : '#111827'}
              stroke={
                pump.tripped
                  ? '#ef4444'
                  : pump.running
                    ? '#22d3ee'
                    : '#475569'
              }
              strokeWidth="3.4"
            />
            <g transform={`rotate(${pump.angle})`}>
              <line x1="-15" y1="0" x2="15" y2="0" stroke={pump.running ? '#67e8f9' : '#64748b'} strokeWidth="4" strokeLinecap="round" />
              <line x1="0" y1="-15" x2="0" y2="15" stroke={pump.running ? '#67e8f9' : '#64748b'} strokeWidth="4" strokeLinecap="round" />
              <circle cx="0" cy="0" r="5" fill={pump.running ? '#f8fafc' : '#94a3b8'} />
            </g>
            <g transform="translate(34, -22)">
              <rect
                x="0"
                y="0"
                width="192"
                height="44"
                rx="6"
                fill="#0f172a"
                stroke={
                  pump.tripped
                    ? '#ef4444'
                    : pump.running
                      ? '#22d3ee'
                      : '#334155'
                }
                strokeWidth="1.8"
              />
              <text x="11" y="19" fill="#f1f5f9" fontSize="14" fontWeight="800">
                {pump.title}
              </text>
              <text
                x="11"
                y="37"
                fill={
                  pump.tripped
                    ? '#fca5a5'
                    : pump.cbOff
                      ? '#fde047'
                      : pump.forced
                        ? '#f97316'
                        : pump.running
                          ? '#34d399'
                          : '#94a3b8'
                }
                fontSize="13"
                fontWeight="800"
              >
                {pump.tripped
                  ? '⚠ TH 過載跳脫'
                  : pump.cbOff
                    ? '⚠ CB 斷路切斷'
                    : pump.forced
                      ? '⚠ 強制吸合異常'
                      : pump.running
                        ? '● 運轉抽水中'
                        : '○ 停止待機'}
              </text>
            </g>
          </g>
        ))}

        {/* === 右段（x=598..994）：放大高架水塔 ＋ 雙球浮球 ＋ LS1U / LS1D 狀態膠囊 === */}
        <g>
          <text
            x="708"
            y="17"
            textAnchor="middle"
            fill="#f1f5f9"
            fontSize="14.5"
            fontWeight="800"
          >
            高架水塔液位：{Math.round(waterLevelPct)}%
          </text>

          {/* 水塔外殼 */}
          <rect
            x="598"
            y={towerYTop}
            width="220"
            height={towerH}
            rx="6"
            fill="url(#q2TankWall)"
            stroke={ls1dEmpty ? '#ef4444' : '#38bdf8'}
            strokeWidth="2.8"
          />

          {/* 注水水柱 */}
          {(pumps.M1.running || pumps.M2.running) && (
            <line
              x1="615"
              y1="38"
              x2="615"
              y2={waterTopY + 4}
              stroke="#67e8f9"
              strokeWidth={pumps.M1.running && pumps.M2.running ? '7' : '4.2'}
              strokeDasharray="6 4"
              className="pipe-flow-active"
            />
          )}

          {/* 連續水體 */}
          <rect
            x="601"
            y={waterTopY}
            width="214"
            height={Math.max(3, waterH - 2)}
            rx="2"
            fill={ls1dEmpty ? 'url(#q2WaterLowGrad)' : 'url(#q2WaterGrad)'}
          />

          {/* 90% 上水位線與 20% 下水位線 */}
          <line x1="600" y1={towerYTop + towerH * 0.1} x2="816" y2={towerYTop + towerH * 0.1} stroke="#94a3b8" strokeDasharray="4 3" strokeWidth="1.3" />
          <line x1="600" y1={towerYTop + towerH * 0.8} x2="816" y2={towerYTop + towerH * 0.8} stroke="#f59e0b" strokeDasharray="4 3" strokeWidth="1.3" />
          <text x="608" y={towerYTop + towerH * 0.1 + 13} fill="#e2e8f0" fontSize="11" fontWeight="800" opacity="0.9">
            90% 滿水
          </text>
          <text x="608" y={towerYTop + towerH * 0.8 - 4} fill="#fde68a" fontSize="11" fontWeight="800" opacity="0.92">
            20% 缺水
          </text>

          {/* 雙球連桿浮球開關 */}
          <rect x="758" y="16" width="26" height="8" rx="2" fill="#475569" stroke="#cbd5e1" strokeWidth="1.3" />
          <line x1="771" y1="24" x2="771" y2={lowerBallY + 10} stroke="#e2e8f0" strokeWidth="2.6" />
          <g
            style={{ cursor: 'pointer' }}
            onClick={() => onAction('SET_SWITCH', 'WATER_LEVEL', ls1uEmpty ? 'HIGH' : 'MID')}
          >
            <title>點擊撥動上水位浮球 LS1U（切換滿水 / 中水位）</title>
            <circle
              cx="771"
              cy={upperBallY}
              r="10"
              fill={ls1uEmpty ? '#f59e0b' : '#22c55e'}
              stroke="#ffffff"
              strokeWidth="1.9"
            />
          </g>
          <g
            style={{ cursor: 'pointer' }}
            onClick={() => onAction('SET_SWITCH', 'WATER_LEVEL', ls1dEmpty ? 'MID' : 'LOW')}
          >
            <title>點擊撥動下水位浮球 LS1D（切換缺水 / 中水位）</title>
            <circle
              cx="771"
              cy={lowerBallY}
              r="10"
              fill={ls1dEmpty ? '#ef4444' : '#22c55e'}
              stroke="#ffffff"
              strokeWidth="1.9"
            />
          </g>

          {/* 塔腳支架 */}
          <line x1="618" y1="136" x2="610" y2="152" stroke="#475569" strokeWidth="3.4" />
          <line x1="798" y1="136" x2="806" y2="152" stroke="#475569" strokeWidth="3.4" />

          {/* 右側放大 LS1U / LS1D 狀態膠囊（x=832..994） */}
          <g transform="translate(832, 24)">
            <rect
              x="0"
              y="0"
              width="162"
              height="52"
              rx="6"
              fill={ls1uEmpty ? 'rgba(245,158,11,0.18)' : 'rgba(16,185,129,0.18)'}
              stroke={ls1uEmpty ? '#f59e0b' : '#10b981'}
              strokeWidth="1.6"
            />
            <text x="11" y="21" fill="#f8fafc" fontSize="14" fontWeight="800" fontFamily="monospace">
              LS1U 上浮球
            </text>
            <text x="11" y="42" fill={ls1uEmpty ? '#fde047' : '#6ee7b7'} fontSize="13.5" fontWeight="800">
              {ls1uEmpty ? '未滿水 (ON)' : '高滿水 (OFF)'}
            </text>

            <rect
              x="0"
              y="60"
              width="162"
              height="52"
              rx="6"
              fill={ls1dEmpty ? 'rgba(239,68,68,0.22)' : 'rgba(16,185,129,0.18)'}
              stroke={ls1dEmpty ? '#ef4444' : '#10b981'}
              strokeWidth="1.6"
            />
            <text x="11" y="81" fill="#f8fafc" fontSize="14" fontWeight="800" fontFamily="monospace">
              LS1D 下浮球
            </text>
            <text x="11" y="102" fill={ls1dEmpty ? '#fecaca' : '#6ee7b7'} fontSize="13.5" fontWeight="800">
              {ls1dEmpty ? '低缺水 (ON)' : '達水位 (OFF)'}
            </text>
          </g>
        </g>
      </svg>

      {/* 緊湊單行水位測試列（26px） */}
      <div className="water-level-bar">
        <div className="water-presets" role="group" aria-label="水塔液位快捷切換">
          <span className="water-bar-lbl">水位測試：</span>

          <div className={`water-preset-slot ${isHl('WATER_HIGH') ? 'hw-guide-target-ring' : ''}`}>
            {renderCallout('WATER_HIGH')}
            <button
              type="button"
              className={`water-preset-btn ${levelBand === 'HIGH' ? 'is-active is-high' : ''}`}
              onClick={() => onAction('SET_SWITCH', 'WATER_LEVEL', 'HIGH')}
            >
              高水位 (滿水)
            </button>
          </div>

          <div className={`water-preset-slot ${isHl('WATER_MID') ? 'hw-guide-target-ring' : ''}`}>
            {renderCallout('WATER_MID')}
            <button
              type="button"
              className={`water-preset-btn ${levelBand === 'MID' ? 'is-active is-mid' : ''}`}
              onClick={() => onAction('SET_SWITCH', 'WATER_LEVEL', 'MID')}
            >
              中水位 (55%)
            </button>
          </div>

          <div className={`water-preset-slot ${isHl('WATER_LOW') ? 'hw-guide-target-ring' : ''}`}>
            {renderCallout('WATER_LOW')}
            <button
              type="button"
              className={`water-preset-btn ${levelBand === 'LOW' ? 'is-active is-low' : ''}`}
              onClick={() => onAction('SET_SWITCH', 'WATER_LEVEL', 'LOW')}
            >
              低水位 (缺水)
            </button>
          </div>
        </div>

        <label className="water-slider-wrap">
          <span>連續水位</span>
          <input
            type="range"
            min={0}
            max={100}
            value={Math.round(waterLevelPct)}
            onChange={(e) =>
              onAction('SET_SWITCH', 'WATER_LEVEL', String(e.target.value))
            }
          />
          <span className="water-pct-num">{Math.round(waterLevelPct)}%</span>
        </label>

        <button
          type="button"
          className={`water-drain-btn ${controls.autoDrainEnabled ? 'is-active' : ''}`}
          onClick={() =>
            onAction('SET_SWITCH', 'AUTO_DRAIN', !controls.autoDrainEnabled)
          }
          title="開啟後水塔自動緩慢消耗水位，方便即時觀察 #1／#2 自動交替循環抽水"
        >
          {controls.autoDrainEnabled ? (
            <IconDroplet size={13} />
          ) : (
            <IconDropletOff size={13} />
          )}
          自動用水：{controls.autoDrainEnabled ? 'ON' : 'OFF'}
        </button>
      </div>
    </div>
  );
}
