import { Position, type Node, type NodeProps } from '@xyflow/react';
import { IconSwitchHorizontal, IconX } from '@tabler/icons-react';
import { useContext } from 'react';
import { getQuestionUi } from '../../questions/registry.js';
import {
  PLC_COM_GROUPS,
  PLC_INPUT_ADDRESSES,
} from '../../store/wiringCatalog.js';
import {
  BreakerSymbolSvg,
  BzSymbolSvg,
  CosSymbolSvg,
  EmsButtonSymbolSvg,
  FloatSwitchSymbolSvg,
  McAuxSymbolSvg,
  McCoilSymbolSvg,
  PbSymbolSvg,
  PlSymbolSvg,
  SrContactSymbolSvg,
  ThSymbolSvg,
} from '../ElectricalSymbols.js';
import {
  BoardInteractionContext,
  ScrewVisual,
  TerminalHandle,
  type AcSourceNodeData,
  type HmiUnitNodeData,
  type PlcUnitNodeData,
  type PsuUnitNodeData,
  type SrRemoteLink,
  type SrUnitNodeData,
  type SymbolDeviceNodeData,
} from './WiringContext.js';


/**
 * 盤內常駐主體 1（Phase 3.2 重製，對齊附圖二）：
 * 標題與「控制電源」合併於頂部，讓 R1/L 與 T1/N 十字螺絲及出線端點直接切齊外框底緣，
 * 黃線自端子正下方清楚直出，徹底杜絕卡片外框或文字遮擋導線！
 */
function AcSourceNode({ data }: NodeProps<Node<AcSourceNodeData, 'acSource'>>) {
  const shortSet = new Set(data.shortNodeIds);
  const lShort = shortSet.has('pwr_ac_l');
  const nShort = shortSet.has('pwr_ac_n');

  return (
    <div className="ac-source-box is-flush-bottom">
      <div className="ac-source-head">
        <strong>AC 220V</strong>
        <span>控制電源</span>
      </div>
      <div className="ac-source-pins is-horizontal is-flush">
        <div className={`ac-source-col is-flush ${lShort ? 'is-short' : ''}`}>
          <span className="ac-pin-lbl">R1 / L</span>
          <ScrewVisual ac short={lShort} />
          <TerminalHandle
            pinId="pwr_ac_l"
            position={Position.Bottom}
            className="bottom is-ac-pin is-flush-edge"
            isShort={lShort}
            title="單一控制電源 AC 220V 相線 R1 / L（交流黃線）"
          />
        </div>
        <div className={`ac-source-col is-flush ${nShort ? 'is-short' : ''}`}>
          <span className="ac-pin-lbl">T1 / N</span>
          <ScrewVisual ac short={nShort} />
          <TerminalHandle
            pinId="pwr_ac_n"
            position={Position.Bottom}
            className="bottom is-ac-pin is-flush-edge"
            isShort={nShort}
            title="單一控制電源 AC 220V 中性線 T1 / N（交流黃線）"
          />
        </div>
      </div>
    </div>
  );
}

/**
 * 盤內常駐主體 2：課本直立藍框 DC 24V POWER 電源供應器（左側由上而下 5 顆十字螺絲 L / N / G / 24V / 0V）
 */
function PsuUnitNode({ data }: NodeProps<Node<PsuUnitNodeData, 'psuUnit'>>) {
  const shortSet = new Set(data.shortNodeIds);
  const acLShort = shortSet.has('psu_ac_l');
  const acNShort = shortSet.has('psu_ac_n');
  const dcPosShort = shortSet.has('psu_dc_pos');
  const dcGndShort = shortSet.has('psu_dc_gnd');

  const rows: ReadonlyArray<{
    key: string;
    label: string;
    pinId?: string;
    kind: 'AC' | 'GND' | 'DC';
    short?: boolean;
    active?: boolean;
    title: string;
  }> = [
    {
      key: 'L',
      label: 'L',
      pinId: 'psu_ac_l',
      kind: 'AC',
      short: acLShort,
      title: 'DC 24V POWER 交流輸入 L（交流黃線）',
    },
    {
      key: 'N',
      label: 'N',
      pinId: 'psu_ac_n',
      kind: 'AC',
      short: acNShort,
      title: 'DC 24V POWER 交流輸入 N（交流黃線）',
    },
    {
      key: 'G',
      label: 'G',
      kind: 'GND',
      title: 'DC 24V POWER 接地端子 G',
    },
    {
      key: '24V',
      label: '24V',
      pinId: 'psu_dc_pos',
      kind: 'DC',
      short: dcPosShort,
      active: data.psuAcPowered,
      title: 'DC 24V POWER 直流正極 24V（直流藍線，接安全電驛 A1）',
    },
    {
      key: '0V',
      label: '0V',
      pinId: 'psu_dc_gnd',
      kind: 'DC',
      short: dcGndShort,
      active: data.psuAcPowered,
      title: 'DC 24V POWER 直流負極 0V（直流藍線，接安全電驛 A2）',
    },
  ];

  return (
    <div className={`psu-textbook-box ${data.psuAcPowered ? 'is-powered' : 'is-unpowered'}`}>
      <div className="psu-tb-strip">
        {rows.map((row) => (
          <div
            key={row.key}
            className={`psu-tb-row kind-${row.kind.toLowerCase()} ${row.short ? 'is-short' : ''}`}
          >
            {row.pinId !== undefined && (
              <TerminalHandle
                pinId={row.pinId}
                position={Position.Left}
                className={`left ${row.kind === 'AC' ? 'is-ac-pin' : 'is-dc-pin'}`}
                isActive={row.active}
                isShort={row.short}
                title={row.title}
              />
            )}
            <div className="psu-tb-screw-cell">
              <ScrewVisual ac={row.kind === 'AC'} short={row.short} />
            </div>
            <span className="psu-tb-lbl">{row.label}</span>
          </div>
        ))}
      </div>

      <div className="psu-tb-footer">
        <div className="psu-tb-title">
          <strong>DC 24V</strong>
          <strong>POWER</strong>
        </div>
        <span className={`psu-dc-led ${data.psuAcPowered ? 'on' : 'off'}`}>
          {data.psuAcPowered ? 'DC OK' : 'NO AC'}
        </span>
      </div>
    </div>
  );
}

