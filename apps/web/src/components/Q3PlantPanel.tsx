import type {
  PhysicalActionType,
  Q3Cos1Position,
  Q3Cos2Position,
  Q3PlantSnapshot,
  VoltmeterSelector,
} from '@laddernet/core-plant';
import type {
  HmiRuntimeSnapshot,
  HmiScreenConfig,
  PlcMemory,
} from '@laddernet/core-plc';
import type { ServoWiringStatus } from '@laddernet/core-wiring';
import { useEffect, useRef, useState } from 'react';
import { BallScrewSlideSvg } from './BallScrewSlideSvg.js';
import { ContactorThermalStack } from './hardware/ContactorThermalStack.js';
import { MoldedCaseBreaker } from './hardware/MoldedCaseBreaker.js';
import { MpgHandwheel } from './hardware/MpgHandwheel.js';
import { EmergencyStopButton } from './hardware/PanelControls.js';
import {
  RotaryMeterSwitch,
  type RotaryMeterOption,
} from './hardware/RotaryMeterSwitch.js';
import { HmiLiveScreen } from './hmi/HmiLiveScreen.js';

interface Q3PlantPanelProps {
  snapshot: Q3PlantSnapshot;
  plcMemory: PlcMemory | null;
  servoChannel?: ServoWiringStatus;
  hmiConfig: HmiScreenConfig;
  hmiSnapshot: HmiRuntimeSnapshot | null;
  hmiPowered: boolean;
  isRunning: boolean;
  isPaused?: boolean;
  highlightedTarget?: string | null;
  highlightHint?: string | null;
  minMomentaryPulseMs?: number;
  onAction: (
    action: PhysicalActionType,
    target: string,
    value?: string | boolean | number,
  ) => void;
}

const VS_OPTIONS: ReadonlyArray<RotaryMeterOption<VoltmeterSelector>> = [
  { value: 'VRS', angleDeg: -45, label: 'VRS' },
  { value: 'VST', angleDeg: 0, label: 'VST' },
  { value: 'VTR', angleDeg: 45, label: 'VTR' },
  { value: 'OFF', angleDeg: 90, label: '切' },
];

/** 核對細節 #2：COS1 由左到右對齊 108 官方圖面：1 連續運轉 ｜ 0 單步運轉 ｜ 2 定點設定 */
const COS1_OPTIONS: ReadonlyArray<{
  pos: Q3Cos1Position;
  angleDeg: number;
  short: string;
  label: string;
}> = [
  { pos: '1', angleDeg: -45, short: '1', label: '連續運轉' },
  { pos: '0', angleDeg: 0, short: '0', label: '單步運轉' },
  { pos: '2', angleDeg: 45, short: '2', label: '定點設定' },
];

/** 核對細節 #2：COS2 由左到右對齊 108 官方圖面：1 ×1 ｜ 0 ×10 ｜ 2 ×100 */
const COS2_OPTIONS: ReadonlyArray<{
  pos: Q3Cos2Position;
  angleDeg: number;
  short: string;
  label: string;
}> = [
  { pos: '1', angleDeg: -45, short: '1', label: '×1' },
  { pos: '0', angleDeg: 0, short: '0', label: '×10' },
  { pos: '2', angleDeg: 45, short: '2', label: '×100' },
];

/**
 * 01300 第三題「多段行程教導運轉定位與顯示控制」1:1 擬真機台操作台：
 * - 上方滿幅滾珠螺桿滑台 SVG 動畫（含捲出視口時自動浮現吸頂微狀態條）；
 * - 下左控制箱門板：VM + VS、7" 內建雙頁觸控 HMI、COS1 (1連續|0單步|2定點)、COS2 (1×1|0×10|2×100)、MPG 手搖輪、EMS；
 * - 下右盤內 DIN 鋁軌：TECO 3P NFB、獨立 S-P16 MC1 (DC24V，hideThermal) 與 士林 SDE-010A2 伺服面板。
 */
