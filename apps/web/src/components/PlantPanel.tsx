import type {
  PhysicalActionType,
  Q1PlantSnapshot,
  VoltmeterSelector,
} from '@laddernet/core-plant';
import {
  IconPlayerPause,
  IconPlayerPlay,
  IconShieldCheck,
  IconShieldX,
  IconVolume,
  IconVolumeOff,
} from '@tabler/icons-react';
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { ConveyorSvg } from './ConveyorSvg.js';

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
  /** Phase 3.3：可選暫停／繼續切換回呼（於盤面標頭提供快捷定格鈕） */
  onTogglePause?: () => void;
  /** Phase 3.3：互動教學模式欲高亮度框選之目標元件 */
  highlightedTarget?: GuideControlTarget | null;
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

const VS_OPTIONS: ReadonlyArray<{
  value: VoltmeterSelector;
  angleDeg: number;
  label: string;
}> = [
  { value: 'OFF', angleDeg: -56, label: 'OFF' },
  { value: 'VRS', angleDeg: -19, label: 'VRS' },
  { value: 'VST', angleDeg: 19, label: 'VST' },
  { value: 'VTR', angleDeg: 56, label: 'VTR' },
];

type BuzzerVisualMode = 'SILENT' | 'STEADY' | 'INTERMITTENT';

/**
 * 考題 1:1 擬真控制箱操作門板（60mm / 100mm 官方對齊比例）＋ 盤內 DIN 鋁軌器具板。
 * Phase 3.3 新增：暫停定格顯示、教學目標高亮度發光框選＋指向標籤、以及 PB1/PB2 最少 160ms 保底脈寬防漏掃描。
 */
