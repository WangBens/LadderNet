import type {
  AmmeterSelector,
  PhysicalActionType,
  Q2PlantSnapshot,
  VoltmeterSelector,
} from '@laddernet/core-plant';
import type { HmiRuntimeSnapshot, HmiScreenConfig } from '@laddernet/core-plc';
import { IconVolume, IconVolumeOff } from '@tabler/icons-react';
import { useEffect, useRef, useState } from 'react';
import { ContactorThermalStack } from './hardware/ContactorThermalStack.js';
import { DualFloatRodSwitch } from './hardware/DualFloatRodSwitch.js';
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
import { HmiLiveScreen } from './hmi/HmiLiveScreen.js';
import { WaterTankSvg } from './WaterTankSvg.js';

interface Q2PlantPanelProps {
  snapshot: Q2PlantSnapshot;
  hmiConfig: HmiScreenConfig;
  hmiSnapshot: HmiRuntimeSnapshot | null;
  hmiPowered: boolean;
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

/**
 * 01300 第二題「兩部抽水機控制」1:1 擬真機台操作盤（Phase 4.3 對齊圖 1–6 官方配置）：
 * - 上方：滿幅蓄水池／雙泵／高架水塔動畫與水位控制列；
 * - 下左（控制箱門板 1:1 配置）：
 *   - 上排：VM（左）、AM（中）、可手撥水塔水位開關 DualFloatRodSwitch（右上）
 *   - 次排（45×45 線槽下）：VS（VM 正下）、AS（AM 正下）
 *   - 中央：7" 全彩 HMI（對齊中軸）
 *   - 底排（150mm 等距對稱）：BZ（左）、蓄水池水位開關 COS2（中）、EMS（右）
 * - 下右（盤內 DIN 鋁軌）：
 *   - 上軌：TECO 3P NFB (50AF 20AT)、CB1 (MC1 串接)、CB2 (MC2 串接)
 *   - 下軌：2 組士林 S-P16 電磁接觸器（含啟動小燈＋強制吸合）直掛 TH1 / TH2 (9A)
 */
export function Q2PlantPanel({
  snapshot,
  hmiConfig,
  hmiSnapshot,
  hmiPowered,
  isRunning,
  isPaused = false,
  highlightedTarget = null,
  highlightHint = null,
  minMomentaryPulseMs = 160,
  buzzerSoundEnabled,
  onToggleBuzzerSound,
  onAction,
}: Q2PlantPanelProps) {
  const { controls, loads } = snapshot;

  const [bzVisualMode, setBzVisualMode] = useState<BuzzerVisualMode>('SILENT');
  const prevBzRef = useRef<boolean>(loads.BZ);
  const edgeTimesRef = useRef<number[]>([]);
  const waterTankSentinelRef = useRef<HTMLDivElement | null>(null);
  const [tankOutOfView, setTankOutOfView] = useState(false);

  // Phase 5.1：當上方水塔 SVG 捲出可視區域時，吸頂顯示極細微狀態條，無須來回捲動即可掌握水位與雙泵狀態
  useEffect(() => {
    const target = waterTankSentinelRef.current;
    if (!target || typeof IntersectionObserver === 'undefined') return;
    const obs = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) {
          setTankOutOfView(!entry.isIntersecting);
        }
      },
      { threshold: 0.08 },
    );
    obs.observe(target);
    return () => obs.disconnect();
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

  const isTarget = (id: string) => highlightedTarget === id;
  const renderCallout = (id: string) =>
    highlightedTarget === id && highlightHint ? (
      <span className="hw-guide-callout" role="status">
        {highlightHint}
      </span>
    ) : null;

  const clampedV = Math.max(0, Math.min(300, snapshot.voltageReadoutV));
  const vmNeedleAngle = -56 + (clampedV / 300) * 112;

  const clampedA = Math.max(0, Math.min(25, snapshot.currentReadoutA));
  const amNeedleAngle = -56 + (clampedA / 25) * 112;

  const cos2AngleDeg = controls.cos2Position === '1' ? -40 : 40;
  const floatCallout =
    highlightedTarget === 'WATER_HIGH' ||
    highlightedTarget === 'WATER_MID' ||
    highlightedTarget === 'WATER_LOW'
      ? renderCallout(highlightedTarget)
      : null;