export function Q3PlantPanel({
  snapshot,
  plcMemory,
  servoChannel,
  hmiConfig,
  hmiSnapshot,
  hmiPowered,
  isRunning,
  isPaused = false,
  highlightedTarget = null,
  highlightHint = null,
  minMomentaryPulseMs = 160,
  onAction,
}: Q3PlantPanelProps) {
  const { controls, loads, slide } = snapshot;
  const slideSentinelRef = useRef<HTMLDivElement | null>(null);
  const [slideOutOfView, setSlideOutOfView] = useState(false);

  useEffect(() => {
    const el = slideSentinelRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const obs = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) setSlideOutOfView(!entry.isIntersecting);
      },
      { threshold: 0.08 },
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  const isTarget = (id: string) => highlightedTarget === id;
  const renderCallout = (id: string) =>
    highlightedTarget === id && highlightHint ? (
      <span className="hw-guide-callout" role="status">
        {highlightHint}
      </span>
    ) : null;

  const clampedV = Math.max(0, Math.min(300, snapshot.voltageReadoutV));
  const vmNeedleAngle = -56 + (clampedV / 300) * 112;

  const cos1Cur =
    COS1_OPTIONS.find((o) => o.pos === controls.cos1Position) ?? COS1_OPTIONS[2]!;
  const cos2Cur =
    COS2_OPTIONS.find((o) => o.pos === controls.cos2Position) ?? COS2_OPTIONS[1]!;

  const cycleCos1 = () => {
    const idx = COS1_OPTIONS.findIndex((o) => o.pos === controls.cos1Position);
    const next = COS1_OPTIONS[(idx + 1) % COS1_OPTIONS.length]!;
    onAction('SET_SWITCH', 'COS1', next.pos);
  };

  const cycleCos2 = () => {
    const idx = COS2_OPTIONS.findIndex((o) => o.pos === controls.cos2Position);
    const next = COS2_OPTIONS[(idx + 1) % COS2_OPTIONS.length]!;
    onAction('SET_SWITCH', 'COS2', next.pos);
  };

  return (
    <div className={`plant-panel is-q3-panel ${isPaused ? 'is-sim-paused' : ''}`}>
      {/* 捲動吸頂極細微狀態條（僅於上方滾珠螺桿滑台捲出視口時浮現） */}
      {slideOutOfView && (
        <div
          className="q2-sticky-mini-bar q3-sticky-mini-bar"
          role="status"
          aria-label="伺服滑台即時微狀態條"
        >
          <span className="q2-mini-chip is-high">
            滑台 {slide.positionMm.toFixed(1)} mm
          </span>
          <span className="q2-mini-sep" aria-hidden="true">·</span>
          <span className={`q2-mini-chip ${slide.direction !== 'STOP' ? 'is-run' : ''}`}>
            {Math.round(slide.rpm)} rpm
          </span>
          <span className="q2-mini-sep" aria-hidden="true">·</span>
          <span className="q2-mini-float">
            LSL:{slide.lslActive ? '觸發' : 'OK'} / DOG:{slide.dogActive ? 'ON' : 'OFF'} / LSR:{slide.lsrActive ? '觸發' : 'OK'}
          </span>
          <span className="q2-mini-sep" aria-hidden="true">·</span>
          <span className={`q2-mini-chip ${slide.servoReady ? 'is-run' : 'is-fault'}`}>
            MC1:{loads.MC1 ? 'ON' : 'OFF'} / RDY:{slide.servoReady ? 'ON' : 'OFF'}
          </span>
        </div>
      )}

      {/* 上方滿幅滾珠螺桿定位滑台動畫 */}
      <div ref={slideSentinelRef} className="q3-slide-sentinel">
        <BallScrewSlideSvg
          snapshot={snapshot}
          plcMemory={plcMemory}
          pulseAxis={servoChannel?.pulseAxis ?? 2}
        />
      </div>

      {/* 下方雙欄 1:1 實體操作台：左控制箱門板、右盤內 DIN 鋁軌與 SDE-010A2 伺服驅動器 */}
      <div className="plant-hardware-bay is-q3-bay">
        <section
          className="control-door-panel is-q3-door"
          aria-label="01300 第三題控制箱門板"
        >
          <span className="enclosure-screw tl" aria-hidden="true" />
          <span className="enclosure-screw tr" aria-hidden="true" />
          <span className="enclosure-screw bl" aria-hidden="true" />
          <span className="enclosure-screw br" aria-hidden="true" />

          <header className="door-plate-header">
            <div className="door-title-group">
              <span className="door-plate-title">第三題操作門板（內建雙頁 7&quot; HMI）</span>
              {!isRunning ? (
                <span className="tag-warn">STOP 待機</span>
              ) : isPaused ? (
                <span className="tag-paused">⏸ 已暫停</span>
              ) : null}
            </div>
            <div className="q3-top-meter-inline">
              <div className="q3-mini-vm" title={`交流電壓表 VM：${Math.round(clampedV)}V AC`}>
                <svg viewBox="0 0 88 46" className="q3-mini-vm-svg" aria-hidden="true">
                  <rect x="2" y="2" width="84" height="42" rx="4" fill="#e2e8f0" stroke="#334155" strokeWidth="1.6" />
                  <path d="M 12 35 A 32 32 0 0 1 76 35" fill="none" stroke="#64748b" strokeWidth="1.8" />
                  <g transform={`translate(44, 38) rotate(${vmNeedleAngle})`}>
                    <line x1="0" y1="2" x2="0" y2="-26" stroke="#dc2626" strokeWidth="1.8" strokeLinecap="round" />
                  </g>
                  <circle cx="44" cy="38" r="3" fill="#1e293b" />
                </svg>
                <span>VM {Math.round(clampedV)}V</span>
              </div>
              <RotaryMeterSwitch
                plateTitle="電壓計"
                code="VS"
                value={controls.vsPosition}
                options={VS_OPTIONS}
                onChange={(next) => onAction('SET_SWITCH', 'VS', next)}
                highlighted={isTarget('VS')}
                callout={renderCallout('VS')}
              />
            </div>
          </header>

          {/* 中央：7 吋內建官方雙頁觸控 HMI（寸動設定畫面 ↔ 位置設定畫面） */}
          <div className="q3-hmi-bay">
            <HmiLiveScreen
              config={hmiConfig}
              snapshot={hmiSnapshot}
              powered={hmiPowered}
              interactive={isRunning}
              minMomentaryPulseMs={minMomentaryPulseMs}
              highlightedTarget={highlightedTarget}
              highlightHint={highlightHint}
              onAction={onAction}
            />
          </div>

          {/* 底排：COS1（1 連續 ｜ 0 單步 ｜ 2 定點）＋ COS2（1 ×1 ｜ 0 ×10 ｜ 2 ×100）＋ MPG 手搖輪 ＋ EMS */}
          <div className="q3-door-bottom-grid" aria-label="第三題實體旋鈕、手搖輪與急停操作排">
            {/* COS1 三段模式切換（左 1 連續 ｜ 中 0 單步 ｜ 右 2 定點） */}
            <div className={`door-slot q3-cos-slot ${isTarget('COS1') ? 'hw-guide-target-ring' : ''}`}>
              {renderCallout('COS1')}
              <span className="hw-nameplate-top">模式切換 COS1</span>
              <div className="hw-shield is-control-shield">
                <div className="cos3-top-marks" role="group" aria-label="COS1 三段選擇">
                  {COS1_OPTIONS.map((opt) => (
                    <button
                      key={opt.pos}
                      type="button"
                      className={`cos-mark-btn ${controls.cos1Position === opt.pos ? 'is-selected' : ''}`}
                      onClick={() => onAction('SET_SWITCH', 'COS1', opt.pos)}
                      title={`COS1 切至 ${opt.short}（${opt.label}）`}
                    >
                      {opt.short}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  className="hw-rotary-knob is-cos"
                  onClick={cycleCos1}
                  title={`COS1：目前 ${cos1Cur.short} ${cos1Cur.label}（點擊旋轉切換）`}
                  aria-label={`COS1 模式開關，目前位置 ${cos1Cur.short} ${cos1Cur.label}`}
                >
                  <span className="knob-bezel">
                    <span
                      className="knob-handle"
                      style={{ transform: `rotate(${cos1Cur.angleDeg}deg)` }}
                    >
                      <span className="knob-pointer" />
                    </span>
                  </span>
                </button>
              </div>
              <span className="hw-sub-state">
                {cos1Cur.short} {cos1Cur.label}
              </span>
            </div>

            {/* COS2 三段手搖輪倍率（左 1 ×1 ｜ 中 0 ×10 ｜ 右 2 ×100） */}
            <div className={`door-slot q3-cos-slot ${isTarget('COS2') ? 'hw-guide-target-ring' : ''}`}>
              {renderCallout('COS2')}
              <span className="hw-nameplate-top">倍率切換 COS2</span>
              <div className="hw-shield is-control-shield">
                <div className="cos3-top-marks" role="group" aria-label="COS2 倍率選擇">
                  {COS2_OPTIONS.map((opt) => (
                    <button
                      key={opt.pos}
                      type="button"
                      className={`cos-mark-btn ${controls.cos2Position === opt.pos ? 'is-selected' : ''}`}
                      onClick={() => onAction('SET_SWITCH', 'COS2', opt.pos)}
                      title={`COS2 切至 ${opt.short}（${opt.label}）`}
                    >
                      {opt.short}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  className="hw-rotary-knob is-cos"
                  onClick={cycleCos2}
                  title={`COS2：目前 ${cos2Cur.short} ${cos2Cur.label}（點擊旋轉切換）`}
                  aria-label={`COS2 倍率開關，目前位置 ${cos2Cur.short} ${cos2Cur.label}`}
                >
                  <span className="knob-bezel">
                    <span
                      className="knob-handle"
                      style={{ transform: `rotate(${cos2Cur.angleDeg}deg)` }}
                    >
                      <span className="knob-pointer" />
                    </span>
                  </span>
                </button>
              </div>
              <span className="hw-sub-state">
                {cos2Cur.short} {cos2Cur.label}
              </span>
            </div>

            {/* 電子手搖輪 MPG */}
            <MpgHandwheel
              cos2Position={controls.cos2Position}
              disabled={!isRunning}
              highlighted={isTarget('MPG')}
              callout={renderCallout('MPG')}
              onTurnTicks={(ticks) => onAction('MPG_TURN', 'MPG', ticks)}
            />

            {/* 緊急停止蘑菇頭 EMS */}
            <EmergencyStopButton
              code="EMS"
              nameplate="緊急停止"
              subLabelNormal="EMS 1b 復歸"
              subLabelLatched="已栓鎖·點旋開"
              latched={controls.emsLatched}
              onToggle={() => onAction('SET_SWITCH', 'EMS', !controls.emsLatched)}
              highlighted={isTarget('EMS')}
              callout={renderCallout('EMS')}
              title="EMS (1b) 緊急停止：壓下瞬間切斷 MC1/SON 並顯示 M354，旋開解除後須等 5 秒重新激磁"
            />
          </div>
        </section>

        {/* 右區：盤內 DIN 鋁軌（TECO NFB ＋ 獨立 MC1 DC24V ＋ 士林 SDE-010A2 伺服驅動器面板） */}
        <section
          className="din-apparatus-panel is-q3-din"
          aria-label="01300 第三題盤內 DIN 鋁軌與伺服驅動器"
        >
          <header className="door-plate-header">
            <span className="door-plate-title">盤內器具與伺服</span>
            <span className="din-plate-sub">FX3U-32MT · SDE-010A2</span>
          </header>

          <div className="din-rail-row is-q3-top-rail">
            <span className="din-rail-bar" aria-hidden="true" />
            <MoldedCaseBreaker
              code="NFB"
              ratingText="3P 50AF 20AT"
              isOn={controls.nfbOn}
              onToggle={() => onAction('SET_SWITCH', 'NFB', !controls.nfbOn)}
              highlighted={isTarget('NFB')}
              callout={renderCallout('NFB')}
              title="NFB 3P 主電源斷路器（OFF → ON 觸發 PLC 冷重啟與 5 秒延遲激磁）"
            />

            <ContactorThermalStack
              mcCode="MC1"
              motorTag="伺服主電 DC24V"
              energized={loads.MC1}
              hideThermal
              compact
            />
          </div>

          {/* 士林 SDE-010A2 伺服驅動器擬真面板 */}
          <div
            className={`sde-drive-panel ${slide.servoReady ? 'is-ready' : slide.servoMainPower ? 'is-powered' : ''}`}
            aria-label="士林 SDE-010A2 伺服驅動器即時面板"
          >
            <div className="sde-drive-head">
              <strong>Shihlin SDE-010A2</strong>
              <span className={`sde-pwr-pill ${slide.servoReady ? 'on' : ''}`}>
                {slide.servoReady ? 'RDY ON' : slide.servoMainPower ? 'MC1 ON' : 'PWR OFF'}
              </span>
            </div>

            <div className="sde-7seg-screen" aria-label="伺服驅動器顯示器">
              <span className="sde-7seg-val">
                {!controls.nfbOn
                  ? '-----'
                  : controls.emsLatched
                    ? 'E-STP'
                    : slide.servoReady
                      ? `${Math.round(slide.rpm).toString().padStart(4, ' ')} r`
                      : 'WAIT5'}
              </span>
              <span className="sde-7seg-sub">
                {slide.opcPowered ? 'OPC 24V OK' : 'OPC 斷線！'}
              </span>
            </div>

            <div className="sde-led-grid">
              <span className={`sde-led-chip ${slide.servoMainPower ? 'on' : ''}`}>
                MC1 主電
              </span>
              <span className={`sde-led-chip ${servoChannel?.sonEnergized ? 'on' : ''}`}>
                SON 激磁
              </span>
              <span className={`sde-led-chip ${slide.servoReady ? 'on' : ''}`}>
                RDY 備妥
              </span>
              <span className={`sde-led-chip ${slide.direction !== 'STOP' ? 'pulse' : ''}`}>
                PULSE 輸出
              </span>
            </div>

            <div className="sde-param-footer">
              <span>
                偵測脈波軸：
                <strong>
                  {servoChannel?.pulseAxis === 1
                    ? '軸一 (Y0/Y4)'
                    : servoChannel?.pulseAxis === 2
                      ? '軸二 (Y1/Y5)'
                      : '未接妥'}
                </strong>
              </span>
              <span className="sde-pa-list">
                PA01=1000 · PA13=0011 · PA44=1 · PA45=2000
              </span>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
