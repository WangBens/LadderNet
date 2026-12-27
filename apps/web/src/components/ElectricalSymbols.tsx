/**
 * Phase 3.2：課本級標準工業配線全直式電氣符號純 SVG 元件庫（對齊 CNS / JIS 01300 與課本圖面規範）
 * - 所有 20 顆現場元件（PB、TH、COS、SR 13-14 / SR 23-24、MC 線圈、MC-a 輔點、PL 指示燈、BZ 蜂鳴器）
 *   皆採精算寬度之直式垂直對齊，元件名稱緊貼符號正旁（不漂浮至母線上方），SVG 啟用 overflow="visible" 防裁切。
 */

interface SymbolColorProps {
  active?: boolean;
}

/** PB 按鈕開關直式符號（寬 48px × 高 76px，上下端點垂直對齊 x=24 = 50%，名稱緊貼符號右側） */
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

      {/* 左側押扣操作柄與可動橋桿（NO 左懸離、NC 右貼合） */}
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
          y="41.5"
          textAnchor="start"
          fill="#fda4af"
          fontSize="8.8"
          fontWeight="800"
          fontFamily="monospace"
        >
          {label}
        </text>
      )}
    </svg>
  );
}

/** TH 積熱電驛過載接點直式符號（寬 48px × 高 76px，上下端點垂直對齊 x=24 = 50%，名稱緊貼符號右側） */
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

      {/* 左側直向雙金屬熱動階梯符號 */}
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
          x="31"
          y="42"
          textAnchor="start"
          fill="#fda4af"
          fontSize="8.8"
          fontWeight="800"
          fontFamily="monospace"
        >
          {label}
        </text>
      )}
    </svg>
  );
}

/**
 * Safety Relay XPS-AF 遠端常開乾接點直式符號（對齊課本圖面：雙平行橫板 ═，左側緊貼標 SR，右側標 13/14 或 23/24）
 * 寬 56px × 高 76px（上段輸入）/ 68px（下段輸出），中心 x=28 = 50%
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
      {/* 課本式平行接點雙橫線 */}
      <line x1="19" y1={mid - 5} x2="37" y2={mid - 5} stroke={stroke} strokeWidth="2.4" strokeLinecap="round" />
      <line x1="19" y1={mid + 5} x2="37" y2={mid + 5} stroke={stroke} strokeWidth="2.4" strokeLinecap="round" />

      <text x="15" y={mid + 2} textAnchor="end" fill="#93c5fd" fontSize="10.5" fontWeight="800" fontFamily="monospace">
        SR
      </text>
      {!compact && (
        <text x="15" y={mid + 12.5} textAnchor="end" fill="#fda4af" fontSize="7.8" fontWeight="800" fontFamily="monospace">
          EMO
        </text>
      )}
      <text x="41" y={mid - 3} textAnchor="start" fill="#93c5fd" fontSize="9.5" fontWeight="700" fontFamily="monospace">
        {topNum}
      </text>
      <text x="41" y={mid + 9.5} textAnchor="start" fill="#93c5fd" fontSize="9.5" fontWeight="700" fontFamily="monospace">
        {bottomNum}
      </text>
    </svg>
  );
}

/** COS 三腳二段切換開關直式符號（寬 96px × 高 76px：上 COM 50%，下左 1[正常] 25%，下右 2[BZ] 75%，COS 緊貼樞軸旁） */
export function CosSymbolSvg({
  position = '1',
  label = 'COS',
}: {
  position?: '1' | '2';
  label?: string;
}) {
  const stroke = '#e2e8f0';
  const activeArm = '#38bdf8';
  const isPos2 = position === '2';
  return (
    <svg viewBox="0 0 96 76" overflow="visible" className="elec-svg elec-svg-vcos" aria-hidden="true">
      {/* 頂部 COM 引線 (x=48 = 50%) */}
      <line x1="48" y1="2" x2="48" y2="15" stroke={stroke} strokeWidth="2.1" />
      {/* 底部左 1 (x=24 = 25%) 與右 2 (x=72 = 75%) 引線，精準對齊 X16 / X17 */}
      <line x1="24" y1="61" x2="24" y2="74" stroke={stroke} strokeWidth="2.1" />
      <line x1="72" y1="61" x2="72" y2="74" stroke={stroke} strokeWidth="2.1" />

      {/* 緊貼樞軸左側標註 COS */}
      <text
        x="39"
        y="17"
        textAnchor="end"
        fill="#fda4af"
        fontSize="9.5"
        fontWeight="800"
        fontFamily="monospace"
      >
        {label}
      </text>

      {/* 切換擺臂 */}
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

      {/* 課本文字標示：1 正常 / 2 BZ */}
      <text x="15" y="42" textAnchor="middle" fill="#cbd5e1" fontSize="9" fontWeight="800" fontFamily="monospace">
        1
      </text>
      <text x="12" y="52" textAnchor="middle" fill="#94a3b8" fontSize="7.5" fontWeight="600">
        正常
      </text>
      <text x="81" y="42" textAnchor="middle" fill="#cbd5e1" fontSize="9" fontWeight="800" fontFamily="monospace">
        2
      </text>
      <text x="84" y="52" textAnchor="middle" fill="#94a3b8" fontSize="7.5" fontWeight="600">
        BZ
      </text>
    </svg>
  );
}

