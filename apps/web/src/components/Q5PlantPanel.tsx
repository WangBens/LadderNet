import type {
  AmmeterSelector,
  PhysicalActionType,
  Q5PlantSnapshot,
  VoltmeterSelector,
} from '@laddernet/core-plant';
import { IconRadar, IconVolume, IconVolumeOff } from '@tabler/icons-react';
import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { AutoDoorSvg } from './AutoDoorSvg.js';
import {
  ContactorThermalStack,
  ThermalOverloadBlock,
} from './hardware/ContactorThermalStack.js';
import { MoldedCaseBreaker } from './hardware/MoldedCaseBreaker.js';
import {
  PanelBuzzer,
  type BuzzerVisualMode,
} from './hardware/PanelControls.js';
import {
  RotaryMeterSwitch,
  type RotaryMeterOption,
} from './hardware/RotaryMeterSwitch.js';

interface Q5PlantPanelProps {
  snapshot: Q5PlantSnapshot;
  isRunning: boolean;
  isPaused?: boolean;
  highlightedTarget?: string | null;
  highlightHint?: string | null;
  minMomentaryPulseMs?: number;
  buzzerSoundEnabled: boolean;
  onToggleBuzzerSound: (enabled: boolean) => void;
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

const AS_OPTIONS: ReadonlyArray<RotaryMeterOption<AmmeterSelector>> = [
  { value: 'R', angleDeg: -45, label: 'R' },
  { value: 'S', angleDeg: 0, label: 'S' },
  { value: 'T', angleDeg: 45, label: 'T' },
  { value: 'OFF', angleDeg: 90, label: '切' },
];

type MomentaryPb = 'PB1' | 'PB2' | 'PB3';

/**
 * 01300 第五題「自動門開閉控制」（01300-10802105）單屏 1:1 擬真機台操作盤：
 * - 上方：寬幅自動門皮帶傳動 SVG（viewBox 1040×158，直接點擊門洞可切換 PH 活體進入／離開）；
 * - 下左（64% 寬）：1:1 官方操作門板（VM+VS / AM+AS / PH 活體切換鈕 → PL1–PL4 + BZ → COS + PB1–PB3）；
 * - 下右（36% 寬）：三層盤內 DIN 鋁軌（NFB + CB1/CB2 → MC1/MC2 含 §6.5 強制吸合 → 單顆置中共用 TH 9A）。
 */
export function Q5PlantPanel({
  snapshot,
  isRunning,
  isPaused = false,
  highlightedTarget = null,
  highlightHint = null,
  minMomentaryPulseMs = 160,
  buzzerSoundEnabled,
  onToggleBuzzerSound,
  onAction,
}: Q5PlantPanelProps) {
  const { controls, loads } = snapshot;

  // 偵測 BZ 恆響（活體防夾／運轉過載）vs 1Hz 斷續響（§6.4 開機過載）
  const [bzVisualMode, setBzVisualMode] = useState<BuzzerVisualMode>('SILENT');
  const prevBzRef = useRef<boolean>(loads.BZ);
  const edgeTimesRef = useRef<number[]>([]);

  const pressStartRef = useRef<Record<MomentaryPb, number>>({
    PB1: 0,
    PB2: 0,
    PB3: 0,
  });
  const releaseTimersRef = useRef<Record<MomentaryPb, number | null>>({
    PB1: null,
    PB2: null,
    PB3: null,
  });

  useEffect(() => {
    return () => {
      for (const k of ['PB1', 'PB2', 'PB3'] as const) {
        if (releaseTimersRef.current[k] !== null) {
          window.clearTimeout(releaseTimersRef.current[k]!);
          releaseTimersRef.current[k] = null;
        }
      }
    };
  }, []);

  useEffect(() => {
    if (isPaused) return;
    if (!isRunning) {
      edgeTimesRef.current = [];
      prevBzRef.current = false;
      setBzVisualMode('SILENT');
      return;
    }
    const now = performance.now();
    if (loads.BZ !== prevBzRef.current) {
      prevBzRef.current = loads.BZ;
      edgeTimesRef.current.push(now);
    }
    edgeTimesRef.current = edgeTimesRef.current.filter((t) => now - t <= 2200);
    if (edgeTimesRef.current.length >= 2) {
      setBzVisualMode('INTERMITTENT');
    } else if (loads.BZ) {
      setBzVisualMode('STEADY');
    } else {
      setBzVisualMode('SILENT');
    }
  }, [isRunning, isPaused, loads.BZ, snapshot]);

  const scheduleRelease = (target: MomentaryPb) => {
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

  const makePbHandlers = (target: MomentaryPb, isPressed: boolean) => ({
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
        // ignore synthetic events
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
        scheduleRelease(target);
      }
    },
    onPointerCancel: () => {
      if (isPressed) scheduleRelease(target);
    },
    onLostPointerCapture: () => {
      if (isPressed) scheduleRelease(target);
    },
    onPointerLeave: (e: ReactPointerEvent<HTMLButtonElement>) => {
      let hasCapture = false;
      try {
        hasCapture = e.currentTarget.hasPointerCapture(e.pointerId);
      } catch {
        hasCapture = false;
      }
      if (!hasCapture && isPressed) scheduleRelease(target);
    },
    onBlur: () => {
      if (isPressed) scheduleRelease(target);
    },
  });

