import type { Q4PlantSnapshot } from '@laddernet/core-plant';
import type { PlcMemory } from '@laddernet/core-plc';

interface PowderWeighingSvgProps {
  snapshot: Q4PlantSnapshot;
  plcMemory: PlcMemory | null;
}

/**
 * 01300 第四題「粉料秤重控制系統」滿幅動態物理機構 SVG：
 * - 左側：三段料位粉料儲料桶（LT1 高位準 / LT2 中位準 / LT3 低位準即時填充高度與狀態燈）
 * - 中央：下料電動機 M1 (MC1) 螺旋／葉輪旋轉與粉料下落粒子 → 計量桶動態堆積與重量讀數
 * - 下右：出料氣壓缸電磁閥 Sol. (MC2) 開閘動畫與出料粒子 ＋ LS-G 限位指標（實線關閉／虛線開啟）
 * - 右側：荷重元電橋與 VR 模擬器即時讀數摘要（0.0–200.0 kg、設定值 D0、切斷值 D1、倒數 D3）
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

  // 儲料桶粉料視覺高度（依 LT1/LT2/LT3 反映 4 段料位）
  const siloPowderTopY = controls.lt1Full
    ? 24
    : controls.lt2Full
      ? 52
      : controls.lt3Full
        ? 80
        : 108;

  // 計量桶粉料高度（0..200 kg → 0..56px）
  const hopperFillRatio = Math.max(0, Math.min(1, weightKg / 200));
  const hopperFillH = Math.max(0, hopperFillRatio * 54);
  const hopperBottomY = 136;
  const hopperTopY = hopperBottomY - hopperFillH;

  const isFilling = controls.nfbOn && loads.MC1 && !controls.thTripped;
  const isDischarging = controls.nfbOn && loads.MC2;
  const isGateOpenVisual = !gateClosed;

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
        viewBox="0 0 960 170"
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
            <path d="M 102 18 L 246 18 L 246 106 L 194 140 L 154 140 L 102 106 Z" />
          </clipPath>
          <clipPath id="q4HopperClip">
            <polygon points="402,80 564,80 526,136 440,136" />
          </clipPath>
        </defs>

        <rect x="0" y="0" width="960" height="170" rx="6" fill="#09111f" />
        <line x1="14" y1="158" x2="946" y2="158" stroke="#1e293b" strokeWidth="2" />

        {/* === 左區：粉料儲料桶 ＋ 三段位準偵測器 LT1 / LT2 / LT3 === */}
        <g>
          <path
            d="M 102 18 L 246 18 L 246 106 L 194 140 L 154 140 L 102 106 Z"
            fill="url(#q4SiloMetal)"
            stroke="#475569"
            strokeWidth="2.2"
          />
          <g clipPath="url(#q4SiloClip)">
            <rect
              x="100"
              y={siloPowderTopY}
              width="148"
              height={145 - siloPowderTopY}
              fill="url(#q4PowderGrad)"
              opacity="0.88"
            />
          </g>
          {/* 三段分隔虛線 */}
          <line x1="104" y1="44" x2="244" y2="44" stroke="#64748b" strokeDasharray="4 3" strokeWidth="1.2" />
          <line x1="104" y1="74" x2="244" y2="74" stroke="#64748b" strokeDasharray="4 3" strokeWidth="1.2" />
          <line x1="104" y1="104" x2="244" y2="104" stroke="#64748b" strokeDasharray="4 3" strokeWidth="1.2" />
          <text x="174" y="15" textAnchor="middle" fill="#cbd5e1" fontSize="11.5" fontWeight="800">
            粉料儲料桶（補償 {compPct}%）
          </text>

          {/* LT1 / LT2 / LT3 側邊位準偵測器 */}
          {(
            [
              { id: 'LT1', cy: 32, full: controls.lt1Full, pct: '20%' },
              { id: 'LT2', cy: 60, full: controls.lt2Full, pct: '12%' },
              { id: 'LT3', cy: 88, full: controls.lt3Full, pct: '6%' },
            ] as const
          ).map((lt) => (
            <g key={lt.id}>
              <rect
                x="84"
                y={lt.cy - 8}
                width="18"
                height="16"
                rx="2"
                fill={lt.full ? '#16a34a' : '#dc2626'}
                stroke="#0f172a"
                strokeWidth="1.4"
              />
              <text
                x="78"
                y={lt.cy + 4}
                textAnchor="end"
                fill={lt.full ? '#86efac' : '#fca5a5'}
                fontSize="11"
                fontWeight="800"
                fontFamily="monospace"
              >
                {lt.id} {lt.full ? '滿' : '空'} ({lt.pct})
              </text>
            </g>
          ))}
        </g>

        {/* === 輸料管路 ＋ 下料電動機 M1 (MC1) 旋轉葉輪 === */}
        <path
          d="M 174 140 L 174 150 L 320 150 L 320 44 L 483 44 L 483 78"
          fill="none"
          stroke="#334155"
          strokeWidth="14"
          strokeLinejoin="round"
        />
        <path
          d="M 174 140 L 174 150 L 320 150 L 320 44 L 483 44 L 483 78"
          fill="none"
          stroke={isFilling ? '#f59e0b' : '#1e293b'}
          strokeWidth="6"
          strokeDasharray={isFilling ? '9 6' : undefined}
          className={isFilling ? 'q4-flow-active' : ''}
          strokeLinejoin="round"
        />

        {/* M1 下料馬達旋轉葉輪 */}
        <g transform="translate(320, 96)">
          <circle
            cx="0"
            cy="0"
            r="24"
            fill={controls.thTripped ? '#450a0a' : isFilling ? '#1e3a5f' : '#111827'}
            stroke={controls.thTripped ? '#ef4444' : isFilling ? '#38bdf8' : '#475569'}
            strokeWidth="3"
          />
          <g transform={`rotate(${m1AngleDeg.toFixed(1)})`}>
            <line x1="-13" y1="0" x2="13" y2="0" stroke={isFilling ? '#fde68a' : '#64748b'} strokeWidth="3.5" strokeLinecap="round" />
            <line x1="0" y1="-13" x2="0" y2="13" stroke={isFilling ? '#fde68a' : '#64748b'} strokeWidth="3.5" strokeLinecap="round" />
            <circle cx="0" cy="0" r="4.2" fill="#f8fafc" />
          </g>
          <text x="0" y="-31" textAnchor="middle" fill="#e2e8f0" fontSize="11" fontWeight="800">
            M1 下料馬達 (MC1)
          </text>
          <text
            x="0"
            y="38"
            textAnchor="middle"
            fill={controls.thTripped ? '#fca5a5' : isFilling ? '#34d399' : '#94a3b8'}
            fontSize="10.5"
            fontWeight="800"
          >
            {controls.thTripped ? 'TH 過載跳脫' : isFilling ? '● 進料 20kg/s' : '○ 停止'}
          </text>
        </g>

        {/* === 中央：計量桶 ＋ 下落粉料 ＋ 出料氣壓缸閘門 (MC2) ＋ LS-G === */}
        <g>
          {/* 下落粉料粒子 */}
          {isFilling && (
            <line
              x1="483"
              y1="62"
              x2="483"
              y2={Math.max(82, hopperTopY + 4)}
              stroke="#fbbf24"
              strokeWidth="7"
              strokeDasharray="6 5"
              className="q4-flow-active"
            />
          )}

          {/* 荷重元秤台橫梁與支點 */}
          <line x1="366" y1="108" x2="424" y2="108" stroke="#94a3b8" strokeWidth="4" />
          <polygon points="395,110 385,134 405,134" fill="#64748b" />
          <rect x="358" y="102" width="14" height="12" rx="2" fill="#38bdf8" stroke="#0f172a" strokeWidth="1.2" />
          <text x="365" y="148" textAnchor="middle" fill="#7dd3fc" fontSize="10" fontWeight="800">
            荷重元電橋
          </text>

          {/* 計量桶本體與粉料堆積 */}
          <polygon
            points="402,80 564,80 526,136 440,136"
            fill="#0d1729"
            stroke="#38bdf8"
            strokeWidth="2.4"
          />
          {hopperFillH > 0.5 && (
            <g clipPath="url(#q4HopperClip)">
              <rect
                x="400"
                y={hopperTopY}
                width="166"
                height={hopperFillH + 2}
                fill="url(#q4PowderGrad)"
                opacity="0.92"
              />
            </g>
          )}
          <text x="483" y="112" textAnchor="middle" fill="#ffffff" fontSize="15" fontWeight="900" fontFamily="monospace" stroke="#09111f" strokeWidth="3" paintOrder="stroke">
            {weightKg.toFixed(1)} kg
          </text>

          {/* 出料閘門（實線關閉／虛線開啟，對齊官方圖示） */}
          {isGateOpenVisual ? (
            <>
              <line
                x1="442"
                y1="138"
                x2="524"
                y2="138"
                stroke="#475569"
                strokeWidth="2"
                strokeDasharray="4 3"
              />
              <line
                x1="442"
                y1="138"
                x2="508"
                y2="162"
                stroke="#f59e0b"
                strokeWidth="4"
                strokeDasharray="5 3"
                strokeLinecap="round"
              />
              {(isDischarging || weightKg > 0.1) && (
                <line
                  x1="483"
                  y1="138"
                  x2="483"
                  y2="166"
                  stroke="#fbbf24"
                  strokeWidth="8"
                  strokeDasharray="5 4"
                  className="q4-flow-active"
                />
              )}
            </>
          ) : (
            <line
              x1="440"
              y1="138"
              x2="526"
              y2="138"
              stroke="#22c55e"
              strokeWidth="4.5"
              strokeLinecap="round"
            />
          )}

          {/* 右側氣壓缸 Sol. (MC2) */}
          <g transform="translate(556, 98)">
            <rect
              x="0"
              y="0"
              width="74"
              height="24"
              rx="4"
              fill="#1e293b"
              stroke={isDischarging ? '#f59e0b' : '#475569'}
              strokeWidth="1.8"
            />
            <text x="37" y="15.5" textAnchor="middle" fill={isDischarging ? '#fde68a' : '#cbd5e1'} fontSize="10.5" fontWeight="800">
              氣壓缸 MC2
            </text>
            <line
              x1="0"
              y1="12"
              x2={isGateOpenVisual ? -44 : -30}
              y2={isGateOpenVisual ? 52 : 40}
              stroke={isDischarging ? '#fbbf24' : '#94a3b8'}
              strokeWidth="3.5"
              strokeLinecap="round"
            />
          </g>

          {/* LS-G 限位開關狀態標記 */}
          <g transform="translate(416, 146)">
            <circle
              cx="8"
              cy="4"
              r="5"
              fill={gateClosed ? '#22c55e' : '#f59e0b'}
              stroke="#0f172a"
              strokeWidth="1.2"
            />
            <text
              x="-2"
              y="8"
              textAnchor="end"
              fill={gateClosed ? '#6ee7b7' : '#fde68a'}
              fontSize="10.5"
              fontWeight="800"
              fontFamily="monospace"
            >
              LS-G {gateClosed ? '動作(關)' : '未動(開)'}
            </text>
          </g>
        </g>

        {/* === 右區：FBs-1HLC5 稱重轉換與 VR 狀態摘要卡 === */}
        <g transform="translate(674, 22)">
          <rect x="0" y="0" width="268" height="122" rx="7" fill="#0f172a" stroke="#334155" strokeWidth="1.6" />
          <text x="14" y="22" fill="#7dd3fc" fontSize="12" fontWeight="800" fontFamily="monospace">
            FATEK FBs-1HLC5 · CH2 RS-485
          </text>
          <line x1="12" y1="30" x2="256" y2="30" stroke="#1e293b" strokeWidth="1.2" />

          <text x="14" y="50" fill="#94a3b8" fontSize="11">VR 旋轉位置</text>
          <text x="254" y="50" textAnchor="end" fill="#f8fafc" fontSize="12" fontWeight="800" fontFamily="monospace">
            {vrTurns.toFixed(2)} / 3.00 圈
          </text>

          <text x="14" y="72" fill="#94a3b8" fontSize="11">42307 原始計數</text>
          <text x="254" y="72" textAnchor="end" fill="#6ee7b7" fontSize="12" fontWeight="800" fontFamily="monospace">
            {loadCellRaw} / 20000
          </text>

          <text x="14" y="94" fill="#94a3b8" fontSize="11">目前運轉模式</text>
          <text x="254" y="94" textAnchor="end" fill="#fde68a" fontSize="12" fontWeight="800">
            {controls.cos4Position === '1'
              ? 'COS4=1 手動操作'
              : controls.cos4Position === '2'
                ? 'COS4=2 自動操作'
                : 'COS4=0 BZ 停'}
          </text>

          <text x="14" y="114" fill="#64748b" fontSize="10" fontFamily="monospace">
            Station 1 · 19200bps · 8-N-1 · 4 位 BCD DSW
          </text>
        </g>
      </svg>
    </div>
  );
}
