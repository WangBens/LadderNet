import type {
  PhysicalActionType,
  Q1PlantSnapshot,
  VoltmeterSelector,
} from '@laddernet/core-plant';
import {
  IconShieldCheck,
  IconShieldX,
  IconVolume,
  IconVolumeOff,
} from '@tabler/icons-react';
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { ConveyorSvg } from './ConveyorSvg.js';
import { ContactorThermalStack } from './hardware/ContactorThermalStack.js';
import { MoldedCaseBreaker } from './hardware/MoldedCaseBreaker.js';
import {
  EmergencyStopButton,
  PanelBuzzer,
  type BuzzerVisualMode,
} from './hardware/PanelControls.js';
import {
  RotaryMeterSwitch,
  type RotaryMeterOption,
} from './hardware/RotaryMeterSwitch.js';

export type GuideControlTarget =
  | 'VS'
  | 'COS'
  | 'PB1'
  | 'PB2'
  | 'PB6'
  | 'NFB'
  | 'CB1'
  | 'CB2'
  | 'TH1_TEST'
  | 'TH1_RESET'
  | 'TH2_TEST'
  | 'TH2_RESET'
  | 'TH3_TEST'
  | 'TH3_RESET';

interface PlantPanelProps {
  snapshot: Q1PlantSnapshot;
  isRunning: boolean;
  /** Phase 3.3：是否處於手動／自動暫停定格狀態 */
  isPaused?: boolean;
  /** Phase 3.3 / M1：互動教學模式或 AI 助教欲高亮度框選之目標元件 */
  highlightedTarget?: GuideControlTarget | string | null;
  /** Phase 3.3：顯示於目標元件上方之指向操作提示 */
  highlightHint?: string | null;
  /** Phase 3.3：自復按鈕最小有效按壓脈寬（ms，預設 160ms 防快速點擊漏掃描） */
  minMomentaryPulseMs?: number;
  buzzerSoundEnabled: boolean;
  onToggleBuzzerSound: (enabled: boolean) => void;
  onAction: (
    action: PhysicalActionType,
    target: string,
    value?: string | boolean,
  ) => void;
}

const LAMP_ITEMS: ReadonlyArray<{
  id: 'PL1' | 'PL2' | 'PL3' | 'PL4' | 'PL5';
  nameplate: string;
  tone: 'run' | 'pwr' | 'ovl';
  tooltip: string;
}> = [
  { id: 'PL1', nameplate: 'M1運轉', tone: 'run', tooltip: 'M1 運轉／清料指示燈（白）' },
  { id: 'PL2', nameplate: 'M2運轉', tone: 'run', tooltip: 'M2 運轉／清料指示燈（白）' },
  { id: 'PL3', nameplate: 'M3運轉', tone: 'run', tooltip: 'M3 運轉／清料指示燈（白）' },
  { id: 'PL4', nameplate: '電源指示', tone: 'pwr', tooltip: '電源／運轉狀態指示燈（白）' },
  { id: 'PL5', nameplate: '過載指示', tone: 'ovl', tooltip: '積熱電驛過載指示燈（白＋警示光暈）' },
];

const VS_OPTIONS: ReadonlyArray<RotaryMeterOption<VoltmeterSelector>> = [
  { value: 'VRS', angleDeg: -45, label: 'VRS' },
  { value: 'VST', angleDeg: 0, label: 'VST' },
  { value: 'VTR', angleDeg: 45, label: 'VTR' },
  { value: 'OFF', angleDeg: 90, label: '切' },
];

/**
 * 考題 1:1 擬真控制箱操作門板（60mm / 100mm 官方對齊比例）＋ 盤內 DIN 鋁軌器具板。
 * Phase 3.3 新增：暫停定格顯示、教學目標高亮度發光框選＋指向標籤、以及 PB1/PB2 最少 160ms 保底脈寬防漏掃描。
 */