  const isTarget = (id: string) => highlightedTarget === id;
  const renderCallout = (id: string) =>
    highlightedTarget === id && highlightHint ? (
      <span className="hw-guide-callout" role="status">
        {highlightHint}
      </span>
    ) : null;

  const clampedV = Math.max(0, Math.min(300, snapshot.voltageReadoutV));
  const vmNeedleAngle = -56 + (clampedV / 300) * 112;

  const clampedA = Math.max(0, Math.min(50, snapshot.currentReadoutA));
  const amNeedleAngle = -56 + (clampedA / 50) * 112;

  const cosAngleDeg = controls.cosPosition === '1' ? -40 : 40;

  return (
    <div className={`plant-panel is-q5-panel ${isPaused ? 'is-sim-paused' : ''}`}>
      {/* 上方寬幅自動門動態機構 SVG */}
      <AutoDoorSvg
        snapshot={snapshot}
        highlightedTarget={highlightedTarget}
        onAction={onAction}
      />

      {/* 下方 64:36 單屏雙欄硬體台：左 1:1 操作門板、右三層盤內 DIN 鋁軌 */}
      <div className="plant-hardware-bay is-q5-bay">
        {/* === 左區：1:1 官方配置控制箱門板 === */}
        <section
          className="control-door-panel is-q5-door"
          aria-label="01300 第五題控制箱門板（1:1 官方配置）"
        >
          <span className="enclosure-screw tl" aria-hidden="true" />
          <span className="enclosure-screw tr" aria-hidden="true" />
          <span className="enclosure-screw bl" aria-hidden="true" />
          <span className="enclosure-screw br" aria-hidden="true" />

          <header className="door-plate-header is-compact">
            <div className="door-title-group">
              <span className="door-plate-title">第五題操作門板</span>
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
                title="切換蜂鳴器瀏覽器音效"
              >
                {buzzerSoundEnabled ? <IconVolume size={13} /> : <IconVolumeOff size={13} />}
                BZ 音效
              </button>
            </div>
          </header>

          {/* 門板上排：VM+VS ｜ AM+AS ｜ 紅外線活體感測切換鈕 PH */}
          <div className="q5-door-top-row" aria-label="電壓電流表與紅外線活體感測器">
            <div className="q5-meter-unit">
              <div className="q2-square-meter" title={`交流電壓表 VM：${Math.round(clampedV)}V AC`}>
                <svg viewBox="0 0 110 62" className="q2-meter-svg" aria-hidden="true">
                  <rect x="3" y="3" width="104" height="56" rx="5" fill="#e2e8f0" stroke="#334155" strokeWidth="2" />
                  <path d="M 16 46 A 40 40 0 0 1 94 46" fill="none" stroke="#64748b" strokeWidth="2" />
                  <text x="16" y="40" fill="#334155" fontSize="8" fontWeight="700">0</text>
                  <text x="55" y="17" textAnchor="middle" fill="#0f172a" fontSize="8.5" fontWeight="800">VM AC V</text>
                  <text x="94" y="40" textAnchor="end" fill="#334155" fontSize="8" fontWeight="700">300</text>
                  <g transform={`translate(55, 50) rotate(${vmNeedleAngle})`}>
                    <line x1="0" y1="2" x2="0" y2="-33" stroke="#dc2626" strokeWidth="2" strokeLinecap="round" />
                  </g>
                  <circle cx="55" cy="50" r="3.5" fill="#1e293b" />
                </svg>
                <span className="q2-meter-digital">{Math.round(clampedV)} V</span>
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

            <div className="q5-meter-unit">
              <div className="q2-square-meter" title={`交流電流表 AM (50/5A)：${clampedA.toFixed(1)} A`}>
                <svg viewBox="0 0 110 62" className="q2-meter-svg" aria-hidden="true">
                  <rect x="3" y="3" width="104" height="56" rx="5" fill="#e2e8f0" stroke="#334155" strokeWidth="2" />
                  <path d="M 16 46 A 40 40 0 0 1 94 46" fill="none" stroke="#64748b" strokeWidth="2" />
                  <text x="16" y="40" fill="#334155" fontSize="8" fontWeight="700">0</text>
                  <text x="55" y="17" textAnchor="middle" fill="#0f172a" fontSize="8.5" fontWeight="800">AM 50/5A</text>
                  <text x="94" y="40" textAnchor="end" fill="#334155" fontSize="8" fontWeight="700">50</text>
                  <g transform={`translate(55, 50) rotate(${amNeedleAngle})`}>
                    <line x1="0" y1="2" x2="0" y2="-33" stroke="#0284c7" strokeWidth="2" strokeLinecap="round" />
                  </g>
                  <circle cx="55" cy="50" r="3.5" fill="#1e293b" />
                </svg>
                <span className="q2-meter-digital">{clampedA.toFixed(1)} A</span>
              </div>
              <RotaryMeterSwitch
                plateTitle="電流計"
                code="AS"
                value={controls.asPosition}
                options={AS_OPTIONS}
                onChange={(next) => onAction('SET_SWITCH', 'AS', next)}
                highlighted={isTarget('AS')}
                callout={renderCallout('AS')}
              />
            </div>

            {/* 紅外線活體感測切換鈕 PH（與上方門洞點擊雙向同步） */}
            <div
              data-guide-target="PH"
              className={`q5-ph-card ${controls.personPresent ? 'is-active' : ''} ${isTarget('PH') ? 'hw-guide-target-ring' : ''}`}
            >
              {renderCallout('PH')}
              <div className="q5-ph-card-head">
                <IconRadar size={14} />
                <span>紅外線感測 PH</span>
              </div>
              <button
                type="button"
                className={`q5-ph-toggle-btn ${controls.personPresent ? 'is-triggered' : ''}`}
                aria-pressed={controls.personPresent}
                onClick={() => onAction('SET_SWITCH', 'PH', !controls.personPresent)}
                title="模擬活體接近／離開自動門（與直接點擊上方門洞雙向同步）"
              >
                <span className="q5-ph-led" aria-hidden="true" />
                <span className="q5-ph-btn-text">
                  {controls.personPresent ? '活體接近中（點離開）' : '點擊模擬活體接近'}
                </span>
              </button>
              <span className="q5-ph-sub">
                {controls.personPresent ? '光束遮斷 · 關門防夾啟動' : '光束正常 · 也可直接點門洞'}
              </span>
            </div>
          </div>

          {/* 門板中排（官方 60mm 等距 5 件）：PL1 / PL2 / PL3 / PL4 / BZ */}
          <div className="q5-door-mid-row" aria-label="指示燈 PL1–PL4 與過載警報 BZ">
            {(
              [
                { code: 'PL1', title: '正轉閃/全開', on: loads.PL1, tone: 'q4-green' },
                { code: 'PL2', title: '反轉閃/全閉', on: loads.PL2, tone: 'q4-amber' },
                { code: 'PL3', title: '自動指示', on: loads.PL3, tone: 'white' },
                { code: 'PL4', title: '故障指示', on: loads.PL4, tone: 'q4-red' },
              ] as const
            ).map((lamp) => (
              <div
                key={lamp.code}
                className="door-slot q5-door-slot"
                title={`${lamp.code} ${lamp.title}：${lamp.on ? '亮' : '滅'}`}
              >
                <span className="hw-nameplate-top">{lamp.title}</span>
                <div className={`hw-shield ${lamp.on ? 'is-lit-frame' : ''}`}>
                  <span className="hw-shield-code">{lamp.code}</span>
                  <div className={`hw-dome-lamp tone-${lamp.tone} ${lamp.on ? 'is-lit' : ''}`}>
                    <span className="dome-fresnel" aria-hidden="true" />
                    <span className="dome-specular" aria-hidden="true" />
                  </div>
                </div>
              </div>
            ))}

            <PanelBuzzer
              sounding={loads.BZ}
              mode={bzVisualMode}
              nameplate="過載/防夾"
              code="BZ"
              tooltip="活體防夾或運轉過載恆響（過載可按 PB3 消音改閃 PL4）；§6.4 開機過載 1Hz 斷續響"
            />
          </div>

          {/* 門板底排（官方 80mm 等距 4 件）：COS ＋ PB1(開門) ＋ PB2(關門) ＋ PB3(警報復歸) */}
          <div className="q5-door-bot-row" aria-label="模式旋鈕 COS 與按鈕 PB1–PB3">
            <div
              data-guide-target="COS"
              className={`door-slot q5-door-slot ${isTarget('COS') ? 'hw-guide-target-ring' : ''}`}
            >
              {renderCallout('COS')}
              <span className="hw-nameplate-top">手動 / 自動</span>
              <div className="hw-shield is-control-shield">
                <div className="cos-top-marks">
                  <button
                    type="button"
                    className={`cos-mark-btn ${controls.cosPosition === '1' ? 'is-selected' : ''}`}
                    onClick={() => onAction('SET_SWITCH', 'COS', '1')}
                    title="COS 切至 1（手動關門）"
                  >
                    1
                  </button>
                  <span className="hw-shield-code">COS</span>
                  <button
                    type="button"
                    className={`cos-mark-btn ${controls.cosPosition === '2' ? 'is-selected' : ''}`}
                    onClick={() => onAction('SET_SWITCH', 'COS', '2')}
                    title="COS 切至 2（自動關門）"
                  >
                    2
                  </button>
                </div>
                <button
                  type="button"
                  className="hw-rotary-knob is-cos"
                  onClick={() =>
                    onAction(
                      'SET_SWITCH',
                      'COS',
                      controls.cosPosition === '2' ? '1' : '2',
                    )
                  }
                  title={`模式開關 COS（目前：${controls.cosPosition === '1' ? '1 手動關門' : '2 自動關門'}，點擊旋轉切換）`}
                  aria-label={`COS 切換開關，目前位置 ${controls.cosPosition}`}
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
              <span className={`hw-sub-state ${controls.cosPosition === '2' ? 'is-auto-text' : ''}`}>
                {controls.cosPosition === '1' ? '1 手動關門' : '2 自動關門'}
              </span>
            </div>

            {(
              [
                { id: 'PB1' as const, label: '開門', tone: 'green', pressed: controls.pb1Pressed },
                { id: 'PB2' as const, label: '關門', tone: 'red', pressed: controls.pb2Pressed },
                { id: 'PB3' as const, label: '警報復歸', tone: 'amber', pressed: controls.pb3Pressed },
              ] as const
            ).map((pb) => (
              <div
                key={pb.id}
                data-guide-target={pb.id}
                className={`door-slot q5-door-slot ${isTarget(pb.id) ? 'hw-guide-target-ring' : ''}`}
              >
                {renderCallout(pb.id)}
                <span className="hw-nameplate-top">{pb.label}</span>
                <div className="hw-shield is-control-shield">
                  <span className="hw-shield-code">{pb.id}</span>
                  <button
                    type="button"
                    className={`hw-push-bezel is-${pb.tone} ${pb.pressed ? 'is-pressed' : ''}`}
                    aria-label={`${pb.id} ${pb.label}按鈕`}
                    aria-pressed={pb.pressed}
                    title={`${pb.id} ${pb.label}按鈕（自復式）`}
                    {...makePbHandlers(pb.id, pb.pressed)}
                  >
                    <span className="hw-push-cap">
                      <span className="push-gloss" aria-hidden="true" />
                    </span>
                  </button>
                </div>
                <span className="hw-sub-state">{pb.pressed ? '按下' : '待機'}</span>
              </div>
            ))}
          </div>
        </section>

        {/* === 右區：三層盤內 DIN 鋁軌器具（上 NFB+CB1/CB2 → 中 MC1/MC2 → 下置中共用 TH 9A） === */}
        <section
          className="din-apparatus-panel is-q5-din"
          aria-label="01300 第五題盤內 DIN 鋁軌器具"
        >
          <header className="door-plate-header is-compact">
            <span className="door-plate-title">盤內器具</span>
            <span className="din-plate-sub">§6.5 輸出確認 ／ 共用 TH</span>
          </header>

          {/* 上軌：TECO 3P NFB (50AF 20AT) ＋ CB1 (MC1 串接) ＋ CB2 (MC2 串接) */}
          <div className="din-rail-row is-q5-top-rail">
            <span className="din-rail-bar" aria-hidden="true" />
            <MoldedCaseBreaker
              code="NFB"
              ratingText="3P 50AF 20AT"
              isOn={controls.nfbOn}
              onToggle={() => onAction('SET_SWITCH', 'NFB', !controls.nfbOn)}
              highlighted={isTarget('NFB')}
              callout={renderCallout('NFB')}
              title="NFB 3P 50AF 20AT 主電源斷路器（斷電保留門位，OFF → ON 觸發 PLC 冷重啟）"
            />

            <button
              type="button"
              data-guide-target="CB1"
              className={`din-breaker is-1p ${controls.cb1On ? 'is-on' : 'is-off is-fault-state'} ${isTarget('CB1') ? 'hw-guide-target-ring' : ''}`}
              onClick={() => onAction('SET_SWITCH', 'CB1', !controls.cb1On)}
              title="CB1（串接 MC1 線圈）：切 OFF 模擬 PLC 有輸出但 MC1 未同步（§6.5(1)）"
              aria-label={`CB1 斷路器：${controls.cb1On ? 'ON' : '切斷'}`}
            >
              {renderCallout('CB1')}
              <span className="din-dev-code">CB1</span>
              <span className="din-dev-spec">MC1 串接</span>
              <span className={`breaker-flag ${controls.cb1On ? 'flag-on' : 'flag-off'}`}>
                {controls.cb1On ? 'I ON' : 'O 切斷'}
              </span>
              <span className="breaker-lever-slot">
                <span className="breaker-lever" />
              </span>
            </button>

            <button
              type="button"
              data-guide-target="CB2"
              className={`din-breaker is-1p ${controls.cb2On ? 'is-on' : 'is-off is-fault-state'} ${isTarget('CB2') ? 'hw-guide-target-ring' : ''}`}
              onClick={() => onAction('SET_SWITCH', 'CB2', !controls.cb2On)}
              title="CB2（串接 MC2 線圈）：切 OFF 模擬 PLC 有輸出但 MC2 未同步（§6.5(1)）"
              aria-label={`CB2 斷路器：${controls.cb2On ? 'ON' : '切斷'}`}
            >
              {renderCallout('CB2')}
              <span className="din-dev-code">CB2</span>
              <span className="din-dev-spec">MC2 串接</span>
              <span className={`breaker-flag ${controls.cb2On ? 'flag-on' : 'flag-off'}`}>
                {controls.cb2On ? 'I ON' : 'O 切斷'}
              </span>
              <span className="breaker-lever-slot">
                <span className="breaker-lever" />
              </span>
            </button>
          </div>

          {/* 中軌：並排 MC1（正轉開門）與 MC2（反轉關門）士林 S-P16，各附 §6.5 強制吸合撥片 */}
          <div className="din-rail-row is-q5-mc-rail">
            <span className="din-rail-bar" aria-hidden="true" />
            <ContactorThermalStack
              mcCode="MC1"
              motorTag="開門 3HP"
              energized={loads.MC1}
              hideThermal
              compact
              forceClosed={controls.forceMc1Closed}
              forceClauseLabel="§6.5"
              onToggleForceClosed={() =>
                onAction('SET_SWITCH', 'FORCE_MC1', !controls.forceMc1Closed)
              }
              forceHighlighted={isTarget('FORCE_MC1')}
              forceCallout={renderCallout('FORCE_MC1')}
            />
            <ContactorThermalStack
              mcCode="MC2"
              motorTag="關門 3HP"
              energized={loads.MC2}
              hideThermal
              compact
              forceClosed={controls.forceMc2Closed}
              forceClauseLabel="§6.5"
              onToggleForceClosed={() =>
                onAction('SET_SWITCH', 'FORCE_MC2', !controls.forceMc2Closed)
              }
              forceHighlighted={isTarget('FORCE_MC2')}
              forceCallout={renderCallout('FORCE_MC2')}
            />
          </div>

          {/* 下軌：單顆獨立置中共用積熱電驛 TH 9A（明確保護共用電動機 M，不橫跨不壓扁） */}
          <div className="din-rail-row is-q5-th-rail">
            <span className="din-rail-bar" aria-hidden="true" />
            <ThermalOverloadBlock
              thCode="TH"
              ratedAmps={9}
              motorTag="共用馬達 M"
              tripped={controls.thTripped}
              onTripTh={() => onAction('TRIP', 'TH')}
              onResetTh={() => onAction('RESET', 'TH')}
              testHighlighted={isTarget('TH_TEST')}
              testCallout={renderCallout('TH_TEST')}
              resetHighlighted={isTarget('TH_RESET')}
              resetCallout={renderCallout('TH_RESET')}
            />
          </div>
        </section>
      </div>
    </div>
  );
}
