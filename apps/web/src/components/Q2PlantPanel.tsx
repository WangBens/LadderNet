import type {
  AmmeterSelector,
  PhysicalActionType,
  Q2PlantSnapshot,
  VoltmeterSelector,
} from '@laddernet/core-plant';
import type { HmiRuntimeSnapshot, HmiScreenConfig } from '@laddernet/core-plc';
import { IconVolume, IconVolumeOff } from '@tabler/icons-react';
import { useEffect, useRef, useState } from 'react';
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
    value?: string | boolean,
  ) => void;
}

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

const AS_OPTIONS: ReadonlyArray<{
  value: AmmeterSelector;
  angleDeg: number;
  label: string;
}> = [
  { value: 'OFF', angleDeg: -56, label: 'OFF' },
  { value: 'R', angleDeg: -19, label: 'R' },
  { value: 'S', angleDeg: 19, label: 'S' },
  { value: 'T', angleDeg: 56, label: 'T' },
];

type BuzzerVisualMode = 'SILENT' | 'STEADY' | 'INTERMITTENT';

/**
 * 01300 第二題「兩部抽水機控制」1:1 擬真機台操作盤：
 * - 上方：滿幅蓄水池／雙泵／高架水塔動畫與水位控制列；
 * - 下左：控制箱門板（VM/VS 電壓表、AM/AS 25/5A 電流表、內嵌 7 吋觸控 HMI、實體 BZ / EMS / COS2）；
 * - 下右：盤內 DIN 鋁軌（NFB、CB1/CB2 輸出確認測試開關、MC1+TH1 與 MC2+TH2 含強制吸合異常模擬）。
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

  const activeVsIdx = Math.max(
    0,
    VS_OPTIONS.findIndex((o) => o.value === controls.vsPosition),
  );
  const activeVs = VS_OPTIONS[activeVsIdx] ?? VS_OPTIONS[0]!;
  const cycleVs = () => {
    const next = VS_OPTIONS[(activeVsIdx + 1) % VS_OPTIONS.length]!;
    onAction('SET_SWITCH', 'VS', next.value);
  };

  const activeAsIdx = Math.max(
    0,
    AS_OPTIONS.findIndex((o) => o.value === controls.asPosition),
  );
  const activeAs = AS_OPTIONS[activeAsIdx] ?? AS_OPTIONS[0]!;
  const cycleAs = () => {
    const next = AS_OPTIONS[(activeAsIdx + 1) % AS_OPTIONS.length]!;
    onAction('SET_SWITCH', 'AS', next.value);
  };

  const cos2AngleDeg = controls.cos2Position === '1' ? -40 : 40;

  return (
    <div className={`plant-panel is-q2-panel ${isPaused ? 'is-sim-paused' : ''}`}>
      {/* 上方滿幅蓄水池／雙泵／水塔 SVG 動態動畫 */}
      <WaterTankSvg
        snapshot={snapshot}
        highlightedTarget={highlightedTarget}
        highlightHint={highlightHint}
        onAction={onAction}
      />

      {/* 下方雙欄 1:1 實體盤面：左控制箱門板（含 7" HMI）、右盤內 DIN 鋁軌 */}
      <div className="plant-hardware-bay is-q2-bay">
        {/* === 左區：控制箱門板（VM/VS ＋ AM/AS ＋ 7" HMI ＋ BZ / EMS / COS2） === */}
        <section
          className="control-door-panel is-q2-door"
          aria-label="01300 第二題控制箱門板與 7 吋人機介面"
        >
          <span className="enclosure-screw tl" aria-hidden="true" />
          <span className="enclosure-screw tr" aria-hidden="true" />
          <span className="enclosure-screw bl" aria-hidden="true" />
          <span className="enclosure-screw br" aria-hidden="true" />

          <header className="door-plate-header">
            <div className="door-title-group">
              <span className="door-plate-title">操作門板（含 7&quot; HMI）</span>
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

          {/* 門板上列：AC 電壓表 VM/VS ＋ AC 電流表 AM/AS (25/5A) */}
          <div className="q2-meter-row">
            {/* VM + VS */}
            <div className="q2-meter-pair">
              <div className="q2-mini-meter">
                <svg viewBox="0 0 110 72" className="q2-meter-svg" aria-hidden="true">
                  <rect x="3" y="3" width="104" height="66" rx="5" fill="#f8fafc" stroke="#334155" strokeWidth="2" />
                  <path d="M 16 52 A 40 40 0 0 1 94 52" fill="none" stroke="#94a3b8" strokeWidth="2.5" />
                  <text x="16" y="45" fill="#475569" fontSize="8" fontWeight="700">0</text>
                  <text x="55" y="18" textAnchor="middle" fill="#0f172a" fontSize="8.5" fontWeight="800">AC V</text>
                  <text x="94" y="45" textAnchor="end" fill="#475569" fontSize="8" fontWeight="700">300</text>
                  <g transform={`translate(55, 58) rotate(${vmNeedleAngle})`}>
                    <line x1="0" y1="2" x2="0" y2="-38" stroke="#dc2626" strokeWidth="2" strokeLinecap="round" />
                  </g>
                  <circle cx="55" cy="58" r="4" fill="#1e293b" />
                </svg>
                <span className="q2-meter-readout">{Math.round(clampedV)} V</span>
              </div>

              <div className={`q2-selector-col ${isTarget('VS') ? 'hw-guide-target-ring' : ''}`}>
                {renderCallout('VS')}
                <button
                  type="button"
                  className="q2-mini-rotary"
                  onClick={cycleVs}
                  title="切換電壓相別 VS（OFF / VRS / VST / VTR）"
                >
                  <span
                    className="q2-rotary-bar"
                    style={{ transform: `rotate(${activeVs.angleDeg}deg)` }}
                  />
                </button>
                <span className="q2-sel-tag">VS: {activeVs.label}</span>
              </div>
            </div>

            {/* AM + AS */}
            <div className="q2-meter-pair">
              <div className="q2-mini-meter">
                <svg viewBox="0 0 110 72" className="q2-meter-svg" aria-hidden="true">
                  <rect x="3" y="3" width="104" height="66" rx="5" fill="#f8fafc" stroke="#334155" strokeWidth="2" />
                  <path d="M 16 52 A 40 40 0 0 1 94 52" fill="none" stroke="#94a3b8" strokeWidth="2.5" />
                  <text x="16" y="45" fill="#475569" fontSize="8" fontWeight="700">0</text>
                  <text x="55" y="18" textAnchor="middle" fill="#0f172a" fontSize="8.5" fontWeight="800">25/5A</text>
                  <text x="94" y="45" textAnchor="end" fill="#475569" fontSize="8" fontWeight="700">25</text>
                  <g transform={`translate(55, 58) rotate(${amNeedleAngle})`}>
                    <line x1="0" y1="2" x2="0" y2="-38" stroke="#0284c7" strokeWidth="2" strokeLinecap="round" />
                  </g>
                  <circle cx="55" cy="58" r="4" fill="#1e293b" />
                </svg>
                <span className="q2-meter-readout">{clampedA.toFixed(1)} A</span>
              </div>

              <div className={`q2-selector-col ${isTarget('AS') ? 'hw-guide-target-ring' : ''}`}>
                {renderCallout('AS')}
                <button
                  type="button"
                  className="q2-mini-rotary"
                  onClick={cycleAs}
                  title="切換電流相別 AS（OFF / R / S / T）"
                >
                  <span
                    className="q2-rotary-bar"
                    style={{ transform: `rotate(${activeAs.angleDeg}deg)` }}
                  />
                </button>
                <span className="q2-sel-tag">AS: {activeAs.label}</span>
              </div>
            </div>
          </div>

          {/* 門板中央：等比縮放 7 吋即時觸控 HMI 螢幕（直接執行考生關卡 2 設計！） */}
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

          {/* 門板下列：外部實體 BZ、EMS（1b 蘑菇急停）與 COS2（蓄水池浮球） */}
          <div className="q2-door-bottom-strip">
            {/* 實體 BZ */}
            <div className={`q2-door-dev ${loads.BZ ? 'is-bz-on' : ''}`}>
              <div className={`q2-bz-housing ${loads.BZ ? 'is-on' : ''}`}>
                <span className="q2-bz-grille" />
                <span className="q2-bz-lbl">BZ</span>
              </div>
              <div className="q2-dev-meta">
                <strong>過載警報 BZ</strong>
                <span className={loads.BZ ? 'is-alert-txt' : ''}>
                  {bzVisualMode === 'INTERMITTENT'
                    ? '1Hz 斷續響'
                    : loads.BZ
                      ? '鳴響中'
                      : '靜音'}
                </span>
              </div>
            </div>

            {/* 實體 EMS 1b 急停蘑菇按鈕 */}
            <div className={`q2-door-dev ${isTarget('EMS') ? 'hw-guide-target-ring' : ''}`}>
              {renderCallout('EMS')}
              <button
                type="button"
                className={`q2-ems-mushroom ${controls.emsLatched ? 'is-latched' : ''}`}
                onClick={() =>
                  onAction('SET_SWITCH', 'EMS', !controls.emsLatched)
                }
                title={
                  controls.emsLatched
                    ? 'EMS 已栓鎖（點擊旋轉解除栓鎖）'
                    : '點擊按下緊急停止 EMS（1b 自鎖）'
                }
              >
                <span>EMS</span>
              </button>
              <div className="q2-dev-meta">
                <strong>緊急停止 EMS</strong>
                <span className={controls.emsLatched ? 'is-alert-txt' : ''}>
                  {controls.emsLatched ? '已按下栓鎖' : '正常未動作'}
                </span>
              </div>
            </div>

            {/* 實體 COS2 蓄水池浮球 2 段開關 */}
            <div className={`q2-door-dev ${isTarget('COS2') ? 'hw-guide-target-ring' : ''}`}>
              {renderCallout('COS2')}
              <button
                type="button"
                className="q2-cos2-knob"
                onClick={() =>
                  onAction(
                    'SET_SWITCH',
                    'COS2',
                    controls.cos2Position === '2' ? '1' : '2',
                  )
                }
                title="切換蓄水池浮球開關 COS2（1 缺水 / 2 允許抽水）"
              >
                <span
                  className="q2-rotary-bar"
                  style={{ transform: `rotate(${cos2AngleDeg}deg)` }}
                />
              </button>
              <div className="q2-dev-meta">
                <strong>蓄水池 COS2</strong>
                <span className={controls.cos2Position === '1' ? 'is-alert-txt' : 'is-ok-txt'}>
                  {controls.cos2Position === '1' ? '1：缺水' : '2：允許抽水'}
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* === 右區：盤內 DIN 鋁軌器具板（NFB ＋ CB1/CB2 ＋ MC1/TH1 ＋ MC2/TH2） === */}
        <section
          className="din-rail-panel is-q2-din"
          aria-label="01300 第二題盤內 DIN 鋁軌測試器具"
        >
          <header className="din-plate-header">
            <span className="din-plate-title">盤內 DIN 鋁軌測試</span>
            <span className="din-plate-sub">§7.4 輸出確認 ／ 過載</span>
          </header>

          {/* 上排：NFB ＋ CB1 ＋ CB2 */}
          <div className="q2-din-breaker-row">
            <div className={`q2-din-breaker ${isTarget('NFB') ? 'hw-guide-target-ring' : ''}`}>
              {renderCallout('NFB')}
              <span className="din-dev-code">NFB</span>
              <span className="din-dev-desc">主電源 3P</span>
              <button
                type="button"
                className={`breaker-toggle-btn ${controls.nfbOn ? 'is-on' : 'is-off'}`}
                onClick={() => onAction('SET_SWITCH', 'NFB', !controls.nfbOn)}
              >
                {controls.nfbOn ? 'ON' : 'OFF'}
              </button>
            </div>

            <div className={`q2-din-breaker ${isTarget('CB1') ? 'hw-guide-target-ring' : ''}`}>
              {renderCallout('CB1')}
              <span className="din-dev-code">CB1</span>
              <span className="din-dev-desc">MC1 串接</span>
              <button
                type="button"
                className={`breaker-toggle-btn ${controls.cb1On ? 'is-on' : 'is-off'}`}
                onClick={() => onAction('SET_SWITCH', 'CB1', !controls.cb1On)}
                title="切斷 CB1 可模擬「PLC 有輸出但 MC1 未吸合」（§7.4(1)）"
              >
                {controls.cb1On ? 'ON' : '切斷'}
              </button>
            </div>

            <div className={`q2-din-breaker ${isTarget('CB2') ? 'hw-guide-target-ring' : ''}`}>
              {renderCallout('CB2')}
              <span className="din-dev-code">CB2</span>
              <span className="din-dev-desc">MC2 串接</span>
              <button
                type="button"
                className={`breaker-toggle-btn ${controls.cb2On ? 'is-on' : 'is-off'}`}
                onClick={() => onAction('SET_SWITCH', 'CB2', !controls.cb2On)}
                title="切斷 CB2 可模擬「PLC 有輸出但 MC2 未吸合」（§7.4(1)）"
              >
                {controls.cb2On ? 'ON' : '切斷'}
              </button>
            </div>
          </div>

          {/* 下排：MC1+TH1 與 MC2+TH2（含 TEST / RESET 與 §7.4 強制吸合模擬） */}
          <div className="q2-din-mc-grid">
            {(
              [
                {
                  mc: 'MC1',
                  th: 'TH1',
                  label: '#1 抽水機',
                  energized: loads.MC1,
                  tripped: controls.th1Tripped,
                  forced: controls.forceMc1Closed,
                  forceTarget: 'FORCE_MC1',
                  testTarget: 'TH1_TEST',
                  resetTarget: 'TH1_RESET',
                },
                {
                  mc: 'MC2',
                  th: 'TH2',
                  label: '#2 抽水機',
                  energized: loads.MC2,
                  tripped: controls.th2Tripped,
                  forced: controls.forceMc2Closed,
                  forceTarget: 'FORCE_MC2',
                  testTarget: 'TH2_TEST',
                  resetTarget: 'TH2_RESET',
                },
              ] as const
            ).map((unit) => (
              <div
                key={unit.mc}
                className={`q2-mc-card ${unit.energized ? 'is-energized' : ''} ${unit.tripped ? 'is-tripped' : ''}`}
              >
                <div className="q2-mc-head">
                  <strong>
                    {unit.mc} / {unit.th}
                  </strong>
                  <span>{unit.label}</span>
                </div>

                <div className="q2-mc-window">
                  <span className={`q2-mc-dot ${unit.energized ? 'on' : ''}`} />
                  <span>{unit.energized ? '電磁接觸器 吸合' : '電磁接觸器 釋放'}</span>
                </div>

                <div className="q2-th-btn-row">
                  <div className={`q2-th-slot ${isTarget(unit.testTarget) ? 'hw-guide-target-ring' : ''}`}>
                    {renderCallout(unit.testTarget)}
                    <button
                      type="button"
                      className={`th-test-btn ${unit.tripped ? 'is-tripped' : ''}`}
                      onClick={() => onAction('TRIP', unit.th)}
                      disabled={unit.tripped}
                    >
                      TEST 跳脫
                    </button>
                  </div>
                  <div className={`q2-th-slot ${isTarget(unit.resetTarget) ? 'hw-guide-target-ring' : ''}`}>
                    {renderCallout(unit.resetTarget)}
                    <button
                      type="button"
                      className="th-reset-btn"
                      onClick={() => onAction('RESET', unit.th)}
                      disabled={!unit.tripped}
                    >
                      RESET 復歸
                    </button>
                  </div>
                </div>

                <div className={`q2-force-slot ${isTarget(unit.forceTarget) ? 'hw-guide-target-ring' : ''}`}>
                  {renderCallout(unit.forceTarget)}
                  <button
                    type="button"
                    className={`q2-force-mc-btn ${unit.forced ? 'is-active' : ''}`}
                    onClick={() =>
                      onAction('SET_SWITCH', unit.forceTarget, !unit.forced)
                    }
                    title="模擬「PLC 未輸出但 MC 意外黏著／強制吸合」，觸發 §7.4(1) 輸出確認故障鎖定"
                  >
                    {unit.forced ? '✓ 強制吸合中（點此放開）' : '⚡ 強制吸合 (§7.4 測試)'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