  const pump1Label = loads.MC1
    ? '運轉'
    : controls.th1Tripped
      ? '過載'
      : '待機';
  const pump2Label = loads.MC2
    ? '運轉'
    : controls.th2Tripped
      ? '過載'
      : '待機';
  const waterTone = !snapshot.ls1uNotFull
    ? 'is-high'
    : snapshot.ls1dLow
      ? 'is-low'
      : 'is-mid';

  return (
    <div className={`plant-panel is-q2-panel ${isPaused ? 'is-sim-paused' : ''}`}>
      {/* 極細捲動吸頂微狀態條（僅於上方水塔捲出視口時浮現，涵蓋關卡 4 與關卡 0） */}
      {tankOutOfView && (
        <div
          className="q2-sticky-mini-bar"
          role="status"
          aria-label="水塔與雙泵即時微狀態條"
        >
          <span className={`q2-mini-chip ${waterTone}`}>
            水塔 {Math.round(snapshot.waterLevelPct)}%
          </span>
          <span className="q2-mini-sep" aria-hidden="true">·</span>
          <span
            className={`q2-mini-chip ${loads.MC1 ? 'is-run' : controls.th1Tripped ? 'is-fault' : ''}`}
          >
            #1 {pump1Label}
          </span>
          <span className="q2-mini-sep" aria-hidden="true">/</span>
          <span
            className={`q2-mini-chip ${loads.MC2 ? 'is-run' : controls.th2Tripped ? 'is-fault' : ''}`}
          >
            #2 {pump2Label}
          </span>
          <span className="q2-mini-sep" aria-hidden="true">·</span>
          <span className="q2-mini-float">
            LS1U {snapshot.ls1uNotFull ? '未滿' : '滿水'} / LS1D{' '}
            {snapshot.ls1dLow ? '缺水' : '有水'}
          </span>
        </div>
      )}

      {/* 上方滿幅蓄水池／雙泵／水塔 SVG 動態動畫 */}
      <div ref={waterTankSentinelRef} className="q2-water-sentinel">
        <WaterTankSvg
          snapshot={snapshot}
          highlightedTarget={highlightedTarget}
          highlightHint={highlightHint}
          onAction={onAction}
        />
      </div>

      {/* 下方雙欄 1:1 實體盤面：左控制箱門板、右盤內 DIN 鋁軌 */}
      <div className="plant-hardware-bay is-q2-bay">
        {/* === 左區：1:1 官方配置控制箱門板（圖 2） === */}
        <section
          className="control-door-panel is-q2-door"
          aria-label="01300 第二題控制箱門板（1:1 官方配置）"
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
                title="切換蜂鳴器瀏覽器音效"
              >
                {buzzerSoundEnabled ? <IconVolume size={13} /> : <IconVolumeOff size={13} />}
                BZ 音效
              </button>
            </div>
          </header>

          {/* Phase 6.2.1 橫排三欄夾擊 HMI：左欄 VM+VS / AM+AS ｜ 中欄大幅放大 7" HMI ｜ 右欄垂直雙球浮球組 */}
          <div className="q2-door-main-trio">
            {/* 左欄（~120px）：上下排列 VM+VS 與 AM+AS */}
            <div className="q2-meters-stack">
              <div className="q2-meter-pair">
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

              <div className="q2-meter-pair">
                <div className="q2-square-meter" title={`交流電流表 AM (25/5A)：${clampedA.toFixed(1)} A`}>
                  <svg viewBox="0 0 110 62" className="q2-meter-svg" aria-hidden="true">
                    <rect x="3" y="3" width="104" height="56" rx="5" fill="#e2e8f0" stroke="#334155" strokeWidth="2" />
                    <path d="M 16 46 A 40 40 0 0 1 94 46" fill="none" stroke="#64748b" strokeWidth="2" />
                    <text x="16" y="40" fill="#334155" fontSize="8" fontWeight="700">0</text>
                    <text x="55" y="17" textAnchor="middle" fill="#0f172a" fontSize="8.5" fontWeight="800">AM 25/5A</text>
                    <text x="94" y="40" textAnchor="end" fill="#334155" fontSize="8" fontWeight="700">25</text>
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
            </div>

            {/* 中欄：7 吋全彩即時觸控 HMI 吃滿剩餘寬高大幅放大 */}
            <div className="q2-hmi-bay">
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

            {/* 右欄（~116px）：垂直擺放可手撥雙球連桿水塔水位開關 */}
            <div className="q2-float-col">
              <DualFloatRodSwitch
                waterLevelPct={snapshot.waterLevelPct}
                ls1uNotFull={snapshot.ls1uNotFull}
                ls1dLow={snapshot.ls1dLow}
                onSelectLevel={(preset) => onAction('SET_SWITCH', 'WATER_LEVEL', preset)}
                highlightedTarget={highlightedTarget}
                callout={floatCallout}
              />
            </div>
          </div>

          {/* 門板底排（圖 2 對稱 150mm）：左 BZ ｜ 中 蓄水池水位開關 COS2 ｜ 右 EMS */}
          <div className="q2-door-bottom-row" aria-label="底排 BZ、蓄水池水位開關與 EMS（對稱 150mm）">
            <PanelBuzzer
              sounding={loads.BZ}
              mode={bzVisualMode}
              nameplate="過載警報"
              code="BZ"
              tooltip="單機過載 1Hz 響 10 秒自動停；雙機過載 1Hz 持續響至 PB1"
            />

            {/* 中央：蓄水池水位開關 COS2（與 AM / AS / HMI 同中軸） */}
            <div className={`door-slot ${isTarget('COS2') ? 'hw-guide-target-ring' : ''}`}>
              {renderCallout('COS2')}
              <span className="hw-nameplate-top">蓄水池水位開關</span>
              <div className="hw-shield is-control-shield">
                <div className="cos-top-marks">
                  <button
                    type="button"
                    className={`cos-mark-btn ${controls.cos2Position === '1' ? 'is-selected' : ''}`}
                    onClick={() => onAction('SET_SWITCH', 'COS2', '1')}
                    title="COS2 切至 1（蓄水池缺水）"
                  >
                    1
                  </button>
                  <span className="hw-shield-code">COS2</span>
                  <button
                    type="button"
                    className={`cos-mark-btn ${controls.cos2Position === '2' ? 'is-selected' : ''}`}
                    onClick={() => onAction('SET_SWITCH', 'COS2', '2')}
                    title="COS2 切至 2（允許抽水）"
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
                      'COS2',
                      controls.cos2Position === '2' ? '1' : '2',
                    )
                  }
                  title={`蓄水池水位開關 COS2（目前：${controls.cos2Position === '1' ? '1 缺水' : '2 允許抽水'}，點擊旋轉切換）`}
                  aria-label={`COS2 蓄水池開關，目前位置 ${controls.cos2Position}`}
                >
                  <span className="knob-bezel">
                    <span
                      className="knob-handle"
                      style={{ transform: `rotate(${cos2AngleDeg}deg)` }}
                    >
                      <span className="knob-pointer" />
                    </span>
                  </span>
                </button>
              </div>
              <span
                className={`hw-sub-state ${controls.cos2Position === '1' ? 'is-danger-text' : ''}`}
              >
                {controls.cos2Position === '1' ? '1 缺水' : '2 允許抽水'}
              </span>
            </div>

            <EmergencyStopButton
              code="EMS"
              nameplate="緊急停止"
              subLabelNormal="EMS 1b 復歸"
              subLabelLatched="已栓鎖·點旋開"
              latched={controls.emsLatched}
              onToggle={() => onAction('SET_SWITCH', 'EMS', !controls.emsLatched)}
              highlighted={isTarget('EMS')}
              callout={renderCallout('EMS')}
              title="EMS (1b) 自鎖式緊急停止：點擊壓下栓鎖，再點擊順時針旋開解除"
            />
          </div>
        </section>

        {/* === 右區：盤內 DIN 鋁軌器具板（上軌 TECO NFB + CB1/CB2；下軌 2 組士林 S-P16 MC+TH 並排） === */}
        <section
          className="din-apparatus-panel is-q2-din"
          aria-label="01300 第二題盤內 DIN 鋁軌測試器具"
        >
          <header className="door-plate-header">
            <span className="door-plate-title">盤內 DIN 鋁軌</span>
            <span className="din-plate-sub">§7.4 輸出確認 ／ 過載測試</span>
          </header>

          {/* 上層 DIN 鋁軌：TECO 3P NFB (50AF 20AT) ＋ CB1 ＋ CB2 */}
          <div className="din-rail-row is-q2-top-rail">
            <span className="din-rail-bar" aria-hidden="true" />

            <MoldedCaseBreaker
              code="NFB"
              ratingText="3P 50AF 20AT"
              isOn={controls.nfbOn}
              onToggle={() => onAction('SET_SWITCH', 'NFB', !controls.nfbOn)}
              highlighted={isTarget('NFB')}
              callout={renderCallout('NFB')}
              title="NFB 3P 50AF 20AT 主電源斷路器（OFF → ON 觸發 PLC 冷重啟解除 §7.4 鎖定）"
            />

            <button
              type="button"
              className={`din-breaker is-1p ${controls.cb1On ? 'is-on' : 'is-off is-fault-state'} ${isTarget('CB1') ? 'hw-guide-target-ring' : ''}`}
              onClick={() => onAction('SET_SWITCH', 'CB1', !controls.cb1On)}
              title="CB1（串接 MC1 線圈）：切 OFF 模擬 PLC 有輸出但 MC1 未吸合（§7.4(1)）"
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
              className={`din-breaker is-1p ${controls.cb2On ? 'is-on' : 'is-off is-fault-state'} ${isTarget('CB2') ? 'hw-guide-target-ring' : ''}`}
              onClick={() => onAction('SET_SWITCH', 'CB2', !controls.cb2On)}
              title="CB2（串接 MC2 線圈）：切 OFF 模擬 PLC 有輸出但 MC2 未吸合（§7.4(1)）"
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

          {/* 下層 DIN 鋁軌：2 組士林 S-P16 電磁接觸器直掛 TH1 / TH2 (9A) 並排配置 */}
          <div className="din-rail-row is-lower-rail is-mcth-2col">
            <span className="din-rail-bar" aria-hidden="true" />

            <ContactorThermalStack
              mcCode="MC1"
              thCode="TH1"
              ratedAmps={9}
              motorTag="#1 泵"
              energized={loads.MC1}
              tripped={controls.th1Tripped}
              forceClosed={controls.forceMc1Closed}
              onToggleForceClosed={() =>
                onAction('SET_SWITCH', 'FORCE_MC1', !controls.forceMc1Closed)
              }
              onTripTh={() => onAction('TRIP', 'TH1')}
              onResetTh={() => onAction('RESET', 'TH1')}
              testHighlighted={isTarget('TH1_TEST')}
              testCallout={renderCallout('TH1_TEST')}
              resetHighlighted={isTarget('TH1_RESET')}
              resetCallout={renderCallout('TH1_RESET')}
              forceHighlighted={isTarget('FORCE_MC1')}
              forceCallout={renderCallout('FORCE_MC1')}
            />

            <ContactorThermalStack
              mcCode="MC2"
              thCode="TH2"
              ratedAmps={9}
              motorTag="#2 泵"
              energized={loads.MC2}
              tripped={controls.th2Tripped}
              forceClosed={controls.forceMc2Closed}
              onToggleForceClosed={() =>
                onAction('SET_SWITCH', 'FORCE_MC2', !controls.forceMc2Closed)
              }
              onTripTh={() => onAction('TRIP', 'TH2')}
              onResetTh={() => onAction('RESET', 'TH2')}
              testHighlighted={isTarget('TH2_TEST')}
              testCallout={renderCallout('TH2_TEST')}
              resetHighlighted={isTarget('TH2_RESET')}
              resetCallout={renderCallout('TH2_RESET')}
              forceHighlighted={isTarget('FORCE_MC2')}
              forceCallout={renderCallout('FORCE_MC2')}
            />
          </div>
        </section>
      </div>
    </div>
  );
}
