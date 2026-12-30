import type { PlcMemory, WatchDeviceSpec } from '@laddernet/core-plc';

interface DeviceWatchBarProps {
  devices: ReadonlyArray<WatchDeviceSpec>;
  plcMemory: PlcMemory | null;
  title?: string;
}

function formatSeconds(ms: number, unitMs: 1 | 10 | 100): string {
  const sec = ms / 1000;
  if (unitMs === 1) return sec.toFixed(2);
  return sec.toFixed(1);
}

/**
 * Phase 3.5：跨關卡通用動態軟元件監視列（Watch Bar）：
 * - 關卡 0 由題目設定檔（questionUi.watchDevices）驅動；
 * - 關卡 3 由 extractProgramWatchDevices(compiledProgram) 自動掃描使用者程式中全部 T / C 驅動；
 * - 若 devices 為空（使用者程式未含任何 T/C），自動回傳 null 零空間浪費。
 */
export function DeviceWatchBar({
  devices,
  plcMemory,
  title = '軟元件即時監看：',
}: DeviceWatchBarProps) {
  if (devices.length === 0) {
    return null;
  }

  const timers = plcMemory?.T ?? {};
  const counters = plcMemory?.C ?? {};
  const isUnpowered = plcMemory?.powered === false || plcMemory?.M[8000] === false;

  return (
    <div
      className={`guide-timer-strip device-watch-bar ${isUnpowered ? 'is-unpowered' : ''}`}
      aria-label="軟元件即時監視列"
    >
      <span className="timer-strip-title">{title}</span>
      {devices.map((dev) => {
        if (dev.family === 'T') {
          const unitMs = dev.unitMs ?? 100;
          const tState = timers[dev.index];
          const accMs = tState?.accMs ?? 0;
          const presetMs = dev.preset * unitMs;
          const curStr = formatSeconds(accMs, unitMs);
          const presetStr =
            presetMs % 1000 === 0
              ? `${presetMs / 1000}s`
              : `${(presetMs / 1000).toFixed(1)}s`;
          const active = !isUnpowered && tState?.en === true;
          const done = !isUnpowered && tState?.done === true;
          const retained =
            dev.retentive === true && !active && accMs > 0 && !done;

          return (
            <div
              key={dev.address}
              className={`guide-timer-pill ${active ? 'is-counting' : ''} ${done ? 'is-done' : ''} ${retained ? 'is-retained' : ''}`}
              title={`${dev.address}${dev.label ? `（${dev.label}）` : ''} · 設定 K${dev.preset}（${presetStr}${dev.retentive ? ' 積算型' : ''}）`}
            >
              <strong>{dev.address}</strong>
              {dev.label && <span className="t-lbl">{dev.label}</span>}
              <span className="t-val">
                {curStr}/{presetStr}
              </span>
              {retained && <span className="t-hold-tag">保持</span>}
            </div>
          );
        }

        const cState = counters[dev.index];
        const acc = cState?.acc ?? 0;
        const done = !isUnpowered && cState?.done === true;
        const counting = !isUnpowered && acc > 0 && !done;
        const isFreeCounter = dev.preset <= 0 || dev.preset >= 2147483647;
        return (
          <div
            key={dev.address}
            className={`guide-timer-pill ${counting ? 'is-counting' : ''} ${done ? 'is-done' : ''}`}
            title={
              isFreeCounter
                ? `${dev.address}${dev.label ? `（${dev.label}）` : ''} · 高速計數器即時脈波值`
                : `${dev.address}${dev.label ? `（${dev.label}）` : ''} · 計數器設定 K${dev.preset}`
            }
          >
            <strong>{dev.address}</strong>
            {dev.label && <span className="t-lbl">{dev.label}</span>}
            <span className="t-val">
              {isFreeCounter ? `${acc} p` : `${acc}/${dev.preset}`}
            </span>
          </div>
        );
      })}
    </div>
  );
}
