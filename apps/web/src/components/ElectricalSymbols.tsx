/**
 * Phase 2.10：標準工業配線全直式電氣符號純 SVG 元件庫（對齊 CNS / JIS 01300 圖面規範）
 * - 所有 18 顆現場元件（PB、TH、COS、MC 線圈、MC-a 輔點、PL 指示燈、BZ 蜂鳴器）一律採「直式（垂直上下端點）」，
 *   讓上方輸入開關與下方輸出負載整齊排成水平列、導線垂直進出。
 * - BZ 採用官方圖面「圓圈＋水平正向 BZ 字樣＋四角斜向閃電箭頭」直式符號。
 */

interface SymbolColorProps {
  active?: boolean;
}

/** PB 按鈕開關直式符號（上下端點垂直對齊 x=34；左側押扣桿；NO 懸離、NC 閉合） */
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
    <svg viewBox="0 0 68 84" className="elec-svg elec-svg-vswitch" aria-hidden="true">
      {/* 上下垂直引線（中心 x=34 = 50%） */}
      <line x1="34" y1="2" x2="34" y2="17" stroke={stroke} strokeWidth="2.2" />
      <line x1="34" y1="67" x2="34" y2="82" stroke={stroke} strokeWidth="2.2" />

      {/* 左側押扣操作柄與垂直可動橋桿 */}
      {contactType === 'NO' ? (
        <>
          <line x1="8" y1="35" x2="8" y2="49" stroke={stroke} strokeWidth="2.4" strokeLinecap="round" />
          <line x1="8" y1="42" x2="21" y2="42" stroke={stroke} strokeWidth="2.1" />
          <line x1="21" y1="20" x2="21" y2="64" stroke={stroke} strokeWidth="2.6" strokeLinecap="round" />
        </>
      ) : (
        <>
          <line x1="8" y1="35" x2="8" y2="49" stroke={stroke} strokeWidth="2.4" strokeLinecap="round" />
          <line x1="8" y1="42" x2="40" y2="42" stroke={stroke} strokeWidth="2.1" />
          <line x1="40" y1="20" x2="40" y2="64" stroke={stroke} strokeWidth="2.6" strokeLinecap="round" />
        </>
      )}

      {/* 上下空心接點圓 */}
      <circle cx="34" cy="22" r="4.8" fill="#0b1120" stroke={stroke} strokeWidth="2.2" />
      <circle cx="34" cy="62" r="4.8" fill="#0b1120" stroke={stroke} strokeWidth="2.2" />

      {label !== undefined && (
        <text
          x="45"
          y="46"
          textAnchor="start"
          fill={stroke}
          fontSize="11"
          fontWeight="800"
          fontFamily="monospace"
        >
          {label}
        </text>
      )}
    </svg>
  );
}

/** TH 積熱電驛過載接點直式符號（上下端點垂直對齊 x=37 = 50%；左側階梯熱動元件＋常開 a / 常閉 b 接點臂） */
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
    <svg viewBox="0 0 74 84" className="elec-svg elec-svg-vth" aria-hidden="true">
      {/* 上下垂直引線（中心 x=37 = 50%） */}
      <line x1="37" y1="2" x2="37" y2="17" stroke={stroke} strokeWidth="2.2" />
      <line x1="37" y1="67" x2="37" y2="82" stroke={stroke} strokeWidth="2.2" />

      {/* 左側直向積熱雙金屬階梯熱動符號 */}
      <polyline
        points="15,29 15,36 9,36 9,46 18,46 18,54"
        fill="none"
        stroke={stroke}
        strokeWidth="1.9"
        strokeLinejoin="miter"
      />
      <line
        x1="18"
        y1="42"
        x2={contactType === 'NO' ? 30 : 39}
        y2="42"
        stroke={stroke}
        strokeWidth="1.5"
        strokeDasharray="2.5 2"
      />

      {/* 接點臂（NO 向左斜開；NC 閉合貼靠右側擋點） */}
      {contactType === 'NO' ? (
        <line
          x1="37"
          y1="57"
          x2="25"
          y2="25"
          stroke={stroke}
          strokeWidth="2.4"
          strokeLinecap="round"
        />
      ) : (
        <>
          <line
            x1="37"
            y1="57"
            x2="42"
            y2="21"
            stroke={stroke}
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          <line x1="37" y1="22" x2="45" y2="22" stroke={stroke} strokeWidth="2" />
        </>
      )}

      {/* 上下空心接點圓 */}
      <circle cx="37" cy="22" r="4.8" fill="#0b1120" stroke={stroke} strokeWidth="2.2" />
      <circle cx="37" cy="62" r="4.8" fill="#0b1120" stroke={stroke} strokeWidth="2.2" />

      {label !== undefined && (
        <text
          x="47"
          y="46"
          textAnchor="start"
          fill={stroke}
          fontSize="11"
          fontWeight="800"
          fontFamily="monospace"
        >
          {label}
        </text>
      )}
    </svg>
  );
}