/**
 * 盤內常駐主體 3：課本級 Safety Relay TYPE XPS-AF（Phase 3.2 強化附圖一箭頭跨區聯動）：
 * - 底部 13/14 (↓ ↓ EMO IN) 與 23/24 (↓ ↓ MC OUT) 繪製課本實心向下箭頭，
 *   支援「雙向懸停聯動高亮」與「點擊快速擺放對應遠端接點 SR 13-14 / SR 23-24」，同時保留實機端子直接拉線！
 */
function SrUnitNode({ data }: NodeProps<Node<SrUnitNodeData, 'srUnit'>>) {
  const { hoveredSrLink, setHoveredSrLink, onQuickPlaceSrRemote } =
    useContext(BoardInteractionContext);
  const shortSet = new Set(data.shortNodeIds);
  const posShort = shortSet.has('sr_dc_pos');
  const gndShort = shortSet.has('sr_dc_gnd');

  return (
    <div
      className={`xps-unit-wrap ${data.srDcPowered && data.safeReady ? 'is-live' : ''} ${data.srPolarityReversed ? 'is-reversed' : ''}`}
    >
      <div className="xps-prewired-title">辦理單位已配妥</div>
      {/* Phase 3.3：SVG 寬度 218px 與下方本體 4 欄精確鎖定對齊，4 條線零斷隙筆直接入 S11/S12/S21/S22 螺絲中心 */}
      <svg viewBox="0 0 218 102" className="xps-prewired-svg is-flush-to-screws" aria-hidden="true">
        <rect
          x="10"
          y="3"
          width="198"
          height="75"
          rx="3"
          fill="rgba(239, 68, 68, 0.05)"
          stroke="#ef4444"
          strokeWidth="1.5"
          strokeDasharray="5 3"
        />

        {/* CH1: 20 (x=28.75 → S11) 與 21 (x=82.25 → S12) 之間 CB1 並接 EMO 左 NC */}
        <line x1="28.75" y1="102" x2="28.75" y2="21" stroke="#cbd5e1" strokeWidth="1.8" />
        <line x1="28.75" y1="21" x2="82.25" y2="21" stroke="#cbd5e1" strokeWidth="1.8" />
        {/* CB1 斷路器弧 */}
        <line x1="51" y1="21" x2="51" y2="33" stroke="#cbd5e1" strokeWidth="1.8" />
        <path d="M 51 33 A 8.5 8.5 0 0 1 51 50" fill="none" stroke="#f8fafc" strokeWidth="2" />
        <line x1="51" y1="50" x2="51" y2="62" stroke="#cbd5e1" strokeWidth="1.8" />
        <line x1="51" y1="62" x2="82.25" y2="62" stroke="#cbd5e1" strokeWidth="1.8" />
        <text x="53" y="16" textAnchor="middle" fill="#e2e8f0" fontSize="9.5" fontWeight="800" fontFamily="monospace">
          CB1
        </text>
        {/* EMO 左 NC 接點 */}
        <line x1="82.25" y1="21" x2="82.25" y2="35" stroke="#cbd5e1" strokeWidth="1.8" />
        <circle cx="82.25" cy="37" r="2.7" fill="#0b1120" stroke="#f8fafc" strokeWidth="1.6" />
        <circle cx="82.25" cy="53" r="2.7" fill="#0b1120" stroke="#f8fafc" strokeWidth="1.6" />
        <line x1="86.5" y1="34" x2="86.5" y2="56" stroke="#f8fafc" strokeWidth="2" />
        <line x1="82.25" y1="55" x2="82.25" y2="102" stroke="#cbd5e1" strokeWidth="1.8" />

        {/* 雙通道機械連動虛線 */}
        <line x1="87.5" y1="45" x2="192" y2="45" stroke="#94a3b8" strokeWidth="1.4" strokeDasharray="3 2.5" />

        {/* CH2: 22 (x=135.75 → S21) 上繞經 CB2 串接 EMO 右 NC → 23 (x=189.25 → S22) */}
        <line x1="135.75" y1="102" x2="135.75" y2="11" stroke="#cbd5e1" strokeWidth="1.8" />
        <line x1="135.75" y1="11" x2="189.25" y2="11" stroke="#cbd5e1" strokeWidth="1.8" />
        <line x1="189.25" y1="11" x2="189.25" y2="17" stroke="#cbd5e1" strokeWidth="1.8" />
        {/* CB2 斷路器弧 */}
        <path d="M 189.25 17 A 7.5 7.5 0 0 1 189.25 32" fill="none" stroke="#f8fafc" strokeWidth="2" />
        <text x="163" y="25" textAnchor="middle" fill="#e2e8f0" fontSize="9.5" fontWeight="800" fontFamily="monospace">
          CB2
        </text>
        <line x1="189.25" y1="32" x2="189.25" y2="38" stroke="#cbd5e1" strokeWidth="1.8" />
        {/* EMO 右 NC 接點＋紅色蘑菇按鈕柄 */}
        <circle cx="189.25" cy="40" r="2.7" fill="#0b1120" stroke="#f8fafc" strokeWidth="1.6" />
        <circle cx="189.25" cy="54" r="2.7" fill="#0b1120" stroke="#f8fafc" strokeWidth="1.6" />
        <line x1="193.5" y1="37" x2="193.5" y2="57" stroke="#f8fafc" strokeWidth="2" />
        <line x1="193.5" y1="47" x2="200" y2="47" stroke="#f87171" strokeWidth="1.8" />
        <path d="M 200 42 A 5 5 0 0 1 200 52 Z" fill="#ef4444" />
        <text x="166" y="42" textAnchor="middle" fill="#fca5a5" fontSize="8.8" fontWeight="800" fontFamily="monospace">
          EMO
        </text>
        <line x1="189.25" y1="56" x2="189.25" y2="102" stroke="#cbd5e1" strokeWidth="1.8" />

        {/* 20 / 21 / 22 / 23 紅字接點編號與穿箱端子圓，精準對準 S11/S12/S21/S22 */}
        {[
          { x: 28.75, num: '20' },
          { x: 82.25, num: '21' },
          { x: 135.75, num: '22' },
          { x: 189.25, num: '23' },
        ].map((pt) => (
          <g key={pt.num}>
            <circle cx={pt.x} cy={78} r="3.1" fill="#0b1120" stroke="#f87171" strokeWidth="1.6" />
            <text x={pt.x - 13} y={74} fill="#fca5a5" fontSize="8.5" fontWeight="800" fontFamily="monospace">
              {pt.num}
            </text>
          </g>
        ))}
      </svg>

      {/* 主體藍框 Safety Relay TYPE XPS-AF */}
      <div className="xps-body-box">
        <div className="xps-top-terms">
          {(['S11', 'S12', 'S21', 'S22'] as const).map((lbl) => (
            <div key={lbl} className="xps-screw-col">
              <ScrewVisual />
              <span>{lbl}</span>
            </div>
          ))}
        </div>

        <div className="xps-mid-section">
          <div className="xps-nameplate">
            <strong>Safety Relay</strong>
            <span className="xps-type">TYPE XPS-AF</span>
            <div className="xps-leds">
              {data.srPolarityReversed ? (
                <span className="sr-mini-led is-err">A1/A2 反接</span>
              ) : (
                <span className={`sr-mini-led ${data.srDcPowered ? 'is-pwr-on' : ''}`}>PWR</span>
              )}
              <span
                className={`sr-mini-led ${data.srDcPowered && data.safeReady ? 'is-safe-on' : ''}`}
              >
                SAFE
              </span>
            </div>
          </div>

          <div className="xps-a1a2-col">
            <div className={`xps-a-cell ${posShort ? 'is-short' : ''}`}>
              <span className="xps-a-lbl is-pos">A1</span>
              <ScrewVisual short={posShort} />
              <TerminalHandle
                pinId="sr_dc_pos"
                position={Position.Right}
                className="right is-dc-pin"
                isActive={data.srDcPowered}
                isShort={posShort}
                title="XPS-AF 電源 A1 (24V+)（以藍線接外掛 DC 24V POWER 24V）"
              />
            </div>
            <div className={`xps-a-cell ${gndShort ? 'is-short' : ''}`}>
              <span className="xps-a-lbl is-gnd">A2</span>
              <ScrewVisual short={gndShort} />
              <TerminalHandle
                pinId="sr_dc_gnd"
                position={Position.Right}
                className="right is-dc-pin"
                isActive={data.srDcPowered}
                isShort={gndShort}
                title="XPS-AF 電源 A2 (0V)（以藍線接外掛 DC 24V POWER 0V）"
              />
            </div>
          </div>
        </div>

        {/* 下排實機螺絲端子：13/14、23/24 開放直接拉線（22×22px 防重疊熱區）＋ 短接 S33–S39 */}
        <div className="xps-bottom-terms">
          {(
            [
              { lbl: '13', pinId: 'xps_13', cls: 'is-dc-pin', tip: 'XPS-AF 本體 13 端子（可直接拉線，或點擊下方 EMO IN 箭頭快速擺放 SR 13-14 符號）' },
              { lbl: '14', pinId: 'xps_14', cls: 'is-dc-pin', tip: 'XPS-AF 本體 14 端子（EMO IN 常開接點）' },
              { lbl: '23', pinId: 'xps_23', cls: 'is-ac-pin', tip: 'XPS-AF 本體 23 端子（可直接拉線，或點擊下方 MC OUT 箭頭快速擺放 SR 23-24 符號）' },
              { lbl: '24', pinId: 'xps_24', cls: 'is-ac-pin', tip: 'XPS-AF 本體 24 端子（MC OUT 常開接點）' },
            ] as const
          ).map((t) => {
            const isShort = shortSet.has(t.pinId);
            return (
              <div key={t.lbl} className={`xps-bot-cell ${isShort ? 'is-short' : ''}`}>
                <span>{t.lbl}</span>
                <ScrewVisual ac={t.cls === 'is-ac-pin'} short={isShort} />
                <TerminalHandle
                  pinId={t.pinId}
                  position={Position.Bottom}
                  compactHit
                  className={`bottom ${t.cls}`}
                  isShort={isShort}
                  title={t.tip}
                />
              </div>
            );
          })}
          <div className="xps-bot-cell is-jumped" title="S33–S39 自動復歸預先短接端子">
            <span>S33</span>
            <ScrewVisual />
          </div>
          <div className="xps-bot-cell is-jumped" title="S33–S39 自動復歸預先短接端子">
            <span>S39</span>
            <ScrewVisual />
          </div>
        </div>
      </div>

      {/* 附圖一課本級外部向下實心箭頭跨區參照條：EMO IN ↔ SR 13-14 / MC OUT ↔ SR 23-24 雙向懸停聯動＋點擊快放 */}
      <div className="xps-arrow-ref-bar nodrag nopan">
        <button
          type="button"
          className={`xps-arrow-ref-btn is-emo ${hoveredSrLink === 'EMO_IN' ? 'is-linked' : ''}`}
          onMouseEnter={() => setHoveredSrLink('EMO_IN')}
          onMouseLeave={() => setHoveredSrLink(null)}
          onClick={(e) => {
            e.stopPropagation();
            onQuickPlaceSrRemote('EMO_IN');
          }}
          title="跨區參照 SR 13-14（懸停同步高亮畫布符號；點擊若未擺放則自動放置於建議位置）"
        >
          <svg viewBox="0 0 64 20" className="xps-down-arrows-svg" aria-hidden="true">
            <line x1="16" y1="0" x2="16" y2="12" stroke="currentColor" strokeWidth="1.8" />
            <polygon points="16,19 12,10 20,10" fill="currentColor" />
            <line x1="48" y1="0" x2="48" y2="12" stroke="currentColor" strokeWidth="1.8" />
            <polygon points="48,19 44,10 52,10" fill="currentColor" />
          </svg>
          <span>EMO</span>
          <span>IN</span>
        </button>

        <button
          type="button"
          className={`xps-arrow-ref-btn is-mc ${hoveredSrLink === 'MC_OUT' ? 'is-linked' : ''}`}
          onMouseEnter={() => setHoveredSrLink('MC_OUT')}
          onMouseLeave={() => setHoveredSrLink(null)}
          onClick={(e) => {
            e.stopPropagation();
            onQuickPlaceSrRemote('MC_OUT');
          }}
          title="跨區參照 SR 23-24（懸停同步高亮畫布符號；點擊若未擺放則自動放置於建議位置）"
        >
          <svg viewBox="0 0 64 20" className="xps-down-arrows-svg" aria-hidden="true">
            <line x1="16" y1="0" x2="16" y2="12" stroke="currentColor" strokeWidth="1.8" />
            <polygon points="16,19 12,10 20,10" fill="currentColor" />
            <line x1="48" y1="0" x2="48" y2="12" stroke="currentColor" strokeWidth="1.8" />
            <polygon points="48,19 44,10 52,10" fill="currentColor" />
          </svg>
          <span>MC</span>
          <span>OUT</span>
        </button>

        <div className="xps-s33-jumper-wrap" aria-hidden="true">
          <svg viewBox="0 0 72 22" className="xps-jumper-svg">
            <polyline
              points="18,0 18,14 54,14 54,0"
              fill="none"
              stroke="#94a3b8"
              strokeWidth="1.9"
              strokeLinejoin="miter"
            />
          </svg>
        </div>
      </div>
    </div>
  );
}

