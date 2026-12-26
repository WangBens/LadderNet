/**
 * Phase 2.9：標準工業配線電氣符號純 SVG 元件庫（對齊 CNS / JIS 01300 圖面規範）
 * 所有符號採無黑底透明線條風格，供關卡 1 畫布直連端點與無劇透元件託盤共用。
 */

interface SymbolColorProps {
  active?: boolean;
  strokeColor?: string;
}

/** PB 按鈕開關符號（對應附圖 4：左右圓點接點＋上方橫橋押桿；NO 懸離、NC 閉合） */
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
    <svg viewBox="0 0 84 52" className="elec-svg elec-svg-switch" aria-hidden="true">
      {/* 左右引線 */}
      <line x1="2" y1="30" x2="17" y2="30" stroke={stroke} strokeWidth="2.2" />
      <line x1="67" y1="30" x2="82" y2="30" stroke={stroke} strokeWidth="2.2" />
      {/* 押扣橋桿（NO 懸於兩圓上方；NC 貼接兩圓下方） */}
      {contactType === 'NO' ? (
        <>
          <line x1="42" y1="6" x2="42" y2="19" stroke={stroke} strokeWidth="2.2" />
          <line x1="18" y1="19" x2="66" y2="19" stroke={stroke} strokeWidth="2.6" strokeLinecap="round" />
        </>
      ) : (
        <>
          <line x1="42" y1="6" x2="42" y2="36" stroke={stroke} strokeWidth="2.2" />
          <line x1="18" y1="36" x2="66" y2="36" stroke={stroke} strokeWidth="2.6" strokeLinecap="round" />
        </>
      )}
      {/* 左右接點空心圓 */}
      <circle cx="22" cy="30" r="5" fill="#0b1120" stroke={stroke} strokeWidth="2.2" />
      <circle cx="62" cy="30" r="5" fill="#0b1120" stroke={stroke} strokeWidth="2.2" />
      {label !== undefined && (
        <text x="42" y="49" textAnchor="middle" fill={stroke} fontSize="11" fontWeight="800" fontFamily="monospace">
          {label}
        </text>
      )}
    </svg>
  );
}

/** COS 三腳二段切換開關符號（對應附圖 1：下 COM、左上虛線 1［NC］、右上實線 2［NO］） */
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
    <svg viewBox="0 0 92 74" className="elec-svg elec-svg-cos" aria-hidden="true">
      {/* 左上 1 與右上 2 引線 */}
      <line x1="2" y1="16" x2="18" y2="16" stroke={stroke} strokeWidth="2.2" />
      <line x1="74" y1="16" x2="90" y2="16" stroke={stroke} strokeWidth="2.2" />
      {/* 底部 COM 引線 */}
      <line x1="46" y1="59" x2="46" y2="72" stroke={stroke} strokeWidth="2.2" />
      {/* 切換擺臂：位置 1（左上）與位置 2（右上），一虛一實 */}
      <line
        x1="46"
        y1="49"
        x2="26"
        y2="20"
        stroke={!isPos2 ? activeArm : '#94a3b8'}
        strokeWidth="2.2"
        strokeDasharray={isPos2 ? '4 3' : undefined}
      />
      <line
        x1="46"
        y1="49"
        x2="66"
        y2="20"
        stroke={isPos2 ? activeArm : '#94a3b8'}
        strokeWidth="2.2"
        strokeDasharray={!isPos2 ? '4 3' : undefined}
      />
      {/* 三個端點圓圈 */}
      <circle cx="23" cy="16" r="5" fill="#0b1120" stroke={stroke} strokeWidth="2.2" />
      <circle cx="69" cy="16" r="5" fill="#0b1120" stroke={stroke} strokeWidth="2.2" />
      <circle cx="46" cy="54" r="5" fill="#0b1120" stroke={stroke} strokeWidth="2.2" />
      {/* 端點編號 1 / 2 / COM 與代號 */}
      <text x="15" y="10" fill="#cbd5e1" fontSize="9.5" fontWeight="800" fontFamily="monospace">
        1
      </text>
      <text x="72" y="10" fill="#cbd5e1" fontSize="9.5" fontWeight="800" fontFamily="monospace">
        2
      </text>
      <text x="56" y="67" fill="#94a3b8" fontSize="8.5" fontWeight="700" fontFamily="monospace">
        COM
      </text>
      <text x="4" y="45" fill={stroke} fontSize="11" fontWeight="800" fontFamily="monospace">
        {label}
      </text>
    </svg>
  );
}

