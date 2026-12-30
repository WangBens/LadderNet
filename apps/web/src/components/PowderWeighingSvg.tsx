import type { Q4PlantSnapshot } from '@laddernet/core-plant';
import type { PlcMemory } from '@laddernet/core-plc';

interface PowderWeighingSvgProps {
  snapshot: Q4PlantSnapshot;
  plcMemory: PlcMemory | null;
}

/**
 * 01300 第四題「粉料秤重控制系統」飽滿放大版動態物理機構 SVG（Phase 6.2.2）：
 * - viewBox 1000×156 緊裁左右邊距（核心圖形涵蓋 x=6..994 ≥ 98.8%），顯著放大儲料桶、M1 馬達、計量桶、氣壓缸閘門與右側讀數卡；
 * - 確保 LS-G 膠囊、氣壓缸 MC2、M1 狀態卡與荷重元電橋之間寬裕分離，零文字重疊。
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
      ? 54
      : controls.lt3Full
        ? 82
        : 108;

  const hopperFillRatio = Math.max(0, Math.min(1, weightKg / 200));
  const hopperFillH = Math.max(0, hopperFillRatio * 62);
  const hopperBottomY = 116;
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
        viewBox="0 0 1000 156"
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
            <path d="M 110 21 L 260 21 L 260 98 L 206 132 L 164 132 L 110 98 Z" />
          </clipPath>
          <clipPath id="q4HopperClip">
            <polygon points="544,50 706,50 668,116 582,116" />
          </clipPath>
        </defs>

        <rect x="0" y="0" width="1000" height="156" rx="6" fill="#09111f" />
        <line x1="6" y1="147" x2="994" y2="147" stroke="#1e293b" strokeWidth="2" />

        {/* === 1. 左段（x=6..260）：放大粉料儲料桶 ＋ 清楚 LT1 / LT2 / LT3 標籤 === */}
        <g>
          <path
            d="M 110 21 L 260 21 L 260 98 L 206 132 L 164 132 L 110 98 Z"
            fill="url(#q4SiloMetal)"
            stroke="#475569"
            strokeWidth="2.6"
          />
          <g clipPath="url(#q4SiloClip)">
            <rect
              x="108"
              y={siloPowderTopY}
              width="154"
              height={136 - siloPowderTopY}
              fill="url(#q4PowderGrad)"
              opacity="0.9"
            />
          </g>
          <line x1="112" y1="47" x2="258" y2="47" stroke="#64748b" strokeDasharray="4 3" strokeWidth="1.2" />
          <line x1="112" y1="73" x2="258" y2="73" stroke="#64748b" strokeDasharray="4 3" strokeWidth="1.2" />
          <line x1="112" y1="99" x2="258" y2="99" stroke="#64748b" strokeDasharray="4 3" strokeWidth="1.2" />
          <text x="185" y="16" textAnchor="middle" fill="#e2e8f0" fontSize="13.5" fontWeight="800">
            粉料儲料桶（補償 {compPct}%）
          </text>

          {(
            [
              { id: 'LT1', cy: 35, full: controls.lt1Full, pct: '20%' },
              { id: 'LT2', cy: 61, full: controls.lt2Full, pct: '12%' },
              { id: 'LT3', cy: 87, full: controls.lt3Full, pct: '6%' },
            ] as const
          ).map((lt) => (
            <g key={lt.id}>
              <rect
                x="90"
                y={lt.cy - 8.5}
                width="19"
                height="17"
                rx="2.5"
                fill={lt.full ? '#16a34a' : '#dc2626'}
                stroke="#0f172a"
                strokeWidth="1.4"
              />
              <text
                x="84"
                y={lt.cy + 4.5}
                textAnchor="end"
                fill={lt.full ? '#86efac' : '#fca5a5'}
                fontSize="12.5"
                fontWeight="800"
                fontFamily="monospace"
              >
                {lt.id} {lt.full ? '滿' : '空'} {lt.pct}
              </text>
            </g>
          ))}
        </g>

        {/* === 2. 中左段（x=260..486）：放大 M1 下料馬達與動態輸料管 === */}
        <path
          d="M 185 132 L 185 140 L 340 140 L 340 24 L 625 24 L 625 48"
          fill="none"
          stroke="#334155"
          strokeWidth="16"
          strokeLinejoin="round"
        />
        <path
          d="M 185 132 L 185 140 L 340 140 L 340 24 L 625 24 L 625 48"
          fill="none"
          stroke={isFilling ? '#f59e0b' : '#1e293b'}
          strokeWidth="7"
          strokeDasharray={isFilling ? '10 6' : undefined}
          className={isFilling ? 'q4-flow-active' : ''}
          strokeLinejoin="round"
        />

        <g transform="translate(340, 82)">
          <circle
            cx="0"
            cy="0"
            r="29"
            fill={controls.thTripped ? '#450a0a' : isFilling ? '#1e3a5f' : '#111827'}
            stroke={controls.thTripped ? '#ef4444' : isFilling ? '#38bdf8' : '#475569'}
            strokeWidth="3.4"
          />
          <g transform={`rotate(${m1AngleDeg.toFixed(1)})`}>
            <line x1="-16" y1="0" x2="16" y2="0" stroke={isFilling ? '#fde68a' : '#64748b'} strokeWidth="4.2" strokeLinecap="round" />
            <line x1="0" y1="-16" x2="0" y2="16" stroke={isFilling ? '#fde68a' : '#64748b'} strokeWidth="4.2" strokeLinecap="round" />
            <circle cx="0" cy="0" r="5.2" fill="#f8fafc" />
          </g>
          <g transform="translate(36, -24)">
            <rect
              x="0"
              y="0"
              width="114"
              height="48"
              rx="6"
              fill="#0f172a"
              stroke={controls.thTripped ? '#ef4444' : isFilling ? '#38bdf8' : '#334155'}
              strokeWidth="1.6"
            />
            <text x="10" y="20" fill="#f1f5f9" fontSize="13" fontWeight="800">
              M1 下料馬達
            </text>
            <text
              x="10"
              y="38"
              fill={controls.thTripped ? '#fca5a5' : isFilling ? '#34d399' : '#94a3b8'}
              fontSize="12"
              fontWeight="800"
            >
              {controls.thTripped ? '⚠ TH 過載' : isFilling ? '● 20 kg/s' : '○ MC1 停止'}
            </text>
          </g>
        </g>

        {/* === 3. 中右段（x=496..806）：放大計量桶 ＋ 獨立 LS-G 膠囊 ＋ 右上氣壓缸 MC2（寬裕零重疊） === */}
        <g>
          {isFilling && (
            <line
              x1="625"
              y1="38"
              x2="625"
              y2={Math.max(54, hopperTopY + 4)}
              stroke="#fbbf24"
              strokeWidth="8"
              strokeDasharray="6 5"
              className="q4-flow-active"
            />
          )}

          {/* 左側荷重元支點（與 M1 狀態卡保持 >=20px 間距） */}
          <line x1="506" y1="88" x2="562" y2="88" stroke="#94a3b8" strokeWidth="4.2" />
          <polygon points="530,90 520,116 540,116" fill="#64748b" />
          <rect x="498" y="81" width="15" height="15" rx="2.5" fill="#38bdf8" stroke="#0f172a" strokeWidth="1.3" />
          <text x="526" y="134" textAnchor="middle" fill="#7dd3fc" fontSize="11.5" fontWeight="800">
            荷重元電橋
          </text>

          {/* 大尺寸計量桶與動態粉位 */}
          <polygon
            points="544,50 706,50 668,116 582,116"
            fill="#0d1729"
            stroke="#38bdf8"
            strokeWidth="2.8"
          />
          {hopperFillH > 0.5 && (
            <g clipPath="url(#q4HopperClip)">
              <rect
                x="542"
                y={hopperTopY}
                width="166"
                height={hopperFillH + 2}
                fill="url(#q4PowderGrad)"
                opacity="0.92"
              />
            </g>
          )}
          <text
            x="625"
            y="92"
            textAnchor="middle"
            fill="#ffffff"
            fontSize="18.5"
            fontWeight="900"
            fontFamily="monospace"
            stroke="#09111f"
            strokeWidth="3.6"
            paintOrder="stroke"
          >
            {weightKg.toFixed(1)} kg
          </text>

          {/* 出料閘門（實線關閉／虛線開啟） */}
          {isGateOpenVisual ? (
            <>
              <line x1="584" y1="118" x2="666" y2="118" stroke="#475569" strokeWidth="2" strokeDasharray="4 3" />
              <line
                x1="584"
                y1="118"
                x2="652"
                y2="144"
                stroke="#f59e0b"
                strokeWidth="4.4"
                strokeDasharray="5 3"
                strokeLinecap="round"
              />
              {(isDischarging || weightKg > 0.1) && (
                <line
                  x1="625"
                  y1="120"
                  x2="625"
                  y2="152"
                  stroke="#fbbf24"
                  strokeWidth="8.5"
                  strokeDasharray="5 4"
                  className="q4-flow-active"
                />
              )}
            </>
          ) : (
            <line x1="582" y1="118" x2="668" y2="118" stroke="#22c55e" strokeWidth="5" strokeLinecap="round" />
          )}

          {/* 右上方獨立氣壓缸 Sol. (MC2) */}
          <g transform="translate(710, 52)">
            <rect
              x="0"
              y="0"
              width="92"
              height="34"
              rx="5"
              fill="#1e293b"
              stroke={isDischarging ? '#f59e0b' : '#475569'}
              strokeWidth="1.9"
            />
            <text x="46" y="15" textAnchor="middle" fill={isDischarging ? '#fde68a' : '#e2e8f0'} fontSize="12" fontWeight="800">
              氣壓缸 MC2
            </text>
            <text x="46" y="29" textAnchor="middle" fill={isDischarging ? '#fbbf24' : '#94a3b8'} fontSize="10.5" fontWeight="700">
              {isDischarging ? '● 開閘排料' : '○ 關閉待命'}
            </text>
            <line
              x1="4"
              y1="34"
              x2={isGateOpenVisual ? -54 : -42}
              y2={isGateOpenVisual ? 84 : 64}
              stroke={isDischarging ? '#fbbf24' : '#94a3b8'}
              strokeWidth="3.6"
              strokeLinecap="round"
            />
          </g>

          {/* 右下方獨立 LS-G 限位膠囊（徹底遠離氣壓缸與荷重元） */}
          <g transform="translate(708, 108)">
            <rect
              x="0"
              y="0"
              width="96"
              height="28"
              rx="5"
              fill={gateClosed ? 'rgba(16,185,129,0.18)' : 'rgba(245,158,11,0.2)'}
              stroke={gateClosed ? '#22c55e' : '#f59e0b'}
              strokeWidth="1.5"
            />
            <circle cx="14" cy="14" r="5" fill={gateClosed ? '#22c55e' : '#f59e0b'} />
            <text
              x="25"
              y="18.5"
              fill={gateClosed ? '#86efac' : '#fde68a'}
              fontSize="12"
              fontWeight="800"
              fontFamily="monospace"
            >
              LS-G {gateClosed ? '關妥' : '開啟'}
            </text>
          </g>
        </g>

        {/* === 4. 右段（x=814..994）：高對比讀數卡 === */}
        <g transform="translate(814, 16)">
          <rect x="0" y="0" width="180" height="122" rx="7" fill="#0f172a" stroke="#334155" strokeWidth="1.7" />

          <text x="11" y="25" fill="#94a3b8" fontSize="11.5" fontWeight="700">VR 圈數</text>
          <text x="169" y="26" textAnchor="end" fill="#f8fafc" fontSize="13.5" fontWeight="900" fontFamily="monospace">
            {vrTurns.toFixed(2)} / 3.00
          </text>
          <line x1="11" y1="39" x2="169" y2="39" stroke="#1e293b" strokeWidth="1.2" />

          <text x="11" y="63" fill="#94a3b8" fontSize="11.5" fontWeight="700">42307 原始值</text>
          <text x="169" y="64" textAnchor="end" fill="#6ee7b7" fontSize="14" fontWeight="900" fontFamily="monospace">
            {loadCellRaw}
          </text>
          <line x1="11" y1="77" x2="169" y2="77" stroke="#1e293b" strokeWidth="1.2" />

          <text x="11" y="102" fill="#94a3b8" fontSize="11.5" fontWeight="700">目前模式</text>
          <text x="169" y="103" textAnchor="end" fill="#fde68a" fontSize="13" fontWeight="900">
            {modeLabel}
          </text>
        </g>
      </svg>
    </div>
  );
}
