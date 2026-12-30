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
 * 01300 第二題「兩部抽水機控制」寬扁滿幅動態水塔／雙泵／蓄水池 SVG（Phase 6.2.1）：
 * - viewBox 1040×148 寬扁水平撐滿容器（核心圖形涵蓋 x=16..1024 ≥ 96%），徹底消滅左右黑邊；
 * - 左蓄水池（x=16..265）、中雙泵與管路（x=305..595）、右水塔＋放大 LS1U/LS1D 狀態膠囊（x=632..1024）；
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

  const towerYTop = 24;
  const towerH = 104;
  const waterH = Math.max(5, (waterLevelPct / 100) * towerH);
  const waterTopY = towerYTop + towerH - waterH;

  // 雙球浮球隨液面平滑移動（範圍限制在水塔內部）
  const upperBallY = Math.max(towerYTop + 14, Math.min(towerYTop + 34, waterTopY - 2));
  const lowerBallY = Math.max(towerYTop + 56, Math.min(towerYTop + 90, waterTopY + 34));

  const reservoirWaterH = reservoirAllowPump ? 64 : 18;
  const reservoirWaterY = 114 - reservoirWaterH;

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
        viewBox="0 0 1040 148"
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
        <rect x="0" y="0" width="1040" height="148" fill="#09111f" rx="6" />
        <line x1="12" y1="138" x2="1028" y2="138" stroke="#1e293b" strokeWidth="2" />

        {/* === 左段（x=16..265）：蓄水池（COS2 控制） === */}
        <g>
          <text
            x="140"
            y="18"
            textAnchor="middle"
            fill="#cbd5e1"
            fontSize="13.5"
            fontWeight="800"
          >
            蓄水池（COS2 液位）
          </text>
          <rect
            x="16"
            y="26"
            width="249"
            height="89"
            rx="5"
            fill="#0d1729"
            stroke={reservoirAllowPump ? '#38bdf8' : '#ef4444'}
            strokeWidth="2.6"
          />
          <rect
            x="19"
            y={reservoirWaterY}
            width="243"
            height={reservoirWaterH + 1}
            rx="2"
            fill={reservoirAllowPump ? 'url(#q2WaterGrad)' : 'url(#q2WaterLowGrad)'}
          />
          {/* COS2 蓄水池浮球 */}
          <line x1="56" y1="26" x2="56" y2={reservoirWaterY + 5} stroke="#cbd5e1" strokeWidth="2.2" />
          <circle
            cx="56"
            cy={reservoirWaterY + 7}
            r="8"
            fill={reservoirAllowPump ? '#22c55e' : '#ef4444'}
            stroke="#f8fafc"
            strokeWidth="1.6"
          />
          <text
            x="148"
            y={reservoirAllowPump ? 82 : 70}
            textAnchor="middle"
            fill="#f8fafc"
            fontSize="13"
            fontWeight="800"
            opacity="0.9"
          >
            {reservoirAllowPump ? '水量充足' : '低水位缺水'}
          </text>
          <rect
            x="24"
            y="120"
            width="233"
            height="22"
            rx="4"
            fill={reservoirAllowPump ? 'rgba(16,185,129,0.22)' : 'rgba(239,68,68,0.26)'}
            stroke={reservoirAllowPump ? '#10b981' : '#ef4444'}
            strokeWidth="1.2"
          />
          <text
            x="140"
            y="135"
            textAnchor="middle"
            fill={reservoirAllowPump ? '#6ee7b7' : '#fecaca'}
            fontSize="12.5"
            fontWeight="800"
          >
            {reservoirAllowPump ? 'COS2=2 允許抽水' : 'COS2=1 蓄水池缺水'}
          </text>
        </g>

        {/* === 進水管路（x=265..345） === */}
        <path
          d="M 265 102 L 326 102 M 298 102 L 298 44 L 326 44"
          fill="none"
          stroke={reservoirAllowPump ? '#38bdf8' : '#475569'}
          strokeWidth="6.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* #1 泵出水管（上方） */}
        <path
          d="M 380 44 L 594 44 L 594 34 L 642 34"
          fill="none"
          stroke="#334155"
          strokeWidth="9"
          strokeLinejoin="round"
        />
        <path
          d="M 380 44 L 594 44 L 594 34 L 642 34"
          fill="none"
          stroke={pumps.M1.running ? '#38bdf8' : '#1e293b'}
          strokeWidth="4.6"
          strokeDasharray={pumps.M1.running ? '12 7' : undefined}
          className={pumps.M1.running ? 'pipe-flow-active' : ''}
          strokeLinejoin="round"
        />

        {/* #2 泵出水管（下方） */}
        <path
          d="M 380 102 L 608 102 L 608 46 L 642 46"
          fill="none"
          stroke="#334155"
          strokeWidth="9"
          strokeLinejoin="round"
        />
        <path
          d="M 380 102 L 608 102 L 608 46 L 642 46"
          fill="none"
          stroke={pumps.M2.running ? '#38bdf8' : '#1e293b'}
          strokeWidth="4.6"
          strokeDasharray={pumps.M2.running ? '12 7' : undefined}
          className={pumps.M2.running ? 'pipe-flow-active' : ''}
          strokeLinejoin="round"
        />

        {/* === 中段（x=315..580）：#1 / #2 抽水機與狀態卡 === */}
        {(
          [
            {
              key: 'M1' as const,
              cy: 44,
              title: '#1 抽水機 (MC1)',
              running: pumps.M1.running,
              angle: pumps.M1.angleDeg,
              tripped: controls.th1Tripped,
              cbOff: !controls.cb1On,
              forced: controls.forceMc1Closed,
            },
            {
              key: 'M2' as const,
              cy: 102,
              title: '#2 抽水機 (MC2)',
              running: pumps.M2.running,
              angle: pumps.M2.angleDeg,
              tripped: controls.th2Tripped,
              cbOff: !controls.cb2On,
              forced: controls.forceMc2Closed,
            },
          ] as const
        ).map((pump) => (
          <g key={pump.key} transform={`translate(352, ${pump.cy})`}>
            <circle
              cx="0"
              cy="0"
              r="24"
              fill={pump.running ? '#0c4a6e' : '#111827'}
              stroke={
                pump.tripped
                  ? '#ef4444'
                  : pump.running
                    ? '#22d3ee'
                    : '#475569'
              }
              strokeWidth="3.2"
            />
            <g transform={`rotate(${pump.angle})`}>
              <line x1="-14" y1="0" x2="14" y2="0" stroke={pump.running ? '#67e8f9' : '#64748b'} strokeWidth="3.8" strokeLinecap="round" />
              <line x1="0" y1="-14" x2="0" y2="14" stroke={pump.running ? '#67e8f9' : '#64748b'} strokeWidth="3.8" strokeLinecap="round" />
              <circle cx="0" cy="0" r="4.6" fill={pump.running ? '#f8fafc' : '#94a3b8'} />
            </g>
            <g transform="translate(34, -20)">
              <rect
                x="0"
                y="0"
                width="194"
                height="40"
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
              <text x="11" y="17" fill="#f1f5f9" fontSize="13.5" fontWeight="800">
                {pump.title}
              </text>
              <text
                x="11"
                y="33"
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
                fontSize="12.5"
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

        {/* === 右段（x=632..1024）：高架水塔 ＋ 雙球浮球 ＋ 放大 LS1U / LS1D 狀態膠囊 === */}
        <g>
          <text
            x="738"
            y="18"
            textAnchor="middle"
            fill="#f1f5f9"
            fontSize="14"
            fontWeight="800"
          >
            高架水塔液位：{Math.round(waterLevelPct)}%
          </text>

          {/* 水塔外殼 */}
          <rect
            x="632"
            y={towerYTop}
            width="212"
            height={towerH}
            rx="6"
            fill="url(#q2TankWall)"
            stroke={ls1dEmpty ? '#ef4444' : '#38bdf8'}
            strokeWidth="2.6"
          />

          {/* 注水水柱 */}
          {(pumps.M1.running || pumps.M2.running) && (
            <line
              x1="648"
              y1="38"
              x2="648"
              y2={waterTopY + 4}
              stroke="#67e8f9"
              strokeWidth={pumps.M1.running && pumps.M2.running ? '6.5' : '4'}
              strokeDasharray="6 4"
              className="pipe-flow-active"
            />
          )}

          {/* 連續水體 */}
          <rect
            x="635"
            y={waterTopY}
            width="206"
            height={Math.max(3, waterH - 2)}
            rx="2"
            fill={ls1dEmpty ? 'url(#q2WaterLowGrad)' : 'url(#q2WaterGrad)'}
          />

          {/* 90% 上水位線與 20% 下水位線 */}
          <line x1="634" y1={towerYTop + towerH * 0.1} x2="842" y2={towerYTop + towerH * 0.1} stroke="#94a3b8" strokeDasharray="4 3" strokeWidth="1.2" />
          <line x1="634" y1={towerYTop + towerH * 0.8} x2="842" y2={towerYTop + towerH * 0.8} stroke="#f59e0b" strokeDasharray="4 3" strokeWidth="1.2" />
          <text x="642" y={towerYTop + towerH * 0.1 + 12} fill="#cbd5e1" fontSize="10.5" fontWeight="700" opacity="0.85">
            90% 滿水
          </text>
          <text x="642" y={towerYTop + towerH * 0.8 - 4} fill="#fde68a" fontSize="10.5" fontWeight="700" opacity="0.9">
            20% 缺水
          </text>

          {/* 雙球連桿浮球開關（點擊水塔內浮球同步切換水位） */}
          <rect x="786" y="18" width="24" height="8" rx="2" fill="#475569" stroke="#cbd5e1" strokeWidth="1.2" />
          <line x1="798" y1="26" x2="798" y2={lowerBallY + 9} stroke="#e2e8f0" strokeWidth="2.4" />
          <g
            style={{ cursor: 'pointer' }}
            onClick={() => onAction('SET_SWITCH', 'WATER_LEVEL', ls1uEmpty ? 'HIGH' : 'MID')}
          >
            <title>點擊撥動上水位浮球 LS1U（切換滿水 / 中水位）</title>
            <circle
              cx="798"
              cy={upperBallY}
              r="9"
              fill={ls1uEmpty ? '#f59e0b' : '#22c55e'}
              stroke="#ffffff"
              strokeWidth="1.8"
            />
          </g>
          <g
            style={{ cursor: 'pointer' }}
            onClick={() => onAction('SET_SWITCH', 'WATER_LEVEL', ls1dEmpty ? 'MID' : 'LOW')}
          >
            <title>點擊撥動下水位浮球 LS1D（切換缺水 / 中水位）</title>
            <circle
              cx="798"
              cy={lowerBallY}
              r="9"
              fill={ls1dEmpty ? '#ef4444' : '#22c55e'}
              stroke="#ffffff"
              strokeWidth="1.8"
            />
          </g>

          {/* 塔腳支架 */}
          <line x1="652" y1="128" x2="644" y2="144" stroke="#475569" strokeWidth="3.2" />
          <line x1="824" y1="128" x2="832" y2="144" stroke="#475569" strokeWidth="3.2" />

          {/* 右側放大 LS1U / LS1D 狀態膠囊（x=860..1024） */}
          <g transform="translate(860, 24)">
            <rect
              x="0"
              y="0"
              width="164"
              height="48"
              rx="6"
              fill={ls1uEmpty ? 'rgba(245,158,11,0.18)' : 'rgba(16,185,129,0.18)'}
              stroke={ls1uEmpty ? '#f59e0b' : '#10b981'}
              strokeWidth="1.5"
            />
            <text x="12" y="20" fill="#f8fafc" fontSize="13.5" fontWeight="800" fontFamily="monospace">
              LS1U 上浮球
            </text>
            <text x="12" y="39" fill={ls1uEmpty ? '#fde047' : '#6ee7b7'} fontSize="13" fontWeight="800">
              {ls1uEmpty ? '未滿水 (ON)' : '高滿水 (OFF)'}
            </text>

            <rect
              x="0"
              y="56"
              width="164"
              height="48"
              rx="6"
              fill={ls1dEmpty ? 'rgba(239,68,68,0.22)' : 'rgba(16,185,129,0.18)'}
              stroke={ls1dEmpty ? '#ef4444' : '#10b981'}
              strokeWidth="1.5"
            />
            <text x="12" y="76" fill="#f8fafc" fontSize="13.5" fontWeight="800" fontFamily="monospace">
              LS1D 下浮球
            </text>
            <text x="12" y="95" fill={ls1dEmpty ? '#fecaca' : '#6ee7b7'} fontSize="13" fontWeight="800">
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
