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

const VS_OPTIONS: ReadonlyArray<{ value: VoltmeterSelector; label: string }> = [
  { value: 'OFF', label: 'OFF' },
  { value: 'VRS', label: 'VRS' },
  { value: 'VST', label: 'VST' },
  { value: 'VTR', label: 'VTR' },
];

const AS_OPTIONS: ReadonlyArray<{ value: AmmeterSelector; label: string }> = [
  { value: 'OFF', label: 'OFF' },
  { value: 'R', label: 'R' },
  { value: 'S', label: 'S' },
  { value: 'T', label: 'T' },
];

type BuzzerVisualMode = 'SILENT' | 'STEADY' | 'INTERMITTENT';

/**
 * 第 2 題「兩部抽水機控制（含 HMI）」1:1 擬真機台操作台：
 * - 上方：滿幅蓄水池 → #1/#2 雙泵 → 水塔浮球（含快捷水位鈕與自動用水消耗）；
 * - 下方左門板：VM/VS ＋ AM/AS 雙類比表、內嵌 7 吋等比縮放 <HmiLiveScreen />、BZ 警報、EMS 急停與 COS2；
 * - 下方右 DIN 鋁軌：NFB (3P 20AT)、CB1 / CB2 串聯測試斷路器、MC1+TH1 與 MC2+TH2（含 §7.4(1) 強制吸合測試）。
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

  // 追蹤 BZ 狀態邊緣，視覺區分「恆響」vs「1Hz 斷續響」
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
    edgeTimesRef.current = edgeTimesRef.current.filter((t) => now - t < 2400);
    if (!loads.BZ && edgeTimesRef.current.length < 2) {
      setBzVisualMode('SILENT');
    } else if (edgeTimesRef.current.length >= 2) {
      setBzVisualMode('INTERMITTENT');
    } else {
      setBzVisualMode('STEADY');
    }
  }, [loads.BZ, isPaused]);

  const vmNeedleDeg =
    snapshot.voltageReadoutV > 0
      ? -48 + Math.min(1, snapshot.voltageReadoutV / 300) * 96
      : -48;
  const amNeedleDeg =
    snapshot.currentReadoutA > 0
      ? -48 + Math.min(1, snapshot.currentReadoutA / 25) * 96
      : -48;

  const isHl = (id: string) => highlightedTarget === id;
  const hintFor = (id: string) =>
    highlightedTarget === id && highlightHint ? (
      <span className="hw-guide-pointer-label">{highlightHint}</span>
    ) : null;

  return (
    <div className={`q2-plant-shell ${isPaused ? 'is-paused' : ''}`}>
      {/* 上方滿幅水塔與雙泵動態圖 */}
      <WaterTankSvg
        snapshot={snapshot}
        isPaused={isPaused}
        highlightedTarget={highlightedTarget}
        highlightHint={highlightHint}
        onAction={onAction}
      />

      {/* 下方雙欄控制箱：左門板（含 7 吋 HMI）＋ 右 DIN 鋁軌 */}
      <div className="q2-cabinet-grid">
        {/* === 左欄：控制箱門板 === */}
        <section className="q2-door-panel" aria-label="第二題控制箱操作門板">
          {/* 頂部 VM / AM 雙類比電表列 */}
          <div className="q2-meters-row">
            <div className={`q2-meter-unit ${isHl('VS') ? 'hw-guide-target-ring' : ''}`}>
              {hintFor('VS')}
              <div className="q2-analog-face">
                <svg viewBox="0 0 110 62" className="q2-meter-svg">
                  <path d="M 14 54 A 42 42 0 0 1 96 54" fill="none" stroke="#475569" strokeWidth="3" />
                  <path d="M 68 18 A 42 42 0 0 1 96 54" fill="none" stroke="#ef4444" strokeWidth="3" />
                  <g transform={`translate(55, 54) rotate(${vmNeedleDeg})`}>
                    <line x1="0" y1="0" x2="0" y2="-38" stroke="#f8fafc" strokeWidth="2.2" strokeLinecap="round" />
                  </g>
                  <circle cx="55" cy="54" r="4" fill="#e2e8f0" />
                  <text x="55" y="42" textAnchor="middle" fill="#cbd5e1" fontSize="9.5" fontWeight="700">
                    {Math.round(snapshot.voltageReadoutV)}V
                  </text>
                </svg>
                <span className="q2-meter-lbl">VM 0–300V</span>
              </div>
              <div className="q2-selector-pills" role="group" aria-label="電壓切換 VS">
                {VS_OPTIONS.map((o) => (
                  <button
                    key={o.value}
                    type="button"
                    className={controls.vsPosition === o.value ? 'is-active' : ''}
                    onClick={() => onAction('SET_SWITCH', 'VS', o.value)}
                  >
                    {o.label}
                  </button>
                ))}
              </div>
            </div>

            <div className={`q2-meter-unit ${isHl('AS') ? 'hw-guide-target-ring' : ''}`}>
              {hintFor('AS')}
              <div className="q2-analog-face">
                <svg viewBox="0 0 110 62" className="q2-meter-svg">
                  <path d="M 14 54 A 42 42 0 0 1 96 54" fill="none" stroke="#475569" strokeWidth="3" />
                  <path d="M 76 24 A 42 42 0 0 1 96 54" fill="none" stroke="#f59e0b" strokeWidth="3" />
                  <g transform={`translate(55, 54) rotate(${amNeedleDeg})`}>
                    <line x1="0" y1="0" x2="0" y2="-38" stroke="#38bdf8" strokeWidth="2.2" strokeLinecap="round" />
                  </g>
                  <circle cx="55" cy="54" r="4" fill="#e2e8f0" />
                  <text x="55" y="42" textAnchor="middle" fill="#bae6fd" fontSize="9.5" fontWeight="700">
                    {snapshot.currentReadoutA.toFixed(1)}A
                  </text>
                </svg>
                <span className="q2-meter-lbl">AM 25/5A</span>
              </div>
              <div className="q2-selector-pills" role="group" aria-label="電流切換 AS">
                {AS_OPTIONS.map((o) => (
                  <button
                    key={o.value}
                    type="button"
                    className={controls.asPosition === o.value ? 'is-active' : ''}
                    onClick={() => onAction('SET_SWITCH', 'AS', o.value)}
                  >
                    {o.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* 門板中央：等比縮放 7 吋 HMI 觸控螢幕 */}
          <div className="q2-door-hmi-wrap">
            <HmiLiveScreen
              config={hmiConfig}
              snapshot={hmiSnapshot}
              powered={isRunning && hmiPowered}
              highlightedTarget={highlightedTarget}
              highlightHint={highlightHint}
              minMomentaryPulseMs={minMomentaryPulseMs}
              onAction={onAction}
            />
          </div>

          {/* 門板底部：BZ 過載警報、EMS 急停蘑菇頭、COS2 蓄水池開關 */}
          <div className="q2-door-bottom-controls">
            <div className={`q2-bz-box ${loads.BZ ? 'is-sounding' : ''} ${bzVisualMode === 'INTERMITTENT' ? 'is-blink' : ''}`}>
              <div className="q2-bz-head">
                <span className="q2-bz-led" />
                <strong>BZ 過載警報</strong>
              </div>
              <div className="q2-bz-meta">
                <span>
                  {loads.BZ
                    ? bzVisualMode === 'INTERMITTENT'
                      ? '1Hz 斷續響'
                      : '警報響起'
                    : '靜音'}
                </span>
                <button
                  type="button"
                  className="q2-sound-btn"
                  onClick={() => onToggleBuzzerSound(!buzzerSoundEnabled)}
                  title="開關蜂鳴器聲音提示"
                >
                  {buzzerSoundEnabled ? <IconVolume size={13} /> : <IconVolumeOff size={13} />}
                </button>
              </div>
            </div>

            <div className={`q2-ems-wrap ${isHl('EMS') ? 'hw-guide-target-ring' : ''}`}>
              {hintFor('EMS')}
              <button
                type="button"
                className={`q2-ems-btn ${controls.emsLatched ? 'is-latched' : ''}`}
                onClick={() =>
                  onAction(controls.emsLatched ? 'RESET' : 'TRIP', 'EMS')
                }
                title="點擊按下／旋轉解除緊急停止蘑菇頭（NC）"
              >
                <span className="q2-ems-cap">EMS</span>
              </button>
              <span className="q2-ctrl-cap">
                {controls.emsLatched ? '已鎖定（點擊解除）' : '緊急停止'}
              </span>
            </div>

            <div className={`q2-cos2-wrap ${isHl('COS2') ? 'hw-guide-target-ring' : ''}`}>
              {hintFor('COS2')}
              <div className="q2-cos2-switch">
                <button
                  type="button"
                  className={controls.cos2Position === '1' ? 'is-active is-warn' : ''}
                  onClick={() => onAction('SET_SWITCH', 'COS2', '1')}
                >
                  1 缺水
                </button>
                <button
                  type="button"
                  className={controls.cos2Position === '2' ? 'is-active is-ok' : ''}
                  onClick={() => onAction('SET_SWITCH', 'COS2', '2')}
                >
                  2 允抽
                </button>
              </div>
              <span className="q2-ctrl-cap">COS2 蓄水池浮球</span>
            </div>
          </div>
        </section>

        {/* === 右欄：盤內 DIN 鋁軌器具板 === */}
        <section className="q2-din-panel" aria-label="第二題盤內 DIN 鋁軌器具">
          <div className="q2-din-header">
            <strong>盤內 DIN 鋁軌器具</strong>
            <span>NFB · CB1/CB2 串聯測試 · MC/TH</span>
          </div>

          {/* 斷路器列 */}
          <div className="q2-breakers-row">
            <div className={`q2-breaker-card is-nfb ${!controls.nfbOn ? 'is-off' : ''} ${isHl('NFB') ? 'hw-guide-target-ring' : ''}`}>
              {hintFor('NFB')}
              <span className="q2-brk-title">NFB (3P 20AT)</span>
              <button
                type="button"
                className={`q2-brk-toggle ${controls.nfbOn ? 'is-on' : 'is-off'}`}
                onClick={() => onAction('SET_SWITCH', 'NFB', !controls.nfbOn)}
              >
                {controls.nfbOn ? 'ON 送電' : 'OFF 斷電'}
              </button>
              <span className="q2-brk-sub">OFF→ON 冷重啟</span>
            </div>

            <div className={`q2-breaker-card ${!controls.cb1On ? 'is-tripped' : ''} ${isHl('CB1') ? 'hw-guide-target-ring' : ''}`}>
              {hintFor('CB1')}
              <span className="q2-brk-title">CB1（MC1 線圈）</span>
              <button
                type="button"
                className={`q2-brk-toggle ${controls.cb1On ? 'is-on' : 'is-off'}`}
                onClick={() => onAction(controls.cb1On ? 'TRIP' : 'RESET', 'CB1')}
              >
                {controls.cb1On ? 'ON 閉合' : 'OFF 斷線'}
              </button>
              <span className="q2-brk-sub">輸出確認故障注入</span>
            </div>

            <div className={`q2-breaker-card ${!controls.cb2On ? 'is-tripped' : ''} ${isHl('CB2') ? 'hw-guide-target-ring' : ''}`}>
              {hintFor('CB2')}
              <span className="q2-brk-title">CB2（MC2 線圈）</span>
              <button
                type="button"
                className={`q2-brk-toggle ${controls.cb2On ? 'is-on' : 'is-off'}`}
                onClick={() => onAction(controls.cb2On ? 'TRIP' : 'RESET', 'CB2')}
              >
                {controls.cb2On ? 'ON 閉合' : 'OFF 斷線'}
              </button>
              <span className="q2-brk-sub">輸出確認故障注入</span>
            </div>
          </div>

          {/* 接觸器與積熱電驛列 */}
          <div className="q2-contactors-row">
            {[
              {
                id: '1',
                mcOn: loads.MC1,
                thTrip: controls.th1Tripped,
                force: controls.forceMc1Closed,
                thTarget: 'TH1',
                forceTarget: 'FORCE_MC1',
                testHl: 'TH1_TEST',
                resetHl: 'TH1_RESET',
              },
              {
                id: '2',
                mcOn: loads.MC2,
                thTrip: controls.th2Tripped,
                force: controls.forceMc2Closed,
                thTarget: 'TH2',
                forceTarget: 'FORCE_MC2',
                testHl: 'TH2_TEST',
                resetHl: 'TH2_RESET',
              },
            ].map((u) => (
              <div key={u.id} className={`q2-contactor-stack ${u.thTrip ? 'is-tripped' : ''}`}>
                <div className="q2-mc-block">
                  <div className="q2-mc-head">
                    <strong>MC{u.id}（#{u.id} 抽水機）</strong>
                    <span className={`q2-mc-win ${u.mcOn || u.force ? 'is-pulled' : ''}`}>
                      {u.force ? '強制吸合' : u.mcOn ? '吸合 ON' : '釋放 OFF'}
                    </span>
                  </div>
                  <button
                    type="button"
                    className={`q2-force-btn ${u.force ? 'is-active' : ''} ${isHl(u.forceTarget) ? 'hw-guide-target-ring' : ''}`}
                    onClick={() => onAction('SET_SWITCH', u.forceTarget, !u.force)}
                    title="模擬 PLC 未輸出但電磁接觸器誤動作／熔著（測試 §7.4(1) 保護）"
                  >
                    §7.4 強制吸合 MC{u.id}：{u.force ? 'ON' : 'OFF'}
                  </button>
                </div>

                <div className="q2-th-block">
                  <div className="q2-th-head">
                    <strong>TH{u.id} 積熱電驛</strong>
                    <span className={`q2-th-state ${u.thTrip ? 'is-trip' : 'is-ok'}`}>
                      {u.thTrip ? '跳脫' : '正常'}
                    </span>
                  </div>
                  <div className="q2-th-btns">
                    <button
                      type="button"
                      className={`q2-th-test ${u.thTrip ? 'is-active' : ''} ${isHl(u.testHl) ? 'hw-guide-target-ring' : ''}`}
                      onClick={() => onAction('TRIP', u.thTarget)}
                    >
                      {hintFor(u.testHl)}
                      TEST 跳脫
                    </button>
                    <button
                      type="button"
                      className={`q2-th-reset ${isHl(u.resetHl) ? 'hw-guide-target-ring' : ''}`}
                      onClick={() => onAction('RESET', u.thTarget)}
                    >
                      {hintFor(u.resetHl)}
                      RESET 復歸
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
