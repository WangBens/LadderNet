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
 * 01300 第二題「兩部抽水機控制」滿幅動態水塔／雙泵／蓄水池 SVG（對齊課本 2-1 動作示意圖）：
 * - 左側蓄水池水位與 COS2（1 缺水 / 2 允許抽水）連動；
 * - 中央 #1／#2 抽水機葉輪即時旋轉＋管線水流動畫；
 * - 右側水塔連續液面與雙球連桿浮球（LS1U 上水位／LS1D 下水位）同步位移；
 * - 下方附高／中／低三段液位快捷鈕、連續滑桿與「自動用水消耗」開關。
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

  const towerYTop = 28;
  const towerH = 120;
  const waterH = Math.max(4, (waterLevelPct / 100) * towerH);
  const waterTopY = towerYTop + towerH - waterH;

  // 雙球浮球隨液面平滑移動（範圍限制在水塔內部）
  const upperBallY = Math.max(towerYTop + 14, Math.min(towerYTop + 34, waterTopY - 2));
  const lowerBallY = Math.max(towerYTop + 62, Math.min(towerYTop + 102, waterTopY + 38));

  const reservoirWaterH = reservoirAllowPump ? 66 : 16;
  const reservoirWaterY = 148 - reservoirWaterH;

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
        viewBox="0 0 880 184"
        className="water-tank-svg"
        role="img"
        aria-label="蓄水池、兩部抽水機與高架水塔即時動態模擬"
      >
        <defs>
          <linearGradient id="q2WaterGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.9" />
            <stop offset="100%" stopColor="#0369a1" stopOpacity="0.95" />
          </linearGradient>
          <linearGradient id="q2WaterLowGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#f59e0b" stopOpacity="0.85" />
            <stop offset="100%" stopColor="#b45309" stopOpacity="0.95" />
          </linearGradient>
          <linearGradient id="q2TankWall" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#334155" />
            <stop offset="50%" stopColor="#1e293b" />
            <stop offset="100%" stopColor="#334155" />
          </linearGradient>
        </defs>

        {/* 背景工業網格與地坪線 */}
        <rect x="0" y="0" width="880" height="184" fill="#09111f" rx="8" />
        <line x1="16" y1="162" x2="864" y2="162" stroke="#1e293b" strokeWidth="2" />

        {/* === 左區：蓄水池（COS2 控制） === */}
        <g transform="translate(22, 0)">
          <text
            x="92"
            y="20"
            textAnchor="middle"
            fill="#94a3b8"
            fontSize="12"
            fontWeight="800"
          >
            蓄水池（COS2）
          </text>
          <rect
            x="16"
            y="62"
            width="152"
            height="92"
            rx="4"
            fill="#0d1729"
            stroke={reservoirAllowPump ? '#38bdf8' : '#ef4444'}
            strokeWidth="2.5"
          />
          <rect
            x="19"
            y={reservoirWaterY}
            width="146"
            height={reservoirWaterH + 3}
            rx="2"
            fill={reservoirAllowPump ? 'url(#q2WaterGrad)' : 'url(#q2WaterLowGrad)'}
          />
          {/* COS2 蓄水池浮球示意 */}
          <line x1="44" y1="62" x2="44" y2={reservoirWaterY + 4} stroke="#cbd5e1" strokeWidth="2" />
          <circle
            cx="44"
            cy={reservoirWaterY + 6}
            r="7"
            fill={reservoirAllowPump ? '#22c55e' : '#ef4444'}
            stroke="#f8fafc"
            strokeWidth="1.5"
          />
          <rect
            x="24"
            y="156"
            width="136"
            height="20"
            rx="4"
            fill={reservoirAllowPump ? 'rgba(16,185,129,0.22)' : 'rgba(239,68,68,0.25)'}
            stroke={reservoirAllowPump ? '#10b981' : '#ef4444'}
            strokeWidth="1"
          />
          <text
            x="92"
            y="170"
            textAnchor="middle"
            fill={reservoirAllowPump ? '#6ee7b7' : '#fecaca'}
            fontSize="11"
            fontWeight="800"
          >
            {reservoirAllowPump ? 'COS2=2 允許抽水' : 'COS2=1 蓄水池缺水'}
          </text>
        </g>

        {/* === 管路：蓄水池 → #1 / #2 抽水機 → 水塔 === */}
        {/* 吸入管 */}
        <path
          d="M 190 122 L 268 122 M 234 122 L 234 62 L 268 62"
          fill="none"
          stroke={reservoirAllowPump ? '#38bdf8' : '#475569'}
          strokeWidth="6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* #1 泵出水管（上方） */}
        <path
          d="M 332 62 L 542 62 L 542 36 L 606 36"
          fill="none"
          stroke="#334155"
          strokeWidth="8"
          strokeLinejoin="round"
        />
        <path
          d="M 332 62 L 542 62 L 542 36 L 606 36"
          fill="none"
          stroke={pumps.M1.running ? '#38bdf8' : '#1e293b'}
          strokeWidth="4"
          strokeDasharray={pumps.M1.running ? '10 6' : undefined}
          className={pumps.M1.running ? 'pipe-flow-active' : ''}
          strokeLinejoin="round"
        />

        {/* #2 泵出水管（下方） */}
        <path
          d="M 332 122 L 558 122 L 558 48 L 606 48"
          fill="none"
          stroke="#334155"
          strokeWidth="8"
          strokeLinejoin="round"
        />
        <path
          d="M 332 122 L 558 122 L 558 48 L 606 48"
          fill="none"
          stroke={pumps.M2.running ? '#38bdf8' : '#1e293b'}
          strokeWidth="4"
          strokeDasharray={pumps.M2.running ? '10 6' : undefined}
          className={pumps.M2.running ? 'pipe-flow-active' : ''}
          strokeLinejoin="round"
        />

        {/* === 中央：#1 抽水機（M1 / MC1）與 #2 抽水機（M2 / MC2） === */}
        {(
          [
            {
              key: 'M1' as const,
              cy: 62,
              title: '#1 抽水機 (MC1)',
              running: pumps.M1.running,
              angle: pumps.M1.angleDeg,
              tripped: controls.th1Tripped,
              cbOff: !controls.cb1On,
              forced: controls.forceMc1Closed,
            },
            {
              key: 'M2' as const,
              cy: 122,
              title: '#2 抽水機 (MC2)',
              running: pumps.M2.running,
              angle: pumps.M2.angleDeg,
              tripped: controls.th2Tripped,
              cbOff: !controls.cb2On,
              forced: controls.forceMc2Closed,
            },
          ] as const
        ).map((pump) => (
          <g key={pump.key} transform={`translate(300, ${pump.cy})`}>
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
              strokeWidth="3"
            />
            {/* 旋轉葉輪 */}
            <g transform={`rotate(${pump.angle})`}>
              <line x1="-13" y1="0" x2="13" y2="0" stroke={pump.running ? '#67e8f9' : '#64748b'} strokeWidth="3.5" strokeLinecap="round" />
              <line x1="0" y1="-13" x2="0" y2="13" stroke={pump.running ? '#67e8f9' : '#64748b'} strokeWidth="3.5" strokeLinecap="round" />
              <circle cx="0" cy="0" r="4.5" fill={pump.running ? '#f8fafc' : '#94a3b8'} />
            </g>
            {/* 狀態標籤卡 */}
            <g transform="translate(36, -15)">
              <rect
                x="0"
                y="0"
                width="178"
                height="30"
                rx="6"
                fill="#0f172a"
                stroke={
                  pump.tripped
                    ? '#ef4444'
                    : pump.running
                      ? '#22d3ee'
                      : '#334155'
                }
                strokeWidth="1.5"
              />
              <text x="10" y="13" fill="#e2e8f0" fontSize="11" fontWeight="800">
                {pump.title}
              </text>
              <text
                x="10"
                y="25"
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
                fontSize="10"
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

        {/* === 右區：高架水塔 ＋ 雙球連桿液位開關（LS1U / LS1D） === */}
        <g transform="translate(600, 0)">
          <text
            x="92"
            y="18"
            textAnchor="middle"
            fill="#e2e8f0"
            fontSize="12"
            fontWeight="800"
          >
            水塔液位：{Math.round(waterLevelPct)}%
          </text>

          {/* 塔體外框 */}
          <rect
            x="10"
            y={towerYTop}
            width="164"
            height={towerH}
            rx="5"
            fill="url(#q2TankWall)"
            stroke={ls1dEmpty ? '#ef4444' : '#38bdf8'}
            strokeWidth="2.5"
          />

          {/* 注水水柱 */}
          {(pumps.M1.running || pumps.M2.running) && (
            <line
              x1="20"
              y1="38"
              x2="20"
              y2={waterTopY + 4}
              stroke="#67e8f9"
              strokeWidth={pumps.M1.running && pumps.M2.running ? '6' : '3.5'}
              strokeDasharray="6 4"
              className="pipe-flow-active"
            />
          )}

          {/* 連續水體 */}
          <rect
            x="13"
            y={waterTopY}
            width="158"
            height={Math.max(2, waterH - 2)}
            rx="2"
            fill={ls1dEmpty ? 'url(#q2WaterLowGrad)' : 'url(#q2WaterGrad)'}
          />

          {/* 90% 上水位線與 20% 下水位線 */}
          <line x1="12" y1={towerYTop + towerH * 0.1} x2="172" y2={towerYTop + towerH * 0.1} stroke="#94a3b8" strokeDasharray="4 3" strokeWidth="1" />
          <line x1="12" y1={towerYTop + towerH * 0.8} x2="172" y2={towerYTop + towerH * 0.8} stroke="#f59e0b" strokeDasharray="4 3" strokeWidth="1" />

          {/* 雙球連桿式浮球開關（支援直接點擊水塔內浮球同步切換高／中／低水位） */}
          <rect x="130" y="20" width="22" height="10" rx="2" fill="#475569" stroke="#cbd5e1" strokeWidth="1.2" />
          <line x1="141" y1="30" x2="141" y2={lowerBallY + 8} stroke="#e2e8f0" strokeWidth="2.2" />
          <g
            style={{ cursor: 'pointer' }}
            onClick={() => onAction('SET_SWITCH', 'WATER_LEVEL', ls1uEmpty ? 'HIGH' : 'MID')}
          >
            <title>點擊撥動上水位浮球 LS1U（切換滿水 / 中水位）</title>
            <circle
              cx="141"
              cy={upperBallY}
              r="8.5"
              fill={ls1uEmpty ? '#f59e0b' : '#22c55e'}
              stroke="#ffffff"
              strokeWidth="1.6"
            />
          </g>
          <g
            style={{ cursor: 'pointer' }}
            onClick={() => onAction('SET_SWITCH', 'WATER_LEVEL', ls1dEmpty ? 'MID' : 'LOW')}
          >
            <title>點擊撥動下水位浮球 LS1D（切換缺水 / 中水位）</title>
            <circle
              cx="141"
              cy={lowerBallY}
              r="8.5"
              fill={ls1dEmpty ? '#ef4444' : '#22c55e'}
              stroke="#ffffff"
              strokeWidth="1.6"
            />
          </g>

          {/* 右側即時浮球接點狀態 */}
          <g transform="translate(182, 34)">
            <rect
              x="0"
              y="0"
              width="86"
              height="40"
              rx="5"
              fill={ls1uEmpty ? 'rgba(245,158,11,0.18)' : 'rgba(16,185,129,0.18)'}
              stroke={ls1uEmpty ? '#f59e0b' : '#10b981'}
            />
            <text x="8" y="16" fill="#f8fafc" fontSize="10.5" fontWeight="800" fontFamily="monospace">
              LS1U 上浮球
            </text>
            <text x="8" y="31" fill={ls1uEmpty ? '#fde047' : '#6ee7b7'} fontSize="10.5" fontWeight="800">
              {ls1uEmpty ? '缺水 (ON)' : '滿水 (OFF)'}
            </text>

            <rect
              x="0"
              y="54"
              width="86"
              height="40"
              rx="5"
              fill={ls1dEmpty ? 'rgba(239,68,68,0.22)' : 'rgba(16,185,129,0.18)'}
              stroke={ls1dEmpty ? '#ef4444' : '#10b981'}
            />
            <text x="8" y="70" fill="#f8fafc" fontSize="10.5" fontWeight="800" fontFamily="monospace">
              LS1D 下浮球
            </text>
            <text x="8" y="85" fill={ls1dEmpty ? '#fecaca' : '#6ee7b7'} fontSize="10.5" fontWeight="800">
              {ls1dEmpty ? '缺水 (ON)' : '達水位 (OFF)'}
            </text>
          </g>

          {/* 塔腳支架 */}
          <line x1="26" y1="148" x2="18" y2="176" stroke="#475569" strokeWidth="3" />
          <line x1="158" y1="148" x2="166" y2="176" stroke="#475569" strokeWidth="3" />
          <line x1="22" y1="164" x2="162" y2="164" stroke="#334155" strokeWidth="2" />
        </g>
      </svg>

      {/* 水塔水位快捷控制條 ＋ 自動用水消耗開關 */}
      <div className="water-level-bar">
        <div className="water-presets" role="group" aria-label="水塔液位快捷切換">
          <span className="water-bar-lbl">水塔水位測試：</span>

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
            <IconDroplet size={14} />
          ) : (
            <IconDropletOff size={14} />
          )}
          自動用水：{controls.autoDrainEnabled ? 'ON' : 'OFF'}
        </button>
      </div>
    </div>
  );
}