/**
 * 盤內常駐主體 4：課本級三菱 FX 3G/3U MR PLC -- 第一題
 */
function PlcUnitNode({ data }: NodeProps<Node<PlcUnitNodeData, 'plcUnit'>>) {
  const shortSet = new Set(data.shortNodeIds);
  const internalDisabled = !data.allowPlcInternalDc24v;

  return (
    <div className="fx-plc-chassis">
      <div className="fx-ac-strip">
        <div className="fx-ac-title">AC INPUT</div>
        <div className="fx-ac-terminals">
          {(
            [
              { id: 'plc_ac_l', lbl: 'L' },
              { id: 'plc_ac_g', lbl: 'G' },
              { id: 'plc_ac_n', lbl: 'N' },
            ] as const
          ).map((term) => {
            const isShort = shortSet.has(term.id);
            return (
              <div
                key={term.id}
                className={`fx-ac-term ${isShort ? 'is-short' : ''}`}
              >
                <TerminalHandle
                  pinId={term.id}
                  position={Position.Left}
                  compactHit
                  className="left is-ac-pin"
                  isShort={isShort}
                  title={`PLC 交流受電端 ${term.lbl}`}
                />
                <ScrewVisual ac short={isShort} />
                <span>{term.lbl}</span>
              </div>
            );
          })}
        </div>
        <div className="fx-ac-sub">AC 220V</div>
      </div>

      <div className="fx-plc-main">
        <div className="fx-rail-row fx-top-rail">
          {[
            {
              id: 'pwr_24v',
              label: '+24V',
              cls: `term-pwr-pos is-shaded-term ${internalDisabled ? 'is-disabled-internal' : ''}`,
              led: !internalDisabled && data.plcAcPowered,
              disabledBadge: internalDisabled,
              tip: internalDisabled
                ? 'PLC 內部 +24V（本題停用，請改用外掛 DC 24V POWER）'
                : 'PLC 內部隔離 +24V（與外掛 DC 24V POWER 獨立絕緣，切勿並聯）',
            },
            {
              id: 'pwr_0v',
              label: '0V',
              cls: `term-pwr-gnd is-shaded-term ${internalDisabled ? 'is-disabled-internal' : ''}`,
              led: false,
              disabledBadge: internalDisabled,
              tip: internalDisabled
                ? 'PLC 內部 0V（本題停用，請改用外掛 DC 24V POWER）'
                : 'PLC 內部隔離 0V（與外掛 DC 24V POWER 獨立絕緣，切勿並聯）',
            },
            {
              id: 'plc_ss',
              label: 'S/S',
              cls: 'term-ss is-shaded-term',
              led: false,
              disabledBadge: false,
              tip: 'PLC 輸入共用端 S/S（接內部 0V/+24V 或外掛 PSU 0V/24V，須與輸入開關同一電源域）',
            },
            ...PLC_INPUT_ADDRESSES.map((addr) => ({
              id: `plc_${addr.toLowerCase()}`,
              label: addr,
              cls: 'term-in',
              led: Boolean(data.xState[addr]),
              disabledBadge: false,
              tip: `PLC 輸入點 ${addr}（直流藍線）`,
            })),
          ].map((term) => {
            const isShort = shortSet.has(term.id);
            return (
              <div
                key={term.id}
                className={`fx-term-cell is-top-cell ${term.cls} ${term.led ? 'is-on' : ''} ${isShort ? 'is-short' : ''}`}
              >
                <TerminalHandle
                  pinId={term.id}
                  position={Position.Top}
                  className="top is-dc-pin"
                  isActive={term.led}
                  isShort={isShort}
                  title={term.tip}
                />
                <ScrewVisual short={isShort} />
                <span className="fx-term-lbl">{term.label}</span>
                {term.disabledBadge ? (
                  <span className="fx-internal-off-tag" title={term.tip}>
                    停用
                  </span>
                ) : (
                  <span className={`fx-led ${term.led ? 'on' : ''}`} />
                )}
              </div>
            );
          })}
        </div>

        <div className="fx-plc-body-center">
          <div className="fx-brand">
            <span className="fx-model">{data.plcBannerLabel}</span>
            <span className="fx-desc">
              上排 DC 24V 輸入（藍線 · 內部 24V 與外掛 PSU 雙域隔離） ／ 下排 C0–C5 繼電器輸出 AC 220V（黃線）
            </span>
          </div>
          <div className="fx-status-strip">
            <span className={`fx-status-dot ${data.plcAcPowered ? 'on' : 'off'}`}>
              {data.plcAcPowered ? 'POWER ON' : 'NO AC PWR'}
            </span>
            <span className="fx-polarity-pill">{data.polarityLabel}</span>
          </div>
        </div>

        <div className="fx-rail-row fx-bottom-rail">
          {PLC_COM_GROUPS.map((grp) => {
            const comShort = shortSet.has(grp.comId);
            return (
              <div key={grp.comGroup} className="fx-com-group">
                <div className={`fx-term-cell is-bot-cell term-com is-shaded-term ${comShort ? 'is-short' : ''}`}>
                  <span className="fx-com-tag">{grp.label}</span>
                  <ScrewVisual ac short={comShort} />
                  <TerminalHandle
                    pinId={grp.comId}
                    position={Position.Bottom}
                    className="bottom is-ac-pin"
                    isShort={comShort}
                    title={`PLC 輸出共用端 ${grp.label}（負責 ${grp.outputs.join('、')}）`}
                  />
                </div>
                {grp.outputs.map((yAddr) => {
                  const id = `plc_${yAddr.toLowerCase()}`;
                  const isOn = Boolean(data.yState[yAddr]);
                  const isShort = shortSet.has(id);
                  return (
                    <div
                      key={id}
                      className={`fx-term-cell is-bot-cell term-out ${isOn ? 'is-on' : ''} ${isShort ? 'is-short' : ''}`}
                    >
                      <span className={`fx-led out ${isOn ? 'on' : ''}`} />
                      <span className="fx-term-lbl">{yAddr}</span>
                      <ScrewVisual ac short={isShort} />
                      <TerminalHandle
                        pinId={id}
                        position={Position.Bottom}
                        className="bottom is-ac-pin"
                        isActive={isOn}
                        isShort={isShort}
                        title={`PLC 輸出點 ${yAddr}`}
                      />
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/**
 * 盤內常駐主體（第 2 題專屬）：人機介面 HMI DC 24V 電源端子座（對齊課本 2-7 左下角 24V / 0V / G）
 */
function HmiPowerUnitNode({ data }: NodeProps<Node<HmiUnitNodeData, 'hmiUnit'>>) {
  const shortSet = new Set(data.shortNodeIds);
  const posShort = shortSet.has('hmi_dc_pos');
  const gndShort = shortSet.has('hmi_dc_gnd');

  return (
    <div
      className={`hmi-power-unit-box ${
        data.hmiPolarityReversed
          ? 'is-reversed'
          : data.hmiDcPowered
            ? 'is-powered'
            : 'is-unpowered'
      }`}
    >
      <div className="hmi-pwr-top-pins">
        <div className={`hmi-pwr-pin-col ${posShort ? 'is-short' : ''}`}>
          <TerminalHandle
            pinId="hmi_dc_pos"
            position={Position.Top}
            compactHit
            className="top is-dc-pin"
            isActive={data.hmiDcPowered}
            isShort={posShort}
            title="HMI DC 24V 正極受電端（須以直流藍線接外掛 DC 24V POWER 24V）"
          />
          <ScrewVisual short={posShort} />
          <span>24V</span>
        </div>
        <div className={`hmi-pwr-pin-col ${gndShort ? 'is-short' : ''}`}>
          <TerminalHandle
            pinId="hmi_dc_gnd"
            position={Position.Top}
            compactHit
            className="top is-dc-pin"
            isActive={data.hmiDcPowered}
            isShort={gndShort}
            title="HMI DC 0V 負極受電端（須以直流藍線接外掛 DC 24V POWER 0V）"
          />
          <ScrewVisual short={gndShort} />
          <span>0V</span>
        </div>
        <div className="hmi-pwr-pin-col">
          <TerminalHandle
            pinId="hmi_dc_g"
            position={Position.Top}
            compactHit
            className="top is-gnd-pin"
            title="HMI 保護接地端子 G"
          />
          <ScrewVisual />
          <span>G</span>
        </div>
      </div>

      <div className="hmi-pwr-body">
        <strong>HMI</strong>
        <span className="hmi-pwr-sub">7&quot; 人機介面電源</span>
        <span
          className={`hmi-pwr-led ${
            data.hmiPolarityReversed
              ? 'is-err'
              : data.hmiDcPowered
                ? 'is-ok'
                : 'is-off'
          }`}
        >
          {data.hmiPolarityReversed
            ? '極性反接！'
            : data.hmiDcPowered
              ? 'HMI POWER OK'
              : 'HMI 欠電'}
        </span>
      </div>
    </div>
  );
}

/**
 * Phase 3.2 / 4.2：全直式標準工業配線 SVG 電氣符號節點（跨第 1、2 題通用）
 */
function ElectricalSymbolNode({
  data,
  selected,
}: NodeProps<Node<SymbolDeviceNodeData, 'elecSymbol'>>) {
  const { hoveredSrLink, setHoveredSrLink } = useContext(BoardInteractionContext);
  const spec = getQuestionUi(data.questionId).wiringCatalog.byId[data.compId];
  if (!spec) return null;
  const shortSet = new Set(data.shortNodeIds);
  const supportsAb = spec.kind === 'PB' || spec.kind === 'TH' || spec.kind === 'EMS';

  const selectionOverlay = selected ? (
    <>
      <button
        type="button"
        className="elec-sel-del nodrag nopan"
        aria-label={`刪除 ${spec.shortLabel}`}
        title={`刪除 ${spec.shortLabel} 及相連導線（或按 Delete）`}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.stopPropagation();
          data.onRemoveComponent(spec.id);
        }}
      >
        <IconX size={11} />
      </button>
      {supportsAb && (
        <button
          type="button"
          className="elec-sel-ab nodrag nopan"
          aria-label={`切換 ${spec.shortLabel} 常開常閉`}
          title="原地切換常開 (a) / 常閉 (b) 接點（保留已連導線）"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            data.onToggleContactType(spec.id);
          }}
        >
          <IconSwitchHorizontal size={9} />
          <span>{(data.contactType ?? 'NO') === 'NO' ? 'a→b' : 'b→a'}</span>
        </button>
      )}
    </>
  ) : null;

  // 1. 直式按鈕 PB、積熱電驛 TH 與急停按鈕 EMS（皆支援 a/b 原地切換）
  if (supportsAb) {
    const cType = data.contactType ?? 'NO';
    const pinA = spec.pinIds[0]!;
    const pinB = spec.pinIds[1]!;
    return (
      <div
        className={`elec-node kind-vswitch kind-${spec.kind.toLowerCase()} ${data.active ? 'is-live' : ''} ${selected ? 'is-selected' : ''}`}
        onContextMenu={(e) => {
          e.preventDefault();
          data.onToggleContactType(spec.id);
        }}
        title={`${spec.shortLabel}（點擊選取拖移或右上角 × 刪除；右鍵可切換 a/b 接點）`}
      >
        {selectionOverlay}

        <TerminalHandle
          pinId={pinA}
          position={Position.Top}
          className="top is-symbol-pin is-dc-pin"
          style={{ left: '50%' }}
          isShort={shortSet.has(pinA)}
          title={`${spec.shortLabel} 上端點 A`}
        />
        {spec.kind === 'PB' ? (
          <PbSymbolSvg contactType={cType} label={spec.shortLabel} active={data.active} />
        ) : spec.kind === 'EMS' ? (
          <EmsButtonSymbolSvg contactType={cType} label={spec.shortLabel} active={data.active} />
        ) : (
          <ThSymbolSvg contactType={cType} label={spec.shortLabel} tripped={!data.active} />
        )}
        <TerminalHandle
          pinId={pinB}
          position={Position.Bottom}
          className="bottom is-symbol-pin is-dc-pin"
          style={{ left: '50%' }}
          isShort={shortSet.has(pinB)}
          title={`${spec.shortLabel} 下端點 B`}
        />
      </div>
    );
  }

  // 1.5 直式水塔浮球液位開關（LS1D / LS1U）
  if (spec.kind === 'FLOAT') {
    const pinA = spec.pinIds[0]!;
    const pinB = spec.pinIds[1]!;
    return (
      <div
        className={`elec-node kind-vswitch kind-float ${data.active ? 'is-live' : ''} ${selected ? 'is-selected' : ''}`}
        title={`${spec.title}（點擊選取拖移或右上角 × 刪除）`}
      >
        {selectionOverlay}
        <TerminalHandle
          pinId={pinA}
          position={Position.Top}
          className="top is-symbol-pin is-dc-pin"
          style={{ left: '50%' }}
          isShort={shortSet.has(pinA)}
          title={`${spec.shortLabel} 上端點 A`}
        />
        <FloatSwitchSymbolSvg label={spec.shortLabel} active={data.active} />
        <TerminalHandle
          pinId={pinB}
          position={Position.Bottom}
          className="bottom is-symbol-pin is-dc-pin"
          style={{ left: '50%' }}
          isShort={shortSet.has(pinB)}
          title={`${spec.shortLabel} 下端點 B`}
        />
      </div>
    );
  }

  // 2. 直式 3 腳二段切換開關（Q1 COS / Q2 COS2）
  if (spec.kind === 'COS') {
    const pinCom = spec.pinIds[0]!;
    const pin1 = spec.pinIds[1]!;
    const pin2 = spec.pinIds[2]!;
    const pinLabels: [string, string] = spec.cosPinLabels
      ? [spec.cosPinLabels[0].replace(/^1/, ''), spec.cosPinLabels[1].replace(/^2/, '')]
      : ['正常', 'BZ'];
    return (
      <div
        className={`elec-node kind-vcos ${selected ? 'is-selected' : ''}`}
        title={`${spec.title}（點擊選取拖移或右上角 × 刪除）`}
      >
        {selectionOverlay}

        <TerminalHandle
          pinId={pinCom}
          position={Position.Top}
          className="top is-symbol-pin is-dc-pin"
          style={{ left: '50%' }}
          isShort={shortSet.has(pinCom)}
          title={`${spec.shortLabel} 共用端 (COM)`}
        />
        <CosSymbolSvg position={data.cosPosition} label={spec.shortLabel} pinLabels={pinLabels} />
        <TerminalHandle
          pinId={pin1}
          position={Position.Bottom}
          className="bottom is-symbol-pin is-dc-pin"
          style={{ left: '25%' }}
          isShort={shortSet.has(pin1)}
          title={`${spec.shortLabel} 位置 1 接點 (NC)`}
        />
        <TerminalHandle
          pinId={pin2}
          position={Position.Bottom}
          className="bottom is-symbol-pin is-dc-pin"
          style={{ left: '75%' }}
          isShort={shortSet.has(pin2)}
          title={`${spec.shortLabel} 位置 2 接點 (NO)`}
        />
      </div>
    );
  }

  // 2.5 直式 Safety Relay XPS-AF 遠端乾接點符號（與左側 XPS-AF EMO IN / MC OUT 箭頭雙向懸停聯動高亮）
  if (spec.kind === 'SR_CONTACT' && spec.srTerminalPair !== undefined) {
    const pinA = spec.pinIds[0]!;
    const pinB = spec.pinIds[1]!;
    const isOutputSide = spec.zone === 'output';
    const pinCls = isOutputSide ? 'is-ac-pin' : 'is-dc-pin';
    const myLink: SrRemoteLink = isOutputSide ? 'MC_OUT' : 'EMO_IN';
    const isSrLinked = hoveredSrLink === myLink;

    return (
      <div
        className={`elec-node kind-sr-contact ${data.active ? 'is-live' : ''} ${selected ? 'is-selected' : ''} ${isSrLinked ? 'is-sr-linked' : ''}`}
        onMouseEnter={() => setHoveredSrLink(myLink)}
        onMouseLeave={() => setHoveredSrLink(null)}
        title={`${spec.title}（與左側 XPS-AF 底部 ${isOutputSide ? 'MC OUT' : 'EMO IN'} 箭頭雙向聯動）`}
      >
        {selectionOverlay}

        <TerminalHandle
          pinId={pinA}
          position={Position.Top}
          className={`top is-symbol-pin ${pinCls}`}
          style={{ left: '50%' }}
          isShort={shortSet.has(pinA)}
          title={`${spec.shortLabel} 端子 ${spec.srTerminalPair[0]}`}
        />
        <SrContactSymbolSvg
          topNum={spec.srTerminalPair[0]}
          bottomNum={spec.srTerminalPair[1]}
          compact={isOutputSide}
          active={data.active || isSrLinked}
        />
        <TerminalHandle
          pinId={pinB}
          position={Position.Bottom}
          className={`bottom is-symbol-pin ${pinCls}`}
          style={{ left: '50%' }}
          isShort={shortSet.has(pinB)}
          title={`${spec.shortLabel} 端子 ${spec.srTerminalPair[1]}`}
        />
      </div>
    );
  }

  // 2.8 直式 1P 輸出確認測試斷路器（CB1 / CB2）
  if (spec.kind === 'BREAKER') {
    const pinA = spec.pinIds[0]!;
    const pinB = spec.pinIds[1]!;
    return (
      <div
        className={`elec-node kind-mc-aux kind-breaker ${data.active ? '' : 'is-tripped'} ${selected ? 'is-selected' : ''}`}
        title={`${spec.title}（串接於 PLC Y 與 MC 線圈之間供 §7.4 輸出確認測試）`}
      >
        {selectionOverlay}
        <TerminalHandle
          pinId={pinA}
          position={Position.Top}
          className="top is-symbol-pin is-ac-pin"
          style={{ left: '50%' }}
          isShort={shortSet.has(pinA)}
          title={`${spec.shortLabel} 上端點（接 PLC Y）`}
        />
        <BreakerSymbolSvg label={spec.shortLabel} tripped={!data.active} />
        <TerminalHandle
          pinId={pinB}
          position={Position.Bottom}
          className="bottom is-symbol-pin is-ac-pin"
          style={{ left: '50%' }}
          isShort={shortSet.has(pinB)}
          title={`${spec.shortLabel} 下端點（接 MC 線圈）`}
        />
      </div>
    );
  }

  // 3. 直式 MC1-a ~ MC3-a 常開輔助接點符號（Q1 走 AC 黃線串燈；Q2 走 DC 藍線回授 X11/X12）
  if (spec.kind === 'MC_AUX') {
    const pinA = spec.pinIds[0]!;
    const pinB = spec.pinIds[1]!;
    const pinCls = spec.zone === 'input' ? 'is-dc-pin' : 'is-ac-pin';
    return (
      <div
        className={`elec-node kind-mc-aux ${data.active ? 'is-live' : ''} ${selected ? 'is-selected' : ''}`}
        title={`${spec.title}（點擊選取拖移或右上角 × 刪除）`}
      >
        {selectionOverlay}

        <TerminalHandle
          pinId={pinA}
          position={Position.Top}
          className={`top is-symbol-pin ${pinCls}`}
          style={{ left: '50%' }}
          isShort={shortSet.has(pinA)}
          title={`${spec.shortLabel} 上端點 (13)`}
        />
        <McAuxSymbolSvg label={spec.shortLabel} active={data.active} />
        <TerminalHandle
          pinId={pinB}
          position={Position.Bottom}
          className={`bottom is-symbol-pin ${pinCls}`}
          style={{ left: '50%' }}
          isShort={shortSet.has(pinB)}
          title={`${spec.shortLabel} 下端點 (14)`}
        />
      </div>
    );
  }

  // 4. 直式 MC 線圈 / PL 指示燈 / BZ 蜂鳴器
  const pinA = spec.pinIds[0]!;
  const pinB = spec.pinIds[1]!;
  return (
    <div
      className={`elec-node kind-load ${data.active ? 'is-live' : ''} ${selected ? 'is-selected' : ''}`}
      title={`${spec.shortLabel}（點擊選取拖移或右上角 × 刪除）`}
    >
      {selectionOverlay}

      <TerminalHandle
        pinId={pinA}
        position={Position.Top}
        className="top is-symbol-pin is-ac-pin"
        style={{ left: '50%' }}
        isShort={shortSet.has(pinA)}
        title={`${spec.shortLabel} 上端點`}
      />
      {spec.kind === 'MC_COIL' && (
        <McCoilSymbolSvg label={spec.shortLabel} active={data.active} />
      )}
      {spec.kind === 'PL' && (
        <PlSymbolSvg label={spec.shortLabel} active={data.active} />
      )}
      {spec.kind === 'BZ' && <BzSymbolSvg active={data.active} />}
      <TerminalHandle
        pinId={pinB}
        position={Position.Bottom}
        className="bottom is-symbol-pin is-ac-pin"
        style={{ left: '50%' }}
        isShort={shortSet.has(pinB)}
        title={`${spec.shortLabel} 下端點`}
      />
    </div>
  );
}

export const WIRING_NODE_TYPES = {
  plcUnit: PlcUnitNode,
  acSource: AcSourceNode,
  psuUnit: PsuUnitNode,
  srUnit: SrUnitNode,
  hmiUnit: HmiPowerUnitNode,
  elecSymbol: ElectricalSymbolNode,
};

