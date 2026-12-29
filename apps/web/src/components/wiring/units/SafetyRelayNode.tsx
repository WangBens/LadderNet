import { Position, type Node, type NodeProps } from '@xyflow/react';
import { useContext } from 'react';
import {
  BoardInteractionContext,
  ScrewVisual,
  TerminalHandle,
  type SrUnitNodeData,
} from '../WiringContext.js';

/**
 * 盤內常駐主體 3：課本級 Safety Relay TYPE XPS-AF（第 1 題專屬，含跨區雙向懸停聯動與實機端子直接拉線）。
 */
export function SafetyRelayNode({
  data,
}: NodeProps<Node<SrUnitNodeData, 'srUnit'>>) {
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
        <line x1="51" y1="21" x2="51" y2="33" stroke="#cbd5e1" strokeWidth="1.8" />
        <path d="M 51 33 A 8.5 8.5 0 0 1 51 50" fill="none" stroke="#f8fafc" strokeWidth="2" />
        <line x1="51" y1="50" x2="51" y2="62" stroke="#cbd5e1" strokeWidth="1.8" />
        <line x1="51" y1="62" x2="82.25" y2="62" stroke="#cbd5e1" strokeWidth="1.8" />
        <text x="53" y="16" textAnchor="middle" fill="#e2e8f0" fontSize="9.5" fontWeight="800" fontFamily="monospace">
          CB1
        </text>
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
        <path d="M 189.25 17 A 7.5 7.5 0 0 1 189.25 32" fill="none" stroke="#f8fafc" strokeWidth="2" />
        <text x="163" y="25" textAnchor="middle" fill="#e2e8f0" fontSize="9.5" fontWeight="800" fontFamily="monospace">
          CB2
        </text>
        <line x1="189.25" y1="32" x2="189.25" y2="38" stroke="#cbd5e1" strokeWidth="1.8" />
        <circle cx="189.25" cy="40" r="2.7" fill="#0b1120" stroke="#f8fafc" strokeWidth="1.6" />
        <circle cx="189.25" cy="54" r="2.7" fill="#0b1120" stroke="#f8fafc" strokeWidth="1.6" />
        <line x1="193.5" y1="37" x2="193.5" y2="57" stroke="#f8fafc" strokeWidth="2" />
        <line x1="193.5" y1="47" x2="200" y2="47" stroke="#f87171" strokeWidth="1.8" />
        <path d="M 200 42 A 5 5 0 0 1 200 52 Z" fill="#ef4444" />
        <text x="166" y="42" textAnchor="middle" fill="#fca5a5" fontSize="8.8" fontWeight="800" fontFamily="monospace">
          EMO
        </text>
        <line x1="189.25" y1="56" x2="189.25" y2="102" stroke="#cbd5e1" strokeWidth="1.8" />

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
