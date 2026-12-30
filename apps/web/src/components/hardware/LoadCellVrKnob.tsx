import { Q4_MAX_WEIGHT_KG, Q4_VR_MAX_TURNS } from '@laddernet/core-plant';
import {
  useCallback,
  useEffect,
  useRef,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';

interface LoadCellVrKnobProps {
  /** 目前計量桶重量（0.0..200.0 kg） */
  weightKg: number;
  /** 對應多圈 VR 圈數（0.0..3.0 圈） */
  vrTurns: number;
  disabled?: boolean;
  highlighted?: boolean;
  callout?: ReactNode;
  onChangeWeightKg: (nextKg: number) => void;
}

/**
 * 第 4 題荷重元 VR 多圈精密電位計（0.0～3.0 圈 ＝ 0.0～200.0 kg）：
 * - 支援圓盤旋轉拖曳、non-passive wheel 滾輪微調（防捲動頁面，±1 kg / Shift ±10 kg）、
 *   精簡滑桿直調與「0 kg」歸零鈕，與實體下料／出料重量雙向同步。
 */
export function LoadCellVrKnob({
  weightKg,
  vrTurns,
  disabled = false,
  highlighted = false,
  callout,
  onChangeWeightKg,
}: LoadCellVrKnobProps) {
  const dialRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{ lastAngle: number } | null>(null);
  const weightRef = useRef(weightKg);
  weightRef.current = weightKg;
  const onChangeRef = useRef(onChangeWeightKg);
  onChangeRef.current = onChangeWeightKg;

  const setClampedKg = useCallback((rawKg: number) => {
    const clamped = Math.max(0, Math.min(Q4_MAX_WEIGHT_KG, Math.round(rawKg * 10) / 10));
    onChangeRef.current(clamped);
  }, []);

  // 邊界防呆 #3：non-passive wheel listener 攔截頁面捲動，滾輪只調 VR（±1 kg；Shift ±10 kg）
  useEffect(() => {
    const el = dialRef.current;
    if (!el) return undefined;
    const handleNativeWheel = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (disabled) return;
      const dir = e.deltaY < 0 ? 1 : -1;
      const deltaKg = (e.shiftKey ? 10 : 1) * dir;
      setClampedKg(weightRef.current + deltaKg);
    };
    el.addEventListener('wheel', handleNativeWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleNativeWheel);
  }, [disabled, setClampedKg]);

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (disabled || (e.button !== 0 && e.pointerType === 'mouse')) return;
    const el = dialRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const startAngle = Math.atan2(e.clientY - cy, e.clientX - cx) * (180 / Math.PI);
    dragRef.current = { lastAngle: startAngle };
    try {
      el.setPointerCapture(e.pointerId);
    } catch {
      // ignore synthetic pointer capture errors
    }
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    const el = dialRef.current;
    if (!drag || !el || disabled) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const curAngle = Math.atan2(e.clientY - cy, e.clientX - cx) * (180 / Math.PI);
    let deltaDeg = curAngle - drag.lastAngle;
    if (deltaDeg > 180) deltaDeg -= 360;
    if (deltaDeg < -180) deltaDeg += 360;
    drag.lastAngle = curAngle;

    // 3 圈（1080°）對應 200.0 kg
    const deltaKg = (deltaDeg / (360 * Q4_VR_MAX_TURNS)) * Q4_MAX_WEIGHT_KG;
    if (Math.abs(deltaKg) > 0.01) {
      setClampedKg(weightRef.current + deltaKg);
    }
  };

  const handlePointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    dragRef.current = null;
    try {
      if (dialRef.current?.hasPointerCapture(e.pointerId)) {
        dialRef.current.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }
  };

  const rotorDeg = (vrTurns % 1) * 360;

  return (
    <div
      className={`hw-vr-unit ${highlighted ? 'hw-guide-target-ring' : ''} ${disabled ? 'is-disabled' : ''}`}
      aria-label={`荷重元 VR 模擬器：${weightKg.toFixed(1)} kg（${vrTurns.toFixed(2)} 圈）`}
    >
      {callout}
      <div className="hw-vr-head">
        <span className="hw-vr-title">荷重 VR</span>
        <span
          className="hw-vr-readout"
          title={`荷重元多圈電位計：${weightKg.toFixed(1)} kg（${vrTurns.toFixed(2)} 圈 / 3.00 圈）`}
        >
          {weightKg.toFixed(1)} kg
        </span>
      </div>

      <div className="hw-vr-body">
        <div
          ref={dialRef}
          className="hw-vr-dial"
          role="slider"
          aria-label="荷重元多圈電位計旋鈕"
          aria-valuemin={0}
          aria-valuemax={Q4_MAX_WEIGHT_KG}
          aria-valuenow={Math.round(weightKg * 10) / 10}
          tabIndex={disabled ? -1 : 0}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          title="拖曳旋轉（0～3 圈 = 0～200 kg）或滾輪微調（±1 kg / Shift ±10 kg）"
        >
          <div
            className="hw-vr-rotor"
            style={{ transform: `rotate(${rotorDeg.toFixed(1)}deg)` }}
          >
            <span className="hw-vr-pointer" />
            <span className="hw-vr-hub">VR</span>
          </div>
        </div>

        <div className="hw-vr-controls">
          <input
            type="range"
            min={0}
            max={Q4_MAX_WEIGHT_KG}
            step={0.5}
            value={weightKg}
            disabled={disabled}
            aria-label="荷重元重量滑桿"
            onChange={(e) => setClampedKg(Number(e.target.value))}
          />
          <div className="hw-vr-quick-row">
            <button
              type="button"
              className="hw-vr-quick-btn"
              disabled={disabled}
              onClick={() => setClampedKg(0)}
              title="立即歸零（0.0 kg）"
            >
              0 kg
            </button>
            <button
              type="button"
              className="hw-vr-quick-btn"
              disabled={disabled}
              onClick={() => setClampedKg(20)}
              title="設為 20.0 kg（殘料／斷電測試）"
            >
              20 kg
            </button>
            <button
              type="button"
              className="hw-vr-quick-btn"
              disabled={disabled}
              onClick={() => setClampedKg(80)}
              title="設為 80.0 kg"
            >
              80 kg
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
