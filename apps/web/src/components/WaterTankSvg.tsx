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
 * 01300 第二題「兩部抽水機控制」滿幅動態水塔／雙泵／蓄水池 SVG（Phase 4.3.1 滿幅放大版）：
 * - viewBox 920×208 撐滿容器全寬消除左右黑邊，放大蓄水池、#1/#2 抽水機、高架水塔與文字；
 * - 支援直接點擊水塔內 LS1U / LS1D 浮球連動切換液位，並附三段快捷鈕、滑桿與自動用水開關。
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

  const towerYTop = 32;
  const towerH = 136;
  const waterH = Math.max(5, (waterLevelPct / 100) * towerH);
  const waterTopY = towerYTop + towerH - waterH;

  // 雙球浮球隨液面平滑移動（範圍限制在水塔內部）
  const upperBallY = Math.max(towerYTop + 16, Math.min(towerYTop + 40, waterTopY - 2));
  const lowerBallY = Math.max(towerYTop + 72, Math.min(towerYTop + 116, waterTopY + 42));

  const reservoirWaterH = reservoirAllowPump ? 78 : 20;
  const reservoirWaterY = 166 - reservoirWaterH;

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
        viewBox="0 0 920 208"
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

        {/* 背景工業網格與地坪線 */}
        <rect x="0" y="0" width="920" height="208" fill="#09111f" rx="8" />
        <line x1="12" y1="184" x2="908" y2="184" stroke="#1e293b" strokeWidth="2" />

        {/* === 左區：蓄水池（COS2 控制） === */}
        <g transform="translate(14, 0)">
          <text
            x="94"
            y="24"
            textAnchor="middle"
            fill="#cbd5e1"
            fontSize="14"
            fontWeight="800"
          >
            蓄水池（COS2）
          </text>
          <rect
            x="8"
            y="54"
            width="172"
            height="114"
            rx="5"
            fill="#0d1729"
            stroke={reservoirAllowPump ? '#38bdf8' : '#ef4444'}
            strokeWidth="2.8"
          />
          <rect
            x="11"
            y={reservoirWaterY}
            width="166"
            height={reservoirWaterH + 1}
            rx="2"
            fill={reservoirAllowPump ? 'url(#q2WaterGrad)' : 'url(#q2WaterLowGrad)'}
          />
          {/* COS2 蓄水池浮球示意 */}
          <line x1="40" y1="54" x2="40" y2={reservoirWaterY + 6} stroke="#cbd5e1" strokeWidth="2.4" />
          <circle
            cx="40"
            cy={reservoirWaterY + 8}
            r="8.5"
            fill={reservoirAllowPump ? '#22c55e' : '#ef4444'}
            stroke="#f8fafc"
            strokeWidth="1.8"
          />
          <rect
            x="14"
            y="174"
            width="160"
            height="24"
            rx="5"
            fill={reservoirAllowPump ? 'rgba(16,185,129,0.22)' : 'rgba(239,68,68,0.26)'}
            stroke={reservoirAllowPump ? '#10b981' : '#ef4444'}
            strokeWidth="1.2"
          />
          <text
            x="94"
            y="190"
            textAnchor="middle"
            fill={reservoirAllowPump ? '#6ee7b7' : '#fecaca'}
            fontSize="12.5"
            fontWeight="800"
          >
            {reservoirAllowPump ? 'COS2=2 允許抽水' : 'COS2=1 蓄水池缺水'}
          </text>
        </g>

        {/* === 管路：蓄水池 → #1 / #2 抽水機 → 水塔 === */}
        <path
          d="M 194 138 L 284 138 M 242 138 L 242 68 L 284 68"
          fill="none"
          stroke={reservoirAllowPump ? '#38bdf8' : '#475569'}
          strokeWidth="7"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* #1 泵出水管（上方） */}
        <path
          d="M 346 68 L 552 68 L 552 40 L 606 40"
          fill="none"
          stroke="#334155"
          strokeWidth="9.5"
          strokeLinejoin="round"
        />
        <path
          d="M 346 68 L 552 68 L 552 40 L 606 40"
          fill="none"
          stroke={pumps.M1.running ? '#38bdf8' : '#1e293b'}
          strokeWidth="4.8"
          strokeDasharray={pumps.M1.running ? '12 7' : undefined}
          className={pumps.M1.running ? 'pipe-flow-active' : ''}
          strokeLinejoin="round"
        />

        {/* #2 泵出水管（下方） */}
        <path
          d="M 346 138 L 568 138 L 568 54 L 606 54"
          fill="none"
          stroke="#334155"
          strokeWidth="9.5"
          strokeLinejoin="round"
        />
        <path
          d="M 346 138 L 568 138 L 568 54 L 606 54"
          fill="none"
          stroke={pumps.M2.running ? '#38bdf8' : '#1e293b'}
          strokeWidth="4.8"
          strokeDasharray={pumps.M2.running ? '12 7' : undefined}
          className={pumps.M2.running ? 'pipe-flow-active' : ''}
          strokeLinejoin="round"
        />

        {/* === 中央：#1 抽水機（M1 / MC1）與 #2 抽水機（M2 / MC2） === */}
        {(
          [
            {
              key: 'M1' as const,
              cy: 68,
              title: '#1 抽水機 (MC1)',
              running: pumps.M1.running,
              angle: pumps.M1.angleDeg,
              tripped: controls.th1Tripped,
              cbOff: !controls.cb1On,
              forced: controls.forceMc1Closed,
            },
            {
              key: 'M2' as const,
              cy: 138,
              title: '#2 抽水機 (MC2)',
              running: pumps.M2.running,
              angle: pumps.M2.angleDeg,
              tripped: controls.th2Tripped,
              cbOff: !controls.cb2On,
              forced: controls.forceMc2Closed,
            },
          ] as const
        ).map((pump) => (
          <g key={pump.key} transform={`translate(314, ${pump.cy})`}>
            <circle
              cx="0"
              cy="0"
              r="28"
              fill={pump.running ? '#0c4a6e' : '#111827'}
              stroke={
                pump.tripped
                  ? '#ef4444'
                  : pump.running
                    ? '#22d3ee'
                    : '#475569'
              }
              strokeWidth="3.5"
            />
            {/* 旋轉葉輪 */}
            <g transform={`rotate(${pump.angle})`}>
              <line x1="-16" y1="0" x2="16" y2="0" stroke={pump.running ? '#67e8f9' : '#64748b'} strokeWidth="4" strokeLinecap="round" />
              <line x1="0" y1="-16" x2="0" y2="16" stroke={pump.running ? '#67e8f9' : '#64748b'} strokeWidth="4" strokeLinecap="round" />
              <circle cx="0" cy="0" r="5.2" fill={pump.running ? '#f8fafc' : '#94a3b8'} />
            </g>
            {/* 放大狀態標籤卡 */}
            <g transform="translate(38, -20)">
              <rect
                x="0"
                y="0"
                width="186"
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
              <text x="11" y="17" fill="#f1f5f9" fontSize="13" fontWeight="800">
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
                fontSize="12"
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
        <g transform="translate(596, 0)">
          <text
            x="96"
            y="22"
            textAnchor="middle"
            fill="#f1f5f9"
            fontSize="14.5"
            fontWeight="800"
          >
            水塔液位：{Math.round(waterLevelPct)}%
          </text>

          {/* 塔體外框 */}
          <rect
            x="8"
            y={towerYTop}
            width="178"
            height={towerH}
            rx="6"
            fill="url(#q2TankWall)"
            stroke={ls1dEmpty ? '#ef4444' : '#38bdf8'}
            strokeWidth="2.8"
          />

          {/* 注水水柱 */}
          {(pumps.M1.running || pumps.M2.running) && (
            <line
              x1="22"
              y1="44"
              x2="22"
              y2={waterTopY + 5}
              stroke="#67e8f9"
              strokeWidth={pumps.M1.running && pumps.M2.running ? '7' : '4.2'}
              strokeDasharray="7 4"
              className="pipe-flow-active"
            />
          )}

          {/* 連續水體 */}
          <rect
            x="11"
            y={waterTopY}
            width="172"
            height={Math.max(3, waterH - 2)}
            rx="2"
            fill={ls1dEmpty ? 'url(#q2WaterLowGrad)' : 'url(#q2WaterGrad)'}
          />

          {/* 90% 上水位線與 20% 下水位線 */}
          <line x1="10" y1={towerYTop + towerH * 0.1} x2="184" y2={towerYTop + towerH * 0.1} stroke="#94a3b8" strokeDasharray="4 3" strokeWidth="1.2" />
          <line x1="10" y1={towerYTop + towerH * 0.8} x2="184" y2={towerYTop + towerH * 0.8} stroke="#f59e0b" strokeDasharray="4 3" strokeWidth="1.2" />

          {/* 雙球連桿式浮球開關（支援直接點擊水塔內浮球同步切換高／中／低水位） */}
          <rect x="138" y="24" width="26" height="10" rx="2" fill="#475569" stroke="#cbd5e1" strokeWidth="1.3" />
          <line x1="151" y1="34" x2="151" y2={lowerBallY + 10} stroke="#e2e8f0" strokeWidth="2.6" />
          <g
            style={{ cursor: 'pointer' }}
            onClick={() => onAction('SET_SWITCH', 'WATER_LEVEL', ls1uEmpty ? 'HIGH' : 'MID')}
          >
            <title>點擊撥動上水位浮球 LS1U（切換滿水 / 中水位）</title>
            <circle
              cx="151"
              cy={upperBallY}
              r="10"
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
              cx="151"
              cy={lowerBallY}
              r="10"
              fill={ls1dEmpty ? '#ef4444' : '#22c55e'}
              stroke="#ffffff"
              strokeWidth="1.8"
            />
          </g>

          {/* 右側放大即時浮球接點狀態卡 */}
          <g transform="translate(198, 36)">
            <rect
              x="0"
              y="0"
              width="112"
              height="48"
              rx="6"
              fill={ls1uEmpty ? 'rgba(245,158,11,0.18)' : 'rgba(16,185,129,0.18)'}
              stroke={ls1uEmpty ? '#f59e0b' : '#10b981'}
              strokeWidth="1.4"
            />
            <text x="10" y="20" fill="#f8fafc" fontSize="12.5" fontWeight="800" fontFamily="monospace">
              LS1U 上浮球
            </text>
            <text x="10" y="38" fill={ls1uEmpty ? '#fde047' : '#6ee7b7'} fontSize="12.5" fontWeight="800">
              {ls1uEmpty ? '缺水 (ON)' : '滿水 (OFF)'}
            </text>

            <rect
              x="0"
              y="62"
              width="112"
              height="48"
              rx="6"
              fill={ls1dEmpty ? 'rgba(239,68,68,0.22)' : 'rgba(16,185,129,0.18)'}
              stroke={ls1dEmpty ? '#ef4444' : '#10b981'}
              strokeWidth="1.4"
            />
            <text x="10" y="82" fill="#f8fafc" fontSize="12.5" fontWeight="800" fontFamily="monospace">
              LS1D 下浮球
            </text>
            <text x="10" y="100" fill={ls1dEmpty ? '#fecaca' : '#6ee7b7'} fontSize="12.5" fontWeight="800">
              {ls1dEmpty ? '缺水 (ON)' : '達水位 (OFF)'}
            </text>
          </g>

          {/* 塔腳支架 */}
          <line x1="26" y1="168" x2="16" y2="198" stroke="#475569" strokeWidth="3.5" />
          <line x1="168" y1="168" x2="178" y2="198" stroke="#475569" strokeWidth="3.5" />
          <line x1="22" y1="184" x2="172" y2="184" stroke="#334155" strokeWidth="2.4" />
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