/** COS 三腳二段切換開關直式符號（上端 COM，下端左 1［NC］／右 2［NO］） */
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
    <svg viewBox="0 0 84 88" className="elec-svg elec-svg-vcos" aria-hidden="true">
      {/* 頂部 COM 引線（x=42 = 50%） */}
      <line x1="42" y1="2" x2="42" y2="16" stroke={stroke} strokeWidth="2.2" />
      {/* 底部左 1（x=21 = 25%）與右 2（x=63 = 75%）引線 */}
      <line x1="21" y1="71" x2="21" y2="86" stroke={stroke} strokeWidth="2.2" />
      <line x1="63" y1="71" x2="63" y2="86" stroke={stroke} strokeWidth="2.2" />

      {/* 切換擺臂：由上 COM 向下投擲至左 1 (NC) 與右 2 (NO)，一實一虛 */}
      <line
        x1="42"
        y1="26"
        x2="24"
        y2="62"
        stroke={!isPos2 ? activeArm : '#94a3b8'}
        strokeWidth="2.2"
        strokeDasharray={isPos2 ? '4 3' : undefined}
      />
      <line
        x1="42"
        y1="26"
        x2="60"
        y2="62"
        stroke={isPos2 ? activeArm : '#94a3b8'}
        strokeWidth="2.2"
        strokeDasharray={!isPos2 ? '4 3' : undefined}
      />

      {/* 三個空心端點圓圈 */}
      <circle cx="42" cy="21" r="4.8" fill="#0b1120" stroke={stroke} strokeWidth="2.2" />
      <circle cx="21" cy="66" r="4.8" fill="#0b1120" stroke={stroke} strokeWidth="2.2" />
      <circle cx="63" cy="66" r="4.8" fill="#0b1120" stroke={stroke} strokeWidth="2.2" />

      {/* 端點標示 COM / 1 / 2 與水平正向元件代號 */}
      <text x="51" y="14" fill="#94a3b8" fontSize="8.5" fontWeight="700" fontFamily="monospace">
        COM
      </text>
      <text x="8" y="71" fill="#cbd5e1" fontSize="10" fontWeight="800" fontFamily="monospace">
        1
      </text>
      <text x="71" y="71" fill="#cbd5e1" fontSize="10" fontWeight="800" fontFamily="monospace">
        2
      </text>
      <text
        x="42"
        y="55"
        textAnchor="middle"
        fill={stroke}
        fontSize="10.5"
        fontWeight="800"
        fontFamily="monospace"
      >
        {label}
      </text>
    </svg>
  );
}

/** MC 電磁接觸器線圈直式符號（純圓圈內標元件代號，上下端點垂直直連 x=36 = 50%） */
export function McCoilSymbolSvg({
  label,
  active = false,
}: {
  label: string;
  active?: boolean;
}) {
  const stroke = active ? '#facc15' : '#e2e8f0';
  return (
    <svg viewBox="0 0 72 80" className="elec-svg elec-svg-vload" aria-hidden="true">
      <line x1="36" y1="2" x2="36" y2="19" stroke={stroke} strokeWidth="2.2" />
      <line x1="36" y1="61" x2="36" y2="78" stroke={stroke} strokeWidth="2.2" />
      <circle
        cx="36"
        cy="40"
        r="21"
        fill={active ? 'rgba(250, 204, 21, 0.16)' : '#0b1120'}
        stroke={stroke}
        strokeWidth="2.3"
      />
      <text
        x="36"
        y="44"
        textAnchor="middle"
        fill={active ? '#fef08a' : '#f8fafc'}
        fontSize="12"
        fontWeight="800"
        fontFamily="monospace"
      >
        {label}
      </text>
    </svg>
  );
}

