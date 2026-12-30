import type { ReactNode } from 'react';

interface ThumbwheelSwitchProps {
  /** 0..9999（代表 000.0..999.9 kg，官方建議範圍 65.0–150.9 kg） */
  value: number;
  disabled?: boolean;
  highlighted?: boolean;
  callout?: ReactNode;
  onChange: (nextValue: number) => void;
}

const DIGIT_META = [
  { place: 1000, label: '10²' },
  { place: 100, label: '10¹' },
  { place: 10, label: '10⁰' },
  { place: 1, label: '10⁻¹' },
] as const;

/**
 * 第 4 題擬真 4 位數 BCD 指撥開關（Phase 6.2.2 純立體撥碼輪版）：
 * - 移除快捷鍵列，僅保留 4 位放大立體數字輪與上下 ▲/▼ 步進鍵，撥動即刻觸發 SET_DSW。
 */
export function ThumbwheelSwitch({
  value,
  disabled = false,
  highlighted = false,
  callout,
  onChange,
}: ThumbwheelSwitchProps) {
  const clamped = Math.max(0, Math.min(9999, Math.round(value)));
  const digits = [
    Math.floor(clamped / 1000) % 10,
    Math.floor(clamped / 100) % 10,
    Math.floor(clamped / 10) % 10,
    clamped % 10,
  ];

  const stepDigit = (idx: number, delta: 1 | -1) => {
    if (disabled) return;
    const nextDigits = [...digits];
    nextDigits[idx] = (nextDigits[idx]! + delta + 10) % 10;
    const nextVal =
      nextDigits[0]! * 1000 +
      nextDigits[1]! * 100 +
      nextDigits[2]! * 10 +
      nextDigits[3]!;
    onChange(nextVal);
  };

  const kgText = (clamped / 10).toFixed(1);
  const inExamRange = clamped >= 650 && clamped <= 1509;

  return (
    <div
      className={`hw-dsw-unit ${highlighted ? 'hw-guide-target-ring' : ''} ${disabled ? 'is-disabled' : ''}`}
      aria-label={`4 位 BCD 指撥設定值：${kgText} kg`}
    >
      {callout}
      <div className="hw-dsw-head">
        <span className="hw-dsw-title">指撥設定 DSW</span>
        <span
          className={`hw-dsw-readout ${inExamRange ? 'is-in-range' : 'is-warn'}`}
          title="官方測驗建議設定範圍 65.0～150.9 kg"
        >
          {kgText} kg
        </span>
      </div>

      <div className="hw-dsw-wheels" role="group" aria-label="4 位數 BCD 撥碼輪">
        {DIGIT_META.map((meta, idx) => (
          <div key={meta.label} className="hw-dsw-wheel-col">
            <button
              type="button"
              className="hw-dsw-step-btn"
              disabled={disabled}
              onClick={() => stepDigit(idx, 1)}
              aria-label={`指撥 ${meta.label} 位加 1`}
              title={`將 ${meta.label} 位加 1`}
            >
              ▲
            </button>
            <div className={`hw-dsw-drum ${idx === 2 ? 'has-dot-after' : ''}`}>
              <span>{digits[idx]}</span>
            </div>
            <button
              type="button"
              className="hw-dsw-step-btn"
              disabled={disabled}
              onClick={() => stepDigit(idx, -1)}
              aria-label={`指撥 ${meta.label} 位減 1`}
              title={`將 ${meta.label} 位減 1`}
            >
              ▼
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
