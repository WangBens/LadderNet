import type { ReactNode } from 'react';

export interface RotaryMeterOption<T extends string = string> {
  value: T;
  label: string;
  angleDeg: number;
}

interface RotaryMeterSwitchProps<T extends string> {
  /** 銘牌標題（如「交流電壓計」或「交流電流計」） */
  plateTitle: string;
  /** 元件代號（VS / AS） */
  code: string;
  value: T;
  options: ReadonlyArray<RotaryMeterOption<T>>;
  onChange: (next: T) => void;
  highlighted?: boolean;
  callout?: ReactNode;
  compact?: boolean;
}

/**
 * 全站共用擬真台灣工業方形拉絲銘牌 ＋ 立體梅花形黑色切換旋鈕（對齊圖 3）：
 * 支援點擊中央梅花旋鈕依序循環，或直接點擊銘牌刻度（VRS/VST/VTR/切、R/S/T/切）定位。
 */
export function RotaryMeterSwitch<T extends string>({
  plateTitle,
  code,
  value,
  options,
  onChange,
  highlighted = false,
  callout,
  compact = false,
}: RotaryMeterSwitchProps<T>) {
  const activeIdx = Math.max(
    0,
    options.findIndex((o) => o.value === value),
  );
  const activeOpt = options[activeIdx] ?? options[0]!;

  const cycleNext = () => {
    const next = options[(activeIdx + 1) % options.length]!;
    onChange(next.value);
  };

  // 將 4 個刻度配置於銘牌上弧左、中、右與右側「切」位置（對齊圖 3 實物銘牌）
  const slotClasses = ['pos-tl', 'pos-tc', 'pos-tr', 'pos-mr'] as const;

  return (
    <div
      className={`hw-cam-switch ${compact ? 'is-compact' : ''} ${highlighted ? 'hw-guide-target-ring' : ''}`}
      role="radiogroup"
      aria-label={`${code} ${plateTitle}`}
    >
      {callout}
      <div className="hw-cam-bezel">
        {/* 四角黑色沉頭螺絲 */}
        <span className="cam-screw tl" aria-hidden="true" />
        <span className="cam-screw tr" aria-hidden="true" />
        <span className="cam-screw bl" aria-hidden="true" />
        <span className="cam-screw br" aria-hidden="true" />

        {/* 拉絲鋁質方形銘牌 */}
        <div className="hw-cam-plate">
          <div className="hw-cam-plate-title">{plateTitle}</div>

          {options.map((opt, idx) => {
            const slotCls = slotClasses[idx] ?? 'pos-mr';
            const selected = opt.value === value;
            return (
              <button
                key={opt.value}
                type="button"
                role="radio"
                aria-checked={selected}
                className={`hw-cam-mark ${slotCls} ${selected ? 'is-selected' : ''}`}
                onClick={() => onChange(opt.value)}
                title={`切換 ${code} 至 ${opt.label}`}
              >
                {opt.label}
              </button>
            );
          })}

          {/* 立體梅花形黑色旋轉鈕（附白點指標） */}
          <button
            type="button"
            className="hw-cam-knob-btn"
            onClick={cycleNext}
            title={`${code} ${plateTitle}（目前：${activeOpt.label}，點擊旋轉切換）`}
            aria-label={`${code} 旋鈕，目前 ${activeOpt.label}`}
          >
            <svg viewBox="0 0 64 64" className="hw-cam-knob-svg" aria-hidden="true">
              <defs>
                <radialGradient id={`camKnobGrad_${code}`} cx="36%" cy="30%" r="72%">
                  <stop offset="0%" stopColor="#525f73" />
                  <stop offset="35%" stopColor="#1c2330" />
                  <stop offset="78%" stopColor="#090d14" />
                  <stop offset="100%" stopColor="#04060a" />
                </radialGradient>
              </defs>
              <g transform={`rotate(${activeOpt.angleDeg} 32 32)`} className="hw-cam-rotor">
                {/* 7 瓣梅花輪廓 */}
                <path
                  d="M32 4 C36 4 38 8 42 9 C46 10 50 7 53 11 C56 15 54 19 56 23 C58 27 61 29 60 34 C59 39 55 40 54 44 C53 48 55 52 51 55 C47 58 43 55 39 57 C35 59 34 61 32 61 C30 61 29 59 25 57 C21 55 17 58 13 55 C9 52 11 48 10 44 C9 40 5 39 4 34 C3 29 6 27 8 23 C10 19 8 15 11 11 C14 7 18 10 22 9 C26 8 28 4 32 4 Z"
                  fill={`url(#camKnobGrad_${code})`}
                  stroke="#64748b"
                  strokeWidth="1.4"
                />
                {/* 中心微凸帽面 */}
                <circle
                  cx="32"
                  cy="32"
                  r="17"
                  fill="rgba(255,255,255,0.04)"
                  stroke="rgba(148,163,184,0.22)"
                  strokeWidth="1"
                />
                {/* 頂部亮白指標圓點 */}
                <circle cx="32" cy="14" r="3.6" fill="#f8fafc" stroke="#94a3b8" strokeWidth="1" />
              </g>
            </svg>
          </button>

          <span className="hw-cam-code-badge">{code}</span>
        </div>
      </div>
    </div>
  );
}
