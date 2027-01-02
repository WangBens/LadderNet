/**
 * Phase 3.3：課本級標準工業配線全直式電氣符號純 SVG 元件庫
 * - MC1–3 線圈、MC1-a–3-a 輔助接點、PL1–5 指示燈與 BZ 蜂鳴器皆採放大高對比側置標籤（11.5–13px 帶深底描邊），
 *   置於符號下引線側／右側，於 48px 緊湊端子節距下兼顧 F 全覽清晰度與零重疊。
 * - PB1/PB2、TH1–3、SR 13-14/23-24、COS 亦同步強化字級與深底描邊清晰度。
 */

interface SymbolColorProps {
  active?: boolean;
}

const LABEL_HALO_STYLE = {
  paintOrder: 'stroke' as const,
  stroke: '#090e1a',
  strokeWidth: 2.8,
  strokeLinejoin: 'round' as const,
};

/** PB 按鈕開關直式符號（寬 48px × 高 76px，上下端點垂直對齊 x=24 = 50%，名稱放大緊貼符號右側） */
export function PbSymbolSvg({
  contactType,
  label,
  active = false,
}: {
  contactType: 'NO' | 'NC';
  label?: string;
  active?: boolean;
}) {
  const stroke = active ? '#38bdf8' : '#e2e8f0';
  return (
    <svg viewBox="0 0 48 76" overflow="visible" className="elec-svg elec-svg-vswitch" aria-hidden="true">
      <line x1="24" y1="2" x2="24" y2="17" stroke={stroke} strokeWidth="2.1" />
      <line x1="24" y1="59" x2="24" y2="74" stroke={stroke} strokeWidth="2.1" />

      {contactType === 'NO' ? (
        <>
          <line x1="5" y1="32" x2="5" y2="44" stroke={stroke} strokeWidth="2.2" strokeLinecap="round" />
          <line x1="5" y1="38" x2="14" y2="38" stroke={stroke} strokeWidth="2" />
          <line x1="14" y1="19" x2="14" y2="57" stroke={stroke} strokeWidth="2.4" strokeLinecap="round" />
        </>
      ) : (
        <>
          <line x1="5" y1="32" x2="5" y2="44" stroke={stroke} strokeWidth="2.2" strokeLinecap="round" />
          <line x1="5" y1="38" x2="29" y2="38" stroke={stroke} strokeWidth="2" />
          <line x1="29" y1="19" x2="29" y2="57" stroke={stroke} strokeWidth="2.4" strokeLinecap="round" />
        </>
      )}

      <circle cx="24" cy="21" r="4.2" fill="#0b1120" stroke={stroke} strokeWidth="2.1" />
      <circle cx="24" cy="55" r="4.2" fill="#0b1120" stroke={stroke} strokeWidth="2.1" />

      {label !== undefined && (
        <text
          x={contactType === 'NC' ? '32' : '30'}
          y="42"
          textAnchor="start"
          fill="#fda4af"
          fontSize="10.5"
          fontWeight="800"
          fontFamily="monospace"
          style={LABEL_HALO_STYLE}
        >
          {label}
        </text>
      )}
    </svg>
  );
}

/** TH 積熱電驛過載接點直式符號（寬 48px × 高 76px，上下端點垂直對齊 x=24 = 50%，名稱放大緊貼符號右側） */
export function ThSymbolSvg({
  contactType,
  label,
  tripped = false,
}: {
  contactType: 'NO' | 'NC';
  label?: string;
  tripped?: boolean;
}) {
  const stroke = tripped ? '#f87171' : '#e2e8f0';
  return (
    <svg viewBox="0 0 48 76" overflow="visible" className="elec-svg elec-svg-vth" aria-hidden="true">
      <line x1="24" y1="2" x2="24" y2="17" stroke={stroke} strokeWidth="2.1" />
      <line x1="24" y1="59" x2="24" y2="74" stroke={stroke} strokeWidth="2.1" />

      <polyline
        points="10,27 10,33 5,33 5,42 12,42 12,49"
        fill="none"
        stroke={stroke}
        strokeWidth="1.7"
        strokeLinejoin="miter"
      />
      <line
        x1="12"
        y1="38"
        x2={contactType === 'NO' ? 19 : 26}
        y2="38"
        stroke={stroke}
        strokeWidth="1.4"
        strokeDasharray="2 2"
      />

      {contactType === 'NO' ? (
        <line
          x1="24"
          y1="51"
          x2="15"
          y2="24"
          stroke={stroke}
          strokeWidth="2.2"
          strokeLinecap="round"
        />
      ) : (
        <>
          <line
            x1="24"
            y1="51"
            x2="29"
            y2="20"
            stroke={stroke}
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          <line x1="24" y1="21" x2="32" y2="21" stroke={stroke} strokeWidth="1.9" />
        </>
      )}

      <circle cx="24" cy="21" r="4.2" fill="#0b1120" stroke={stroke} strokeWidth="2.1" />
      <circle cx="24" cy="55" r="4.2" fill="#0b1120" stroke={stroke} strokeWidth="2.1" />

      {label !== undefined && (
        <text
          x="30"
          y="42"
          textAnchor="start"
          fill="#fda4af"
          fontSize="10.5"
          fontWeight="800"
          fontFamily="monospace"
          style={LABEL_HALO_STYLE}
        >
          {label}
        </text>
      )}
    </svg>
  );
}

/**
 * Safety Relay XPS-AF 遠端常開乾接點直式符號（雙平行橫板 ═，左側放大標 SR，右側標 13/14 或 23/24）
 */
