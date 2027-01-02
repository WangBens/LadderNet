import type {
  PhysicalActionType,
  Q6PlantSnapshot,
} from '@laddernet/core-plant';
import { Q6_LEVEL_THRESHOLDS } from '@laddernet/core-plant';
import type { ReactNode } from 'react';

interface SewageTankSvgProps {
  snapshot: Q6PlantSnapshot;
  highlightedTarget?: string | null;
  waterCallout?: ReactNode;
  onAction: (
    action: PhysicalActionType,
    target: string,
    value?: string | boolean | number,
  ) => void;
}

const SENSOR_LEVELS = [
  { id: 'PXS6' as const, code: 'S6', pct: Q6_LEVEL_THRESHOLDS.PXS6, desc: '滿水關SV' },
  { id: 'PXS5' as const, code: 'S5', pct: Q6_LEVEL_THRESHOLDS.PXS5, desc: '高水位警' },
  { id: 'PXS4' as const, code: 'S4', pct: Q6_LEVEL_THRESHOLDS.PXS4, desc: 'M2 100%' },
  { id: 'PXS3' as const, code: 'S3', pct: Q6_LEVEL_THRESHOLDS.PXS3, desc: 'M2 40%' },
  { id: 'PXS2' as const, code: 'S2', pct: Q6_LEVEL_THRESHOLDS.PXS2, desc: 'M1 啟動' },
  { id: 'PXS1' as const, code: 'S1', pct: Q6_LEVEL_THRESHOLDS.PXS1, desc: 'M1 停止' },
] as const;

/**
 * 01300 第六題「污水池排放控制」寬扁滿幅全景 SVG（viewBox="0 0 1040 156"，水平涵蓋率 ≥ 95%）：
 * - 左區（x 8–266）：SMC 緩啟動器（3.0s 進度條＋BYPASS X7 指示）與 INV 變頻器（數位頻率表 0.0/24.0/60.0 Hz＋FWD/SPS）
 * - 中區（x 278–718）：動態液面污水池、頂部 SV 進水電磁閥水柱動畫、M1 (3HP) / M2 (1HP) 雙泵旋轉葉輪與排放管流
 * - 右區（x 730–1032）：PXS1–PXS6 即時發光感測列 ＋ 0–6 階水位標尺（搭配下方整合式 JIG/FLUID 切換與滑桿）
 */