/** TH 積熱電驛過載接點符號（標準階梯狀熱動機構＋常開 a / 常閉 b 接點臂） */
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
    <svg viewBox="0 0 84 52" className="elec-svg elec-svg-switch" aria-hidden="true">
      {/* 左右引線 */}
      <line x1="2" y1="30" x2="17" y2="30" stroke={stroke} strokeWidth="2.2" />
      <line x1="67" y1="30" x2="82" y2="30" stroke={stroke} strokeWidth="2.2" />
      {/* 積熱雙金屬階梯熱動符號（上方） */}
      <polyline
        points="29,12 36,12 36,6 45,6 45,15 53,15"
        fill="none"
        stroke={stroke}
        strokeWidth="1.9"
        strokeLinejoin="miter"
      />
      <line
        x1="41"
        y1="15"
        x2="41"
        y2={contactType === 'NO' ? 23 : 33}
        stroke={stroke}
        strokeWidth="1.5"
        strokeDasharray="2.5 2"
      />
      {/* 接點臂（NO 斜開上方；NC 貼合閉合） */}
      {contactType === 'NO' ? (
        <line x1="26" y1="28" x2="58" y2="17" stroke={stroke} strokeWidth="2.4" strokeLinecap="round" />
      ) : (
        <>
          <line x1="26" y1="30" x2="62" y2="35" stroke={stroke} strokeWidth="2.4" strokeLinecap="round" />
          <line x1="60" y1="30" x2="60" y2="38" stroke={stroke} strokeWidth="2" />
        </>
      )}
      {/* 左右接點空心圓 */}
      <circle cx="22" cy="30" r="5" fill="#0b1120" stroke={stroke} strokeWidth="2.2" />
      <circle cx="62" cy="30" r="5" fill="#0b1120" stroke={stroke} strokeWidth="2.2" />
      {label !== undefined && (
        <text x="42" y="49" textAnchor="middle" fill={stroke} fontSize="11" fontWeight="800" fontFamily="monospace">
          {label}
        </text>
      )}
    </svg>
  );
}