/** MC-a 獨立常開輔助接點直式符號（上下垂直引線中心 x=37 = 50%，串接於 PL1–PL3 迴路） */
export function McAuxSymbolSvg({
  label,
  active = false,
}: {
  label: string;
  active?: boolean;
}) {
  const stroke = active ? '#facc15' : '#e2e8f0';
  return (
    <svg viewBox="0 0 74 68" className="elec-svg elec-svg-vaux" aria-hidden="true">
      {/* 上下垂直引線（x=37 = 50%） */}
      <line x1="37" y1="2" x2="37" y2="15" stroke={stroke} strokeWidth="2.2" />
      <line x1="37" y1="53" x2="37" y2="66" stroke={stroke} strokeWidth="2.2" />
      {/* 上下空心接點圓 */}
      <circle cx="37" cy="19" r="4.2" fill="#0b1120" stroke={stroke} strokeWidth="2.1" />
      <circle cx="37" cy="49" r="4.2" fill="#0b1120" stroke={stroke} strokeWidth="2.1" />
      {/* 常開擺臂（吸合時垂直閉合） */}
      <line
        x1="37"
        y1="45"
        x2={active ? '37' : '25'}
        y2="22"
        stroke={stroke}
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      <text
        x="45"
        y="38"
        fill={active ? '#fef08a' : '#f8fafc'}
        fontSize="10"
        fontWeight="800"
        fontFamily="monospace"
      >
        {label}
      </text>
    </svg>
  );
}

/** PL 指示燈直式符號（純圓圈＋四角 45° 斜射光芒，上下垂直進出 x=36 = 50%） */
export function PlSymbolSvg({
  label,
  active = false,
}: {
  label: string;
  active?: boolean;
}) {
  const stroke = active ? '#fef08a' : '#e2e8f0';
  return (
    <svg viewBox="0 0 72 80" className="elec-svg elec-svg-vload" aria-hidden="true">
      <line x1="36" y1="2" x2="36" y2="21" stroke={stroke} strokeWidth="2.2" />
      <line x1="36" y1="59" x2="36" y2="78" stroke={stroke} strokeWidth="2.2" />
      {/* 四角 45° 斜射光芒 */}
      <line x1="14" y1="18" x2="22" y2="26" stroke={stroke} strokeWidth="2.2" strokeLinecap="round" />
      <line x1="58" y1="18" x2="50" y2="26" stroke={stroke} strokeWidth="2.2" strokeLinecap="round" />
      <line x1="14" y1="62" x2="22" y2="54" stroke={stroke} strokeWidth="2.2" strokeLinecap="round" />
      <line x1="58" y1="62" x2="50" y2="54" stroke={stroke} strokeWidth="2.2" strokeLinecap="round" />
      <circle
        cx="36"
        cy="40"
        r="19"
        fill={active ? 'rgba(254, 240, 138, 0.25)' : '#0b1120'}
        stroke={stroke}
        strokeWidth="2.3"
      />
      <text
        x="36"
        y="44"
        textAnchor="middle"
        fill={active ? '#ffffff' : '#f8fafc'}
        fontSize="11.5"
        fontWeight="800"
        fontFamily="monospace"
      >
        {label}
      </text>
    </svg>
  );
}

/**
 * BZ 蜂鳴器直式電氣符號（嚴格對齊官方圖面：圓圈＋水平正向 BZ 字樣＋四角斜向閃電折線箭頭，上下引線垂直進出）
 */
export function BzSymbolSvg({ active = false }: SymbolColorProps) {
  const stroke = active ? '#fb923c' : '#e2e8f0';
  return (
    <svg viewBox="0 0 76 80" className="elec-svg elec-svg-vbz" aria-hidden="true">
      {/* 上下垂直引線（中心 x=38 = 50%） */}
      <line x1="38" y1="2" x2="38" y2="21" stroke={stroke} strokeWidth="2.2" />
      <line x1="38" y1="59" x2="38" y2="78" stroke={stroke} strokeWidth="2.2" />

      {/* 四角斜向閃電折線（Zig-zag lightning bolts，對應官方圖面） */}
      <polyline
        points="24,26 16,21 20,17 11,11"
        fill="none"
        stroke={stroke}
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <polyline
        points="52,26 60,21 56,17 65,11"
        fill="none"
        stroke={stroke}
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <polyline
        points="24,54 16,59 20,63 11,69"
        fill="none"
        stroke={stroke}
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <polyline
        points="52,54 60,59 56,63 65,69"
        fill="none"
        stroke={stroke}
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* 圓圈本體與水平正向 BZ 字樣 */}
      <circle
        cx="38"
        cy="40"
        r="19"
        fill={active ? 'rgba(251, 146, 60, 0.24)' : '#0b1120'}
        stroke={stroke}
        strokeWidth="2.3"
      />
      <text
        x="38"
        y="44"
        textAnchor="middle"
        fill={active ? '#fed7aa' : '#f8fafc'}
        fontSize="12"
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