export function PlantPanel({
  snapshot,
  isRunning,
  isPaused = false,
  onTogglePause,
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

  const activeVsIndex = Math.max(
    0,
    VS_OPTIONS.findIndex((opt) => opt.value === controls.vsPosition),
  );
  const activeVsOpt = VS_OPTIONS[activeVsIndex] ?? VS_OPTIONS[0]!;
  const cycleVsSwitch = () => {
    const next = VS_OPTIONS[(activeVsIndex + 1) % VS_OPTIONS.length]!;
    onAction('SET_SWITCH', 'VS', next.value);
  };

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
              <span className="door-plate-title">操作門板 · 1:1 考場配置</span>
              <span className="door-pitch-badge">上 60mm · 下 100mm</span>
              {!isRunning ? (
                <span className="tag-warn">STOP 待機</span>
              ) : isPaused ? (
                <span className="tag-paused">⏸ 已暫停定格</span>
              ) : null}
            </div>
            <div className="door-header-controls">
              {onTogglePause !== undefined && isRunning && (
                <button
                  type="button"
                  className={`btn-mini ${isPaused ? 'btn-resume-mini' : 'btn-pause-mini'}`}
                  onClick={onTogglePause}
                  title="暫停／繼續定格觀察（快捷鍵 Space）"
                >
                  {isPaused ? <IconPlayerPlay size={12} /> : <IconPlayerPause size={12} />}
                  {isPaused ? '繼續' : '暫停'}
                </button>
              )}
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

            {/* VS 電壓切換旋鈕（OFF / VRS / VST / VTR） */}
            <div className={`hw-vs-assembly ${isTarget('VS') ? 'hw-guide-target-ring' : ''}`}>
              {renderCallout('VS')}
              <span className="hw-nameplate-top">電壓切換</span>
              <div className="hw-vs-body">
                <div className="vs-positions-arc" role="radiogroup" aria-label="VS 電壓切換開關">
                  {VS_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      className={`vs-pos-pill ${controls.vsPosition === opt.value ? 'is-selected' : ''}`}
                      onClick={() => onAction('SET_SWITCH', 'VS', opt.value)}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  className="hw-rotary-knob is-vs"
                  onClick={cycleVsSwitch}
                  title={`VS 電壓切換旋鈕（目前：${controls.vsPosition}，點擊循環切換）`}
                  aria-label={`VS 旋鈕，目前 ${controls.vsPosition}`}
                >
                  <span className="knob-bezel">
                    <span
                      className="knob-handle"
                      style={{ transform: `rotate(${activeVsOpt.angleDeg}deg)` }}
                    >
                      <span className="knob-pointer" />
                    </span>
                  </span>
                </button>
                <span className="hw-vs-code">VS</span>
              </div>
            </div>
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

            {/* BZ 過載／急停警報蜂鳴器 */}
            <div className="door-slot" title="過載恆響 / EMO 1Hz 斷續響警報蜂鳴器">
              <span className="hw-nameplate-top">過載警報</span>
              <div
                className={`hw-shield ${loads.BZ ? 'is-bz-active' : ''}`}
                data-bz-mode={bzVisualMode}
              >
                <span className="hw-shield-code">BZ</span>
                <div
                  className={[
                    'hw-buzzer-grille',
                    loads.BZ ? 'is-sounding' : '',
                    bzVisualMode === 'INTERMITTENT' ? 'is-pulse' : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                >
                  <span className="bz-wave wave-1" aria-hidden="true" />
                  <span className="bz-wave wave-2" aria-hidden="true" />
                  <span className="bz-louver-ring" aria-hidden="true" />
                  <span className="bz-cross-h" aria-hidden="true" />
                  <span className="bz-cross-v" aria-hidden="true" />
                </div>
              </div>
              <span className={`bz-mode-chip mode-${bzVisualMode.toLowerCase()}`}>
                {bzVisualMode === 'INTERMITTENT'
                  ? '1Hz 斷續'
                  : bzVisualMode === 'STEADY'
                    ? '恆響'
                    : '靜音'}
              </span>
            </div>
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

            {/* PB6 緊急停止 */}
            <div className={`door-slot ${isTarget('PB6') ? 'hw-guide-target-ring' : ''}`}>
              {renderCallout('PB6')}
              <span className="hw-nameplate-top">緊急停止</span>
              <div className={`hw-shield is-control-shield ${controls.emoLatched ? 'is-emo-latched-frame' : ''}`}>
                <span className="hw-shield-code">PB6</span>
                <button
                  type="button"
                  className={`hw-emo-base ${controls.emoLatched ? 'is-latched' : ''}`}
                  onClick={() =>
                    onAction(controls.emoLatched ? 'RELEASE' : 'PRESS', 'PB6')
                  }
                  title="PB6 (EMO 2b) 自鎖式緊急停止：點擊壓下栓鎖，再點擊順時針旋開彈起"
                  aria-label="PB6 緊急停止開關"
                  aria-pressed={controls.emoLatched}
                >
                  <span className="hw-emo-mushroom">
                    <svg viewBox="0 0 36 36" className="emo-arrows-svg" aria-hidden="true">
                      <path
                        d="M 10 18 A 8 8 0 0 1 25 14"
                        fill="none"
                        stroke="rgba(255,255,255,0.88)"
                        strokeWidth="2"
                        strokeLinecap="round"
                      />
                      <polygon points="26.5,11 26.8,16.5 22,14.8" fill="rgba(255,255,255,0.9)" />
                      <path
                        d="M 26 19 A 8 8 0 0 1 11 22"
                        fill="none"
                        stroke="rgba(255,255,255,0.88)"
                        strokeWidth="2"
                        strokeLinecap="round"
                      />
                      <polygon points="9.5,25 9.2,19.5 14,21.2" fill="rgba(255,255,255,0.9)" />
                    </svg>
                  </span>
                </button>
              </div>
              <span className={`hw-sub-state ${controls.emoLatched ? 'is-danger-text' : ''}`}>
                {controls.emoLatched ? '已栓鎖·點旋開' : 'EMO 2b 復歸'}
              </span>
            </div>
          </div>
        </section>

        {/* === 右區：盤內 DIN 鋁軌器具板（上軌：NFB / CB1 / CB2 / SR；下軌：MC1–MC3 + TH1–TH3） === */}
        <section
          className="din-apparatus-panel"
          aria-label="盤內 DIN 鋁軌器具測試板"
        >
          <header className="door-plate-header">
            <span className="door-plate-title">盤內器具板 · DIN 鋁軌測試</span>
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

          {/* 上層 DIN 鋁軌：NFB / CB1 / CB2 撥桿斷路器 ＋ 安全電驛模組 SR */}
          <div className="din-rail-row">
            <span className="din-rail-bar" aria-hidden="true" />

            {/* NFB 3P 主斷路器 */}
            <button
              type="button"
              className={`din-breaker is-3p ${controls.nfbOn ? 'is-on' : 'is-off'} ${isTarget('NFB') ? 'hw-guide-target-ring' : ''}`}
              onClick={() => onAction('SET_SWITCH', 'NFB', !controls.nfbOn)}
              title="NFB 3P 50A 無熔線斷路器（正常應為 ON）"
              aria-label={`NFB 主斷路器：${controls.nfbOn ? 'ON' : 'OFF'}`}
            >
              {renderCallout('NFB')}
              <span className="din-dev-code">NFB</span>
              <span className="din-dev-spec">3P 50A</span>
              <span className={`breaker-flag ${controls.nfbOn ? 'flag-on' : 'flag-off'}`}>
                {controls.nfbOn ? 'I ON' : 'O OFF'}
              </span>
              <span className="breaker-lever-slot">
                <span className="breaker-lever" />
              </span>
            </button>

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

          {/* 下層 DIN 鋁軌：MC1+TH1 / MC2+TH2 / MC3+TH3 */}
          <div className="din-rail-row is-lower-rail">
            <span className="din-rail-bar" aria-hidden="true" />

            {(
              [
                {
                  mc: 'MC1',
                  th: 'TH1',
                  testTarget: 'TH1_TEST' as GuideControlTarget,
                  resetTarget: 'TH1_RESET' as GuideControlTarget,
                  motor: 'M1 15A',
                  energized: loads.MC1,
                  tripped: controls.th1Tripped,
                },
                {
                  mc: 'MC2',
                  th: 'TH2',
                  testTarget: 'TH2_TEST' as GuideControlTarget,
                  resetTarget: 'TH2_RESET' as GuideControlTarget,
                  motor: 'M2 9A',
                  energized: loads.MC2,
                  tripped: controls.th2Tripped,
                },
                {
                  mc: 'MC3',
                  th: 'TH3',
                  testTarget: 'TH3_TEST' as GuideControlTarget,
                  resetTarget: 'TH3_RESET' as GuideControlTarget,
                  motor: 'M3 9A',
                  energized: loads.MC3,
                  tripped: controls.th3Tripped,
                },
              ] as const
            ).map((unit) => (
              <div
                key={unit.th}
                className={[
                  'din-mcth-stack',
                  unit.energized ? 'is-mc-active' : '',
                  unit.tripped ? 'is-th-tripped' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
              >
                <div className="din-mc-top">
                  <div className="din-mc-title-row">
                    <span className="din-dev-code">{unit.mc}</span>
                    <span className="din-dev-spec">{unit.motor}</span>
                  </div>
                  <div
                    className={`mc-armature-window ${unit.energized ? 'is-pulled-in' : ''}`}
                    title={`${unit.mc} 機械吸合狀態：${unit.energized ? '吸合 ON' : '釋放 OFF'}`}
                  >
                    <span className="armature-bar" />
                    <span className="armature-txt">{unit.energized ? '吸合 ON' : 'OFF'}</span>
                  </div>
                </div>

                <div className="din-th-bottom">
                  <div className="din-th-head">
                    <span className="din-th-code">{unit.th}</span>
                    <span className={`th-trip-flag ${unit.tripped ? 'is-tripped' : ''}`}>
                      {unit.tripped ? 'TRIP' : 'OK'}
                    </span>
                  </div>
                  <div className="din-th-controls">
                    <button
                      type="button"
                      className={`hw-th-btn is-test ${unit.tripped ? 'is-active' : ''} ${isTarget(unit.testTarget) ? 'hw-guide-target-ring is-compact-ring' : ''}`}
                      onClick={() => onAction('TRIP', unit.th)}
                      title={`模擬 ${unit.th} 過載跳脫 (TEST)`}
                    >
                      {renderCallout(unit.testTarget)}
                      TEST
                    </button>
                    <button
                      type="button"
                      className={`hw-th-btn is-reset ${!unit.tripped ? 'is-active' : ''} ${isTarget(unit.resetTarget) ? 'hw-guide-target-ring is-compact-ring' : ''}`}
                      onClick={() => onAction('RESET', unit.th)}
                      title={`復歸 ${unit.th} (RESET)`}
                    >
                      {renderCallout(unit.resetTarget)}
                      RESET
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