export function SrContactSymbolSvg({
  topNum,
  bottomNum,
  compact = false,
  active = false,
}: {
  topNum: '13' | '23';
  bottomNum: '14' | '24';
  compact?: boolean;
  active?: boolean;
}) {
  const stroke = active ? '#fbbf24' : '#e2e8f0';
  const h = compact ? 68 : 76;
  const mid = h / 2;
  return (
    <svg
      viewBox={`0 0 56 ${h}`}
      overflow="visible"
      className={`elec-svg ${compact ? 'elec-svg-vsr-out' : 'elec-svg-vsr-in'}`}
      aria-hidden="true"
    >
      <line x1="28" y1="2" x2="28" y2={mid - 5} stroke={stroke} strokeWidth="2.1" />
      <line x1="28" y1={mid + 5} x2="28" y2={h - 2} stroke={stroke} strokeWidth="2.1" />
      <line x1="19" y1={mid - 5} x2="37" y2={mid - 5} stroke={stroke} strokeWidth="2.5" strokeLinecap="round" />
      <line x1="19" y1={mid + 5} x2="37" y2={mid + 5} stroke={stroke} strokeWidth="2.5" strokeLinecap="round" />

      <text
        x="15"
        y={mid + 2}
        textAnchor="end"
        fill="#93c5fd"
        fontSize="11.5"
        fontWeight="800"
        fontFamily="monospace"
        style={LABEL_HALO_STYLE}
      >
        SR
      </text>
      {!compact && (
        <text
          x="15"
          y={mid + 14}
          textAnchor="end"
          fill="#fda4af"
          fontSize="9"
          fontWeight="800"
          fontFamily="monospace"
          style={LABEL_HALO_STYLE}
        >
          EMO
        </text>
      )}
      <text
        x="41"
        y={mid - 3}
        textAnchor="start"
        fill="#93c5fd"
        fontSize="10.5"
        fontWeight="800"
        fontFamily="monospace"
        style={LABEL_HALO_STYLE}
      >
        {topNum}
      </text>
      <text
        x="41"
        y={mid + 10.5}
        textAnchor="start"
        fill="#93c5fd"
        fontSize="10.5"
        fontWeight="800"
        fontFamily="monospace"
        style={LABEL_HALO_STYLE}
      >
        {bottomNum}
      </text>
    </svg>
  );
}

/** COS 三腳二段切換開關直式符號（寬 96px × 高 76px：上 COM 50%，下左 1[正常] 25%，下右 2[BZ] 75%） */
export function CosSymbolSvg({
  position = '1',
  label = 'COS',
  pinLabels = ['正常', 'BZ'],
}: {
  position?: '1' | '2';
  label?: string;
  pinLabels?: [string, string];
}) {
  const stroke = '#e2e8f0';
  const activeArm = '#38bdf8';
  const isPos2 = position === '2';
  return (
    <svg viewBox="0 0 96 76" overflow="visible" className="elec-svg elec-svg-vcos" aria-hidden="true">
      <line x1="48" y1="2" x2="48" y2="15" stroke={stroke} strokeWidth="2.1" />
      <line x1="24" y1="61" x2="24" y2="74" stroke={stroke} strokeWidth="2.1" />
      <line x1="72" y1="61" x2="72" y2="74" stroke={stroke} strokeWidth="2.1" />

      <text
        x="38"
        y="18"
        textAnchor="end"
        fill="#fda4af"
        fontSize="11"
        fontWeight="800"
        fontFamily="monospace"
        style={LABEL_HALO_STYLE}
      >
        {label}
      </text>

      <line
        x1="48"
        y1="24"
        x2="27"
        y2="53"
        stroke={!isPos2 ? activeArm : '#94a3b8'}
        strokeWidth="2.1"
        strokeDasharray={isPos2 ? '3.5 2.5' : undefined}
      />
      <line
        x1="48"
        y1="24"
        x2="69"
        y2="53"
        stroke={isPos2 ? activeArm : '#94a3b8'}
        strokeWidth="2.1"
        strokeDasharray={!isPos2 ? '3.5 2.5' : undefined}
      />

      <circle cx="48" cy="19.5" r="4.2" fill="#0b1120" stroke={stroke} strokeWidth="2.1" />
      <circle cx="24" cy="56.5" r="4.2" fill="#0b1120" stroke={stroke} strokeWidth="2.1" />
      <circle cx="72" cy="56.5" r="4.2" fill="#0b1120" stroke={stroke} strokeWidth="2.1" />

      <text x="14" y="42" textAnchor="middle" fill="#e2e8f0" fontSize="9.5" fontWeight="800" fontFamily="monospace">
        1
      </text>
      <text x="11" y="53" textAnchor="middle" fill="#94a3b8" fontSize="8" fontWeight="700">
        {pinLabels[0]}
      </text>
      <text x="82" y="42" textAnchor="middle" fill="#e2e8f0" fontSize="9.5" fontWeight="800" fontFamily="monospace">
        2
      </text>
      <text x="85" y="53" textAnchor="middle" fill="#94a3b8" fontSize="8" fontWeight="700">
        {pinLabels[1]}
      </text>
    </svg>
  );
}

/**
 * 水塔雙球連桿浮球開關直式符號（對齊課本 2-7：LS1D 下水位 / LS1U 上水位）：
 * 寬 48px × 高 76px，上下端點垂直對齊 x=24 = 50%
 */
