import type { Q3Cos2Position } from '@laddernet/core-plant';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';

interface MpgHandwheelProps {
  cos2Position: Q3Cos2Position;
  disabled?: boolean;
  highlighted?: boolean;
  callout?: ReactNode;
  onTurnTicks: (ticks: number) => void;
}

/**
 * 嚴格對齊 data/questions/q3/golden-ladder-stl.json 的 D500 倍率（K1 / K10 / K100 脈波/格）：
 * - ×1   (COS2=1, D500=1)   → 0.005 mm/格（0.5 mm/圈）
 * - ×10  (COS2=0, D500=10)  → 0.05  mm/格（5.0 mm/圈）
 * - ×100 (COS2=2, D500=100) → 0.5   mm/格（50.0 mm/圈）
 */
function getCos2StepMeta(cos2Position: Q3Cos2Position): {
  multLabel: string;
  mmPerTick: string;
  mmPerRev: string;
} {
  switch (cos2Position) {
    case '1':
      return { multLabel: '×1', mmPerTick: '0.005 mm/格', mmPerRev: '0.5 mm/圈' };
    case '2':
      return { multLabel: '×100', mmPerTick: '0.5 mm/格', mmPerRev: '50 mm/圈' };
    case '0':
    default:
      return { multLabel: '×10', mmPerTick: '0.05 mm/格', mmPerRev: '5.0 mm/圈' };
  }
}

/**
 * Phase 5.3 純旋轉 CNC 電子手搖輪（MPG：A→X3 / B→X4 對應 C253）：
 * - 移除下方微調按鈕列，僅保留擬真可轉動刻度盤（滑鼠按住旋轉每 3.6° = 1 格）；
 * - 掛載 non-passive native wheel listener 呼叫 preventDefault()，確保滾輪微調（±1 格、Shift ±10 格）絕不誤捲頁面。
 */
export function MpgHandwheel({
  cos2Position,
  disabled = false,
  highlighted = false,
  callout,
  onTurnTicks,
}: MpgHandwheelProps) {
  const [angleDeg, setAngleDeg] = useState(0);
  const dialRef = useRef<HTMLDivElement | null>(null);
  const dragStateRef = useRef<{ lastAngle: number; accumDeg: number } | null>(null);
  const onTurnTicksRef = useRef(onTurnTicks);
  onTurnTicksRef.current = onTurnTicks;

  const meta = getCos2StepMeta(cos2Position);

  const emitTicks = useCallback(
    (ticks: number) => {
      if (disabled || ticks === 0) return;
      setAngleDeg((prev) => (prev + ticks * 3.6) % 360);
      onTurnTicksRef.current(ticks);
    },
    [disabled],
  );

  // 邊界防呆 #2：使用 non-passive wheel 事件攔截頁面滾動，滾輪只轉手搖輪刻度（±1 格；按住 Shift 為 ±10 格）
  useEffect(() => {
    const el = dialRef.current;
    if (!el) return undefined;
    const handleNativeWheel = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (disabled) return;
      const dir = e.deltaY < 0 ? 1 : -1;
      const step = e.shiftKey ? 10 : 1;
      emitTicks(dir * step);
    };
    el.addEventListener('wheel', handleNativeWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleNativeWheel);
  }, [disabled, emitTicks]);

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (disabled || (e.button !== 0 && e.pointerType === 'mouse')) return;
    const el = dialRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const startAngle = Math.atan2(e.clientY - cy, e.clientX - cx) * (180 / Math.PI);
    dragStateRef.current = { lastAngle: startAngle, accumDeg: 0 };
    try {
      el.setPointerCapture(e.pointerId);
    } catch {
      // ignore synthetic pointer capture errors
    }
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    const el = dialRef.current;
    if (!drag || !el || disabled) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const curAngle = Math.atan2(e.clientY - cy, e.clientX - cx) * (180 / Math.PI);
    let delta = curAngle - drag.lastAngle;
    if (delta > 180) delta -= 360;
    if (delta < -180) delta += 360;
    drag.lastAngle = curAngle;
    drag.accumDeg += delta;

    // 每轉 3.6° = 1 格（每圈 100 格）
    const wholeTicks =
      drag.accumDeg > 0
        ? Math.floor(drag.accumDeg / 3.6)
        : Math.ceil(drag.accumDeg / 3.6);
    if (wholeTicks !== 0) {
      drag.accumDeg -= wholeTicks * 3.6;
      emitTicks(wholeTicks);
    }
  };

  const handlePointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    dragStateRef.current = null;
    try {
      if (dialRef.current?.hasPointerCapture(e.pointerId)) {
        dialRef.current.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }
  };

  return (
    <div
      className={`mpg-handwheel-unit is-pure-rotary ${highlighted ? 'hw-guide-target-ring' : ''} ${disabled ? 'is-disabled' : ''}`}
    >
      {callout}
      <div className="mpg-head-row">
        <span className="hw-nameplate-top">電子手搖輪 MPG</span>
        <span className="mpg-step-badge" title={`每圈 100 格 = ${meta.mmPerRev}`}>
          {meta.multLabel} · {meta.mmPerTick}
        </span>
      </div>

      <div
        ref={dialRef}
        className="mpg-dial-bezel"
        role="slider"
        aria-label={`電子手搖輪 MPG（目前倍率 ${meta.multLabel}，${meta.mmPerTick}）`}
        aria-valuenow={Math.round(angleDeg)}
        tabIndex={disabled ? -1 : 0}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        title="按住拖曳旋轉（3.6°/格）或滾輪微調（±1 格，Shift+滾輪 ±10 格）"
      >
        <div
          className="mpg-dial-rotor"
          style={{ transform: `rotate(${angleDeg.toFixed(1)}deg)` }}
        >
          <span className="mpg-dial-mark" />
          <span className="mpg-dial-handle-peg" />
          <span className="mpg-dial-center">MPG</span>
        </div>
      </div>

      <span className="mpg-rotary-hint">拖曳旋轉 / 滾輪 ±1（⇧±10）</span>
    </div>
  );
}