/** MC 電磁接觸器線圈直式符號（寬 46px × 高 68px，上下對齊 x=23 = 50%） */
export function McCoilSymbolSvg({
  label,
  active = false,
}: {
  label: string;
  active?: boolean;
}) {
  const stroke = active ? '#facc15' : '#e2e8f0';
  return (
    <svg viewBox="0 0 46 68" overflow="visible" className="elec-svg elec-svg-vload" aria-hidden="true">
      <line x1="23" y1="2" x2="23" y2="16" stroke={stroke} strokeWidth="2.1" />
      <line x1="23" y1="52" x2="23" y2="66" stroke={stroke} strokeWidth="2.1" />
      <circle
        cx="23"
        cy="34"
        r="17.5"
        fill={active ? 'rgba(250, 204, 21, 0.18)' : '#0b1120'}
        stroke={stroke}
        strokeWidth="2.2"
      />
      <text
        x="23"
        y="38"
        textAnchor="middle"
        fill={active ? '#fef08a' : '#f8fafc'}
        fontSize="10.5"
        fontWeight="800"
        fontFamily="monospace"
      >
        {label}
      </text>
    </svg>
  );
}

/** MC-a 獨立常開輔助接點直式符號（對齊課本圖面：雙平行橫板 ═，寬 46px × 高 68px，名稱緊貼接點下緣） */
export function McAuxSymbolSvg({
  label,
  active = false,
}: {
  label: string;
  active?: boolean;
}) {
  const stroke = active ? '#facc15' : '#e2e8f0';
  const shortCode = label.replace('-a', '');
  return (
    <svg viewBox="0 0 46 68" overflow="visible" className="elec-svg elec-svg-vaux" aria-hidden="true">
      <line x1="23" y1="2" x2="23" y2="28" stroke={stroke} strokeWidth="2.1" />
      <line x1="23" y1="38" x2="23" y2="66" stroke={stroke} strokeWidth="2.1" />
      <line x1="13" y1="28" x2="33" y2="28" stroke={stroke} strokeWidth="2.4" strokeLinecap="round" />
      <line x1="13" y1="38" x2="33" y2="38" stroke={stroke} strokeWidth="2.4" strokeLinecap="round" />
      <text
        x="23"
        y="53"
        textAnchor="middle"
        fill={active ? '#fef08a' : '#cbd5e1'}
        fontSize="9"
        fontWeight="800"
        fontFamily="monospace"
      >
        {shortCode}
      </text>
    </svg>
  );
}