export function FloatSwitchSymbolSvg({
  label,
  active = false,
}: {
  label: string;
  active?: boolean;
}) {
  const stroke = active ? '#38bdf8' : '#e2e8f0';
  return (
    <svg viewBox="0 0 48 76" overflow="visible" className="elec-svg elec-svg-vswitch" aria-hidden="true">
      <line x1="24" y1="2" x2="24" y2="17" stroke={stroke} strokeWidth="2.1" />
      <line x1="24" y1="59" x2="24" y2="74" stroke={stroke} strokeWidth="2.1" />
      {/* 課本 2-7 浮球外橢圓框 ＋ 內部垂直常開動觸點與浮球圓 */}
      <rect
        x="10"
        y="18"
        width="20"
        height="40"
        rx="10"
        fill="#0b1120"
        stroke={stroke}
        strokeWidth="1.6"
      />
      <line x1="16" y1="27" x2="24" y2="51" stroke={stroke} strokeWidth="2.1" strokeLinecap="round" />
      <circle cx="24" cy="22" r="3.6" fill="#0b1120" stroke={stroke} strokeWidth="2" />
      <circle cx="24" cy="54" r="3.6" fill="#0b1120" stroke={stroke} strokeWidth="2" />
      <circle cx="15" cy="39" r="3" fill={active ? '#38bdf8' : '#1e293b'} stroke={stroke} strokeWidth="1.5" />
      <text
        x="32"
        y="42"
        textAnchor="start"
        fill="#7dd3fc"
        fontSize="10"
        fontWeight="800"
        fontFamily="monospace"
        style={LABEL_HALO_STYLE}
      >
        {label}
      </text>
    </svg>
  );
}

/**
 * EMS 緊急停止按鈕直式蘑菇頭符號（寬 48px × 高 76px，支援 a/b 原地切換，保留已連導線）
 */
export function EmsButtonSymbolSvg({
  contactType,
  label = 'EMS',
  active = false,
}: {
  contactType: 'NO' | 'NC';
  label?: string;
  active?: boolean;
}) {
  const stroke = active ? '#f87171' : '#e2e8f0';
  return (
    <svg viewBox="0 0 48 76" overflow="visible" className="elec-svg elec-svg-vswitch" aria-hidden="true">
      <line x1="24" y1="2" x2="24" y2="17" stroke={stroke} strokeWidth="2.1" />
      <line x1="24" y1="59" x2="24" y2="74" stroke={stroke} strokeWidth="2.1" />
      {/* 蘑菇頭外輪廓 */}
      <path
        d="M 9,30 A 8,8 0 0 0 9,46 Z"
        fill={active ? '#ef4444' : '#7f1d1d'}
        stroke="#f87171"
        strokeWidth="1.8"
      />
      {contactType === 'NO' ? (
        <>
          <line x1="9" y1="38" x2="15" y2="38" stroke={stroke} strokeWidth="2" />
          <line x1="15" y1="19" x2="15" y2="57" stroke={stroke} strokeWidth="2.3" strokeLinecap="round" />
        </>
      ) : (
        <>
          <line x1="9" y1="38" x2="29" y2="38" stroke={stroke} strokeWidth="2" />
          <line x1="29" y1="19" x2="29" y2="57" stroke={stroke} strokeWidth="2.3" strokeLinecap="round" />
        </>
      )}
      <circle cx="24" cy="21" r="4.1" fill="#0b1120" stroke={stroke} strokeWidth="2.1" />
      <circle cx="24" cy="55" r="4.1" fill="#0b1120" stroke={stroke} strokeWidth="2.1" />
      <text
        x="32"
        y="42"
        textAnchor="start"
        fill="#fca5a5"
        fontSize="10.5"
        fontWeight="800"
        fontFamily="monospace"
        style={LABEL_HALO_STYLE}
      >
        {label}
      </text>
    </svg>
  );
}

/**
 * 01300 官方標準 1P 斷路器直式符號（CB1 / CB2 輸出確認測試開關，半圓弧常閉接點）：
 * 寬 46px × 高 68px，上下端點垂直對齊 x=23 = 50%
 */
export function BreakerSymbolSvg({
  label,
  tripped = false,
}: {
  label: string;
  tripped?: boolean;
}) {
  const stroke = tripped ? '#f87171' : '#facc15';
  return (
    <svg viewBox="0 0 46 68" overflow="visible" className="elec-svg elec-svg-vaux" aria-hidden="true">
      <line x1="23" y1="2" x2="23" y2="18" stroke={stroke} strokeWidth="2.2" />
      <line x1="23" y1="50" x2="23" y2="66" stroke={stroke} strokeWidth="2.2" />
      {/* 1P 斷路器標準圓弧動臂符號 */}
      {tripped ? (
        <path
          d="M 23,50 L 12,22"
          fill="none"
          stroke={stroke}
          strokeWidth="2.3"
          strokeLinecap="round"
        />
      ) : (
        <path
          d="M 23,18 A 14,16 0 0 1 23,50"
          fill="none"
          stroke={stroke}
          strokeWidth="2.3"
          strokeLinecap="round"
        />
      )}
      <circle cx="23" cy="18" r="3.6" fill="#0b1120" stroke={stroke} strokeWidth="2" />
      <circle cx="23" cy="50" r="3.6" fill="#0b1120" stroke={stroke} strokeWidth="2" />
      {/* 頂端小斜叉標示斷路器跳脫機能 */}
      <line x1="19.5" y1="14.5" x2="26.5" y2="21.5" stroke={stroke} strokeWidth="1.6" />
      <text
        x="32"
        y="38"
        textAnchor="start"
        fill={tripped ? '#fca5a5' : '#fde047'}
        fontSize="11"
        fontWeight="800"
        fontFamily="monospace"
        style={LABEL_HALO_STYLE}
      >
        {label}
      </text>
    </svg>
  );
}

/**
 * MC 電磁接觸器線圈直式符號（寬 46px × 高 68px）：
 * Phase 3.5：標準電機畫法，上下引線精準止於圓周外緣（r=15.5），
 * 圓內採深底填色，MC1–MC3 名稱置於圓心正中央（11.5px 粗體等寬字）清楚不碰框。
 */
