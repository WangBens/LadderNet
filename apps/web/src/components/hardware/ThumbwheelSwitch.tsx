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

const QUICK_SETPOINTS = [
  { label: '65.0', val: 650 },
  { label: '100.0', val: 1000 },
  { label: '150.0', val: 1500 },
] as const;

/**
 * 第 4 題擬真 4 位數 BCD 指撥開關（DSW：百 / 十 / 個 / 小數一位，0.1 kg 解析度）：
 * 撥動單一輪碼即刻觸發 SET_DSW，附常用測試設定值快捷鈕。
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
        <span className="hw-dsw-title">指撥 DSW</span>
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

      <div className="hw-dsw-presets" role="group" aria-label="常用設定值快捷鍵">
        {QUICK_SETPOINTS.map((p) => (
          <button
            key={p.val}
            type="button"
            className={`hw-dsw-preset-btn ${clamped === p.val ? 'is-active' : ''}`}
            disabled={disabled}
            onClick={() => onChange(p.val)}
            title={`快速設定指撥為 ${p.label} kg`}
          >
            {p.label}
          </button>
        ))}
      </div>
    </div>
  );
}
