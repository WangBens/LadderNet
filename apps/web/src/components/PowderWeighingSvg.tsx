import type { Q4PlantSnapshot } from '@laddernet/core-plant';
import type { PlcMemory } from '@laddernet/core-plc';

interface PowderWeighingSvgProps {
  snapshot: Q4PlantSnapshot;
  plcMemory: PlcMemory | null;
}

/**
 * 01300 第四題「粉料秤重控制系統」寬扁滿幅動態物理機構 SVG（Phase 6.2.1）：
 * - viewBox 1060×148 水平撐滿（核心圖形涵蓋 x=16..1046 ≥ 97%），徹底消滅兩側黑邊；
 * - 移除 SVG 內重複之 FATEK FBs-1HLC5 標頭，四段分工清晰且徹底拉開 LS-G 與氣壓缸 MC2 標籤零重疊：
 *   1) 左段（x=16..270）：大尺寸儲料桶＋清楚 LT1/LT2/LT3 標籤
 *   2) 中左段（x=305..495）：大尺寸下料馬達 M1 (MC1) 與動態落料管
 *   3) 中右段（x=525..835）：大尺寸計量桶（動態粉位＋大字重量）、荷重元支點、獨立 LS-G 膠囊與右上氣壓缸 MC2
 *   4) 右段（x=855..1046）：高對比讀數卡（VR 圈數 / 42307 原始值 / 目前模式）
 */
