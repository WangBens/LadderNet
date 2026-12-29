import type { ReactNode } from 'react';

interface MoldedCaseBreakerProps {
  /** 元件代號（預設 NFB） */
  code?: string;
  /** 題目額定標示（如 Q1: 3P 50AF 50AT / Q2: 3P 50AF 20AT） */
  ratingText: string;
  isOn: boolean;
  onToggle: () => void;
  highlighted?: boolean;
  callout?: ReactNode;
  title?: string;
  compact?: boolean;
}

/**
 * 全站共用立體擬真 TECO 風格黑色 3P 無熔線斷路器（Phase 4.3.1 重製）：
 * - 方正立體三極塑殼、上下 3 組接線螺絲槽（LINE / LOAD）與隔弧槽；
 * - 清晰 TECO 風格白底藍條額定銘牌（Q1: 3P 50AF 50AT / Q2: 3P 50AF 20AT）；
 * - 大尺寸立體寬版 3P 黑色撥桿：
 *   - ON（送電）：撥桿明確向上扳起，露出下方高對比綠色「I ON」狀態窗；
 *   - OFF（斷電）：撥桿明確向下扳落，露出上方高對比紅色「O OFF」狀態窗。
 */
export function MoldedCaseBreaker({
  code = 'NFB',
  ratingText,
  isOn,
  onToggle,
  highlighted = false,
  callout,
  title,
  compact = false,
}: MoldedCaseBreakerProps) {
  return (
    <button
      type="button"
      className={[
        'hw-mccb',
        isOn ? 'is-on' : 'is-off',
        compact ? 'is-compact' : '',
        highlighted ? 'hw-guide-target-ring' : '',
      ]
        .filter(Boolean)
        .join(' ')}
      onClick={onToggle}
      title={
        title ??
        `${code} ${ratingText} 無熔線斷路器（目前：${isOn ? 'ON 送電（撥桿向上）' : 'OFF 斷電（撥桿向下）'}，點擊上下扳動切換）`
      }
      aria-label={`${code} ${ratingText}：${isOn ? 'ON' : 'OFF'}`}
      aria-pressed={isOn}
    >
      {callout}

      {/* 頂部 3 極電源側 (LINE) 隔弧凹槽與銀色端子螺絲 */}
      <div className="mccb-pole-row top" aria-hidden="true">
        <span className="mccb-pole-cavity"><i className="mccb-screw" /></span>
        <span className="mccb-pole-cavity"><i className="mccb-screw" /></span>
        <span className="mccb-pole-cavity"><i className="mccb-screw" /></span>
      </div>

      {/* 黑色 3P 塑殼主本體 */}
      <div className="mccb-body">
        {/* TECO 風格白底藍邊額定銘牌 */}
        <div className="mccb-nameplate">
          <div className="mccb-nameplate-top">
            <strong className="mccb-code">{code}</strong>
            <span className="mccb-brand">TECO 3P</span>
          </div>
          <span className="mccb-rating">{ratingText}</span>
        </div>

        {/* 立體深凹槽 3P 撥桿切換座（上扳 ON 露下方綠窗／下扳 OFF 露上方紅窗） */}
        <div className="mccb-lever-well" aria-hidden="true">
          {/* 內部三極隔弧筋 */}
          <span className="mccb-well-rib r1" />
          <span className="mccb-well-rib r2" />

          {/* 上方狀態底板：OFF 時撥桿下翻而顯露 */}
          <div className={`mccb-flag-zone is-off-zone ${!isOn ? 'is-revealed' : ''}`}>
            <span>O OFF</span>
          </div>

          {/* 下方狀態底板：ON 時撥桿上扳而顯露 */}
          <div className={`mccb-flag-zone is-on-zone ${isOn ? 'is-revealed' : ''}`}>
            <span>I ON</span>
          </div>

          {/* 寬版 3P 黑色立體撥桿本體與樞軸頸 */}
          <div className="mccb-handle-assembly">
            <span className="mccb-handle-stem" />
            <span className="mccb-handle-grip">
              <span className="mccb-handle-ridge" />
              <span className="mccb-handle-dir">{isOn ? '▲ ON' : '▼ OFF'}</span>
            </span>
          </div>
        </div>
      </div>

      {/* 底部 3 極負載側 (LOAD) 隔弧凹槽與銀色端子螺絲 */}
      <div className="mccb-pole-row bottom" aria-hidden="true">
        <span className="mccb-pole-cavity"><i className="mccb-screw" /></span>
        <span className="mccb-pole-cavity"><i className="mccb-screw" /></span>
        <span className="mccb-pole-cavity"><i className="mccb-screw" /></span>
      </div>
    </button>
  );
}