export function McCoilSymbolSvg({
  label,
  active = false,
  dc24v = false,
}: {
  label: string;
  active?: boolean;
  dc24v?: boolean;
}) {
  const stroke = active ? (dc24v ? '#38bdf8' : '#facc15') : '#e2e8f0';
  return (
    <svg viewBox="0 0 46 68" overflow="visible" className="elec-svg elec-svg-vload" aria-hidden="true">
      <line x1="23" y1="2" x2="23" y2="18.5" stroke={stroke} strokeWidth="2.2" />
      <line x1="23" y1="49.5" x2="23" y2="66" stroke={stroke} strokeWidth="2.2" />
      {dc24v && (
        <>
          <text
            x="29"
            y="12"
            textAnchor="start"
            fill="#fca5a5"
            fontSize="9.5"
            fontWeight="900"
            fontFamily="monospace"
            style={LABEL_HALO_STYLE}
          >
            A1(+)
          </text>
          <text
            x="29"
            y="62"
            textAnchor="start"
            fill="#7dd3fc"
            fontSize="9.5"
            fontWeight="900"
            fontFamily="monospace"
            style={LABEL_HALO_STYLE}
          >
            A2(-)
          </text>
        </>
      )}
      <circle
        cx="23"
        cy="34"
        r="15.5"
        fill={active ? (dc24v ? '#0c2740' : '#2b240d') : '#0b1120'}
        stroke={stroke}
        strokeWidth="2.2"
      />
      <text
        x="23"
        y={dc24v ? '31' : '34'}
        dominantBaseline="central"
        textAnchor="middle"
        fill={active ? (dc24v ? '#e0f2fe' : '#fef08a') : dc24v ? '#7dd3fc' : '#fde047'}
        fontSize={dc24v ? '10.5' : '11.5'}
        fontWeight="800"
        fontFamily="monospace"
      >
        {label}
      </text>
      {dc24v && (
        <text
          x="23"
          y="42.5"
          dominantBaseline="central"
          textAnchor="middle"
          fill="#38bdf8"
          fontSize="7.2"
          fontWeight="800"
          fontFamily="monospace"
        >
          DC24V
        </text>
      )}
    </svg>
  );
}

/**
 * MC 獨立輔助接點直式符號（寬 46px × 高 68px，Phase 3.5 原生支援 NO 常開 a / NC 常閉 b）：
 * 雙平行橫板位於 y=24/34（NC 加繪標準斜線），無圓圈外觀維持名稱緊貼符號右側。
 */
export function McAuxSymbolSvg({
  label,
  contactType = 'NO',
  active = false,
}: {
  label: string;
  contactType?: 'NO' | 'NC';
  active?: boolean;
}) {
  const stroke = active ? '#facc15' : '#e2e8f0';
  const shortCode = label.replace(/-(a|b)$/i, '');
  const isCompactLabel = shortCode.length > 4;
  return (
    <svg viewBox="0 0 46 68" overflow="visible" className="elec-svg elec-svg-vaux" aria-hidden="true">
      <line x1="23" y1="2" x2="23" y2="24" stroke={stroke} strokeWidth="2.2" />
      <line x1="23" y1="34" x2="23" y2="66" stroke={stroke} strokeWidth="2.2" />
      <line x1="13" y1="24" x2="33" y2="24" stroke={stroke} strokeWidth="2.6" strokeLinecap="round" />
      <line x1="13" y1="34" x2="33" y2="34" stroke={stroke} strokeWidth="2.6" strokeLinecap="round" />
      {contactType === 'NC' && (
        <line x1="14" y1="38" x2="32" y2="20" stroke={stroke} strokeWidth="2.2" strokeLinecap="round" />
      )}
      <text
        x="26.5"
        y="54"
        textAnchor="start"
        fill={active ? '#fef08a' : contactType === 'NC' ? '#fca5a5' : '#fde68a'}
        fontSize={isCompactLabel ? '9.6' : '11.5'}
        fontWeight="800"
        fontFamily="monospace"
        style={LABEL_HALO_STYLE}
      >
        {shortCode}
      </text>
    </svg>
  );
}

/**
 * 第 5 題對照型紅外線光電感測器直式接點符號（對齊圖 5-3 PHS 標準橢圓外框＋垂直 1a 常開接點＋入射光箭頭）：
 * 寬 48px × 高 76px，上下端點垂直對齊 x=24 = 50%
 */
export function PhotoContactSymbolSvg({
  label = 'PH',
  active = false,
}: {
  label?: string;
  active?: boolean;
}) {
  const stroke = active ? '#fb923c' : '#e2e8f0';
  const beamColor = active ? '#f87171' : '#38bdf8';
  return (
    <svg viewBox="0 0 48 76" overflow="visible" className="elec-svg elec-svg-vswitch" aria-hidden="true">
      <line x1="24" y1="2" x2="24" y2="17" stroke={stroke} strokeWidth="2.1" />
      <line x1="24" y1="59" x2="24" y2="74" stroke={stroke} strokeWidth="2.1" />
      {/* 標準橢圓外框 */}
      <rect
        x="11"
        y="17"
        width="26"
        height="42"
        rx="13"
        fill={active ? '#2c1614' : '#0b1120'}
        stroke={stroke}
        strokeWidth="1.8"
      />
      {/* 內部常開 1a 接點 */}
      <circle cx="24" cy="24" r="3.4" fill="#0b1120" stroke={stroke} strokeWidth="1.9" />
      <circle cx="24" cy="52" r="3.4" fill="#0b1120" stroke={stroke} strokeWidth="1.9" />
      <line
        x1="24"
        y1="48.5"
        x2={active ? '23.5' : '16.5'}
        y2="26.5"
        stroke={stroke}
        strokeWidth="2.1"
        strokeLinecap="round"
      />
      {/* 左側入射紅外線小箭頭 */}
      <line x1="2" y1="31" x2="9" y2="34" stroke={beamColor} strokeWidth="1.5" strokeLinecap="round" />
      <line x1="2" y1="41" x2="9" y2="44" stroke={beamColor} strokeWidth="1.5" strokeLinecap="round" />
      <text
        x="40"
        y="42"
        textAnchor="start"
        fill={active ? '#fdba74' : '#7dd3fc'}
        fontSize="10.5"
        fontWeight="800"
        fontFamily="monospace"
        style={LABEL_HALO_STYLE}
      >
        {label}
      </text>
    </svg>
  );
}

