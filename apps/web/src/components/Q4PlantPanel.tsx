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
import { PowderWeighingSvg } from './PowderWeighingSvg.js';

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

/** COS4 由左到右對齊官方圖面：1 手動 ｜ 0 BZ停 ｜ 2 自動 */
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

/**
 * 01300 第四題「粉料秤重控制系統」單屏免捲動 1:1 擬真機台操作台（Phase 6.2）：
 * - 上方：滿幅粉料儲料桶／下料馬達／計量桶／出料氣壓缸動態 SVG；
 * - 下左（操作門板）：上排左圖 4-7 7" HMI、上排右 PL1–3/BZ ＋ 4 位指撥 DSW ＋ 荷重元 VR；
 *   下排收斂三聯料位 LT1–3 ＋ COS4 ＋ COS5(LS-G) ＋ 自復按鈕 PB1–3 ＋ 黃底紅蘑菇頭 PB4(EMS)；
 * - 下右（盤內 DIN 鋁軌）：TECO 3P NFB ＋ 斷電 3s/10s 實測快捷鈕、MC1+TH(15A) 與 MC2、FBs-1HLC5 模組卡。
 */
export function Q4PlantPanel({
  snapshot,
  plcMemory,
  commChannel,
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

  const [bzVisualMode, setBzVisualMode] = useState<BuzzerVisualMode>('SILENT');
  const prevBzRef = useRef<boolean>(loads.BZ);
  const edgeTimesRef = useRef<number[]>([]);
  const pressStartRef = useRef<Record<string, number>>({});
  const releaseTimersRef = useRef<Record<string, number | null>>({});

  useEffect(() => {
    const timers = releaseTimersRef.current;
    return () => {
      for (const k of Object.keys(timers)) {
        const id = timers[k];
        if (id !== null && id !== undefined) window.clearTimeout(id);
      }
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

  const isTarget = (id: string) => highlightedTarget === id;
  const renderCallout = (id: string) =>
    highlightedTarget === id && highlightHint ? (
      <span className="hw-guide-callout" role="status">
        {highlightHint}
      </span>
    ) : null;

  const schedulePbRelease = (targetId: 'PB1' | 'PB2' | 'PB3') => {
    const start = pressStartRef.current[targetId] ?? 0;
    const elapsed = performance.now() - start;
    const remaining = Math.max(0, minMomentaryPulseMs - elapsed);
    const existing = releaseTimersRef.current[targetId];
    if (existing !== null && existing !== undefined) {
      window.clearTimeout(existing);
      releaseTimersRef.current[targetId] = null;
    }
    if (remaining <= 10) {
      onAction('RELEASE', targetId);
    } else {
      releaseTimersRef.current[targetId] = window.setTimeout(() => {
        releaseTimersRef.current[targetId] = null;
        onAction('RELEASE', targetId);
      }, remaining);
    }
  };

  const makePbHandlers = (targetId: 'PB1' | 'PB2' | 'PB3', pressed: boolean) => ({
    onPointerDown: (e: ReactPointerEvent<HTMLButtonElement>) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      e.preventDefault();
      const existing = releaseTimersRef.current[targetId];
      if (existing !== null && existing !== undefined) {
        window.clearTimeout(existing);
        releaseTimersRef.current[targetId] = null;
      }
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // ignore synthetic capture error
      }
      pressStartRef.current[targetId] = performance.now();
      if (!pressed) onAction('PRESS', targetId);
    },
    onPointerUp: (e: ReactPointerEvent<HTMLButtonElement>) => {
      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {
        // ignore
      }
      schedulePbRelease(targetId);
    },
    onPointerCancel: () => {
      if (pressed) schedulePbRelease(targetId);
    },
    onLostPointerCapture: () => {
      if (pressed) schedulePbRelease(targetId);
    },
    onBlur: () => {
      if (pressed) schedulePbRelease(targetId);
    },
  });

  const cos4Cur =
    COS4_OPTIONS.find((o) => o.pos === controls.cos4Position) ?? COS4_OPTIONS[0]!;
  const cycleCos4 = () => {
    const idx = COS4_OPTIONS.findIndex((o) => o.pos === controls.cos4Position);
    const next = COS4_OPTIONS[(idx + 1) % COS4_OPTIONS.length]!;
    onAction('SET_SWITCH', 'COS4', next.pos);
  };

  // 邊界防呆 #4：斷電 3s / 10s 實測快捷鈕在 NFB OFF 或 STOP 狀態下停用防誤觸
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

  const rs485Ok = Boolean(
    commChannel?.rs485Connected &&
      !commChannel?.polarityReversed &&
      !commChannel?.rs485Shorted,
  );

  return (
    <div className={`plant-panel is-q4-panel ${isPaused ? 'is-sim-paused' : ''}`}>
      {/* 上方滿幅粉料秤重動態機構 SVG */}
      <PowderWeighingSvg snapshot={snapshot} plcMemory={plcMemory} />

      {/* 下方雙欄單屏操作台（約 65:35）：左操作門板、右盤內 DIN 鋁軌與稱重模組 */}
      <div className="plant-hardware-bay is-q4-bay">
        {/* === 左區：第四題操作門板 === */}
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

          {/* 上區：左側圖 4-7 7" HMI ｜ 右側 PL1–3/BZ ＋ 4 位指撥 DSW ＋ 荷重元 VR */}
          <div className="q4-door-upper-grid">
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

            <div className="q4-door-right-deck">
              {/* 指示燈 PL1–PL3 與蜂鳴器 BZ */}
              <div className="q4-lamps-bz-row" aria-label="門板指示燈 PL1–PL3 與警報蜂鳴器 BZ">
                {(
                  [
                    { code: 'PL1', title: '下料中', on: loads.PL1, tone: 'green' },
                    { code: 'PL2', title: '出料中', on: loads.PL2, tone: 'amber' },
                    { code: 'PL3', title: '警報', on: loads.PL3, tone: 'red' },
                  ] as const
                ).map((lamp) => (
                  <div key={lamp.code} className="q4-lamp-slot">
                    <span className="q4-lamp-title">{lamp.title}</span>
                    <span
                      className={`q4-pilot-lens tone-${lamp.tone} ${lamp.on ? 'is-lit' : ''}`}
                      title={`${lamp.code} ${lamp.title}：${lamp.on ? '亮' : '滅'}`}
                    >
                      {lamp.code}
                    </span>
                  </div>
                ))}

                <div className="q4-bz-compact-wrap">
                  <PanelBuzzer
                    sounding={loads.BZ}
                    mode={bzVisualMode}
                    nameplate="警報"
                    code="BZ"
                    tooltip="EMS 0.5s 斷續響（COS4=0 消音亮 PL3）；TH 過載恆響至復歸"
                  />
                </div>
              </div>

              {/* 4 位 BCD 指撥開關 DSW ＋ 荷重元 VR 模擬器 */}
              <div className="q4-dsw-vr-row">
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
            </div>
          </div>

          {/* 底排（收斂分區防擠壓）：三聯料位 LT1–3 ｜ COS4 ｜ COS5 (LS-G) ｜ PB1–3 ｜ PB4 (EMS) */}
          <div className="q4-door-bottom-strip" aria-label="第四題實體開關與按鈕操作排">
            {/* 緊湊三聯料位開關群組 LT1 / LT2 / LT3 */}
            <div
              className={`q4-level-bank ${
                isTarget('LT1') || isTarget('LT2') || isTarget('LT3')
                  ? 'hw-guide-target-ring'
                  : ''
              }`}
              role="group"
              aria-label="儲料桶三段位準偵測器 COS1–COS3"
            >
              {renderCallout('LT1') ?? renderCallout('LT2') ?? renderCallout('LT3')}
              <span className="q4-bank-head">料位偵測 (1滿/2空)</span>
              <div className="q4-level-grid">
                {(
                  [
                    { id: 'LT1', sub: '20%', full: controls.lt1Full },
                    { id: 'LT2', sub: '12%', full: controls.lt2Full },
                    { id: 'LT3', sub: '6%', full: controls.lt3Full },
                  ] as const
                ).map((lt) => (
                  <button
                    key={lt.id}
                    type="button"
                    className={`q4-level-toggle ${lt.full ? 'is-full' : 'is-empty'} ${isTarget(lt.id) ? 'is-hl-pill' : ''}`}
                    onClick={() => onAction('SET_SWITCH', lt.id, !lt.full)}
                    title={`${lt.id}（切 1=滿位 ON / 切 2=空位 OFF，點擊切換）`}
                    aria-pressed={lt.full}
                  >
                    <strong>{lt.id}</strong>
                    <span>{lt.full ? '1滿' : '2空'}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* COS4 三段模式旋鈕（1手動 / 0BZ停 / 2自動） */}
            <div className={`door-slot q4-ctrl-slot ${isTarget('COS4') ? 'hw-guide-target-ring' : ''}`}>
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

            {/* COS5 / LS-G 閘門限位（預設自動機械連動，可點切換強制模擬未關妥） */}
            <div className={`door-slot q4-ctrl-slot ${isTarget('COS5') ? 'hw-guide-target-ring' : ''}`}>
              {renderCallout('COS5')}
              <span className="hw-nameplate-top">限位 LS-G</span>
              <button
                type="button"
                className={`q4-lsg-btn ${lsGMode === 'OPEN' ? 'is-forced-open' : snapshot.gateClosed ? 'is-closed' : 'is-open'}`}
                onClick={toggleLsGOverride}
                title="LS-G (COS5)：預設自動隨 MC2 連動；點擊可強制模擬閘門未關妥以測試連鎖保護"
              >
                <strong>{lsGMode === 'OPEN' ? '強制未關' : '連動中'}</strong>
                <span>{snapshot.gateClosed ? '已關妥' : '未關妥'}</span>
              </button>
              <span className="hw-sub-state">
                {lsGMode === 'OPEN' ? '點恢復連動' : '點測未關妥'}
              </span>
            </div>

            {/* PB1 / PB2 / PB3 自復按鈕群組 */}
            <div className="q4-pb-cluster" role="group" aria-label="PB1 自動 / PB2 手動計量 / PB3 手動出料">
              {(
                [
                  { id: 'PB1' as const, label: '自動', tone: 'green', pressed: controls.pb1Pressed },
                  { id: 'PB2' as const, label: '手下料', tone: 'blue', pressed: controls.pb2Pressed },
                  { id: 'PB3' as const, label: '手出料', tone: 'amber', pressed: controls.pb3Pressed },
                ] as const
              ).map((pb) => (
                <div
                  key={pb.id}
                  className={`q4-pb-slot ${isTarget(pb.id) ? 'hw-guide-target-ring' : ''}`}
                >
                  {renderCallout(pb.id)}
                  <span className="hw-nameplate-top">{pb.label}</span>
                  <button
                    type="button"
                    className={`q4-push-btn tone-${pb.tone} ${pb.pressed ? 'is-pressed' : ''}`}
                    aria-pressed={pb.pressed}
                    title={`${pb.id} ${pb.label}按鈕（自復式，按住觸發）`}
                    {...makePbHandlers(pb.id, pb.pressed)}
                  >
                    <span>{pb.id}</span>
                  </button>
                </div>
              ))}
            </div>

            {/* PB4 緊急停止（共用黃底紅凸面蘑菇頭） */}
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
        </section>

        {/* === 右區：盤內 DIN 鋁軌（頂排 NFB ＋ FBs-1HLC5；下排對稱左 MC1+TH 15A、右 MC2＋斷電 3s/10s） === */}
        <section
          className="din-apparatus-panel is-q4-din"
          aria-label="01300 第四題盤內 DIN 鋁軌與稱重模組"
        >
          <header className="door-plate-header is-compact">
            <span className="door-plate-title">盤內器具與稱重模組</span>
            <span className="din-plate-sub">FX3U-32MR · FBs-1HLC5</span>
          </header>

          {/* 頂排：立體 NFB（左）＋ 精簡 FATEK FBs-1HLC5 通訊狀態卡（右） */}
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

            <div
              className={`q4-hlc-card ${
                commChannel?.modulePowered && rs485Ok ? 'is-ready' : ''
              }`}
              aria-label="永宏 FBs-1HLC5 稱重模組即時資訊"
            >
              <div className="q4-hlc-head">
                <strong>FATEK FBs-1HLC5</strong>
                <span
                  className={`sde-pwr-pill ${
                    commChannel?.modulePowered && rs485Ok ? 'on' : ''
                  }`}
                >
                  {commChannel?.modulePowered && rs485Ok ? 'Modbus OK' : 'CH2 待檢'}
                </span>
              </div>
              <div className="q4-hlc-metrics">
                <span>
                  24V：<strong>{commChannel?.modulePowered ? 'OK' : 'OFF'}</strong>
                </span>
                <span>
                  RS-485：
                  <strong>
                    {commChannel?.polarityReversed
                      ? '反接'
                      : rs485Ok
                        ? 'OK'
                        : '未接'}
                  </strong>
                </span>
                <span>St.1 · 19200</span>
                <span className="q4-hlc-raw">42307 = {snapshot.loadCellRaw}</span>
              </div>
            </div>
          </div>

          {/* 下排（對稱雙欄，嚴格對齊真實電氣歸屬）：左 MC1 + TH 15A（僅保護 M1）；右 獨立 MC2 ＋ 斷電 3s/10s 快捷組 */}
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

            <div className="q4-din-col is-mc2-outage-col">
              <ContactorThermalStack
                mcCode="MC2"
                motorTag="出料氣壓缸"
                energized={loads.MC2}
                hideThermal
                compact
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
          </div>
        </section>
      </div>
    </div>
  );
}