export function PlantPanel({
  snapshot,
  isRunning,
  isPaused = false,
  highlightedTarget = null,
  highlightHint = null,
  minMomentaryPulseMs = 160,
  buzzerSoundEnabled,
  onToggleBuzzerSound,
  onAction,
}: PlantPanelProps) {
  const { controls, loads, safetyRelay } = snapshot;

  // UI 層追蹤近期 BZ 狀態邊緣，用以視覺區分「恆響」vs「1Hz 斷續響」（暫停時凍結維持原判定）
  const [bzVisualMode, setBzVisualMode] = useState<BuzzerVisualMode>('SILENT');
  const prevBzRef = useRef<boolean>(loads.BZ);
  const edgeTimesRef = useRef<number[]>([]);

  // 追蹤 PB1 / PB2 按下時間戳與延遲釋放計時器（防快速點擊 < 160ms 導致 PLC 漏掃描）
  const pressStartRef = useRef<Record<'PB1' | 'PB2', number>>({ PB1: 0, PB2: 0 });
  const releaseTimersRef = useRef<Record<'PB1' | 'PB2', number | null>>({
    PB1: null,
    PB2: null,
  });

  useEffect(() => {
    const timers = releaseTimersRef.current;
    return () => {
      if (timers.PB1 !== null) window.clearTimeout(timers.PB1);
      if (timers.PB2 !== null) window.clearTimeout(timers.PB2);
    };
  }, []);

  useEffect(() => {
    if (isPaused) return;
    const now = performance.now();
    if (loads.BZ !== prevBzRef.current) {
      prevBzRef.current = loads.BZ;
      edgeTimesRef.current.push(now);
    }
    edgeTimesRef.current = edgeTimesRef.current.filter((t) => now - t <= 1600);

    if (edgeTimesRef.current.length >= 2) {
      setBzVisualMode('INTERMITTENT');
    } else if (loads.BZ) {
      setBzVisualMode('STEADY');
    } else {
      setBzVisualMode('SILENT');
    }
  }, [loads.BZ, snapshot, isPaused]);

  useEffect(() => {
    if (!isRunning) {
      edgeTimesRef.current = [];
      prevBzRef.current = loads.BZ;
      setBzVisualMode(loads.BZ ? 'STEADY' : 'SILENT');
    }
  }, [isRunning, loads.BZ]);

  const scheduleMomentaryRelease = (target: 'PB1' | 'PB2') => {
    const elapsed = performance.now() - pressStartRef.current[target];
    const remaining = Math.max(0, minMomentaryPulseMs - elapsed);
    if (releaseTimersRef.current[target] !== null) {
      window.clearTimeout(releaseTimersRef.current[target]!);
      releaseTimersRef.current[target] = null;
    }
    if (remaining <= 10) {
      onAction('RELEASE', target);
    } else {
      releaseTimersRef.current[target] = window.setTimeout(() => {
        releaseTimersRef.current[target] = null;
        onAction('RELEASE', target);
      }, remaining);
    }
  };

  // 立體自復押扣 PB1 / PB2：setPointerCapture 防卡鍵 ＋ 最少 160ms 保底脈寬防漏掃描
  const makeMomentaryHandlers = (target: 'PB1' | 'PB2', isPressed: boolean) => ({
    onPointerDown: (e: ReactPointerEvent<HTMLButtonElement>) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      e.preventDefault();
      if (releaseTimersRef.current[target] !== null) {
        window.clearTimeout(releaseTimersRef.current[target]!);
        releaseTimersRef.current[target] = null;
      }
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // 某些合成測試環境無實質 pointerId，由下方事件保底釋放
      }
      pressStartRef.current[target] = performance.now();
      if (!isPressed) onAction('PRESS', target);
    },
    onPointerUp: (e: ReactPointerEvent<HTMLButtonElement>) => {
      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {
        // ignore
      }
      if (isPressed || pressStartRef.current[target] > 0) {
        scheduleMomentaryRelease(target);
      }
    },
    onPointerCancel: () => {
      if (isPressed) scheduleMomentaryRelease(target);
    },
    onLostPointerCapture: () => {
      if (isPressed) scheduleMomentaryRelease(target);
    },
    onPointerLeave: (e: ReactPointerEvent<HTMLButtonElement>) => {
      let hasCapture = false;
      try {
        hasCapture = e.currentTarget.hasPointerCapture(e.pointerId);
      } catch {
        hasCapture = false;
      }
      if (!hasCapture && isPressed) scheduleMomentaryRelease(target);
    },
    onBlur: () => {
      if (isPressed) scheduleMomentaryRelease(target);
    },
  });

  const isTarget = (t: GuideControlTarget): boolean => highlightedTarget === t;
  const renderCallout = (t: GuideControlTarget) =>
    highlightedTarget === t && highlightHint ? (
      <span className="hw-guide-callout" role="status">
        {highlightHint}
      </span>
    ) : null;

  // 模擬 AC 0–300V 電壓表指針角度（0V = -56deg，300V = +56deg）
  const clampedV = Math.max(0, Math.min(300, snapshot.voltageReadoutV));
  const vmNeedleAngle = -56 + (clampedV / 300) * 112;
  const cosAngleDeg = controls.cosPosition === '1' ? -40 : 40;

  return (
    <div className={`plant-panel ${isPaused ? 'is-sim-paused' : ''}`}>
      {/* 上方精簡三段輸送帶 SVG 動態動畫 */}
      <ConveyorSvg snapshot={snapshot} />

      {/* 下方考題 1:1 雙區實體盤面：左為控制箱操作門板、右為盤內 DIN 鋁軌器具板 */}
      <div className="plant-hardware-bay">
        {/* === 左區：1:1 金屬控制箱操作門板（依官方 60mm / 100mm 配置圖精準對齊） === */}
        <section
          className="control-door-panel"
          aria-label="01300 第一題控制箱操作門板（1:1 配置）"
        >
          <span className="enclosure-screw tl" aria-hidden="true" />
          <span className="enclosure-screw tr" aria-hidden="true" />
          <span className="enclosure-screw bl" aria-hidden="true" />
          <span className="enclosure-screw br" aria-hidden="true" />

          <header className="door-plate-header">
            <div className="door-title-group">
              <span className="door-plate-title">操作門板</span>
              {!isRunning ? (
                <span className="tag-warn">STOP 待機</span>
              ) : isPaused ? (
                <span className="tag-paused">⏸ 已暫停</span>
              ) : null}
            </div>
            <div className="door-header-controls">
              <button
                type="button"
                className={`btn-mini ${buzzerSoundEnabled ? 'btn-active' : ''}`}
                onClick={() => onToggleBuzzerSound(!buzzerSoundEnabled)}
                title="切換瀏覽器蜂鳴音效"
              >
                {buzzerSoundEnabled ? <IconVolume size={13} /> : <IconVolumeOff size={13} />}
                {buzzerSoundEnabled ? '蜂鳴音效開' : '靜音'}
              </button>
            </div>
          </header>

          {/* 中軸頂部：AC 0-300V 指針式電壓表 VM ＋ 電壓切換開關 VS */}
          <div className="door-meter-zone">
            <div className="hw-voltmeter" title={`交流電壓表 VM：${snapshot.voltageReadoutV}V AC`}>
              <svg viewBox="0 0 116 68" className="vm-dial-svg" aria-hidden="true">
                <rect x="4" y="4" width="108" height="60" rx="5" fill="#e2e8f0" stroke="#334155" strokeWidth="2" />
                <path
                  d="M 18 46 A 46 46 0 0 1 98 46"
                  fill="none"
                  stroke="#334155"
                  strokeWidth="1.5"
                />
                {[
                  { deg: -56, lbl: '0' },
                  { deg: -18.7, lbl: '100' },
                  { deg: 18.7, lbl: '200' },
                  { deg: 56, lbl: '300' },
                ].map((tick) => {
                  const rad = ((tick.deg - 90) * Math.PI) / 180;
                  const x1 = 58 + Math.cos(rad) * 38;
                  const y1 = 56 + Math.sin(rad) * 38;
                  const x2 = 58 + Math.cos(rad) * 45;
                  const y2 = 56 + Math.sin(rad) * 45;
                  const tx = 58 + Math.cos(rad) * 30;
                  const ty = 56 + Math.sin(rad) * 30;
                  return (
                    <g key={tick.lbl}>
                      <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#0f172a" strokeWidth="1.5" />
                      <text
                        x={tx}
                        y={ty + 2.5}
                        textAnchor="middle"
                        fontSize="7.5"
                        fontWeight="700"
                        fill="#0f172a"
                        fontFamily="monospace"
                      >
                        {tick.lbl}
                      </text>
                    </g>
                  );
                })}
                <text x="58" y="46" textAnchor="middle" fontSize="8" fontWeight="800" fill="#475569">
                  AC V~
                </text>
                <g transform={`translate(58, 56) rotate(${vmNeedleAngle})`} className="vm-needle-group">
                  <line x1="0" y1="2" x2="0" y2="-40" stroke="#dc2626" strokeWidth="2" strokeLinecap="round" />
                </g>
                <circle cx="58" cy="56" r="4.2" fill="#0f172a" stroke="#94a3b8" strokeWidth="1.2" />
              </svg>
              <div className="vm-caption-row">
                <span className="vm-tag">VM</span>
                <span className="vm-digital">{snapshot.voltageReadoutV}V</span>
              </div>
            </div>

            {/* VS 電壓切換旋鈕（擬真方形拉絲銘牌 ＋ 立體梅花形旋鈕） */}
            <RotaryMeterSwitch
              plateTitle="交流電壓計"
              code="VS"
              value={controls.vsPosition}
              options={VS_OPTIONS}
              onChange={(next) => onAction('SET_SWITCH', 'VS', next)}
              highlighted={isTarget('VS')}
              callout={renderCallout('VS')}
              compact
            />
          </div>

          {/* 中排（60mm 等距 6 孔）：PL1 | PL2 | PL3 | PL4 | PL5 | BZ */}
          <div className="door-row-60mm" aria-label="上排指示燈與蜂鳴器（60mm 等距）">
            {LAMP_ITEMS.map((lamp) => {
              const lit = loads[lamp.id];
              return (
                <div key={lamp.id} className="door-slot" title={lamp.tooltip}>
                  <span className="hw-nameplate-top">{lamp.nameplate}</span>
                  <div className={`hw-shield ${lit ? 'is-lit-frame' : ''}`}>
                    <span className="hw-shield-code">{lamp.id}</span>
                    <div className={`hw-dome-lamp tone-${lamp.tone} ${lit ? 'is-lit' : ''}`}>
                      <span className="dome-fresnel" aria-hidden="true" />
                      <span className="dome-specular" aria-hidden="true" />
                    </div>
                  </div>
                </div>
              );
            })}

            {/* BZ 過載／急停警報蜂鳴器（全站共用擬真百葉孔外觀） */}
            <PanelBuzzer
              sounding={loads.BZ}
              mode={bzVisualMode}
              nameplate="過載警報"
              code="BZ"
              tooltip="過載恆響 / EMO 1Hz 斷續響警報蜂鳴器"
            />
          </div>

          {/* 下排（100mm 等距 4 孔）：COS | PB1 | PB2 | PB6 */}
          <div className="door-row-100mm" aria-label="下排控制開關與押扣（100mm 等距）">
            {/* COS 警報測試／復歸二段旋鈕 */}
            <div className={`door-slot ${isTarget('COS') ? 'hw-guide-target-ring' : ''}`}>
              {renderCallout('COS')}
              <span className="hw-nameplate-top">警報測試/復歸</span>
              <div className="hw-shield is-control-shield">
                <div className="cos-top-marks">
                  <button
                    type="button"
                    className={`cos-mark-btn ${controls.cosPosition === '1' ? 'is-selected' : ''}`}
                    onClick={() => onAction('SET_SWITCH', 'COS', '1')}
                    title="COS 切至位置 1（正常運轉）"
                  >
                    1
                  </button>
                  <span className="hw-shield-code">COS</span>
                  <button
                    type="button"
                    className={`cos-mark-btn ${controls.cosPosition === '2' ? 'is-selected' : ''}`}
                    onClick={() => onAction('SET_SWITCH', 'COS', '2')}
                    title="COS 切至位置 2（警報測試／消音）"
                  >
                    2
                  </button>
                </div>
                <button
                  type="button"
                  className="hw-rotary-knob is-cos"
                  onClick={() =>
                    onAction('SET_SWITCH', 'COS', controls.cosPosition === '1' ? '2' : '1')
                  }
                  title={`COS 選擇開關（目前位置 ${controls.cosPosition}：${controls.cosPosition === '1' ? '正常' : '測試/消音'}，點擊旋轉切換）`}
                  aria-label={`COS 選擇開關，目前位置 ${controls.cosPosition}`}
                >
                  <span className="knob-bezel">
                    <span
                      className="knob-handle"
                      style={{ transform: `rotate(${cosAngleDeg}deg)` }}
                    >
                      <span className="knob-pointer" />
                    </span>
                  </span>
                </button>
              </div>
              <span className="hw-sub-state">
                {controls.cosPosition === '1' ? '1 正常' : '2 測試/消音'}
              </span>
            </div>

            {/* PB1 停止 */}
            <div className={`door-slot ${isTarget('PB1') ? 'hw-guide-target-ring' : ''}`}>
              {renderCallout('PB1')}
              <span className="hw-nameplate-top">停止</span>
              <div className="hw-shield is-control-shield">
                <span className="hw-shield-code">PB1</span>
                <button
                  type="button"
                  className={`hw-push-bezel is-yellow ${controls.pb1Pressed ? 'is-pressed' : ''}`}
                  title="PB1 停止／依序清料（按住押下、放開自復）"
                  aria-label="PB1 停止按鈕"
                  aria-pressed={controls.pb1Pressed}
                  {...makeMomentaryHandlers('PB1', controls.pb1Pressed)}
                >
                  <span className="hw-push-cap">
                    <span className="push-gloss" aria-hidden="true" />
                  </span>
                </button>
              </div>
              <span className="hw-sub-state">{controls.pb1Pressed ? '按下中' : '停止/清料'}</span>
            </div>

            {/* PB2 啟動 */}
            <div className={`door-slot ${isTarget('PB2') ? 'hw-guide-target-ring' : ''}`}>
              {renderCallout('PB2')}
              <span className="hw-nameplate-top">啟動</span>
              <div className="hw-shield is-control-shield">
                <span className="hw-shield-code">PB2</span>
                <button
                  type="button"
                  className={`hw-push-bezel is-yellow ${controls.pb2Pressed ? 'is-pressed' : ''}`}
                  title="PB2 啟動／恢復延續計時（按住押下、放開自復）"
                  aria-label="PB2 啟動按鈕"
                  aria-pressed={controls.pb2Pressed}
                  {...makeMomentaryHandlers('PB2', controls.pb2Pressed)}
                >
                  <span className="hw-push-cap">
                    <span className="push-gloss" aria-hidden="true" />
                  </span>
                </button>
              </div>
              <span className="hw-sub-state">{controls.pb2Pressed ? '按下中' : '啟動/恢復'}</span>
            </div>

            {/* PB6 緊急停止（全站共用黃底紅凸面蘑菇頭外觀） */}
            <EmergencyStopButton
              code="PB6"
              nameplate="緊急停止"
              subLabelNormal="EMO 2b 復歸"
              subLabelLatched="已栓鎖·點旋開"
              latched={controls.emoLatched}
              onToggle={() =>
                onAction(controls.emoLatched ? 'RELEASE' : 'PRESS', 'PB6')
              }
              highlighted={isTarget('PB6')}
              callout={renderCallout('PB6')}
              title="PB6 (EMO 2b) 自鎖式緊急停止：點擊壓下栓鎖，再點擊順時針旋開彈起"
            />
          </div>
        </section>

        {/* === 右區：盤內 DIN 鋁軌器具板（上軌：TECO NFB / CB1 / CB2 / SR；下軌：士林 S-P16 MC1–3 直掛 TH1–3） === */}
        <section
          className="din-apparatus-panel"
          aria-label="盤內 DIN 鋁軌器具測試板"
        >
          <header className="door-plate-header">
            <span className="door-plate-title">盤內 DIN 鋁軌</span>
            <span className={`sr-pill ${safetyRelay.safeReady ? 'ok' : 'fault'}`}>
              {safetyRelay.safeReady ? (
                <>
                  <IconShieldCheck size={13} /> SAFE READY
                </>
              ) : (
                <>
                  <IconShieldX size={13} />{' '}
                  {safetyRelay.faultLatched ? 'FAULT LATCHED' : 'SAFE CUTOFF'}
                </>
              )}
            </span>
          </header>

          {/* 上層 DIN 鋁軌：TECO 3P NFB / CB1 / CB2 ＋ 安全電驛模組 SR */}
          <div className="din-rail-row">
            <span className="din-rail-bar" aria-hidden="true" />

            <MoldedCaseBreaker
              code="NFB"
              ratingText="3P 50AF 50AT"
              isOn={controls.nfbOn}
              onToggle={() => onAction('SET_SWITCH', 'NFB', !controls.nfbOn)}
              highlighted={isTarget('NFB')}
              callout={renderCallout('NFB')}
              compact
              title="NFB 3P 50AF 50AT 無熔線斷路器（正常應為 ON）"
            />

            {/* CB1 1P（並接 EMO CH1：正常 OFF） */}
            <button
              type="button"
              className={`din-breaker is-1p ${controls.cb1On ? 'is-on is-fault-state' : 'is-off'} ${isTarget('CB1') ? 'hw-guide-target-ring' : ''}`}
              onClick={() => onAction('SET_SWITCH', 'CB1', !controls.cb1On)}
              title="CB1（並接 EMO 通道 1）：正常為 OFF；切 ON 模擬 CH1 接點黏著故障"
              aria-label={`CB1 斷路器：${controls.cb1On ? 'ON 故障' : 'OFF 正常'}`}
            >
              {renderCallout('CB1')}
              <span className="din-dev-code">CB1</span>
              <span className="din-dev-spec">CH1並</span>
              <span className={`breaker-flag ${controls.cb1On ? 'flag-on' : 'flag-off'}`}>
                {controls.cb1On ? 'ON 故障' : 'OFF 正常'}
              </span>
              <span className="breaker-lever-slot">
                <span className="breaker-lever" />
              </span>
            </button>

            {/* CB2 1P（串接 EMO CH2：正常 ON） */}
            <button
              type="button"
              className={`din-breaker is-1p ${controls.cb2On ? 'is-on' : 'is-off is-fault-state'} ${isTarget('CB2') ? 'hw-guide-target-ring' : ''}`}
              onClick={() => onAction('SET_SWITCH', 'CB2', !controls.cb2On)}
              title="CB2（串接 EMO 通道 2）：正常為 ON；切 OFF 模擬 CH2 斷路故障"
              aria-label={`CB2 斷路器：${controls.cb2On ? 'ON 正常' : 'OFF 斷路'}`}
            >
              {renderCallout('CB2')}
              <span className="din-dev-code">CB2</span>
              <span className="din-dev-spec">CH2串</span>
              <span className={`breaker-flag ${controls.cb2On ? 'flag-on' : 'flag-off'}`}>
                {controls.cb2On ? 'ON 正常' : 'OFF 斷路'}
              </span>
              <span className="breaker-lever-slot">
                <span className="breaker-lever" />
              </span>
            </button>

            {/* SR 安全電驛模組 */}
            <div className="din-sr-module" title="ISO 13849-1 Cat.4 雙通道安全電驛模組">
              <div className="din-sr-head">
                <span className="din-dev-code">SR</span>
                <span className="din-dev-spec">SAFETY</span>
              </div>
              <div className="sr-led-grid">
                <span className={`sr-led ${controls.nfbOn ? 'led-green' : ''}`}>
                  <i /> PWR
                </span>
                <span className={`sr-led ${safetyRelay.ch1Closed ? 'led-green' : 'led-red'}`}>
                  <i /> CH1
                </span>
                <span className={`sr-led ${safetyRelay.ch2Closed ? 'led-green' : 'led-red'}`}>
                  <i /> CH2
                </span>
                <span
                  className={`sr-led ${
                    safetyRelay.faultLatched
                      ? 'led-red'
                      : safetyRelay.safeReady
                        ? 'led-cyan'
                        : 'led-amber'
                  }`}
                >
                  <i /> {safetyRelay.faultLatched ? 'FLT' : 'K1K2'}
                </span>
              </div>
            </div>
          </div>

          {/* 下層 DIN 鋁軌：士林 S-P16 MC1+TH1(15A) / MC2+TH2(9A) / MC3+TH3(9A) 一體直掛組合 */}
          <div className="din-rail-row is-lower-rail is-mcth-3col">
            <span className="din-rail-bar" aria-hidden="true" />

            {(
              [
                {
                  mc: 'MC1',
                  th: 'TH1',
                  testTarget: 'TH1_TEST' as GuideControlTarget,
                  resetTarget: 'TH1_RESET' as GuideControlTarget,
                  motor: 'M1',
                  amps: 15,
                  energized: loads.MC1,
                  tripped: controls.th1Tripped,
                },
                {
                  mc: 'MC2',
                  th: 'TH2',
                  testTarget: 'TH2_TEST' as GuideControlTarget,
                  resetTarget: 'TH2_RESET' as GuideControlTarget,
                  motor: 'M2',
                  amps: 9,
                  energized: loads.MC2,
                  tripped: controls.th2Tripped,
                },
                {
                  mc: 'MC3',
                  th: 'TH3',
                  testTarget: 'TH3_TEST' as GuideControlTarget,
                  resetTarget: 'TH3_RESET' as GuideControlTarget,
                  motor: 'M3',
                  amps: 9,
                  energized: loads.MC3,
                  tripped: controls.th3Tripped,
                },
              ] as const
            ).map((unit) => (
              <ContactorThermalStack
                key={unit.th}
                mcCode={unit.mc}
                thCode={unit.th}
                ratedAmps={unit.amps}
                motorTag={unit.motor}
                energized={unit.energized}
                tripped={unit.tripped}
                onTripTh={() => onAction('TRIP', unit.th)}
                onResetTh={() => onAction('RESET', unit.th)}
                testHighlighted={isTarget(unit.testTarget)}
                testCallout={renderCallout(unit.testTarget)}
                resetHighlighted={isTarget(unit.resetTarget)}
                resetCallout={renderCallout(unit.resetTarget)}
                compact
              />
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