/**
 * PL 指示燈直式符號（寬 46px × 高 68px）：
 * Phase 3.5：上下引線與四角 45° 光芒精準止於圓周外緣（r=14.5），
 * 圓內採深底填色，PL1–PL5 名稱回歸圓心正中央（11px 粗體等寬字）不碰框不穿線。
 */
export function PlSymbolSvg({
  label,
  active = false,
  subNote,
}: {
  label: string;
  active?: boolean;
  /** Phase 8.2 選填：於燈泡側邊繪製虛線替代標註（如第 6 題 PL3 旁標註「SV(代替)」） */
  subNote?: string;
}) {
  const stroke = active ? '#fef08a' : '#e2e8f0';
  return (
    <svg viewBox="0 0 46 68" overflow="visible" className="elec-svg elec-svg-vload" aria-hidden="true">
      <line x1="23" y1="2" x2="23" y2="19.5" stroke={stroke} strokeWidth="2.2" />
      <line x1="23" y1="48.5" x2="23" y2="66" stroke={stroke} strokeWidth="2.2" />
      {/* 四角 45° 外射光芒（嚴格起於 r=14.5 圓周外緣，絕不貫穿圓內文字） */}
      <line x1="12.75" y1="23.75" x2="8.2" y2="19.2" stroke={stroke} strokeWidth="2" strokeLinecap="round" />
      <line x1="33.25" y1="23.75" x2="37.8" y2="19.2" stroke={stroke} strokeWidth="2" strokeLinecap="round" />
      <line x1="12.75" y1="44.25" x2="8.2" y2="48.8" stroke={stroke} strokeWidth="2" strokeLinecap="round" />
      <line x1="33.25" y1="44.25" x2="37.8" y2="48.8" stroke={stroke} strokeWidth="2" strokeLinecap="round" />
      <circle
        cx="23"
        cy="34"
        r="14.5"
        fill={active ? '#302b11' : '#0b1120'}
        stroke={stroke}
        strokeWidth="2.2"
      />
      <text
        x="23"
        y="34"
        dominantBaseline="central"
        textAnchor="middle"
        fill={active ? '#ffffff' : '#fef08a'}
        fontSize="11"
        fontWeight="800"
        fontFamily="monospace"
      >
        {label}
      </text>
      {subNote !== undefined && (
        <g>
          <rect
            x="40"
            y="24"
            width="42"
            height="19"
            rx="4"
            fill="#0b1120"
            stroke="#38bdf8"
            strokeWidth="1.2"
            strokeDasharray="3 2"
          />
          <text
            x="61"
            y="33.5"
            dominantBaseline="central"
            textAnchor="middle"
            fill="#7dd3fc"
            fontSize="8.2"
            fontWeight="800"
            fontFamily="monospace"
          >
            {subNote}
          </text>
        </g>
      )}
    </svg>
  );
}

/**
 * BZ 蜂鳴器直式電氣符號（寬 56px × 高 68px）：
 * Phase 3.5：上下引線與四角斜向閃電折線嚴格止於圓周外緣（r=15.5），
 * 圓內採深底填色，BZ 名稱置於圓心正中央（12.5px 粗體等寬字）。
 */
export function BzSymbolSvg({ active = false }: SymbolColorProps) {
  const stroke = active ? '#fb923c' : '#e2e8f0';
  return (
    <svg viewBox="0 0 56 68" overflow="visible" className="elec-svg elec-svg-vbz" aria-hidden="true">
      <line x1="28" y1="2" x2="28" y2="18.5" stroke={stroke} strokeWidth="2.2" />
      <line x1="28" y1="49.5" x2="28" y2="66" stroke={stroke} strokeWidth="2.2" />
      <polyline points="17.04,23.04 11.2,18.8 14,14.8 7.5,10" fill="none" stroke={stroke} strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
      <polyline points="38.96,23.04 44.8,18.8 42,14.8 48.5,10" fill="none" stroke={stroke} strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
      <polyline points="17.04,44.96 11.2,49.2 14,53.2 7.5,58" fill="none" stroke={stroke} strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
      <polyline points="38.96,44.96 44.8,49.2 42,53.2 48.5,58" fill="none" stroke={stroke} strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
      <circle
        cx="28"
        cy="34"
        r="15.5"
        fill={active ? '#361a0b' : '#0b1120'}
        stroke={stroke}
        strokeWidth="2.2"
      />
      <text
        x="28"
        y="34"
        dominantBaseline="central"
        textAnchor="middle"
        fill={active ? '#fed7aa' : '#fdba74'}
        fontSize="12.5"
        fontWeight="800"
        fontFamily="monospace"
      >
        BZ
      </text>
    </svg>
  );
}

