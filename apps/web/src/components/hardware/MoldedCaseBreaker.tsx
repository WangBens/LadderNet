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
}

/**
 * 全站共用擬真 TECO 風格黑色 3P 無熔線斷路器（對齊圖 4）：
 * - 三極隔弧槽 ＋ 銀色接線端子螺絲孔 ＋ 側額定銘牌 ＋ 寬版 3P 水平撥桿（上撥 ON / 下撥 OFF）。
 */
export function MoldedCaseBreaker({
  code = 'NFB',
  ratingText,
  isOn,
  onToggle,
  highlighted = false,
  callout,
  title,
}: MoldedCaseBreakerProps) {
  return (
    <button
      type="button"
      className={`hw-mccb ${isOn ? 'is-on' : 'is-off'} ${highlighted ? 'hw-guide-target-ring' : ''}`}
      onClick={onToggle}
      title={title ?? `${code} ${ratingText} 無熔線斷路器（目前：${isOn ? 'ON 送電' : 'OFF 斷電'}，點擊撥動切換）`}
      aria-label={`${code} ${ratingText}：${isOn ? 'ON' : 'OFF'}`}
      aria-pressed={isOn}
    >
      {callout}
      {/* 頂部 3 極電源側螺絲槽 (LINE) */}
      <div className="mccb-pole-row top" aria-hidden="true">
        <span className="mccb-pole-cavity"><i className="mccb-screw" /></span>
        <span className="mccb-pole-cavity"><i className="mccb-screw" /></span>
        <span className="mccb-pole-cavity"><i className="mccb-screw" /></span>
      </div>

      {/* 黑色塑殼本體與 3P 隔弧槽 */}
      <div className="mccb-body">
        <div className="mccb-nameplate">
          <strong className="mccb-code">{code}</strong>
          <span className="mccb-rating">{ratingText}</span>
        </div>

        {/* 通斷視窗與寬版 3P 水平撥桿 */}
        <div className="mccb-toggle-bay">
          <span className={`mccb-state-window ${isOn ? 'is-on' : 'is-off'}`}>
            {isOn ? 'I  ON' : 'O OFF'}
          </span>
          <div className="mccb-lever-track" aria-hidden="true">
            <span className="mccb-lever-bar" />
          </div>
        </div>
      </div>

      {/* 底部 3 極負載側螺絲槽 (LOAD) */}
      <div className="mccb-pole-row bottom" aria-hidden="true">
        <span className="mccb-pole-cavity"><i className="mccb-screw" /></span>
        <span className="mccb-pole-cavity"><i className="mccb-screw" /></span>
        <span className="mccb-pole-cavity"><i className="mccb-screw" /></span>
      </div>
    </button>
  );
}