/** MC 電磁接觸器線圈符號（對應附圖 3：純圓圈內標元件代號，上下端點直連） */
export function McCoilSymbolSvg({
  label,
  active = false,
}: {
  label: string;
  active?: boolean;
}) {
  const stroke = active ? '#facc15' : '#e2e8f0';
  return (
    <svg viewBox="0 0 68 72" className="elec-svg elec-svg-coil" aria-hidden="true">
      <line x1="34" y1="2" x2="34" y2="15" stroke={stroke} strokeWidth="2.2" />
      <line x1="34" y1="57" x2="34" y2="70" stroke={stroke} strokeWidth="2.2" />
      <circle
        cx="34"
        cy="36"
        r="21"
        fill={active ? 'rgba(250, 204, 21, 0.16)' : '#0b1120'}
        stroke={stroke}
        strokeWidth="2.3"
      />
      <text
        x="34"
        y="40"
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

/** MC-a 獨立常開輔助接點符號（標準垂直直連式常開接點，串接進 PL1–PL3 迴路） */
export function McAuxSymbolSvg({
  label,
  active = false,
}: {
  label: string;
  active?: boolean;
}) {
  const stroke = active ? '#facc15' : '#e2e8f0';
  return (
    <svg viewBox="0 0 74 64" className="elec-svg elec-svg-aux" aria-hidden="true">
      {/* 上下垂直引線 */}
      <line x1="26" y1="2" x2="26" y2="15" stroke={stroke} strokeWidth="2.2" />
      <line x1="26" y1="49" x2="26" y2="62" stroke={stroke} strokeWidth="2.2" />
      {/* 上下空心接點圓 */}
      <circle cx="26" cy="19" r="4.2" fill="#0b1120" stroke={stroke} strokeWidth="2.1" />
      <circle cx="26" cy="45" r="4.2" fill="#0b1120" stroke={stroke} strokeWidth="2.1" />
      {/* 常開擺臂（導通時閉合向內靠） */}
      <line
        x1="26"
        y1="41"
        x2={active ? '26' : '15'}
        y2="21"
        stroke={stroke}
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      <text
        x="38"
        y="36"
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

/** PL 指示燈符號（對應附圖 2：純圓圈＋四角斜射光芒，中心標元件代號） */
export function PlSymbolSvg({
  label,
  active = false,
}: {
  label: string;
  active?: boolean;
}) {
  const stroke = active ? '#fef08a' : '#e2e8f0';
  return (
    <svg viewBox="0 0 72 72" className="elec-svg elec-svg-lamp" aria-hidden="true">
      {/* 上下端點引線 */}
      <line x1="36" y1="2" x2="36" y2="16" stroke={stroke} strokeWidth="2.2" />
      <line x1="36" y1="56" x2="36" y2="70" stroke={stroke} strokeWidth="2.2" />
      {/* 四角 45° 斜射光芒 */}
      <line x1="14" y1="14" x2="22" y2="22" stroke={stroke} strokeWidth="2.2" strokeLinecap="round" />
      <line x1="58" y1="14" x2="50" y2="22" stroke={stroke} strokeWidth="2.2" strokeLinecap="round" />
      <line x1="14" y1="58" x2="22" y2="50" stroke={stroke} strokeWidth="2.2" strokeLinecap="round" />
      <line x1="58" y1="58" x2="50" y2="50" stroke={stroke} strokeWidth="2.2" strokeLinecap="round" />
      {/* 指示燈圓圈 */}
      <circle
        cx="36"
        cy="36"
        r="19"
        fill={active ? 'rgba(254, 240, 138, 0.25)' : '#0b1120'}
        stroke={stroke}
        strokeWidth="2.3"
      />
      <text
        x="36"
        y="40"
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

/** BZ 蜂鳴器標準電氣符號（半圓弧鈴罩＋平底＋聲波紋） */
export function BzSymbolSvg({ active = false }: SymbolColorProps) {
  const stroke = active ? '#fb923c' : '#e2e8f0';
  return (
    <svg viewBox="0 0 72 72" className="elec-svg elec-svg-lamp" aria-hidden="true">
      <line x1="36" y1="2" x2="36" y2="18" stroke={stroke} strokeWidth="2.2" />
      <line x1="36" y1="52" x2="36" y2="70" stroke={stroke} strokeWidth="2.2" />
      {/* 半圓形蜂鳴器本體 */}
      <path
        d="M 16 44 A 20 20 0 0 1 56 44 Z"
        fill={active ? 'rgba(251, 146, 60, 0.22)' : '#0b1120'}
        stroke={stroke}
        strokeWidth="2.3"
        strokeLinejoin="round"
      />
      <line x1="25" y1="44" x2="25" y2="52" stroke={stroke} strokeWidth="2.1" />
      <line x1="47" y1="44" x2="47" y2="52" stroke={stroke} strokeWidth="2.1" />
      <line x1="25" y1="52" x2="47" y2="52" stroke={stroke} strokeWidth="2.1" />
      <text
        x="36"
        y="38"
        textAnchor="middle"
        fill={active ? '#fed7aa' : '#f8fafc'}
        fontSize="11.5"
        fontWeight="800"
        fontFamily="monospace"
      >
        BZ
      </text>
    </svg>
  );
}

/** 託盤用精簡迷你電氣符號（辨識 a 常開 / b 常閉，絕不出現文字劇透） */
export function MiniContactIconSvg({
  kind,
  contactType,
}: {
  kind: 'PB' | 'TH';
  contactType: 'NO' | 'NC';
}) {
  return (
    <svg viewBox="0 0 38 22" className="mini-elec-icon" aria-hidden="true">
      <line x1="1" y1="14" x2="8" y2="14" stroke="currentColor" strokeWidth="1.8" />
      <line x1="30" y1="14" x2="37" y2="14" stroke="currentColor" strokeWidth="1.8" />
      {kind === 'PB' ? (
        contactType === 'NO' ? (
          <>
            <line x1="19" y1="2" x2="19" y2="8" stroke="currentColor" strokeWidth="1.7" />
            <line x1="8" y1="8" x2="30" y2="8" stroke="currentColor" strokeWidth="2" />
          </>
        ) : (
          <>
            <line x1="19" y1="2" x2="19" y2="18" stroke="currentColor" strokeWidth="1.7" />
            <line x1="8" y1="18" x2="30" y2="18" stroke="currentColor" strokeWidth="2" />
          </>
        )
      ) : contactType === 'NO' ? (
        <line x1="11" y1="13" x2="27" y2="5" stroke="currentColor" strokeWidth="2" />
      ) : (
        <line x1="11" y1="14" x2="29" y2="18" stroke="currentColor" strokeWidth="2" />
      )}
      <circle cx="10" cy="14" r="2.6" fill="#0b1120" stroke="currentColor" strokeWidth="1.6" />
      <circle cx="28" cy="14" r="2.6" fill="#0b1120" stroke="currentColor" strokeWidth="1.6" />
    </svg>
  );
}