/** 託盤用放大直式迷你電氣符號（一眼辨識直式 a 常開 / b 常閉，絕不出現文字劇透） */
export function MiniContactIconSvg({
  kind,
  contactType,
}: {
  kind: 'PB' | 'TH' | 'EMS' | 'LIMIT_SW';
  contactType: 'NO' | 'NC';
}) {
  return (
    <svg viewBox="0 0 22 26" className="mini-elec-icon is-vertical" aria-hidden="true">
      <line x1="13" y1="1" x2="13" y2="5" stroke="currentColor" strokeWidth="1.7" />
      <line x1="13" y1="21" x2="13" y2="25" stroke="currentColor" strokeWidth="1.7" />
      {kind === 'PB' || kind === 'EMS' ? (
        contactType === 'NO' ? (
          <>
            <line x1="3" y1="13" x2="8" y2="13" stroke="currentColor" strokeWidth="1.6" />
            <line x1="8" y1="6" x2="8" y2="20" stroke="currentColor" strokeWidth="1.9" />
          </>
        ) : (
          <>
            <line x1="3" y1="13" x2="17" y2="13" stroke="currentColor" strokeWidth="1.6" />
            <line x1="17" y1="6" x2="17" y2="20" stroke="currentColor" strokeWidth="1.9" />
          </>
        )
      ) : contactType === 'NO' ? (
        <line x1="13" y1="19" x2="6" y2="7" stroke="currentColor" strokeWidth="1.9" />
      ) : (
        <line x1="13" y1="19" x2="17" y2="6" stroke="currentColor" strokeWidth="1.9" />
      )}
      <circle cx="13" cy="7" r="2.3" fill="#0b1120" stroke="currentColor" strokeWidth="1.6" />
      <circle cx="13" cy="19" r="2.3" fill="#0b1120" stroke="currentColor" strokeWidth="1.6" />
    </svg>
  );
}

/**
 * 第 3 題四端子槽型光電感測器（EE-SX674：上排 V+/L、下排 V-/OUT，寬 76px × 高 82px）：
 * L 腳懸空＝Dark-ON (NO，供 DOG)；L 腳跨接 V+＝Light-ON (NC，供 LSL/LSR)。
 */
export function PhotoSensorSymbolSvg({
  label,
  mode = 'UNPOWERED',
  active = false,
}: {
  label: string;
  mode?: 'LIGHT_ON_NC' | 'DARK_ON_NO' | 'UNPOWERED';
  active?: boolean;
}) {
  const stroke = active ? '#fbbf24' : mode === 'UNPOWERED' ? '#94a3b8' : '#38bdf8';
  const modeText =
    mode === 'LIGHT_ON_NC'
      ? 'Light-ON'
      : mode === 'DARK_ON_NO'
        ? 'Dark-ON'
        : '未供電';
  const modeColor =
    mode === 'LIGHT_ON_NC'
      ? '#34d399'
      : mode === 'DARK_ON_NO'
        ? '#7dd3fc'
        : '#64748b';

  return (
    <svg viewBox="0 0 76 82" overflow="visible" className="elec-svg elec-svg-photo" aria-hidden="true">
      {/* 上排 V+ (25%=19) 與 L (75%=57) 引線 */}
      <line x1="19" y1="2" x2="19" y2="16" stroke={stroke} strokeWidth="2" />
      <line x1="57" y1="2" x2="57" y2="16" stroke={stroke} strokeWidth="2" />
      {/* 下排 V- (25%=19) 與 OUT (75%=57) 引線 */}
      <line x1="19" y1="66" x2="19" y2="80" stroke={stroke} strokeWidth="2" />
      <line x1="57" y1="66" x2="57" y2="80" stroke={stroke} strokeWidth="2" />

      {/* 槽型感測器本體 */}
      <rect
        x="4"
        y="16"
        width="68"
        height="50"
        rx="6"
        fill="#0d1629"
        stroke={stroke}
        strokeWidth="1.9"
      />
      {/* 頂部端子標記 */}
      <text x="19" y="26.5" textAnchor="middle" fill="#fca5a5" fontSize="8.5" fontWeight="800" fontFamily="monospace">
        V+
      </text>
      <text x="57" y="26.5" textAnchor="middle" fill="#fde047" fontSize="8.5" fontWeight="800" fontFamily="monospace">
        L
      </text>
      {/* 元件代號 ＋ 即時模式 */}
      <text
        x="38"
        y="40.5"
        textAnchor="middle"
        fill="#f8fafc"
        fontSize="11.5"
        fontWeight="900"
        fontFamily="monospace"
      >
        {label}
      </text>
      <text
        x="38"
        y="51.5"
        textAnchor="middle"
        fill={modeColor}
        fontSize="8"
        fontWeight="800"
        fontFamily="monospace"
      >
        {modeText}
      </text>
      {/* 底部端子標記 */}
      <text x="19" y="62.5" textAnchor="middle" fill="#93c5fd" fontSize="8.5" fontWeight="800" fontFamily="monospace">
        V-
      </text>
      <text x="57" y="62.5" textAnchor="middle" fill="#6ee7b7" fontSize="8.5" fontWeight="800" fontFamily="monospace">
        OUT
      </text>
    </svg>
  );
}

/**
 * 第 3 題電子手搖輪 MPG（寬 88px × 高 82px：上排 V+/0V、下排 A/B 間隔 50px 對齊 X3/X4）。
 */
export function MpgSymbolSvg({ powered = false }: { powered?: boolean }) {
  const stroke = powered ? '#38bdf8' : '#94a3b8';
  return (
    <svg viewBox="0 0 88 82" overflow="visible" className="elec-svg elec-svg-mpg" aria-hidden="true">
      <line x1="22" y1="2" x2="22" y2="16" stroke={stroke} strokeWidth="2" />
      <line x1="66" y1="2" x2="66" y2="16" stroke={stroke} strokeWidth="2" />
      <line x1="19" y1="66" x2="19" y2="80" stroke={stroke} strokeWidth="2" />
      <line x1="69" y1="66" x2="69" y2="80" stroke={stroke} strokeWidth="2" />

      <rect
        x="4"
        y="16"
        width="80"
        height="50"
        rx="7"
        fill="#0d1629"
        stroke={stroke}
        strokeWidth="1.9"
      />
      <text x="22" y="26.5" textAnchor="middle" fill="#fca5a5" fontSize="8.5" fontWeight="800" fontFamily="monospace">
        V+
      </text>
      <text x="66" y="26.5" textAnchor="middle" fill="#93c5fd" fontSize="8.5" fontWeight="800" fontFamily="monospace">
        0V
      </text>

      <circle cx="44" cy="41" r="11" fill="#111c33" stroke={stroke} strokeWidth="1.5" strokeDasharray="3 2" />
      <text x="44" y="44.5" textAnchor="middle" fill="#e0f2fe" fontSize="10.5" fontWeight="900" fontFamily="monospace">
        MPG
      </text>

      <text x="19" y="62.5" textAnchor="middle" fill="#6ee7b7" fontSize="8.5" fontWeight="800" fontFamily="monospace">
        A
      </text>
      <text x="69" y="62.5" textAnchor="middle" fill="#6ee7b7" fontSize="8.5" fontWeight="800" fontFamily="monospace">
        B
      </text>
    </svg>
  );
}

