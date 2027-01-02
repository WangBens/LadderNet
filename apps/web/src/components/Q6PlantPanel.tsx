import type {
  PhysicalActionType,
  Q6CosPosition,
  Q6PlantSnapshot,
} from '@laddernet/core-plant';
import { IconVolume, IconVolumeOff } from '@tabler/icons-react';
import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  ContactorThermalStack,
  ThermalOverloadBlock,
} from './hardware/ContactorThermalStack.js';
import { MoldedCaseBreaker } from './hardware/MoldedCaseBreaker.js';
import {
  PanelBuzzer,
  type BuzzerVisualMode,
} from './hardware/PanelControls.js';
import { SewageTankSvg } from './SewageTankSvg.js';

interface Q6PlantPanelProps {
  snapshot: Q6PlantSnapshot;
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

type MomentaryPb = 'PB1' | 'PB2' | 'PB3' | 'PB4' | 'PB5';
const MOMENTARY_PBS: readonly MomentaryPb[] = ['PB1', 'PB2', 'PB3', 'PB4', 'PB5'];

/**
 * 01300 第六題「污水池排放控制」（01300-10802106）單屏 1:1 擬真機台操作盤：
 * - 上方：寬扁滿幅 SewageTankSvg（viewBox 1040×156，SMC 3s 進度卡＋INV 頻率表＋污水池雙泵＋PXS1–6＋JIG/FLUID 切換尺）
 * - 下左（64% 寬）：1:1 操作門板（頂排 7 孔 PL1/PL2/PL3(SV)/BZ/PL4(4)/PL5(2)/PL6(1) ＋ 底排 COS 3段 / PB1–PB5 / 紅蘑菇 PB6 EMS）
 * - 下右（36% 寬）：盤內 DIN 鋁軌（上排 NFB 3P 50AF 30AT ＋ MC1/MC2；下排並排獨立 SMC 過載 與 INV 過載 TRIP/RST）
 */
export function Q6PlantPanel({
  snapshot,
  isRunning,
  isPaused = false,
  highlightedTarget = null,
  highlightHint = null,
  minMomentaryPulseMs = 160,
  buzzerSoundEnabled,
  onToggleBuzzerSound,
  onAction,
}: Q6PlantPanelProps) {
  const { controls, loads } = snapshot;

  // 偵測 BZ 恆響（SMC/INV 過載）vs 1Hz 斷續響（S5 高水位）
  const [bzVisualMode, setBzVisualMode] = useState<BuzzerVisualMode>('SILENT');
  const prevBzRef = useRef<boolean>(loads.BZ);
  const edgeTimesRef = useRef<number[]>([]);

  const pressStartRef = useRef<Record<MomentaryPb, number>>({
    PB1: 0,
    PB2: 0,
    PB3: 0,
    PB4: 0,
    PB5: 0,
  });
  const releaseTimersRef = useRef<Record<MomentaryPb, number | null>>({
    PB1: null,
    PB2: null,
    PB3: null,
    PB4: null,
    PB5: null,
  });

  useEffect(() => {
    return () => {
      for (const k of MOMENTARY_PBS) {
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

  const cosAngleDeg =
    controls.cosPosition === '1' ? -42 : controls.cosPosition === '2' ? 42 : 0;
  const cycleCosPosition = (): Q6CosPosition =>
    controls.cosPosition === '0' ? '2' : controls.cosPosition === '2' ? '1' : '0';

  const displayedCode =
    (loads.PL4 ? 4 : 0) + (loads.PL5 ? 2 : 0) + (loads.PL6 ? 1 : 0);

  return (
    <div className={`plant-panel is-q6-panel ${isPaused ? 'is-sim-paused' : ''}`}>
      {/* 上方寬幅污水池與 SMC/INV/PXS 全景 SVG */}
      <SewageTankSvg
        snapshot={snapshot}
        highlightedTarget={highlightedTarget}
        waterCallout={renderCallout('WATER_LEVEL')}
        onAction={onAction}
      />

      {/* 下方 64:36 單屏雙欄硬體台（預留 ≥ 32px 餘裕給底部 DeviceWatchBar） */}
      <div className="plant-hardware-bay is-q6-bay">
        {/* === 左區：1:1 官方操作門板 === */}
        <section
          className="control-door-panel is-q6-door"
          aria-label="01300 第六題控制箱操作門板（1:1 官方配置）"
        >
          <span className="enclosure-screw tl" aria-hidden="true" />
          <span className="enclosure-screw tr" aria-hidden="true" />
          <span className="enclosure-screw bl" aria-hidden="true" />
          <span className="enclosure-screw br" aria-hidden="true" />

          <header className="door-plate-header is-compact">
            <div className="door-title-group">
              <span className="door-plate-title">第六題操作門板</span>
              <span className="q6-code-badge" title="PL4(4)+PL5(2)+PL6(1) 二進位水位訊息碼">
                訊息碼 {displayedCode}
              </span>
              {controls.nfbOn && controls.cosPosition === '0' && (
                <span className="q6-m8034-pill" title="COS=0 觸發 M8034 禁止全部 PLC 輸出">
                  M8034 停機封鎖
                </span>
              )}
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
                title="切換蜂鳴器瀏覽器音效（支援 S5 1Hz 斷續響與過載恆響）"
              >
                {buzzerSoundEnabled ? <IconVolume size={13} /> : <IconVolumeOff size={13} />}
                BZ 音效
              </button>
            </div>
          </header>

          {/* 門板頂排 7 孔（完全對齊講義圖 2）：PL1 / PL2 / PL3(SV) / BZ / PL4(4) / PL5(2) / PL6(1) */}
          <div className="q6-door-lamp-row" aria-label="指示燈 PL1–PL6 與警報蜂鳴器 BZ">
            {(
              [
                { code: 'PL1', title: 'M1 運轉', on: loads.PL1, tone: 'q4-green' },
                { code: 'PL2', title: 'M2 運轉', on: loads.PL2, tone: 'q4-green' },
                { code: 'PL3', title: 'SV (代替)', on: loads.PL3, tone: 'q4-amber' },
              ] as const
            ).map((lamp) => (
              <div
                key={lamp.code}
                className="door-slot q6-door-slot"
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
              nameplate="高水/過載"
              code="BZ"
              tooltip="S5 高水位 1Hz 斷續響（按 PB5 可提前停響）；SMC/INV 過載恆響至過載復歸"
            />

            {(
              [
                { code: 'PL4', title: '訊息碼 4', on: loads.PL4, tone: 'white' },
                { code: 'PL5', title: '訊息碼 2', on: loads.PL5, tone: 'white' },
                { code: 'PL6', title: '訊息碼 1', on: loads.PL6, tone: 'white' },
              ] as const
            ).map((lamp) => (
              <div
                key={lamp.code}
                className="door-slot q6-door-slot"
                title={`${lamp.code} ${lamp.title}：${lamp.on ? '亮' : '滅'}（急停／過載時三燈同步 1Hz 閃爍）`}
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
          </div>

          {/* 門板底排 7 操作件（橫排單列）：COS 3段 ＋ PB1(開始) ＋ 手動分區(PB2/PB3/PB4) ＋ PB5(復歸) ＋ PB6(EMS 紅蘑菇) */}
          <div className="q6-door-ctrl-row" aria-label="三段模式開關 COS 與按鈕 PB1–PB6">
            {/* 3 段 COS：1 手動 ｜ 0 停機 ｜ 2 自動 */}
            <div
              data-guide-target="COS"
              className={`door-slot q6-door-slot q6-cos-slot ${isTarget('COS') ? 'hw-guide-target-ring' : ''}`}
            >
              {renderCallout('COS')}
              <span className="hw-nameplate-top">手 / 停 / 自</span>
              <div className="hw-shield is-control-shield">
                <div className="cos-top-marks is-three-pos">
                  {(['1', '0', '2'] as const).map((pos) => (
                    <button
                      key={pos}
                      type="button"
                      className={`cos-mark-btn ${controls.cosPosition === pos ? 'is-selected' : ''}`}
                      onClick={() => onAction('SET_SWITCH', 'COS', pos)}
                      title={`COS 切至 ${pos}（${pos === '1' ? '手動' : pos === '0' ? '停機 M8034' : '自動'}）`}
                    >
                      {pos}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  className="hw-rotary-knob is-cos"
                  onClick={() => onAction('SET_SWITCH', 'COS', cycleCosPosition())}
                  title={`模式選擇開關 COS（目前：${controls.cosPosition === '1' ? '1 手動' : controls.cosPosition === '2' ? '2 自動' : '0 停機'}，點擊循環切換）`}
                  aria-label={`COS 三段開關，目前位置 ${controls.cosPosition}`}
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
              <span
                className={`hw-sub-state ${
                  controls.cosPosition === '2'
                    ? 'is-auto-text'
                    : controls.cosPosition === '0'
                      ? 'is-stop-text'
                      : ''
                }`}
              >
                {controls.cosPosition === '1'
                  ? '1 手動'
                  : controls.cosPosition === '2'
                    ? '2 自動'
                    : '0 停機'}
              </span>
            </div>

            {/* PB1 開始（綠） */}
            <div
              data-guide-target="PB1"
              className={`door-slot q6-door-slot ${isTarget('PB1') ? 'hw-guide-target-ring' : ''}`}
            >
              {renderCallout('PB1')}
              <span className="hw-nameplate-top">開始運轉</span>
              <div className="hw-shield is-control-shield">
                <span className="hw-shield-code">PB1</span>
                <button
                  type="button"
                  className={`hw-push-bezel is-green ${controls.pb1Pressed ? 'is-pressed' : ''}`}
                  aria-label="PB1 開始運轉按鈕"
                  aria-pressed={controls.pb1Pressed}
                  title="PB1 手動／自動開始運轉按鈕（投入 MC1 / MC2）"
                  {...makePbHandlers('PB1', controls.pb1Pressed)}
                >
                  <span className="hw-push-cap">
                    <span className="push-gloss" aria-hidden="true" />
                  </span>
                </button>
              </div>
              <span className="hw-sub-state">{controls.pb1Pressed ? '按下' : '待機'}</span>
            </div>

            {/* 手動操作專區（PB2 SV / PB3 M1 / PB4 M2） */}
            <div className="q6-manual-pb-group" aria-label="手動模式交替操作區">
              <span className="q6-manual-group-tag">手動交替（COS=1）</span>
              <div className="q6-manual-pb-cells">
                {(
                  [
                    {
                      id: 'PB2' as const,
                      label: 'SV 進水',
                      sub: '< S5',
                      tone: 'amber',
                      pressed: controls.pb2Pressed,
                      tip: 'PB2 手動 SV 電磁閥交替啟閉（須低於 S5 水位）',
                    },
                    {
                      id: 'PB3' as const,
                      label: 'M1 泵',
                      sub: '≥ S2',
                      tone: 'green',
                      pressed: controls.pb3Pressed,
                      tip: 'PB3 手動 M1 緩啟動交替啟停（須達 S2 以上）',
                    },
                    {
                      id: 'PB4' as const,
                      label: 'M2 40%',
                      sub: '≥ S3',
                      tone: 'green',
                      pressed: controls.pb4Pressed,
                      tip: 'PB4 手動 M2 變頻 40% 交替啟停（須達 S3 以上，PL2 恆亮）',
                    },
                  ] as const
                ).map((pb) => (
                  <div
                    key={pb.id}
                    data-guide-target={pb.id}
                    className={`door-slot q6-door-slot is-compact-pb ${isTarget(pb.id) ? 'hw-guide-target-ring' : ''}`}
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
                        title={pb.tip}
                        {...makePbHandlers(pb.id, pb.pressed)}
                      >
                        <span className="hw-push-cap">
                          <span className="push-gloss" aria-hidden="true" />
                        </span>
                      </button>
                    </div>
                    <span className="hw-sub-state">{pb.pressed ? '按下' : pb.sub}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* PB5 復歸／BZ 消音（藍） */}
            <div
              data-guide-target="PB5"
              className={`door-slot q6-door-slot ${isTarget('PB5') ? 'hw-guide-target-ring' : ''}`}
            >
              {renderCallout('PB5')}
              <span className="hw-nameplate-top">復歸/消音</span>
              <div className="hw-shield is-control-shield">
                <span className="hw-shield-code">PB5</span>
                <button
                  type="button"
                  className={`hw-push-bezel is-blue ${controls.pb5Pressed ? 'is-pressed' : ''}`}
                  aria-label="PB5 故障復歸與警報消音按鈕"
                  aria-pressed={controls.pb5Pressed}
                  title="PB5 故障復歸／S5 高水位 BZ 提前停響按鈕"
                  {...makePbHandlers('PB5', controls.pb5Pressed)}
                >
                  <span className="hw-push-cap">
                    <span className="push-gloss" aria-hidden="true" />
                  </span>
                </button>
              </div>
              <span className="hw-sub-state">{controls.pb5Pressed ? '按下' : '待機'}</span>
            </div>

            {/* PB6 緊急停止（黃底紅蘑菇頭自鎖保持型） */}
            <div
              data-guide-target="PB6"
              className={`door-slot q6-door-slot q6-ems-slot ${isTarget('PB6') ? 'hw-guide-target-ring' : ''}`}
            >
              {renderCallout('PB6')}
              <span className="hw-nameplate-top is-danger-plate">緊急停止</span>
              <div className="hw-emo-yellow-box is-compact-emo">
                <span className="emo-plate-label">PB6 · EMS</span>
                <button
                  type="button"
                  className={`hw-emo-mushroom ${controls.pb6EmsLatched ? 'is-latched' : ''}`}
                  aria-pressed={controls.pb6EmsLatched}
                  aria-label={`PB6 緊急停止按鈕：${controls.pb6EmsLatched ? '已鎖定' : '正常'}`}
                  title={
                    controls.pb6EmsLatched
                      ? 'PB6 緊急停止已壓下栓鎖（點擊旋轉復歸，再按 PB5 恢復）'
                      : 'PB6 緊急停止（1b NC 保持型蘑菇頭，點擊壓下全停並閃爍 PL4–PL6）'
                  }
                  onClick={() => onAction('SET_SWITCH', 'PB6', !controls.pb6EmsLatched)}
                >
                  <span className="emo-cap-top">
                    <span className="emo-arrows" aria-hidden="true">↻</span>
                  </span>
                </button>
              </div>
              <span className={`hw-sub-state ${controls.pb6EmsLatched ? 'is-danger-text' : ''}`}>
                {controls.pb6EmsLatched ? '已鎖定' : '正常'}
              </span>
            </div>
          </div>
        </section>

        {/* === 右區：盤內 DIN 鋁軌（上排 NFB ＋ 主迴路銘牌；中排寬敞雙欄 MC1/MC2；下排獨立 SMC/INV 過載） === */}
        <section
          className="din-apparatus-panel is-q6-din"
          aria-label="01300 第六題盤內 DIN 鋁軌器具"
        >
          <header className="door-plate-header is-compact">
            <span className="door-plate-title">盤內器具</span>
            <span className="din-plate-sub">NFB · MC1/MC2 · SMC/INV 雙過載</span>
          </header>

          {/* 上排：NFB 3P 50AF 30AT ＋ 主迴路驅動摘要牌 */}
          <div className="din-rail-row is-q6-nfb-rail">
            <span className="din-rail-bar" aria-hidden="true" />
            <MoldedCaseBreaker
              code="NFB"
              ratingText="3P 50AF 30AT"
              isOn={controls.nfbOn}
              onToggle={() => onAction('SET_SWITCH', 'NFB', !controls.nfbOn)}
              highlighted={isTarget('NFB')}
              callout={renderCallout('NFB')}
              title="NFB 3P 50AF 30AT 主電源斷路器（OFF → ON 觸發 PLC 冷重啟）"
              compact
            />
            <div className="q6-din-power-card" aria-label="主迴路驅動器狀態摘要">
              <div className="q6-din-power-head">
                <strong>主迴路驅動架構</strong>
                <span className={`q6-din-pwr-pill ${controls.nfbOn ? 'is-on' : 'is-off'}`}>
                  {controls.nfbOn ? '3Φ 220V ON' : '已斷電'}
                </span>
              </div>
              <div className="q6-din-power-row">
                <span>M1 緩啟動 SMC</span>
                <strong className={snapshot.m1State !== 'STOP' ? 'is-run' : ''}>
                  {snapshot.m1State === 'RUNNING'
                    ? '3HP 全速 (BYPASS)'
                    : snapshot.m1State === 'STARTING'
                      ? `3HP 緩啟動 ${Math.round(snapshot.smcProgress * 100)}%`
                      : loads.MC1
                        ? '3HP 待機受電'
                        : '3HP 停止'}
                </strong>
              </div>
              <div className="q6-din-power-row">
                <span>M2 變頻器 INV</span>
                <strong className={snapshot.m2SpeedMode !== 'STOP' ? 'is-run' : ''}>
                  {snapshot.m2SpeedMode === 'HIGH_100'
                    ? `1HP 100% (${snapshot.invActualFreqHz.toFixed(0)}Hz)`
                    : snapshot.m2SpeedMode === 'LOW_40'
                      ? `1HP 40% (${snapshot.invActualFreqHz.toFixed(0)}Hz)`
                      : loads.MC2
                        ? '1HP 待機受電'
                        : '1HP 停止'}
                </strong>
              </div>
            </div>
          </div>

          {/* 中排：寬敞 2 欄電磁接觸器 MC1 (SMC 3HP) ＋ MC2 (INV 1HP) */}
          <div className="din-rail-row is-q6-mc-rail">
            <span className="din-rail-bar" aria-hidden="true" />
            <ContactorThermalStack
              mcCode="MC1"
              motorTag="SMC 3HP"
              energized={loads.MC1}
              hideThermal
              compact
            />
            <ContactorThermalStack
              mcCode="MC2"
              motorTag="INV 1HP"
              energized={loads.MC2}
              hideThermal
              compact
            />
          </div>

          {/* 下排：並排兩顆獨立過載保護測試模組（SMC 緩啟動器過載 ＋ INV 變頻器過載） */}
          <div className="din-rail-row is-q6-ol-rail">
            <span className="din-rail-bar" aria-hidden="true" />
            <ThermalOverloadBlock
              thCode="SMC OL"
              ratingLabel="3HP"
              targetIdPrefix="SMC_OL"
              motorTag="緩啟動器"
              tripped={controls.smcOverload}
              onTripTh={() => onAction('TRIP', 'SMC_OL')}
              onResetTh={() => onAction('RESET', 'SMC_OL')}
              testHighlighted={isTarget('SMC_OL_TEST')}
              testCallout={renderCallout('SMC_OL_TEST')}
              resetHighlighted={isTarget('SMC_OL_RESET')}
              resetCallout={renderCallout('SMC_OL_RESET')}
              compact
            />
            <ThermalOverloadBlock
              thCode="INV OL"
              ratingLabel="0.75kW"
              targetIdPrefix="INV_OL"
              motorTag="變頻器"
              tripped={controls.invOverload}
              onTripTh={() => onAction('TRIP', 'INV_OL')}
              onResetTh={() => onAction('RESET', 'INV_OL')}
              testHighlighted={isTarget('INV_OL_TEST')}
              testCallout={renderCallout('INV_OL_TEST')}
              resetHighlighted={isTarget('INV_OL_RESET')}
              resetCallout={renderCallout('INV_OL_RESET')}
              compact
            />
          </div>
        </section>
      </div>
    </div>
  );
}
