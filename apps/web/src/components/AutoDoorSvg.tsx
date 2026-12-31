import type { PhysicalActionType, Q5PlantSnapshot } from '@laddernet/core-plant';

interface AutoDoorSvgProps {
  snapshot: Q5PlantSnapshot;
  highlightedTarget?: string | null;
  onAction: (
    action: PhysicalActionType,
    target: string,
    value?: string | boolean | number,
  ) => void;
}

/**
 * 01300 第五題「自動門開閉控制」寬幅滿屏動態機構 SVG（viewBox="0 0 1040 158"，水平覆蓋 ≥ 92%）：
 * - 頂部皮帶傳動導軌箱：左惰輪、動態傳動皮帶與吊具、右端 3HP 電動門機 M（正轉/反轉旋轉與狀態膠囊）；
 * - 兩端極限開關 LS1（左全開）與 LS2（右全閉）觸發即時亮燈；
 * - 中央單片滑動玻璃門（0% 全閉 ↔ 100% 全開縮入左側門袋）＋ 底部開度刻度尺；
 * - 門口兩側對照型紅外線光電開關 PH（發射/接收頭 ＋ 紅色虛線光束），直接點擊門洞即可切換活體進入／離開！
 */
export function AutoDoorSvg({
  snapshot,
  highlightedTarget = null,
  onAction,
}: AutoDoorSvgProps) {
  const { controls, door, ls1Active, ls2Active } = snapshot;
  const pct = Math.max(0, Math.min(100, door.doorPosition));

  // 玻璃門片座標：門寬 350px，全閉時佔據門口 x=456..806；全開時向左滑進門袋 x=106..456
  const doorW = 350;
  const closedX = 456;
  const openX = 106;
  const doorX = closedX - (pct / 100) * (closedX - openX);
  const hangerLeftX = doorX + 64;
  const hangerRightX = doorX + doorW - 64;
  const beltDashOffset = -((door.motorAngleDeg / 360) * 28);

  const motorStateText = door.interlockFault
    ? '互鎖故障鎖定'
    : !controls.nfbOn
      ? 'NFB 斷電停機'
      : door.direction === 'OPENING'
        ? 'MC1 正轉開門 ◀'
        : door.direction === 'CLOSING'
          ? 'MC2 反轉關門 ▶'
          : ls1Active
            ? '全開停止 (LS1)'
            : ls2Active
              ? '全閉停止 (LS2)'
              : '中途待機';

  const motorPillClass = door.interlockFault
    ? 'is-danger'
    : !controls.nfbOn
      ? 'is-poweroff'
      : door.direction === 'OPENING'
        ? 'is-open'
        : door.direction === 'CLOSING'
          ? 'is-close'
          : '';

  const phHighlighted = highlightedTarget === 'PH';

  return (
    <section
      className="q5-door-stage"
      aria-label="自動門皮帶傳動機構與紅外線活體感測動畫"
    >
      <div className="q5-door-telemetry-bar">
        <div className="q5-door-title-group">
          <strong>第五題 · 自動門開閉機構</strong>
          <span className={`q5-state-pill ${motorPillClass}`}>{motorStateText}</span>
          {!controls.nfbOn && (
            <span className="q5-state-pill is-poweroff">
              NFB OFF 保留門位 {Math.round(pct)}%
            </span>
          )}
          {controls.personPresent && (
            <span className="q5-state-pill is-danger">PH 紅外線遮斷（活體接近）</span>
          )}
        </div>

        <div className="q5-door-readouts">
          <span className="q5-tele-chip">
            開度 <b>{Math.round(pct)}%</b>
          </span>
          <span className={`q5-tele-chip ${ls1Active ? 'is-lit-green' : ''}`}>
            LS1 全開 <b>{ls1Active ? 'ON' : 'OFF'}</b>
          </span>
          <span className={`q5-tele-chip ${ls2Active ? 'is-lit-amber' : ''}`}>
            LS2 全閉 <b>{ls2Active ? 'ON' : 'OFF'}</b>
          </span>
          <span className={`q5-tele-chip ${controls.personPresent ? 'is-lit-red' : ''}`}>
            PH 感測 <b>{controls.personPresent ? '遮斷' : '正常'}</b>
          </span>
        </div>
      </div>

      <svg
        viewBox="0 0 1040 142"
        className="q5-door-svg"
        role="img"
        aria-label={`自動門開度 ${Math.round(pct)}%，${motorStateText}`}
      >
        <defs>
          <linearGradient id="q5WallBg" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#1e293b" />
            <stop offset="100%" stopColor="#0f172a" />
          </linearGradient>
          <linearGradient id="q5GlassDoor" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#64748b" stopOpacity="0.62" />
            <stop offset="45%" stopColor="#94a3b8" stopOpacity="0.4" />
            <stop offset="100%" stopColor="#334155" stopOpacity="0.72" />
          </linearGradient>
          <linearGradient id="q5HeaderBox" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#334155" />
            <stop offset="100%" stopColor="#1e293b" />
          </linearGradient>
          <pattern
            id="q5WallRibs"
            width="10"
            height="10"
            patternUnits="userSpaceOnUse"
          >
            <line x1="0" y1="0" x2="0" y2="10" stroke="#334155" strokeWidth="1" opacity="0.45" />
          </pattern>
          <pattern
            id="q5FloorHatch"
            width="12"
            height="8"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(35)"
          >
            <line x1="0" y1="0" x2="0" y2="8" stroke="#475569" strokeWidth="2" />
          </pattern>
        </defs>

        {/* 建築背景與左右牆面（水平撐滿 x=16..1024） */}
        <rect x="16" y="40" width="1008" height="92" rx="4" fill="url(#q5WallBg)" stroke="#334155" strokeWidth="1.2" />
        {/* 左側門袋牆面 */}
        <rect x="16" y="40" width="440" height="92" fill="url(#q5WallRibs)" />
        {/* 右側立柱牆面 */}
        <rect x="806" y="40" width="218" height="92" fill="url(#q5WallRibs)" />

        {/* 中央深色門口通路（x=456..806，直接點擊即可切換 PH 紅外線活體進入／離開） */}
        <rect x="456" y="40" width="350" height="92" fill="#070d19" stroke="#475569" strokeWidth="1.4" />

        {/* 頂部皮帶傳動導軌橫樑箱（對齊附圖 5-1） */}
        <rect x="16" y="4" width="1008" height="36" rx="5" fill="url(#q5HeaderBox)" stroke="#475569" strokeWidth="1.4" />
        {/* 滑動導軌 */}
        <line x1="76" y1="32" x2="862" y2="32" stroke="#94a3b8" strokeWidth="3" strokeLinecap="round" />

        {/* 左端從動惰輪 */}
        <g transform="translate(88, 20)">
          <circle cx="0" cy="0" r="9.5" fill="#1e293b" stroke="#94a3b8" strokeWidth="2" />
          <g transform={`rotate(${door.motorAngleDeg})`}>
            <line x1="-6" y1="0" x2="6" y2="0" stroke="#cbd5e1" strokeWidth="1.6" />
            <line x1="0" y1="-6" x2="0" y2="6" stroke="#cbd5e1" strokeWidth="1.6" />
          </g>
          <circle cx="0" cy="0" r="2.6" fill="#64748b" />
        </g>

        {/* 動態傳動皮帶（上下皮帶環路） */}
        <line
          x1="88"
          y1="11.5"
          x2="928"
          y2="11.5"
          stroke={door.motorRunning ? '#38bdf8' : '#64748b'}
          strokeWidth="2.2"
          strokeDasharray="8 6"
          strokeDashoffset={beltDashOffset}
        />
        <line
          x1="88"
          y1="28.5"
          x2="928"
          y2="28.5"
          stroke={door.motorRunning ? '#38bdf8' : '#64748b'}
          strokeWidth="2.2"
          strokeDasharray="8 6"
          strokeDashoffset={-beltDashOffset}
        />
        <text x="278" y="23" textAnchor="middle" fill="#cbd5e1" fontSize="10" fontWeight="700">
          傳動皮帶
        </text>

        {/* 右端電動門機 M（3φ 220V 3HP 附齒輪減速與煞車） */}
        <g transform="translate(928, 20)">
          <rect
            x="-22"
            y="-14"
            width="106"
            height="28"
            rx="5"
            fill={door.interlockFault ? '#450a0a' : door.motorRunning ? '#0c243a' : '#0f172a'}
            stroke={
              door.interlockFault
                ? '#ef4444'
                : door.direction === 'OPENING'
                  ? '#22c55e'
                  : door.direction === 'CLOSING'
                    ? '#f59e0b'
                    : '#64748b'
            }
            strokeWidth="1.8"
          />
          {/* 主動驅動輪 */}
          <circle cx="0" cy="0" r="9.5" fill="#1e293b" stroke="#cbd5e1" strokeWidth="2" />
          <g transform={`rotate(${door.motorAngleDeg})`}>
            <line x1="-6.5" y1="0" x2="6.5" y2="0" stroke="#38bdf8" strokeWidth="2" />
            <line x1="0" y1="-6.5" x2="0" y2="6.5" stroke="#38bdf8" strokeWidth="2" />
          </g>
          {/* 馬達圓體 */}
          <circle
            cx="40"
            cy="0"
            r="11"
            fill={door.motorRunning ? '#0ea5e9' : '#334155'}
            fillOpacity={door.motorRunning ? '0.28' : '0.6'}
            stroke={door.motorRunning ? '#38bdf8' : '#94a3b8'}
            strokeWidth="1.6"
          />
          <text x="40" y="3.8" textAnchor="middle" fill="#f8fafc" fontSize="11" fontWeight="900" fontFamily="monospace">
            M
          </text>
          <text x="68" y="3.5" textAnchor="middle" fill="#94a3b8" fontSize="9.5" fontWeight="800">
            {door.direction === 'OPENING' ? '正轉' : door.direction === 'CLOSING' ? '反轉' : '3HP'}
          </text>
        </g>

        {/* 左極限開關 LS1（全開極限，位於門左緣抵達處 x=106） */}
        <g transform="translate(46, 46)">
          <rect
            x="-22"
            y="0"
            width="48"
            height="24"
            rx="4"
            fill={ls1Active ? '#064e3b' : '#111827'}
            stroke={ls1Active ? '#22c55e' : '#475569'}
            strokeWidth="1.5"
          />
          <circle cx="-11" cy="12" r="4" fill={ls1Active ? '#4ade80' : '#334155'} />
          <text x="8" y="15.5" textAnchor="middle" fill={ls1Active ? '#bbf7d0' : '#cbd5e1'} fontSize="10.5" fontWeight="800" fontFamily="monospace">
            LS1
          </text>
          {/* 撞擊觸桿 */}
          <line x1="26" y1="12" x2="36" y2={ls1Active ? '6' : '12'} stroke={ls1Active ? '#4ade80' : '#94a3b8'} strokeWidth="2.4" strokeLinecap="round" />
        </g>

        {/* 右極限開關 LS2（全閉極限，位於門右緣抵達處 x=806） */}
        <g transform="translate(838, 46)">
          <rect
            x="-14"
            y="0"
            width="48"
            height="24"
            rx="4"
            fill={ls2Active ? '#451a03' : '#111827'}
            stroke={ls2Active ? '#f59e0b' : '#475569'}
            strokeWidth="1.5"
          />
          <circle cx="24" cy="12" r="4" fill={ls2Active ? '#fbbf24' : '#334155'} />
          <text x="4" y="15.5" textAnchor="middle" fill={ls2Active ? '#fde68a' : '#cbd5e1'} fontSize="10.5" fontWeight="800" fontFamily="monospace">
            LS2
          </text>
          <line x1="-14" y1="12" x2="-24" y2={ls2Active ? '6' : '12'} stroke={ls2Active ? '#fbbf24' : '#94a3b8'} strokeWidth="2.4" strokeLinecap="round" />
        </g>

        {/* 門口內側背景微提示文字 */}
        <text x="631" y="70" textAnchor="middle" fill="#475569" fontSize="10.5" fontWeight="700">
          {controls.personPresent
            ? '⚠ 活體遮斷紅外線光束（再點一次離開）'
            : '點擊此處門洞模擬活體進出 (PH 對照型光電)'}
        </text>

        {/* 滑動自動門本體（玻璃門片 ＋ 鋁框 ＋ 上方雙滑輪吊具） */}
        <g>
          {/* 門體上方雙吊具與皮帶夾塊 */}
          <rect x={hangerLeftX - 10} y="27" width="20" height="16" rx="2" fill="#475569" stroke="#cbd5e1" strokeWidth="1.2" />
          <circle cx={hangerLeftX} cy="34" r="3.4" fill="#e2e8f0" />
          <rect x={hangerRightX - 10} y="27" width="20" height="16" rx="2" fill="#475569" stroke="#cbd5e1" strokeWidth="1.2" />
          <circle cx={hangerRightX} cy="34" r="3.4" fill="#e2e8f0" />

          {/* 鋁合金玻璃門外框 */}
          <rect
            x={doorX}
            y="41"
            width={doorW}
            height="90"
            rx="2"
            fill="url(#q5GlassDoor)"
            stroke="#cbd5e1"
            strokeWidth="2.2"
          />
          {/* 門頂黑框與反光斜線 */}
          <rect x={doorX + 2} y="42" width={doorW - 4} height="7" fill="#1e293b" />
          <line x1={doorX + 36} y1="124" x2={doorX + 90} y2="56" stroke="#f8fafc" strokeWidth="3" opacity="0.14" />
          <line x1={doorX + 58} y1="124" x2={doorX + 112} y2="56" stroke="#f8fafc" strokeWidth="1.5" opacity="0.12" />
          {/* 防撞安全條與門體標註 */}
          <rect x={doorX + 4} y="84" width={doorW - 8} height="7" fill="#334155" opacity="0.55" />
          <text
            x={doorX + doorW / 2}
            y="76"
            textAnchor="middle"
            fill="#e2e8f0"
            fontSize="11.5"
            fontWeight="800"
            fontFamily="monospace"
          >
            自動門 ({Math.round(pct)}%)
          </text>
          {/* 門片移動方向箭頭 */}
          {door.direction === 'OPENING' && (
            <text x={doorX + doorW / 2} y="106" textAnchor="middle" fill="#4ade80" fontSize="13" fontWeight="900">
              ◀◀ 正轉開門中
            </text>
          )}
          {door.direction === 'CLOSING' && (
            <text x={doorX + doorW / 2} y="106" textAnchor="middle" fill="#fbbf24" fontSize="13" fontWeight="900">
              反轉關門中 ▶▶
            </text>
          )}
        </g>

        {/* 對照型紅外線光電開關 PH（分置門洞左右兩側，對應附圖 5-1） */}
        <g>
          {/* 左側發射器 */}
          <rect
            x="432"
            y="98"
            width="24"
            height="26"
            rx="3"
            fill={controls.personPresent ? '#450a0a' : '#0f172a'}
            stroke={controls.personPresent ? '#ef4444' : '#38bdf8'}
            strokeWidth="1.6"
          />
          <circle cx="452" cy="111" r="3.2" fill={controls.personPresent ? '#ef4444' : '#f87171'} />
          <text x="418" y="115" textAnchor="end" fill="#93c5fd" fontSize="9.5" fontWeight="800">
            PH 發射
          </text>

          {/* 右側接收器 */}
          <rect
            x="806"
            y="98"
            width="24"
            height="26"
            rx="3"
            fill={controls.personPresent ? '#450a0a' : '#0f172a'}
            stroke={controls.personPresent ? '#ef4444' : '#38bdf8'}
            strokeWidth="1.6"
          />
          <circle cx="810" cy="111" r="3.2" fill={controls.personPresent ? '#ef4444' : '#38bdf8'} />
          <text x="836" y="115" textAnchor="start" fill="#93c5fd" fontSize="9.5" fontWeight="800">
            PH 接收
          </text>

          {/* 紅外線對照光束 */}
          {!controls.personPresent ? (
            <line
              x1="456"
              y1="111"
              x2="806"
              y2="111"
              stroke="#ef4444"
              strokeWidth="1.8"
              strokeDasharray="6 4"
              opacity="0.82"
            />
          ) : (
            <>
              <line
                x1="456"
                y1="111"
                x2="612"
                y2="111"
                stroke="#ef4444"
                strokeWidth="2.2"
                strokeDasharray="5 3"
              />
              {/* 活體人物剪影（阻斷光束） */}
              <g transform="translate(631, 88)">
                <circle cx="0" cy="-14" r="8.5" fill="#f97316" stroke="#fed7aa" strokeWidth="1.5" />
                <path
                  d="M -13,20 L -10,-3 C -10,-6 10,-6 10,-3 L 13,20 L 7,20 L 5,38 L -5,38 L -7,20 Z"
                  fill="#ea580c"
                  stroke="#fed7aa"
                  strokeWidth="1.4"
                />
                {/* 遮斷閃光圓 */}
                <circle cx="-17" cy="23" r="4.8" fill="#ef4444" opacity="0.88" />
                <text x="0" y="13" textAnchor="middle" fill="#ffffff" fontSize="9" fontWeight="900">
                  活體
                </text>
              </g>
            </>
          )}

          {/* 門洞互動熱區（點擊直接切換 PH 活體進入／離開，與門板 PH 鈕雙向同步） */}
          <rect
            x="456"
            y="41"
            width="350"
            height="90"
            fill="transparent"
            className={`q5-ph-doorway-hit ${phHighlighted ? 'is-highlighted' : ''}`}
            role="button"
            tabIndex={0}
            aria-label={`點擊切換紅外線活體感測 PH（目前：${controls.personPresent ? '活體接近遮斷' : '無活體'}）`}
            onClick={() => onAction('SET_SWITCH', 'PH', !controls.personPresent)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onAction('SET_SWITCH', 'PH', !controls.personPresent);
              }
            }}
          >
            <title>點擊門洞切換紅外線活體感測器 PH（進入／離開）</title>
          </rect>
        </g>

        {/* 右側牆面微縮 PB1 / PB2 裝飾標示（對齊附圖 5-1 門旁按鈕） */}
        <g transform="translate(894, 68)">
          <rect x="0" y="0" width="96" height="54" rx="5" fill="#0f172a" stroke="#334155" strokeWidth="1.2" />
          <text x="48" y="13" textAnchor="middle" fill="#94a3b8" fontSize="9" fontWeight="700">
            門旁牆面開關
          </text>
          <rect
            x="10"
            y="19"
            width="34"
            height="25"
            rx="4"
            fill={controls.pb1Pressed ? '#15803d' : '#1e293b'}
            stroke={controls.pb1Pressed ? '#4ade80' : '#475569'}
            strokeWidth="1.3"
          />
          <text x="27" y="31" textAnchor="middle" fill="#86efac" fontSize="9" fontWeight="800" fontFamily="monospace">
            PB1
          </text>
          <text x="27" y="40.5" textAnchor="middle" fill="#cbd5e1" fontSize="7.5">
            ◀開▶
          </text>
          <rect
            x="52"
            y="19"
            width="34"
            height="25"
            rx="4"
            fill={controls.pb2Pressed ? '#b91c1c' : '#1e293b'}
            stroke={controls.pb2Pressed ? '#f87171' : '#475569'}
            strokeWidth="1.3"
          />
          <text x="69" y="31" textAnchor="middle" fill="#fca5a5" fontSize="9" fontWeight="800" fontFamily="monospace">
            PB2
          </text>
          <text x="69" y="40.5" textAnchor="middle" fill="#cbd5e1" fontSize="7.5">
            ▶關◀
          </text>
        </g>

        {/* 底部地面斜線與開度進度尺 */}
        <rect x="16" y="132" width="1008" height="8" fill="url(#q5FloorHatch)" stroke="#475569" strokeWidth="1" />
        <rect x="456" y="133" width="350" height="5" rx="2" fill="#0f172a" />
        <rect
          x="456"
          y="133"
          width={(pct / 100) * 350}
          height="5"
          rx="2"
          fill={door.interlockFault ? '#ef4444' : '#38bdf8'}
        />
      </svg>
    </section>
  );
}