/**
 * 第 3 題三段切換開關（雙組獨立 NO 接點，寬 92px × 高 76px）：
 * 上排 1a/2a（23% / 77%），下排 1b/2b（23% / 77%，中心距 50px 對齊 X13-X14 / X15-X16）。
 */
export function Cos3PosSymbolSvg({
  label,
  position = '0',
  pinLabels = ['1連', '2定'],
}: {
  label: string;
  position?: '0' | '1' | '2';
  pinLabels?: [string, string];
}) {
  const s1 = position === '1' ? '#38bdf8' : '#e2e8f0';
  const s2 = position === '2' ? '#38bdf8' : '#e2e8f0';
  return (
    <svg viewBox="0 0 92 76" overflow="visible" className="elec-svg elec-svg-vcos3" aria-hidden="true">
      {/* 左接點 1 (x=21) */}
      <line x1="21" y1="2" x2="21" y2="18" stroke={s1} strokeWidth="2" />
      <line x1="21" y1="58" x2="21" y2="74" stroke={s1} strokeWidth="2" />
      <line x1="21" y1="54" x2={position === '1' ? 21 : 13} y2="24" stroke={s1} strokeWidth="2.1" strokeLinecap="round" />
      <circle cx="21" cy="21" r="3.6" fill="#0b1120" stroke={s1} strokeWidth="1.9" />
      <circle cx="21" cy="55" r="3.6" fill="#0b1120" stroke={s1} strokeWidth="1.9" />

      {/* 右接點 2 (x=71) */}
      <line x1="71" y1="2" x2="71" y2="18" stroke={s2} strokeWidth="2" />
      <line x1="71" y1="58" x2="71" y2="74" stroke={s2} strokeWidth="2" />
      <line x1="71" y1="54" x2={position === '2' ? 71 : 63} y2="24" stroke={s2} strokeWidth="2.1" strokeLinecap="round" />
      <circle cx="71" cy="21" r="3.6" fill="#0b1120" stroke={s2} strokeWidth="1.9" />
      <circle cx="71" cy="55" r="3.6" fill="#0b1120" stroke={s2} strokeWidth="1.9" />

      {/* 連動虛線與標籤 */}
      <line x1="17" y1="38" x2="67" y2="38" stroke="#64748b" strokeWidth="1.3" strokeDasharray="3 2" />
      <text
        x="46"
        y="34"
        textAnchor="middle"
        fill="#fda4af"
        fontSize="10.5"
        fontWeight="900"
        fontFamily="monospace"
        style={LABEL_HALO_STYLE}
      >
        {label}
      </text>
      <text x="21" y="46" textAnchor="middle" fill="#cbd5e1" fontSize="8" fontWeight="700" style={LABEL_HALO_STYLE}>
        {pinLabels[0]}
      </text>
      <text x="71" y="46" textAnchor="middle" fill="#cbd5e1" fontSize="8" fontWeight="700" style={LABEL_HALO_STYLE}>
        {pinLabels[1]}
      </text>
    </svg>
  );
}

/**
 * 第 4 題儲料桶料位偵測器直式符號（LT1 / LT2 / LT3，COS1–3 代替：寬 48px × 高 76px，1=滿位 ON）
 */
export function LevelSwitchSymbolSvg({
  label,
  active = false,
}: {
  label: string;
  active?: boolean;
}) {
  const stroke = active ? '#22c55e' : '#e2e8f0';
  return (
    <svg viewBox="0 0 48 76" overflow="visible" className="elec-svg elec-svg-vswitch" aria-hidden="true">
      <line x1="24" y1="2" x2="24" y2="17" stroke={stroke} strokeWidth="2.1" />
      <line x1="24" y1="59" x2="24" y2="74" stroke={stroke} strokeWidth="2.1" />
      {/* 旋轉料位槳葉符號 */}
      <polygon
        points="6,31 15,38 6,45"
        fill={active ? 'rgba(34,197,94,0.32)' : '#1e293b'}
        stroke={stroke}
        strokeWidth="1.6"
      />
      <line x1="15" y1="38" x2="20" y2="38" stroke={stroke} strokeWidth="1.6" strokeDasharray="2 2" />
      <line
        x1="24"
        y1="54"
        x2={active ? 24 : 15}
        y2="23"
        stroke={stroke}
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <circle cx="24" cy="21" r="3.8" fill="#0b1120" stroke={stroke} strokeWidth="2" />
      <circle cx="24" cy="55" r="3.8" fill="#0b1120" stroke={stroke} strokeWidth="2" />
      <text
        x="31"
        y="42"
        textAnchor="start"
        fill={active ? '#86efac' : '#7dd3fc'}
        fontSize="10"
        fontWeight="800"
        fontFamily="monospace"
        style={LABEL_HALO_STYLE}
      >
        {label}
      </text>
    </svg>
  );
}

/**
 * 第 4 題出料閘門限位開關直式符號（LS-G / COS5：滾輪限位符號，寬 48px × 高 76px，支援 a/b 原地切換）
 */
