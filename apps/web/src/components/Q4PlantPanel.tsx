import type {
  PhysicalActionType,
  Q4Cos4Position,
  Q4PlantSnapshot,
} from '@laddernet/core-plant';
import type {
  HmiRuntimeSnapshot,
  HmiScreenConfig,
  PlcMemory,
} from '@laddernet/core-plc';
import type { CommWiringStatus } from '@laddernet/core-wiring';
import { IconBoltOff, IconVolume, IconVolumeOff } from '@tabler/icons-react';
import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { PowderWeighingSvg } from './PowderWeighingSvg.js';
import { ContactorThermalStack } from './hardware/ContactorThermalStack.js';
import { LoadCellVrKnob } from './hardware/LoadCellVrKnob.js';
import { MoldedCaseBreaker } from './hardware/MoldedCaseBreaker.js';
import {
  EmergencyStopButton,
  PanelBuzzer,
  type BuzzerVisualMode,
} from './hardware/PanelControls.js';
import { ThumbwheelSwitch } from './hardware/ThumbwheelSwitch.js';
import { HmiLiveScreen } from './hmi/HmiLiveScreen.js';

interface Q4PlantPanelProps {
  snapshot: Q4PlantSnapshot;
  plcMemory: PlcMemory | null;
  commChannel?: CommWiringStatus;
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

const COS4_OPTIONS: ReadonlyArray<{
  pos: Q4Cos4Position;
  angleDeg: number;
  short: string;
  label: string;
}> = [
  { pos: '1', angleDeg: -45, short: '1', label: '手動' },
  { pos: '0', angleDeg: 0, short: '0', label: 'BZ停' },
  { pos: '2', angleDeg: 45, short: '2', label: '自動' },
];

type MomentaryPb = 'PB1' | 'PB2' | 'PB3';

/**
 * 01300 第四題「粉料秤重控制系統」單屏 1:1 擬真機台操作台（Phase 6.2.2 / 7.1）：
 * - 上方飽滿寬幅粉料秤重 SVG 動畫（儲料桶 LT1–3 / M1 下料 / 計量桶 / 氣壓缸 MC2 / LS-G / 讀數卡）；
 * - 下左控制箱門板（~72% 寬）：
 *   * 左半：大尺寸圖 4-7 7" 內建 HMI ＋ 正下方置中橫排 3 顆料位開關 COS1(LT1) / COS2(LT2) / COS3(LT3)；
 *   * 右半：4 列寬敞立體工業元件（PL1–3＋BZ / 指撥 DSW＋旋轉 VR / COS4 模式＋COS5 LS-G / PB1–3＋PB4）；
 * - 下右盤內 DIN 鋁軌（~28% 寬）：頂排 NFB ＋ 斷電 3s/10s，底排左 MC1+TH 15A、右獨立 MC2。
 */
export function Q4PlantPanel({
  snapshot,
  plcMemory,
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
}: Q4PlantPanelProps) {
  const { controls, loads } = snapshot;

  // 蜂鳴器動態視覺判定（EMS 0.5s 斷續響 vs TH 過載連續恆響）
  const [bzVisualMode, setBzVisualMode] = useState<BuzzerVisualMode>('SILENT');
  const bzChangesRef = useRef<number[]>([]);
  const prevBzRef = useRef<boolean>(false);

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
    if (!isRunning) {
      bzChangesRef.current = [];
      prevBzRef.current = false;
      setBzVisualMode('SILENT');
      return;
    }
    const now = performance.now();
    if (loads.BZ !== prevBzRef.current) {
      prevBzRef.current = loads.BZ;
      bzChangesRef.current.push(now);
    }
    bzChangesRef.current = bzChangesRef.current.filter((t) => now - t <= 2200);
    if (bzChangesRef.current.length >= 2) {
      setBzVisualMode('INTERMITTENT');
    } else if (loads.BZ) {
      setBzVisualMode('STEADY');
    } else {
      setBzVisualMode('SILENT');
    }
  }, [isRunning, loads.BZ]);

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

  const cos4Cur =
    COS4_OPTIONS.find((o) => o.pos === controls.cos4Position) ?? COS4_OPTIONS[0]!;
  const cycleCos4 = () => {
    const idx = COS4_OPTIONS.findIndex((o) => o.pos === controls.cos4Position);
    const next = COS4_OPTIONS[(idx + 1) % COS4_OPTIONS.length]!;
    onAction('SET_SWITCH', 'COS4', next.pos);
  };

  // 斷電 3s / 10s 實測快捷鈕在 NFB OFF 或 STOP 狀態下停用防誤觸
  const outageBtnsDisabled = !isRunning || !controls.nfbOn;

  const lsGMode: 'AUTO' | 'OPEN' =
    controls.forceLsGClosed === false ? 'OPEN' : 'AUTO';
  const toggleLsGOverride = () => {
    if (lsGMode === 'AUTO') {
      onAction('SET_SWITCH', 'FORCE_LS_G', false);
    } else {
      onAction('SET_SWITCH', 'FORCE_LS_G', 'AUTO');
    }
  };

  return (
    <div className={`plant-panel is-q4-panel ${isPaused ? 'is-sim-paused' : ''}`}>
      {/* 上方飽滿寬幅粉料秤重動態機構 SVG */}
      <PowderWeighingSvg snapshot={snapshot} plcMemory={plcMemory} />

      {/* 下方 72:28 雙欄單屏操作台：左第四題操作門板、右精簡盤內器具 */}
      <div className="plant-hardware-bay is-q4-bay">
        {/* === 左區：第四題操作門板（左大尺寸圖 4-7 HMI，右 4 列整齊立體實體元件） === */}
        <section
          className="control-door-panel is-q4-door"
          aria-label="01300 第四題控制箱門板"
        >
          <span className="enclosure-screw tl" aria-hidden="true" />
          <span className="enclosure-screw tr" aria-hidden="true" />
          <span className="enclosure-screw bl" aria-hidden="true" />
          <span className="enclosure-screw br" aria-hidden="true" />

          <header className="door-plate-header is-compact">
            <div className="door-title-group">
              <span className="door-plate-title">第四題操作門板</span>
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

          {/* 門板雙半區：左 圖 4-7 7" HMI ＋ 正下方 COS1–3 (LT1–3) ｜ 右 4 列寬敞立體工業元件 */}
          <div className="q4-door-main-split">
            {/* 左半區：大尺寸圖 4-7 7" HMI ＋ 正下方置中橫排 COS1(LT1) / COS2(LT2) / COS3(LT3) */}
            <div className="q4-door-left-col">
              <div className="q4-hmi-bay">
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

              <div className="q4-hmi-lt-row" aria-label="儲料桶三段料位旋轉開關 COS1–COS3 (LT1–LT3)">
                {(
                  [
                    { id: 'LT1', cos: 'COS1', label: '高位 LT1', full: controls.lt1Full },
                    { id: 'LT2', cos: 'COS2', label: '中位 LT2', full: controls.lt2Full },
                    { id: 'LT3', cos: 'COS3', label: '低位 LT3', full: controls.lt3Full },
                  ] as const
                ).map((lt) => (
                  <div
                    key={lt.id}
                    data-guide-target={lt.id}
                    className={`door-slot q4-rotary-slot ${isTarget(lt.id) ? 'hw-guide-target-ring' : ''}`}
                  >
                    {renderCallout(lt.id)}
                    <span className="hw-nameplate-top">{lt.label}</span>
                    <div className="hw-shield is-control-shield">
                      <div className="cos-top-marks">
                        <button
                          type="button"
                          className={`cos-mark-btn ${lt.full ? 'is-selected' : ''}`}
                          onClick={() => onAction('SET_SWITCH', lt.id, true)}
                          title={`${lt.cos} (${lt.id}) 切至 1（滿位）`}
                        >
                          1
                        </button>
                        <span className="hw-shield-code">{lt.cos}</span>
                        <button
                          type="button"
                          className={`cos-mark-btn ${!lt.full ? 'is-selected' : ''}`}
                          onClick={() => onAction('SET_SWITCH', lt.id, false)}
                          title={`${lt.cos} (${lt.id}) 切至 2（空位）`}
                        >
                          2
                        </button>
                      </div>
                      <button
                        type="button"
                        className="hw-rotary-knob is-cos"
                        onClick={() => onAction('SET_SWITCH', lt.id, !lt.full)}
                        title={`${lt.cos} (${lt.id})：目前 ${lt.full ? '1 滿位' : '2 空位'}（點擊旋轉切換）`}
                        aria-label={`${lt.id} 位準開關，目前 ${lt.full ? '1 滿位' : '2 空位'}`}
                      >
                        <span className="knob-bezel">
                          <span
                            className="knob-handle"
                            style={{ transform: `rotate(${lt.full ? -40 : 40}deg)` }}
                          >
                            <span className="knob-pointer" />
                          </span>
                        </span>
                      </button>
                    </div>
                    <span className={`hw-sub-state ${lt.full ? 'is-ok-text' : 'is-danger-text'}`}>
                      {lt.full ? '1 滿' : '2 空'}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* 右半區：4 列寬敞立體工業元件網格 */}
            <div className="q4-door-controls-stack">
              {/* 第 1 列：30φ 菲涅耳金屬環指示燈 PL1–PL3 ＋ 共用擬真百葉孔 BZ */}
              <div className="q4-row-lamps" aria-label="第 1 列：指示燈 PL1–PL3 與警報蜂鳴器 BZ">
                {(
                  [
                    { code: 'PL1', title: '下料中', on: loads.PL1, tone: 'q4-green' },
                    { code: 'PL2', title: '出料中', on: loads.PL2, tone: 'q4-amber' },
                    { code: 'PL3', title: '警報', on: loads.PL3, tone: 'q4-red' },
                  ] as const
                ).map((lamp) => (
                  <div
                    key={lamp.code}
                    className="door-slot q4-grid-slot"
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
                  nameplate="警報"
                  code="BZ"
                  tooltip="EMS 0.5s 斷續響（COS4=0 消音亮 PL3）；TH 過載恆響至復歸"
                />
              </div>

              {/* 第 2 列：數值輸入（純 4 位立體 BCD 指撥 DSW ＋ 純多圈旋轉輪盤 VR） */}
              <div className="q4-row-numeric" aria-label="第 2 列：4 位指撥開關 DSW 與荷重元 VR 旋鈕">
                <ThumbwheelSwitch
                  value={controls.dswValue}
                  highlighted={isTarget('DSW')}
                  callout={renderCallout('DSW')}
                  onChange={(nextVal) => onAction('SET_DSW', 'DSW', nextVal)}
                />
                <LoadCellVrKnob
                  weightKg={snapshot.weightKg}
                  vrTurns={snapshot.vrTurns}
                  highlighted={isTarget('VR')}
                  callout={renderCallout('VR')}
                  onChangeWeightKg={(nextKg) => onAction('SET_WEIGHT', 'WEIGHT_KG', nextKg)}
                />
              </div>

              {/* 第 3 列：寬敞雙欄旋轉開關（COS4 模式 1/0/2 ＋ COS5/LS-G 閘門限位） */}
              <div className="q4-row-rotaries is-two-col" aria-label="第 3 列：模式切換 COS4 與限位開關 COS5 (LS-G)">
                {/* COS4 三段模式旋鈕（1手動 / 0BZ停 / 2自動） */}
                <div
                  data-guide-target="COS4"
                  className={`door-slot q4-rotary-slot ${isTarget('COS4') ? 'hw-guide-target-ring' : ''}`}
                >
                  {renderCallout('COS4')}
                  <span className="hw-nameplate-top">模式 COS4</span>
                  <div className="hw-shield is-control-shield">
                    <div className="cos3-top-marks" role="group" aria-label="COS4 三段選擇">
                      {COS4_OPTIONS.map((opt) => (
                        <button
                          key={opt.pos}
                          type="button"
                          className={`cos-mark-btn ${controls.cos4Position === opt.pos ? 'is-selected' : ''}`}
                          onClick={() => onAction('SET_SWITCH', 'COS4', opt.pos)}
                          title={`COS4 切至 ${opt.short}（${opt.label}）`}
                        >
                          {opt.short}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      className="hw-rotary-knob is-cos"
                      onClick={cycleCos4}
                      title={`COS4：目前 ${cos4Cur.short} ${cos4Cur.label}（點擊旋轉切換）`}
                      aria-label={`COS4 模式開關，目前 ${cos4Cur.short} ${cos4Cur.label}`}
                    >
                      <span className="knob-bezel">
                        <span
                          className="knob-handle"
                          style={{ transform: `rotate(${cos4Cur.angleDeg}deg)` }}
                        >
                          <span className="knob-pointer" />
                        </span>
                      </span>
                    </button>
                  </div>
                  <span className="hw-sub-state">
                    {cos4Cur.short} {cos4Cur.label}
                  </span>
                </div>

                {/* COS5 / LS-G 閘門限位立體旋轉開關（預設自動機械連動，可點切換手動覆寫未關妥） */}
                <div
                  data-guide-target="COS5"
                  className={`door-slot q4-rotary-slot ${isTarget('COS5') ? 'hw-guide-target-ring' : ''}`}
                >
                  {renderCallout('COS5')}
                  <span className="hw-nameplate-top">限位 LS-G</span>
                  <div className="hw-shield is-control-shield">
                    <div className="cos-top-marks">
                      <button
                        type="button"
                        className={`cos-mark-btn ${snapshot.gateClosed ? 'is-selected' : ''}`}
                        onClick={() => onAction('SET_SWITCH', 'FORCE_LS_G', 'AUTO')}
                        title="恢復自動連動（閘門關閉即動作）"
                      >
                        1
                      </button>
                      <span className="hw-shield-code">COS5</span>
                      <button
                        type="button"
                        className={`cos-mark-btn ${!snapshot.gateClosed ? 'is-selected' : ''}`}
                        onClick={() => onAction('SET_SWITCH', 'FORCE_LS_G', false)}
                        title="強制模擬閘門未關妥以測試連鎖保護"
                      >
                        2
                      </button>
                    </div>
                    <button
                      type="button"
                      className="hw-rotary-knob is-cos"
                      onClick={toggleLsGOverride}
                      title="COS5 (LS-G)：預設自動隨 MC2 連動；點擊旋轉切換「自動連動 / 手動覆寫未關妥」"
                      aria-label={`COS5 閘門限位開關，目前${snapshot.gateClosed ? '已關妥' : '未關妥'}`}
                    >
                      <span className="knob-bezel">
                        <span
                          className="knob-handle"
                          style={{ transform: `rotate(${snapshot.gateClosed ? -40 : 40}deg)` }}
                        >
                          <span className="knob-pointer" />
                        </span>
                      </span>
                    </button>
                  </div>
                  <span
                    className={`hw-sub-state q4-lsg-micro ${
                      lsGMode === 'OPEN' ? 'is-danger-text' : 'is-ok-text'
                    }`}
                  >
                    {lsGMode === 'OPEN' ? '手動覆寫' : '自動連動'}
                  </span>
                </div>
              </div>

              {/* 第 4 列：30φ 立體金屬環押扣 PB1–PB3 ＋ 共用黃底紅蘑菇頭 PB4 (EMS 1b) */}
              <div className="q4-row-buttons" aria-label="第 4 列：PB1–PB3 立體按鈕與 PB4 緊急停止">
                {(
                  [
                    { id: 'PB1' as const, label: '自動', tone: 'green', pressed: controls.pb1Pressed },
                    { id: 'PB2' as const, label: '手下料', tone: 'blue', pressed: controls.pb2Pressed },
                    { id: 'PB3' as const, label: '手出料', tone: 'amber', pressed: controls.pb3Pressed },
                  ] as const
                ).map((pb) => (
                  <div
                    key={pb.id}
                    data-guide-target={pb.id}
                    className={`door-slot q4-grid-slot ${isTarget(pb.id) ? 'hw-guide-target-ring' : ''}`}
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
                        title={`${pb.id} ${pb.label}按鈕（自復式，按住觸發）`}
                        {...makePbHandlers(pb.id, pb.pressed)}
                      >
                        <span className="hw-push-cap">
                          <span className="push-gloss" aria-hidden="true" />
                        </span>
                      </button>
                    </div>
                  </div>
                ))}

                <EmergencyStopButton
                  code="PB4"
                  nameplate="緊急停止"
                  subLabelNormal="1b 復歸"
                  subLabelLatched="已栓鎖"
                  latched={controls.pb4EmsLatched}
                  onToggle={() =>
                    onAction(controls.pb4EmsLatched ? 'RELEASE' : 'PRESS', 'PB4')
                  }
                  highlighted={isTarget('PB4')}
                  callout={renderCallout('PB4')}
                  title="PB4 (EMS 1b) 緊急停止：壓下即停機且 BZ 0.5s 斷續響，切 COS4=0 消音亮 PL3"
                />
              </div>
            </div>
          </div>
        </section>

        {/* === 右區：精簡盤內器具（移除 FBs-1HLC5 卡片；頂排 NFB ＋ 斷電 3s/10s；底排左 MC1+TH 15A、右獨立 MC2） === */}
        <section
          className="din-apparatus-panel is-q4-din"
          aria-label="01300 第四題盤內 DIN 鋁軌器具"
        >
          <header className="door-plate-header is-compact">
            <span className="door-plate-title">盤內器具</span>
            <span className="din-plate-sub">FX3U-32MR</span>
          </header>

          {/* 頂排：立體 NFB（左）＋ 精簡斷電 3s / 10s 實測快捷組（右） */}
          <div className="din-rail-row is-q4-top-rail">
            <span className="din-rail-bar" aria-hidden="true" />
            <MoldedCaseBreaker
              code="NFB"
              ratingText="3P 50AF 50AT"
              isOn={controls.nfbOn}
              onToggle={() => onAction('SET_SWITCH', 'NFB', !controls.nfbOn)}
              highlighted={isTarget('NFB')}
              callout={renderCallout('NFB')}
              title="NFB 3P 50AF 50AT 主電源斷路器"
            />

            <div className="q4-outage-box" aria-label="項次伍 出料中斷電保持實測快捷鈕">
              <div className="q4-outage-head">
                <IconBoltOff size={12} />
                <span>項次 伍 · 斷電測試</span>
              </div>
              <div className={`q4-outage-slot ${isTarget('OUTAGE_3S') ? 'hw-guide-target-ring' : ''}`}>
                {renderCallout('OUTAGE_3S')}
                <button
                  type="button"
                  className="q4-outage-btn is-short"
                  disabled={outageBtnsDisabled}
                  onClick={() => onAction('POWER_CYCLE_OUTAGE', 'NFB', 3000)}
                  title={
                    outageBtnsDisabled
                      ? '須先啟動 RUN 且 NFB ON 才可執行斷電測試'
                      : '模擬停電 3 秒後復電（≤5s 應自動續排至歸零關門）'
                  }
                >
                  斷電 3s 復電
                  <small>≤5s 自動續排</small>
                </button>
              </div>
              <div className={`q4-outage-slot ${isTarget('OUTAGE_10S') ? 'hw-guide-target-ring' : ''}`}>
                {renderCallout('OUTAGE_10S')}
                <button
                  type="button"
                  className="q4-outage-btn is-long"
                  disabled={outageBtnsDisabled}
                  onClick={() => onAction('POWER_CYCLE_OUTAGE', 'NFB', 10000)}
                  title={
                    outageBtnsDisabled
                      ? '須先啟動 RUN 且 NFB ON 才可執行斷電測試'
                      : '模擬停電 10 秒後復電（>5s 鎖定須按 PB3 清料＋5s 關門）'
                  }
                >
                  斷電 10s 復電
                  <small>&gt;5s 鎖定待 PB3</small>
                </button>
              </div>
            </div>
          </div>

          {/* 底排對稱雙欄：左直立 MC1 + TH 15A（僅保護 M1）；右獨立 MC2（hideThermal） */}
          <div className="din-rail-row is-lower-rail is-q4-mcth-row">
            <span className="din-rail-bar" aria-hidden="true" />
            <div className="q4-din-col">
              <ContactorThermalStack
                mcCode="MC1"
                thCode="TH"
                ratedAmps={15}
                motorTag="M1 下料"
                energized={loads.MC1}
                tripped={controls.thTripped}
                compact
                onTripTh={() => onAction('TRIP', 'TH')}
                onResetTh={() => onAction('RESET', 'TH')}
                testHighlighted={isTarget('TH_TEST')}
                testCallout={renderCallout('TH_TEST')}
                resetHighlighted={isTarget('TH_RESET')}
                resetCallout={renderCallout('TH_RESET')}
              />
            </div>

            <div className="q4-din-col">
              <ContactorThermalStack
                mcCode="MC2"
                motorTag="出料氣壓缸"
                energized={loads.MC2}
                hideThermal
                compact
              />
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