export function SewageTankSvg({
  snapshot,
  highlightedTarget = null,
  waterCallout,
  onAction,
}: SewageTankSvgProps) {
  const { controls, loads, pxsActive } = snapshot;
  const powerOn = controls.nfbOn;
  const svOpen = powerOn && loads.PL3;
  const m1Active = snapshot.m1State !== 'STOP';
  const m1Running = snapshot.m1State === 'RUNNING';
  const m2Active = snapshot.m2SpeedMode !== 'STOP';
  const m2High = snapshot.m2SpeedMode === 'HIGH_100';
  const smcPct = Math.round(snapshot.smcProgress * 100);

  // 污水池繪圖區：x=312..548, y=28..142（高 114px）
  const tankTop = 28;
  const tankBottom = 142;
  const tankH = tankBottom - tankTop;
  const waterH = (Math.max(0, Math.min(100, snapshot.waterLevelPct)) / 100) * tankH;
  const waterY = tankBottom - waterH;

  const isWaterHighlighted = highlightedTarget === 'WATER_LEVEL';
  const cosStateLabel = !powerOn
    ? 'NFB 斷電'
    : controls.pb6EmsLatched
      ? 'EMS 急停'
      : controls.smcOverload || controls.invOverload
        ? '過載跳脫'
        : controls.cosPosition === '0'
          ? 'COS=0 停機 (M8034)'
          : controls.cosPosition === '1'
            ? 'COS=1 手動運轉'
            : 'COS=2 自動運轉';
  const stateTone = !powerOn
    ? 'is-poweroff'
    : controls.pb6EmsLatched || controls.smcOverload || controls.invOverload
      ? 'is-danger'
      : controls.cosPosition === '0'
        ? ''
        : controls.cosPosition === '2'
          ? 'is-open'
          : 'is-close';

  return (
    <div className="q6-tank-stage">
      {/* 頂部單行遙測 ＋ JIG/FLUID 模式切換 ＋ 0–6 階水位調位尺 */}
      <div className="q6-tank-telemetry-bar">
        <div className="q6-tank-title-group">
          <strong>污水池排放系統</strong>
          <span className={`q5-state-pill ${stateTone}`}>{cosStateLabel}</span>
          <span className="q5-tele-chip">
            碼 <b>{snapshot.waterLevelCode}</b> ({Math.round(snapshot.waterLevelPct)}%)
          </span>
        </div>

        <div
          data-guide-target="WATER_LEVEL"
          className={`q6-water-ctrl-strip ${isWaterHighlighted ? 'hw-guide-target-ring is-compact-ring' : ''}`}
        >
          {waterCallout}
          <div className="q6-mode-toggle" role="group" aria-label="水位模擬模式">
            <button
              type="button"
              className={`q6-mode-btn ${controls.waterLevelMode === 'JIG' ? 'is-active' : ''}`}
              onClick={() => onAction('SET_SWITCH', 'WATER_LEVEL_MODE', 'JIG')}
              title="測試治具模式：由使用者手動點擊 0–6 階或拖拉滑桿調位（對齊檢定考場治具）"
            >
              治具 JIG
            </button>
            <button
              type="button"
              className={`q6-mode-btn ${controls.waterLevelMode === 'FLUID' ? 'is-active' : ''}`}
              onClick={() => onAction('SET_SWITCH', 'WATER_LEVEL_MODE', 'FLUID')}
              title="流體模式：SV 進水自動上升、M1/M2 抽水自動下降"
            >
              流體 FLUID
            </button>
          </div>

          <div className="q6-level-presets" role="group" aria-label="水位階數 S0–S6 快捷調位">
            {([0, 1, 2, 3, 4, 5, 6] as const).map((lvl) => (
              <button
                key={lvl}
                type="button"
                className={`q6-lvl-btn ${snapshot.waterLevelCode === lvl ? 'is-active' : ''} ${lvl >= 5 ? 'is-high' : ''}`}
                onClick={() => onAction('SET_SWITCH', 'WATER_LEVEL', String(lvl))}
                title={`將水位調至第 ${lvl} 階（${lvl === 0 ? '低於 S1' : `達 S${lvl}`}）`}
              >
                {lvl === 0 ? '0' : `S${lvl}`}
              </button>
            ))}
          </div>

          <input
            type="range"
            min={0}
            max={100}
            step={1}
            value={Math.round(snapshot.waterLevelPct)}
            aria-label="污水池水位百分比滑桿"
            className="q6-level-slider"
            onChange={(e) => onAction('SET_SWITCH', 'WATER_LEVEL', Number(e.target.value))}
          />
        </div>
      </div>

      {/* 寬扁滿幅全景 SVG（viewBox 1040×156） */}
      <svg
        viewBox="0 0 1040 156"
        className="q6-tank-svg"
        role="img"
        aria-label={`污水池排放系統全景：水位 ${Math.round(snapshot.waterLevelPct)}%（碼 ${snapshot.waterLevelCode}），M1 ${snapshot.m1State}，M2 ${snapshot.m2SpeedMode}`}
      >
        <defs>
          <linearGradient id="q6-water-grad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#0284c7" stopOpacity="0.88" />
            <stop offset="100%" stopColor="#0f3c5c" stopOpacity="0.96" />
          </linearGradient>
          <linearGradient id="q6-water-high" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#d97706" stopOpacity="0.86" />
            <stop offset="100%" stopColor="#7c2d12" stopOpacity="0.95" />
          </linearGradient>
          <clipPath id="q6-tank-clip">
            <rect x="314" y="28" width="232" height="114" rx="4" />
          </clipPath>
        </defs>

        {/* === 左區：SMC 緩啟動器狀態卡 (x 6..132) ＋ INV 變頻器數位頻率表 (x 140..268) === */}
        <g>
          {/* SMC 緩啟動器卡 */}
          <rect
            x="6"
            y="8"
            width="126"
            height="140"
            rx="6"
            fill="#0d1526"
            stroke={
              controls.smcOverload
                ? '#ef4444'
                : m1Running
                  ? '#22c55e'
                  : m1Active
                    ? '#f59e0b'
                    : '#334155'
            }
            strokeWidth="1.6"
          />
          <text x="16" y="25" fill="#e2e8f0" fontSize="11.5" fontWeight="800" fontFamily="monospace">
            SMC 緩啟動
          </text>
          <text x="16" y="38" fill="#64748b" fontSize="8.8" fontFamily="monospace">
            MC1 · M1 3HP (3s)
          </text>

          {/* 3.0s 緩啟動進度條 */}
          <rect x="16" y="49" width="106" height="14" rx="3" fill="#070d18" stroke="#1e293b" strokeWidth="1" />
          <rect
            x="17"
            y="50"
            width={Math.round((104 * smcPct) / 100)}
            height="12"
            rx="2.5"
            fill={m1Running ? '#22c55e' : '#f59e0b'}
          />
          <text x="69" y="59.5" textAnchor="middle" fill="#f8fafc" fontSize="9.2" fontWeight="800" fontFamily="monospace">
            {controls.smcOverload ? 'OL TRIP' : `${smcPct}%`}
          </text>

          {/* 狀態燈列 */}
          <circle cx="22" cy="82" r="4" fill={loads.MC1 ? '#22c55e' : '#334155'} />
          <text x="31" y="85.5" fill={loads.MC1 ? '#86efac' : '#94a3b8'} fontSize="9.5" fontFamily="monospace">
            MC1 電源 {loads.MC1 ? 'ON' : 'OFF'}
          </text>
          <circle cx="22" cy="100" r="4" fill={loads.SMC_START ? '#f59e0b' : '#334155'} />
          <text x="31" y="103.5" fill={loads.SMC_START ? '#fde68a' : '#94a3b8'} fontSize="9.5" fontFamily="monospace">
            R 啟動 {loads.SMC_START ? 'ON' : 'OFF'}
          </text>
          <circle cx="22" cy="118" r="4" fill={snapshot.smcBypassClosed ? '#38bdf8' : '#334155'} />
          <text x="31" y="121.5" fill={snapshot.smcBypassClosed ? '#7dd3fc' : '#94a3b8'} fontSize="9.5" fontFamily="monospace">
            旁路 X7 {snapshot.smcBypassClosed ? 'ON' : 'OFF'}
          </text>
          <rect
            x="16"
            y="129"
            width="106"
            height="13"
            rx="3"
            fill={controls.smcOverload ? 'rgba(239,68,68,0.22)' : '#0f172a'}
          />
          <text
            x="69"
            y="138.5"
            textAnchor="middle"
            fill={controls.smcOverload ? '#fca5a5' : m1Running ? '#4ade80' : m1Active ? '#fbbf24' : '#64748b'}
            fontSize="8.8"
            fontWeight="800"
            fontFamily="monospace"
          >
            {controls.smcOverload ? 'SMC 過載跳脫' : m1Running ? 'M1 額定全速' : m1Active ? 'M1 緩啟動中' : 'M1 停止待機'}
          </text>

          {/* INV 變頻器數位頻率表 */}
          <rect
            x="140"
            y="8"
            width="128"
            height="140"
            rx="6"
            fill="#0d1526"
            stroke={
              controls.invOverload
                ? '#ef4444'
                : m2High
                  ? '#22c55e'
                  : m2Active
                    ? '#38bdf8'
                    : '#334155'
            }
            strokeWidth="1.6"
          />
          <text x="150" y="25" fill="#e2e8f0" fontSize="11.5" fontWeight="800" fontFamily="monospace">
            INV 變頻器
          </text>
          <text x="150" y="38" fill="#64748b" fontSize="8.8" fontFamily="monospace">
            MC2 · M2 1HP
          </text>

          {/* 數位七段風格頻率視窗 */}
          <rect x="150" y="46" width="108" height="28" rx="4" fill="#05080f" stroke="#1e293b" strokeWidth="1.2" />
          <text
            x="252"
            y="65.5"
            textAnchor="end"
            fill={controls.invOverload ? '#ef4444' : m2Active ? '#f97316' : '#475569'}
            fontSize="17"
            fontWeight="900"
            fontFamily="monospace"
          >
            {snapshot.invActualFreqHz.toFixed(1)}
            <tspan fontSize="9.5" fill="#94a3b8"> Hz</tspan>
          </text>

          {/* FWD / SPS / MC2 燈號 */}
          <circle cx="156" cy="88" r="4" fill={loads.MC2 ? '#22c55e' : '#334155'} />
          <text x="165" y="91.5" fill={loads.MC2 ? '#86efac' : '#94a3b8'} fontSize="9.5" fontFamily="monospace">
            MC2 電源 {loads.MC2 ? 'ON' : 'OFF'}
          </text>
          <circle cx="156" cy="105" r="4" fill={loads.INV_FWD ? '#38bdf8' : '#334155'} />
          <text x="165" y="108.5" fill={loads.INV_FWD ? '#7dd3fc' : '#94a3b8'} fontSize="9.5" fontFamily="monospace">
            FWD 正轉 {loads.INV_FWD ? 'ON' : 'OFF'}
          </text>
          <circle cx="156" cy="121" r="4" fill={loads.INV_SPS ? '#fbbf24' : '#334155'} />
          <text x="165" y="124.5" fill={loads.INV_SPS ? '#fde68a' : '#94a3b8'} fontSize="9.5" fontFamily="monospace">
            SPS 40% {loads.INV_SPS ? 'ON' : 'OFF'}
          </text>
          <rect
            x="150"
            y="129"
            width="108"
            height="13"
            rx="3"
            fill={controls.invOverload ? 'rgba(239,68,68,0.22)' : '#0f172a'}
          />
          <text
            x="204"
            y="138.5"
            textAnchor="middle"
            fill={controls.invOverload ? '#fca5a5' : m2High ? '#4ade80' : m2Active ? '#38bdf8' : '#64748b'}
            fontSize="8.8"
            fontWeight="800"
            fontFamily="monospace"
          >
            {controls.invOverload ? 'INV 過載跳脫' : m2High ? 'M2 100% 高速' : m2Active ? 'M2 40% 低速' : 'M2 停止待機'}
          </text>
        </g>

        {/* === 中區：污水池本體 (x 312..548)、頂部 SV 進水閥、右側 M1/M2 雙泵與排放管 === */}
        <g>
          {/* 頂部進水管與 SV 電磁閥（PL3 代測） */}
          <path d="M 278 16 L 372 16 L 372 30" fill="none" stroke={svOpen ? '#38bdf8' : '#475569'} strokeWidth="6" strokeLinejoin="round" />
          {svOpen && (
            <path
              d="M 282 16 L 372 16 L 372 29"
              fill="none"
              stroke="#bae6fd"
              strokeWidth="2.5"
              strokeDasharray="6 6"
              className="q6-pipe-flow"
            />
          )}
          {/* SV 閥體符號 */}
          <polygon
            points="318,9 332,16 318,23 346,23 332,16 346,9"
            fill={svOpen ? '#0ea5e9' : '#1e293b'}
            stroke={svOpen ? '#7dd3fc' : '#64748b'}
            strokeWidth="1.4"
          />
          <rect x="327" y="2" width="10" height="7" rx="1.5" fill={svOpen ? '#22c55e' : '#334155'} />
          <text x="352" y="12" fill={svOpen ? '#7dd3fc' : '#94a3b8'} fontSize="9.5" fontWeight="800" fontFamily="monospace">
            SV(PL3) {svOpen ? '開閥進水' : '關閥'}
          </text>

          {/* 污水池槽體背景 */}
          <rect x="312" y="26" width="236" height="118" rx="5" fill="#070d18" stroke="#475569" strokeWidth="2.2" />

          {/* 動態液面與入水水柱 */}
          <g clipPath="url(#q6-tank-clip)">
            {svOpen && (
              <line
                x1="372"
                y1="28"
                x2="372"
                y2={Math.max(36, waterY + 4)}
                stroke="#38bdf8"
                strokeWidth="5"
                strokeDasharray="7 5"
                className="q6-pipe-flow"
              />
            )}
            <rect
              x="314"
              y={waterY}
              width="232"
              height={Math.max(0, waterH)}
              fill={snapshot.waterLevelCode >= 5 ? 'url(#q6-water-high)' : 'url(#q6-water-grad)'}
            />
            {waterH > 2 && (
              <line
                x1="314"
                y1={waterY}
                x2="546"
                y2={waterY}
                stroke={snapshot.waterLevelCode >= 5 ? '#fbbf24' : '#7dd3fc'}
                strokeWidth="2.2"
              />
            )}
          </g>

          {/* S1–S6 池內虛線水位刻度線 */}
          {SENSOR_LEVELS.map((s) => {
            const sy = tankBottom - (s.pct / 100) * tankH;
            const hit = pxsActive[s.id];
            return (
              <g key={s.id}>
                <line
                  x1="316"
                  y1={sy}
                  x2="544"
                  y2={sy}
                  stroke={hit ? (s.code === 'S5' || s.code === 'S6' ? '#fbbf24' : '#38bdf8') : '#334155'}
                  strokeWidth={hit ? '1.1' : '0.8'}
                  strokeDasharray="4 4"
                  opacity={hit ? 0.9 : 0.65}
                />
                <text
                  x="321"
                  y={sy - 2}
                  fill={hit ? '#f8fafc' : '#64748b'}
                  fontSize="8.5"
                  fontWeight="800"
                  fontFamily="monospace"
                >
                  {s.code}
                </text>
              </g>
            );
          })}

          {/* 槽底說明 */}
          <text x="430" y="153" textAnchor="middle" fill="#94a3b8" fontSize="9.5" fontWeight="700" fontFamily="monospace">
            污水池槽體（水位 {Math.round(snapshot.waterLevelPct)}% · 訊息碼 {snapshot.waterLevelCode}）
          </text>

          {/* === 排放管路與 M1 (上泵 3HP) / M2 (下泵 1HP) === */}
          {/* M1 吸入與排出管 */}
          <path
            d="M 548 56 L 592 56 M 632 56 L 712 56 L 712 34"
            fill="none"
            stroke={m1Active ? (m1Running ? '#22c55e' : '#f59e0b') : '#475569'}
            strokeWidth="5.5"
            strokeLinejoin="round"
          />
          {m1Active && (
            <path
              d="M 550 56 L 592 56 M 632 56 L 712 56 L 712 36"
              fill="none"
              stroke="#dcfce7"
              strokeWidth="2.2"
              strokeDasharray="6 6"
              className="q6-pipe-flow"
            />
          )}
          {/* M1 泵浦圓體＋葉輪 */}
          <g transform="translate(612, 56)">
            <circle
              r="20"
              fill="#0f172a"
              stroke={controls.smcOverload ? '#ef4444' : m1Running ? '#22c55e' : m1Active ? '#f59e0b' : '#475569'}
              strokeWidth="2.4"
            />
            <g transform={`rotate(${snapshot.m1AngleDeg})`}>
              <line x1="-11" y1="0" x2="11" y2="0" stroke={m1Active ? '#86efac' : '#64748b'} strokeWidth="2.6" strokeLinecap="round" />
              <line x1="0" y1="-11" x2="0" y2="11" stroke={m1Active ? '#86efac' : '#64748b'} strokeWidth="2.6" strokeLinecap="round" />
              <circle r="3.5" fill={m1Active ? '#22c55e' : '#475569'} />
            </g>
            <text x="0" y="-24" textAnchor="middle" fill="#e2e8f0" fontSize="10" fontWeight="800" fontFamily="monospace">
              M1 3HP
            </text>
          </g>

          {/* M2 吸入與排出管 */}
          <path
            d="M 548 118 L 592 118 M 632 118 L 712 118 L 712 96"
            fill="none"
            stroke={m2Active ? (m2High ? '#22c55e' : '#38bdf8') : '#475569'}
            strokeWidth="5.5"
            strokeLinejoin="round"
          />
          {m2Active && (
            <path
              d="M 550 118 L 592 118 M 632 118 L 712 118 L 712 98"
              fill="none"
              stroke={m2High ? '#dcfce7' : '#bae6fd'}
              strokeWidth="2.2"
              strokeDasharray="6 6"
              className={m2High ? 'q6-pipe-flow' : 'q6-pipe-flow is-slow'}
            />
          )}
          {/* M2 泵浦圓體＋葉輪 */}
          <g transform="translate(612, 118)">
            <circle
              r="20"
              fill="#0f172a"
              stroke={controls.invOverload ? '#ef4444' : m2High ? '#22c55e' : m2Active ? '#38bdf8' : '#475569'}
              strokeWidth="2.4"
            />
            <g transform={`rotate(${snapshot.m2AngleDeg})`}>
              <line x1="-11" y1="0" x2="11" y2="0" stroke={m2Active ? '#7dd3fc' : '#64748b'} strokeWidth="2.6" strokeLinecap="round" />
              <line x1="0" y1="-11" x2="0" y2="11" stroke={m2Active ? '#7dd3fc' : '#64748b'} strokeWidth="2.6" strokeLinecap="round" />
              <circle r="3.5" fill={m2Active ? (m2High ? '#22c55e' : '#38bdf8') : '#475569'} />
            </g>
            <text x="0" y="32" textAnchor="middle" fill="#e2e8f0" fontSize="10" fontWeight="800" fontFamily="monospace">
              M2 1HP {m2High ? '(100%)' : m2Active ? '(40%)' : ''}
            </text>
          </g>

          <text x="708" y="25" textAnchor="end" fill="#64748b" fontSize="8.8" fontFamily="monospace">
            排放出口 ↑
          </text>
        </g>

        {/* === 右區：PXS1–PXS6 即時近接感測器列（點擊該列可直接調位至對應 S1–S6！） === */}
        <g>
          <rect x="734" y="8" width="300" height="140" rx="6" fill="#0d1526" stroke="#334155" strokeWidth="1.4" />
          <text x="746" y="24" fill="#cbd5e1" fontSize="10.5" fontWeight="800" fontFamily="monospace">
            3 線式水位近接開關（點擊各階快速調位）
          </text>

          {SENSOR_LEVELS.map((s, idx) => {
            const rowY = 30 + idx * 19;
            const active = pxsActive[s.id];
            const lvlNum = 6 - idx;
            return (
              <g
                key={s.id}
                className="q6-svg-sensor-row"
                onClick={() => onAction('SET_SWITCH', 'WATER_LEVEL', String(lvlNum))}
              >
                <rect
                  x="744"
                  y={rowY}
                  width="280"
                  height="16"
                  rx="3.5"
                  fill={active ? 'rgba(14, 165, 233, 0.16)' : '#09101d'}
                  stroke={active ? (lvlNum >= 5 ? '#f59e0b' : '#38bdf8') : '#1e293b'}
                  strokeWidth="1"
                />
                <circle
                  cx="756"
                  cy={rowY + 8}
                  r="4"
                  fill={active ? (lvlNum >= 5 ? '#f59e0b' : '#22c55e') : '#334155'}
                />
                <text
                  x="767"
                  y={rowY + 11.2}
                  fill={active ? '#f8fafc' : '#94a3b8'}
                  fontSize="9.8"
                  fontWeight="800"
                  fontFamily="monospace"
                >
                  {s.id} ({s.code})
                </text>
                <text
                  x="856"
                  y={rowY + 11.2}
                  fill={active ? '#bae6fd' : '#64748b'}
                  fontSize="9.2"
                  fontFamily="monospace"
                >
                  {s.desc}
                </text>
                <text
                  x="1016"
                  y={rowY + 11.2}
                  textAnchor="end"
                  fill={active ? '#4ade80' : '#475569'}
                  fontSize="9.2"
                  fontWeight="800"
                  fontFamily="monospace"
                >
                  {active ? 'ON' : 'OFF'}
                </text>
              </g>
            );
          })}
        </g>
      </svg>
    </div>
  );
}