export function LimitSwitchSymbolSvg({
  contactType,
  label = 'LS-G',
  active = false,
}: {
  contactType: 'NO' | 'NC';
  label?: string;
  active?: boolean;
}) {
  const stroke = active ? '#38bdf8' : '#e2e8f0';
  return (
    <svg viewBox="0 0 48 76" overflow="visible" className="elec-svg elec-svg-vswitch" aria-hidden="true">
      <line x1="24" y1="2" x2="24" y2="17" stroke={stroke} strokeWidth="2.1" />
      <line x1="24" y1="59" x2="24" y2="74" stroke={stroke} strokeWidth="2.1" />
      {/* 限位開關滾輪致動桿 */}
      <circle cx="8" cy="38" r="4" fill="#0b1120" stroke="#fbbf24" strokeWidth="1.7" />
      <line
        x1="12"
        y1="38"
        x2={contactType === 'NO' ? 18 : 27}
        y2="38"
        stroke={stroke}
        strokeWidth="1.5"
        strokeDasharray="2 2"
      />
      {contactType === 'NO' ? (
        <line x1="24" y1="54" x2="15" y2="23" stroke={stroke} strokeWidth="2.2" strokeLinecap="round" />
      ) : (
        <>
          <line x1="24" y1="54" x2="29" y2="20" stroke={stroke} strokeWidth="2.2" strokeLinecap="round" />
          <line x1="24" y1="21" x2="31" y2="21" stroke={stroke} strokeWidth="2" />
        </>
      )}
      <circle cx="24" cy="21" r="3.8" fill="#0b1120" stroke={stroke} strokeWidth="2" />
      <circle cx="24" cy="55" r="3.8" fill="#0b1120" stroke={stroke} strokeWidth="2" />
      <text
        x="32"
        y="42"
        textAnchor="start"
        fill="#fde68a"
        fontSize="9.5"
        fontWeight="800"
        fontFamily="monospace"
        style={LABEL_HALO_STYLE}
      >
        {label}
      </text>
    </svg>
  );
}

/**
 * Phase 8.2：第 6 題 3 線式電感／水位近接開關直式符號（PXS1–PXS6，寬 54px × 高 82px）：
 * - 頂部雙端子：左 V+ 棕（x=14 ≈ 26%）、右 V- 藍（x=40 ≈ 74%）
 * - 底部單端子：中央 OUT 黑（x=27 = 50%）
 * - 本體內顯示近接菱形感應記號、元件編號 PXSx 與動態 PNP／NPN 彩徽章
 */
export function Prox3WireSymbolSvg({
  label,
  polarity = 'PNP',
  active = false,
  error = false,
}: {
  label: string;
  polarity?: 'PNP' | 'NPN';
  active?: boolean;
  error?: boolean;
}) {
  const frameStroke = error
    ? '#f87171'
    : active
      ? '#4ade80'
      : polarity === 'PNP'
        ? '#38bdf8'
        : '#c084fc';
  const badgeBg = error
    ? '#7f1d1d'
    : polarity === 'PNP'
      ? '#0c4a6e'
      : '#4c1d95';
  const badgeFg = error
    ? '#fecaca'
    : polarity === 'PNP'
      ? '#7dd3fc'
      : '#e9d5ff';

  return (
    <svg viewBox="0 0 54 82" overflow="visible" className="elec-svg elec-svg-prox3" aria-hidden="true">
      {/* 頂部 V+ 棕線 與 V- 藍線 引腳 */}
      <line x1="14" y1="2" x2="14" y2="18" stroke="#d97706" strokeWidth="2.1" />
      <line x1="40" y1="2" x2="40" y2="18" stroke="#38bdf8" strokeWidth="2.1" />
      {/* 底部 OUT 黑線（高對比銀灰）引腳 */}
      <line x1="27" y1="64" x2="27" y2="80" stroke={active ? '#4ade80' : '#cbd5e1'} strokeWidth="2.2" />

      {/* 端點極性縮寫 */}
      <text x="14" y="13" textAnchor="middle" fill="#fbbf24" fontSize="7.4" fontWeight="800" fontFamily="monospace" style={LABEL_HALO_STYLE}>
        +
      </text>
      <text x="40" y="13" textAnchor="middle" fill="#7dd3fc" fontSize="7.8" fontWeight="800" fontFamily="monospace" style={LABEL_HALO_STYLE}>
        -
      </text>

      {/* 感測器本體方盒 */}
      <rect
        x="4"
        y="18"
        width="46"
        height="46"
        rx="6"
        fill={active ? '#0d2a1c' : '#0b1120'}
        stroke={frameStroke}
        strokeWidth="1.9"
      />
      {/* 菱形近接感測符號 */}
      <polygon
        points="27,22 33,27.5 27,33 21,27.5"
        fill={active ? '#22c55e' : 'none'}
        stroke={frameStroke}
        strokeWidth="1.4"
      />
      {/* 元件代號 PXS1..6 */}
      <text
        x="27"
        y="43.5"
        textAnchor="middle"
        fill={active ? '#bbf7d0' : '#e2e8f0'}
        fontSize="9.8"
        fontWeight="800"
        fontFamily="monospace"
      >
        {label}
      </text>
      {/* PNP / NPN 極性彩徽章 */}
      <rect x="11" y="48" width="32" height="12.5" rx="3" fill={badgeBg} stroke={frameStroke} strokeWidth="0.9" />
      <text
        x="27"
        y="56.8"
        textAnchor="middle"
        fill={badgeFg}
        fontSize="8.2"
        fontWeight="900"
        fontFamily="monospace"
      >
        {polarity}
      </text>
      {/* 底部 OUT 小標 */}
      <text x="35" y="75" textAnchor="start" fill="#94a3b8" fontSize="7.2" fontWeight="800" fontFamily="monospace" style={LABEL_HALO_STYLE}>
        OUT
      </text>
    </svg>
  );
}