export function PowderWeighingSvg({
  snapshot,
  plcMemory,
}: PowderWeighingSvgProps) {
  const { controls, loads, weightKg, vrTurns, gateClosed, m1AngleDeg, loadCellRaw } =
    snapshot;

  const d0Kg = plcMemory ? ((plcMemory.D[0] ?? 0) / 10).toFixed(1) : (controls.dswValue / 10).toFixed(1);
  const d1Kg = plcMemory ? ((plcMemory.D[1] ?? 0) / 10).toFixed(1) : '---';
  const d2Kg = plcMemory ? ((plcMemory.D[2] ?? 0) / 10).toFixed(1) : weightKg.toFixed(1);
  const d3Sec = plcMemory ? (plcMemory.D[3] ?? 0) : 0;

  const compPct = controls.lt1Full
    ? 20
    : controls.lt2Full
      ? 12
      : controls.lt3Full
        ? 6
        : 0;

  const siloPowderTopY = controls.lt1Full
    ? 26
    : controls.lt2Full
      ? 52
      : controls.lt3Full
        ? 78
        : 102;

  const hopperFillRatio = Math.max(0, Math.min(1, weightKg / 200));
  const hopperFillH = Math.max(0, hopperFillRatio * 56);
  const hopperBottomY = 110;
  const hopperTopY = hopperBottomY - hopperFillH;

  const isFilling = controls.nfbOn && loads.MC1 && !controls.thTripped;
  const isDischarging = controls.nfbOn && loads.MC2;
  const isGateOpenVisual = !gateClosed;

  const modeLabel =
    controls.cos4Position === '1'
      ? 'COS4=1 手動'
      : controls.cos4Position === '2'
        ? 'COS4=2 自動'
        : 'COS4=0 BZ停';

  return (
    <div className="q4-weigh-stage">
      <div className="q4-weigh-telemetry-bar">
        <div className="q4-weigh-title-group">
          <strong>粉料儲料桶 · 荷重元秤重機構</strong>
          <span
            className={`q4-state-pill ${
              controls.pb4EmsLatched
                ? 'is-danger'
                : controls.thTripped
                  ? 'is-danger'
                  : isFilling
                    ? 'is-fill'
                    : isDischarging
                      ? 'is-discharge'
                      : ''
            }`}
          >
            {controls.pb4EmsLatched
              ? 'EMS 急停'
              : controls.thTripped
                ? 'TH 過載'
                : isFilling
                  ? 'M1 下料中'
                  : isDischarging
                    ? 'MC2 開閘出料中'
                    : '待機就緒'}
          </span>
        </div>

        <div className="q4-weigh-readouts">
          <span className="q3-readout-chip">
            設定 D0 <strong>{d0Kg} kg</strong>
          </span>
          <span className="q3-readout-chip is-pos">
            切斷 D1 <strong>{d1Kg} kg</strong> ({compPct}%)
          </span>
          <span className="q3-readout-chip is-rpm">
            計量 D2 <strong>{d2Kg} kg</strong>
          </span>
          <span className={`q3-readout-chip ${d3Sec > 0 ? 'is-ready' : 'is-idle'}`}>
            倒數 D3 <strong>{d3Sec} s</strong>
          </span>
          <span className={`q3-readout-chip ${gateClosed ? 'is-ready' : 'is-idle'}`}>
            LS-G <strong>{gateClosed ? '關妥' : '開啟'}</strong>
          </span>
        </div>
      </div>

      <svg
        viewBox="0 0 1060 148"
        className="q4-weigh-svg"
        preserveAspectRatio="xMidYMid meet"
        role="img"
        aria-label={`粉料秤重系統即時動畫：計量值 ${weightKg.toFixed(1)} kg，閘門${gateClosed ? '關閉' : '開啟'}`}
      >
        <defs>
          <linearGradient id="q4SiloMetal" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#334155" />
            <stop offset="45%" stopColor="#1e293b" />
            <stop offset="100%" stopColor="#0f172a" />
          </linearGradient>
          <linearGradient id="q4PowderGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#fde68a" />
            <stop offset="100%" stopColor="#d97706" />
          </linearGradient>
          <clipPath id="q4SiloClip">
            <path d="M 118 20 L 268 20 L 268 94 L 214 126 L 172 126 L 118 94 Z" />
          </clipPath>
          <clipPath id="q4HopperClip">
            <polygon points="576,50 742,50 704,110 614,110" />
          </clipPath>
        </defs>

        <rect x="0" y="0" width="1060" height="148" rx="6" fill="#09111f" />
        <line x1="14" y1="140" x2="1046" y2="140" stroke="#1e293b" strokeWidth="2" />

        {/* === 1. 左段（x=16..270）：大尺寸粉料儲料桶 ＋ 清楚 LT1 / LT2 / LT3 標籤 === */}
        <g>
          <path
            d="M 118 20 L 268 20 L 268 94 L 214 126 L 172 126 L 118 94 Z"
            fill="url(#q4SiloMetal)"
            stroke="#475569"
            strokeWidth="2.4"
          />
          <g clipPath="url(#q4SiloClip)">
            <rect
              x="116"
              y={siloPowderTopY}
              width="154"
              height={130 - siloPowderTopY}
              fill="url(#q4PowderGrad)"
              opacity="0.9"
            />
          </g>
          {/* 三段位準分隔虛線 */}
          <line x1="120" y1="45" x2="266" y2="45" stroke="#64748b" strokeDasharray="4 3" strokeWidth="1.2" />
          <line x1="120" y1="70" x2="266" y2="70" stroke="#64748b" strokeDasharray="4 3" strokeWidth="1.2" />
          <line x1="120" y1="95" x2="266" y2="95" stroke="#64748b" strokeDasharray="4 3" strokeWidth="1.2" />
          <text x="193" y="15" textAnchor="middle" fill="#e2e8f0" fontSize="12.5" fontWeight="800">
            粉料儲料桶（補償 {compPct}%）
          </text>

          {/* LT1 / LT2 / LT3 左側高對比標籤 */}
          {(
            [
              { id: 'LT1', cy: 33, full: controls.lt1Full, pct: '20%' },
              { id: 'LT2', cy: 58, full: controls.lt2Full, pct: '12%' },
              { id: 'LT3', cy: 83, full: controls.lt3Full, pct: '6%' },
            ] as const
          ).map((lt) => (
            <g key={lt.id}>
              <rect
                x="98"
                y={lt.cy - 8}
                width="19"
                height="16"
                rx="2.5"
                fill={lt.full ? '#16a34a' : '#dc2626'}
                stroke="#0f172a"
                strokeWidth="1.4"
              />
              <text
                x="92"
                y={lt.cy + 4.5}
                textAnchor="end"
                fill={lt.full ? '#86efac' : '#fca5a5'}
                fontSize="12"
                fontWeight="800"
                fontFamily="monospace"
              >
                {lt.id} {lt.full ? '滿' : '空'} {lt.pct}
              </text>
            </g>
          ))}
        </g>

        {/* === 2. 中左段（x=270..520）：大尺寸下料馬達 M1 (MC1) 與動態落料管 === */}
        <path
          d="M 193 126 L 193 134 L 368 134 L 368 26 L 659 26 L 659 48"
          fill="none"
          stroke="#334155"
          strokeWidth="15"
          strokeLinejoin="round"
        />
        <path
          d="M 193 126 L 193 134 L 368 134 L 368 26 L 659 26 L 659 48"
          fill="none"
          stroke={isFilling ? '#f59e0b' : '#1e293b'}
          strokeWidth="6.5"
          strokeDasharray={isFilling ? '10 6' : undefined}
          className={isFilling ? 'q4-flow-active' : ''}
          strokeLinejoin="round"
        />

        <g transform="translate(368, 78)">
          <circle
            cx="0"
            cy="0"
            r="27"
            fill={controls.thTripped ? '#450a0a' : isFilling ? '#1e3a5f' : '#111827'}
            stroke={controls.thTripped ? '#ef4444' : isFilling ? '#38bdf8' : '#475569'}
            strokeWidth="3.2"
          />
          <g transform={`rotate(${m1AngleDeg.toFixed(1)})`}>
            <line x1="-15" y1="0" x2="15" y2="0" stroke={isFilling ? '#fde68a' : '#64748b'} strokeWidth="4" strokeLinecap="round" />
            <line x1="0" y1="-15" x2="0" y2="15" stroke={isFilling ? '#fde68a' : '#64748b'} strokeWidth="4" strokeLinecap="round" />
            <circle cx="0" cy="0" r="5" fill="#f8fafc" />
          </g>
          {/* M1 狀態卡置於馬達右側清楚顯示，與右側荷重元電橋保留寬裕間距 */}
          <g transform="translate(34, -22)">
            <rect
              x="0"
              y="0"
              width="114"
              height="44"
              rx="6"
              fill="#0f172a"
              stroke={controls.thTripped ? '#ef4444' : isFilling ? '#38bdf8' : '#334155'}
              strokeWidth="1.5"
            />
            <text x="9" y="18" fill="#f1f5f9" fontSize="12" fontWeight="800">
              M1 下料馬達
            </text>
            <text
              x="9"
              y="35"
              fill={controls.thTripped ? '#fca5a5' : isFilling ? '#34d399' : '#94a3b8'}
              fontSize="11.5"
              fontWeight="800"
            >
              {controls.thTripped ? '⚠ TH 過載' : isFilling ? '● 20 kg/s' : '○ MC1 停止'}
            </text>
          </g>
        </g>

        {/* === 3. 中右段（x=530..836）：大尺寸計量桶 ＋ 獨立 LS-G 膠囊 ＋ 右上氣壓缸 MC2（徹底零重疊） === */}
        <g>
          {/* 下落粉料粒子 */}
          {isFilling && (
            <line
              x1="659"
              y1="38"
              x2="659"
              y2={Math.max(54, hopperTopY + 4)}
              stroke="#fbbf24"
              strokeWidth="7.5"
              strokeDasharray="6 5"
              className="q4-flow-active"
            />
          )}

          {/* 左側荷重元支點 */}
          <line x1="538" y1="84" x2="594" y2="84" stroke="#94a3b8" strokeWidth="4" />
          <polygon points="562,86 552,110 572,110" fill="#64748b" />
          <rect x="530" y="77" width="14" height="14" rx="2.5" fill="#38bdf8" stroke="#0f172a" strokeWidth="1.3" />
          <text x="556" y="126" textAnchor="middle" fill="#7dd3fc" fontSize="11" fontWeight="800">
            荷重元電橋
          </text>

          {/* 大尺寸計量桶本體與動態粉位 */}
          <polygon
            points="576,50 742,50 704,110 614,110"
            fill="#0d1729"
            stroke="#38bdf8"
            strokeWidth="2.6"
          />
          {hopperFillH > 0.5 && (
            <g clipPath="url(#q4HopperClip)">
              <rect
                x="574"
                y={hopperTopY}
                width="170"
                height={hopperFillH + 2}
                fill="url(#q4PowderGrad)"
                opacity="0.92"
              />
            </g>
          )}
          <text
            x="659"
            y="88"
            textAnchor="middle"
            fill="#ffffff"
            fontSize="17"
            fontWeight="900"
            fontFamily="monospace"
            stroke="#09111f"
            strokeWidth="3.5"
            paintOrder="stroke"
          >
            {weightKg.toFixed(1)} kg
          </text>

          {/* 出料閘門（實線關閉／虛線開啟） */}
          {isGateOpenVisual ? (
            <>
              <line x1="616" y1="112" x2="702" y2="112" stroke="#475569" strokeWidth="2" strokeDasharray="4 3" />
              <line
                x1="616"
                y1="112"
                x2="684"
                y2="136"
                stroke="#f59e0b"
                strokeWidth="4.2"
                strokeDasharray="5 3"
                strokeLinecap="round"
              />
              {(isDischarging || weightKg > 0.1) && (
                <line
                  x1="659"
                  y1="114"
                  x2="659"
                  y2="144"
                  stroke="#fbbf24"
                  strokeWidth="8"
                  strokeDasharray="5 4"
                  className="q4-flow-active"
                />
              )}
            </>
          ) : (
            <line x1="614" y1="112" x2="704" y2="112" stroke="#22c55e" strokeWidth="4.8" strokeLinecap="round" />
          )}

          {/* 右上方獨立氣壓缸 Sol. (MC2) — 與下方 LS-G 徹底拉開零重疊 */}
          <g transform="translate(744, 54)">
            <rect
              x="0"
              y="0"
              width="88"
              height="30"
              rx="5"
              fill="#1e293b"
              stroke={isDischarging ? '#f59e0b' : '#475569'}
              strokeWidth="1.8"
            />
            <text x="44" y="13" textAnchor="middle" fill={isDischarging ? '#fde68a' : '#e2e8f0'} fontSize="11.5" fontWeight="800">
              氣壓缸 MC2
            </text>
            <text x="44" y="25" textAnchor="middle" fill={isDischarging ? '#fbbf24' : '#94a3b8'} fontSize="10" fontWeight="700">
              {isDischarging ? '● 開閘排料' : '○ 關閉待命'}
            </text>
            <line
              x1="4"
              y1="30"
              x2={isGateOpenVisual ? -54 : -42}
              y2={isGateOpenVisual ? 78 : 58}
              stroke={isDischarging ? '#fbbf24' : '#94a3b8'}
              strokeWidth="3.5"
              strokeLinecap="round"
            />
          </g>

          {/* 右下方獨立 LS-G 限位狀態膠囊（x=736..836, y=104..132），遠離氣壓缸與荷重元零重疊 */}
          <g transform="translate(736, 104)">
            <rect
              x="0"
              y="0"
              width="98"
              height="26"
              rx="5"
              fill={gateClosed ? 'rgba(16,185,129,0.18)' : 'rgba(245,158,11,0.2)'}
              stroke={gateClosed ? '#22c55e' : '#f59e0b'}
              strokeWidth="1.4"
            />
            <circle cx="13" cy="13" r="4.8" fill={gateClosed ? '#22c55e' : '#f59e0b'} />
            <text
              x="24"
              y="17"
              fill={gateClosed ? '#86efac' : '#fde68a'}
              fontSize="11.5"
              fontWeight="800"
              fontFamily="monospace"
            >
              LS-G {gateClosed ? '關妥' : '開啟'}
            </text>
          </g>
        </g>

        {/* === 4. 右段（x=854..1046）：精簡高對比讀數卡（VR 圈數 / 42307 原始值 / 目前模式） === */}
        <g transform="translate(854, 16)">
          <rect x="0" y="0" width="192" height="114" rx="7" fill="#0f172a" stroke="#334155" strokeWidth="1.6" />

          <text x="12" y="23" fill="#94a3b8" fontSize="11" fontWeight="700">VR 多圈模擬</text>
          <text x="180" y="24" textAnchor="end" fill="#f8fafc" fontSize="13" fontWeight="900" fontFamily="monospace">
            {vrTurns.toFixed(2)} / 3.00 圈
          </text>
          <line x1="12" y1="35" x2="180" y2="35" stroke="#1e293b" strokeWidth="1.2" />

          <text x="12" y="57" fill="#94a3b8" fontSize="11" fontWeight="700">42307 原始值</text>
          <text x="180" y="58" textAnchor="end" fill="#6ee7b7" fontSize="13" fontWeight="900" fontFamily="monospace">
            {loadCellRaw}
          </text>
          <line x1="12" y1="69" x2="180" y2="69" stroke="#1e293b" strokeWidth="1.2" />

          <text x="12" y="92" fill="#94a3b8" fontSize="11" fontWeight="700">目前模式</text>
          <text x="180" y="93" textAnchor="end" fill="#fde68a" fontSize="12.5" fontWeight="900">
            {modeLabel}
          </text>
        </g>
      </svg>
    </div>
  );
}