/** PL 指示燈直式符號（寬 46px × 高 68px，純圓圈＋四角 45° 光芒，上下對齊 x=23 = 50%） */
export function PlSymbolSvg({
  label,
  active = false,
}: {
  label: string;
  active?: boolean;
}) {
  const stroke = active ? '#fef08a' : '#e2e8f0';
  return (
    <svg viewBox="0 0 46 68" overflow="visible" className="elec-svg elec-svg-vload" aria-hidden="true">
      <line x1="23" y1="2" x2="23" y2="19" stroke={stroke} strokeWidth="2.1" />
      <line x1="23" y1="49" x2="23" y2="66" stroke={stroke} strokeWidth="2.1" />
      {/* 四角 45° 斜射光芒 */}
      <line x1="6" y1="17" x2="12" y2="23" stroke={stroke} strokeWidth="2" strokeLinecap="round" />
      <line x1="40" y1="17" x2="34" y2="23" stroke={stroke} strokeWidth="2" strokeLinecap="round" />
      <line x1="6" y1="51" x2="12" y2="45" stroke={stroke} strokeWidth="2" strokeLinecap="round" />
      <line x1="40" y1="51" x2="34" y2="45" stroke={stroke} strokeWidth="2" strokeLinecap="round" />
      <circle
        cx="23"
        cy="34"
        r="15"
        fill={active ? 'rgba(254, 240, 138, 0.25)' : '#0b1120'}
        stroke={stroke}
        strokeWidth="2.2"
      />
      <text
        x="23"
        y="37.5"
        textAnchor="middle"
        fill={active ? '#ffffff' : '#f8fafc'}
        fontSize="9.5"
        fontWeight="800"
        fontFamily="monospace"
      >
        {label}
      </text>
    </svg>
  );
}

/** BZ 蜂鳴器直式電氣符號（寬 56px × 高 68px：圓圈＋水平正向 BZ 字樣＋四角斜向閃電折線） */
export function BzSymbolSvg({ active = false }: SymbolColorProps) {
  const stroke = active ? '#fb923c' : '#e2e8f0';
  return (
    <svg viewBox="0 0 56 68" overflow="visible" className="elec-svg elec-svg-vbz" aria-hidden="true">
      <line x1="28" y1="2" x2="28" y2="18" stroke={stroke} strokeWidth="2.1" />
      <line x1="28" y1="50" x2="28" y2="66" stroke={stroke} strokeWidth="2.1" />
      <polyline points="16,22 10,18 13,14 6,9" fill="none" stroke={stroke} strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
      <polyline points="40,22 46,18 43,14 50,9" fill="none" stroke={stroke} strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
      <polyline points="16,46 10,50 13,54 6,59" fill="none" stroke={stroke} strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
      <polyline points="40,46 46,50 43,54 50,59" fill="none" stroke={stroke} strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
      <circle
        cx="28"
        cy="34"
        r="15.5"
        fill={active ? 'rgba(251, 146, 60, 0.24)' : '#0b1120'}
        stroke={stroke}
        strokeWidth="2.2"
      />
      <text
        x="28"
        y="38"
        textAnchor="middle"
        fill={active ? '#fed7aa' : '#f8fafc'}
        fontSize="10.5"
        fontWeight="800"
        fontFamily="monospace"
      >
        BZ
      </text>
    </svg>
  );
}

/** 託盤用直式迷你電氣符號（一眼辨識直式 a 常開 / b 常閉，絕不出現文字劇透） */
export function MiniContactIconSvg({
  kind,
  contactType,
}: {
  kind: 'PB' | 'TH';
  contactType: 'NO' | 'NC';
}) {
  return (
    <svg viewBox="0 0 22 26" className="mini-elec-icon is-vertical" aria-hidden="true">
      <line x1="13" y1="1" x2="13" y2="5" stroke="currentColor" strokeWidth="1.6" />
      <line x1="13" y1="21" x2="13" y2="25" stroke="currentColor" strokeWidth="1.6" />
      {kind === 'PB' ? (
        contactType === 'NO' ? (
          <>
            <line x1="3" y1="13" x2="8" y2="13" stroke="currentColor" strokeWidth="1.5" />
            <line x1="8" y1="6" x2="8" y2="20" stroke="currentColor" strokeWidth="1.8" />
          </>
        ) : (
          <>
            <line x1="3" y1="13" x2="17" y2="13" stroke="currentColor" strokeWidth="1.5" />
            <line x1="17" y1="6" x2="17" y2="20" stroke="currentColor" strokeWidth="1.8" />
          </>
        )
      ) : contactType === 'NO' ? (
        <line x1="13" y1="19" x2="6" y2="7" stroke="currentColor" strokeWidth="1.8" />
      ) : (
        <line x1="13" y1="19" x2="17" y2="6" stroke="currentColor" strokeWidth="1.8" />
      )}
      <circle cx="13" cy="7" r="2.2" fill="#0b1120" stroke="currentColor" strokeWidth="1.5" />
      <circle cx="13" cy="19" r="2.2" fill="#0b1120" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}
