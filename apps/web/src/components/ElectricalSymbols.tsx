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
}: {
  position?: '1' | '2';
  label?: string;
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
        正常
      </text>
      <text x="82" y="42" textAnchor="middle" fill="#e2e8f0" fontSize="9.5" fontWeight="800" fontFamily="monospace">
        2
      </text>
      <text x="85" y="53" textAnchor="middle" fill="#94a3b8" fontSize="8" fontWeight="700">
        BZ
      </text>
    </svg>
  );
}

/**
 * MC 電磁接觸器線圈直式符號（寬 46px × 高 68px）：
 * 線圈圓心位於 (23, 27) r=13，放大名稱（12px 高對比描邊）置於下引線右側 x=27, y=57，
 * 既不壓圓圈或導線，在 48px 緊湊節距下亦與相鄰元件保持 21px 以上間距！
 */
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
      <line x1="23" y1="2" x2="23" y2="14" stroke={stroke} strokeWidth="2.2" />
      <line x1="23" y1="40" x2="23" y2="66" stroke={stroke} strokeWidth="2.2" />
      <circle
        cx="23"
        cy="27"
        r="13"
        fill={active ? 'rgba(250, 204, 21, 0.22)' : '#0b1120'}
        stroke={stroke}
        strokeWidth="2.3"
      />
      <text
        x="27"
        y="57"
        textAnchor="start"
        fill={active ? '#fef08a' : '#fde047'}
        fontSize="12"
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
 * MC-a 獨立常開輔助接點直式符號（寬 46px × 高 68px）：
 * 雙平行橫板位於 y=25/35，放大名稱（11.5px 帶深底描邊）置於下引線右側 x=26.5, y=56，
 * 徹底避開平行接點板、垂直引線與相鄰 48px 元件。
 */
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
      <line x1="23" y1="2" x2="23" y2="24" stroke={stroke} strokeWidth="2.2" />
      <line x1="23" y1="34" x2="23" y2="66" stroke={stroke} strokeWidth="2.2" />
      <line x1="13" y1="24" x2="33" y2="24" stroke={stroke} strokeWidth="2.6" strokeLinecap="round" />
      <line x1="13" y1="34" x2="33" y2="34" stroke={stroke} strokeWidth="2.6" strokeLinecap="round" />
      <text
        x="26.5"
        y="55"
        textAnchor="start"
        fill={active ? '#fef08a' : '#fde68a'}
        fontSize="11.5"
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
 * PL 指示燈直式符號（寬 46px × 高 68px）：
 * 純圓圈 r=11.5 ＋ 四角 45° 光芒置於 (23, 27)，放大名稱（12px 高對比描邊）置於下引線右側 x=27, y=57，
 * 清晰不壓光芒或引線，在 48px 節距下與鄰燈完全零重疊！
 */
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
      <line x1="23" y1="2" x2="23" y2="15.5" stroke={stroke} strokeWidth="2.2" />
      <line x1="23" y1="38.5" x2="23" y2="66" stroke={stroke} strokeWidth="2.2" />
      {/* 四角 45° 斜射光芒 */}
      <line x1="8.5" y1="12.5" x2="14" y2="18" stroke={stroke} strokeWidth="2" strokeLinecap="round" />
      <line x1="37.5" y1="12.5" x2="32" y2="18" stroke={stroke} strokeWidth="2" strokeLinecap="round" />
      <line x1="8.5" y1="41.5" x2="14" y2="36" stroke={stroke} strokeWidth="2" strokeLinecap="round" />
      <line x1="37.5" y1="41.5" x2="32" y2="36" stroke={stroke} strokeWidth="2" strokeLinecap="round" />
      <circle
        cx="23"
        cy="27"
        r="11.5"
        fill={active ? 'rgba(254, 240, 138, 0.34)' : '#0b1120'}
        stroke={stroke}
        strokeWidth="2.2"
      />
      <text
        x="27"
        y="57"
        textAnchor="start"
        fill={active ? '#ffffff' : '#fef08a'}
        fontSize="12"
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
 * BZ 蜂鳴器直式電氣符號（寬 56px × 高 68px）：
 * 圓圈＋四角斜向閃電折線置於 (28, 34)，放大高對比 BZ 標籤（13px）明確置於符號右側 x=49, y=38。
 */
export function BzSymbolSvg({ active = false }: SymbolColorProps) {
  const stroke = active ? '#fb923c' : '#e2e8f0';
  return (
    <svg viewBox="0 0 56 68" overflow="visible" className="elec-svg elec-svg-vbz" aria-hidden="true">
      <line x1="28" y1="2" x2="28" y2="20" stroke={stroke} strokeWidth="2.2" />
      <line x1="28" y1="48" x2="28" y2="66" stroke={stroke} strokeWidth="2.2" />
      <polyline points="17,23 11,19 14,15 7,10" fill="none" stroke={stroke} strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
      <polyline points="39,23 45,19 42,15 49,10" fill="none" stroke={stroke} strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
      <polyline points="17,45 11,49 14,53 7,58" fill="none" stroke={stroke} strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
      <polyline points="39,45 45,49 42,53 49,58" fill="none" stroke={stroke} strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
      <circle
        cx="28"
        cy="34"
        r="14"
        fill={active ? 'rgba(251, 146, 60, 0.28)' : '#0b1120'}
        stroke={stroke}
        strokeWidth="2.3"
      />
      <text
        x="48"
        y="38.5"
        textAnchor="start"
        fill={active ? '#fed7aa' : '#fdba74'}
        fontSize="13"
        fontWeight="800"
        fontFamily="monospace"
        style={LABEL_HALO_STYLE}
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
  kind: 'PB' | 'TH';
  contactType: 'NO' | 'NC';
}) {
  return (
    <svg viewBox="0 0 22 26" className="mini-elec-icon is-vertical" aria-hidden="true">
      <line x1="13" y1="1" x2="13" y2="5" stroke="currentColor" strokeWidth="1.7" />
      <line x1="13" y1="21" x2="13" y2="25" stroke="currentColor" strokeWidth="1.7" />
      {kind === 'PB' ? (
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
