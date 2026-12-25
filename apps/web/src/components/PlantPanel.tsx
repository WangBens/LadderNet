import type {
  PhysicalActionType,
  Q1PlantSnapshot,
  VoltmeterSelector,
} from '@laddernet/core-plant';
import {
  IconAlertTriangle,
  IconBolt,
  IconShieldCheck,
  IconShieldX,
  IconVolume,
  IconVolumeOff,
} from '@tabler/icons-react';
import { ConveyorSvg } from './ConveyorSvg.js';

interface PlantPanelProps {
  snapshot: Q1PlantSnapshot;
  isRunning: boolean;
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
  title: string;
  tone: 'white' | 'amber' | 'red';
}> = [
  { id: 'PL1', title: 'M1 運轉/清料', tone: 'white' },
  { id: 'PL2', title: 'M2 運轉/清料', tone: 'white' },
  { id: 'PL3', title: 'M3 運轉/清料', tone: 'white' },
  { id: 'PL4', title: '電源/狀態指示', tone: 'amber' },
  { id: 'PL5', title: '過載異常指示', tone: 'red' },
];

const VS_OPTIONS: ReadonlyArray<VoltmeterSelector> = ['OFF', 'VRS', 'VST', 'VTR'];

export function PlantPanel({
  snapshot,
  isRunning,
  buzzerSoundEnabled,
  onToggleBuzzerSound,
  onAction,
}: PlantPanelProps) {
  const { controls, loads, safetyRelay } = snapshot;

  return (
    <div className="plant-panel">
      <ConveyorSvg snapshot={snapshot} />

      <div className="panel-grid">
        {/* 指示燈與蜂鳴器 */}
        <section className="panel-card">
          <div className="panel-card-header">
            <span>指示燈與聲響警報（PL1–PL5 / BZ）</span>
            <button
              type="button"
              className={`btn-mini ${buzzerSoundEnabled ? 'btn-active' : ''}`}
              onClick={() => onToggleBuzzerSound(!buzzerSoundEnabled)}
              title="切換瀏覽器蜂鳴音效"
            >
              {buzzerSoundEnabled ? <IconVolume size={14} /> : <IconVolumeOff size={14} />}
              {buzzerSoundEnabled ? '音效開' : '靜音'}
            </button>
          </div>
          <div className="lamp-row">
            {LAMP_ITEMS.map((lamp) => {
              const lit = loads[lamp.id];
              return (
                <div key={lamp.id} className="lamp-unit" title={lamp.title}>
                  <div className={`lamp-bulb tone-${lamp.tone} ${lit ? 'is-lit' : ''}`} />
                  <span className="lamp-code">{lamp.id}</span>
                  <span className="lamp-sub">{lamp.title}</span>
                </div>
              );
            })}
            <div className="lamp-unit" title="過載 / EMO 警報蜂鳴器">
              <div className={`buzzer-disc ${loads.BZ ? 'is-sounding' : ''}`}>
                <IconVolume size={18} />
              </div>
              <span className="lamp-code">BZ</span>
              <span className="lamp-sub">{loads.BZ ? '鳴響中' : '靜音'}</span>
            </div>
          </div>
        </section>

        {/* 操作按鈕與選擇開關 */}
        <section className="panel-card">
          <div className="panel-card-header">
            <span>操作盤按鈕（PB2 / PB1 / PB6 EMO / COS）</span>
            {!isRunning && <span className="tag-warn">目前為 STOP</span>}
          </div>
          <div className="controls-row">
            <button
              type="button"
              className={`push-btn btn-start ${controls.pb2Pressed ? 'is-pressed' : ''}`}
              onPointerDown={() => onAction('PRESS', 'PB2')}
              onPointerUp={() => onAction('RELEASE', 'PB2')}
              onPointerLeave={() => {
                if (controls.pb2Pressed) onAction('RELEASE', 'PB2');
              }}
            >
              <strong>PB2</strong>
              <span>啟動 / 恢復</span>
            </button>

            <button
              type="button"
              className={`push-btn btn-stop ${controls.pb1Pressed ? 'is-pressed' : ''}`}
              onPointerDown={() => onAction('PRESS', 'PB1')}
              onPointerUp={() => onAction('RELEASE', 'PB1')}
              onPointerLeave={() => {
                if (controls.pb1Pressed) onAction('RELEASE', 'PB1');
              }}
            >
              <strong>PB1</strong>
              <span>停止 / 清料</span>
            </button>

            <button
              type="button"
              className={`push-btn btn-emo ${controls.emoLatched ? 'is-latched' : ''}`}
              onClick={() =>
                onAction(controls.emoLatched ? 'RELEASE' : 'PRESS', 'PB6')
              }
              title="自鎖式緊急停止開關：點擊栓鎖，再次點擊旋開解除"
            >
              <strong>PB6 (EMO)</strong>
              <span>{controls.emoLatched ? '已栓鎖（點擊旋開）' : '緊急停止 2b'}</span>
            </button>

            <div className="selector-box">
              <span className="selector-label">COS 選擇開關</span>
              <div className="segmented">
                <button
                  type="button"
                  className={controls.cosPosition === '1' ? 'is-selected' : ''}
                  onClick={() => onAction('SET_SWITCH', 'COS', '1')}
                >
                  1 (正常)
                </button>
                <button
                  type="button"
                  className={controls.cosPosition === '2' ? 'is-selected' : ''}
                  onClick={() => onAction('SET_SWITCH', 'COS', '2')}
                >
                  2 (測試/消音)
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* 安全電驛與斷路器 / 電壓表 */}
        <section className="panel-card">
          <div className="panel-card-header">
            <span>安全電驛（SR）、斷路器（NFB / CB1 / CB2）與電壓表</span>
            <span className={`sr-pill ${safetyRelay.safeReady ? 'ok' : 'fault'}`}>
              {safetyRelay.safeReady ? (
                <>
                  <IconShieldCheck size={14} /> SAFE READY
                </>
              ) : (
                <>
                  <IconShieldX size={14} />{' '}
                  {safetyRelay.faultLatched ? 'FAULT LATCHED' : 'SAFE CUTOFF'}
                </>
              )}
            </span>
          </div>
          <div className="breaker-row">
            <button
              type="button"
              className={`toggle-chip ${controls.nfbOn ? 'is-on' : 'is-off'}`}
              onClick={() => onAction('SET_SWITCH', 'NFB', !controls.nfbOn)}
            >
              <IconBolt size={14} /> NFB: {controls.nfbOn ? 'ON' : 'OFF'}
            </button>

            <button
              type="button"
              className={`toggle-chip ${controls.cb1On ? 'is-fault' : 'is-normal'}`}
              onClick={() => onAction('SET_SWITCH', 'CB1', !controls.cb1On)}
              title="並接 EMO 通道 1：正常為 OFF；切 ON 模擬 CH1 接點黏著"
            >
              CB1 (CH1並): {controls.cb1On ? 'ON 故障' : 'OFF 正常'}
            </button>

            <button
              type="button"
              className={`toggle-chip ${controls.cb2On ? 'is-normal' : 'is-fault'}`}
              onClick={() => onAction('SET_SWITCH', 'CB2', !controls.cb2On)}
              title="串接 EMO 通道 2：正常為 ON；切 OFF 模擬 CH2 斷路"
            >
              CB2 (CH2串): {controls.cb2On ? 'ON 正常' : 'OFF 斷路'}
            </button>

            <div className="sr-channels">
              <span className={safetyRelay.ch1Closed ? 'ch-ok' : 'ch-open'}>
                CH1:{safetyRelay.ch1Closed ? '閉' : '開'}
              </span>
              <span className={safetyRelay.ch2Closed ? 'ch-ok' : 'ch-open'}>
                CH2:{safetyRelay.ch2Closed ? '閉' : '開'}
              </span>
            </div>

            <div className="vm-box">
              <span className="vm-readout">{snapshot.voltageReadoutV}V</span>
              <div className="segmented compact">
                {VS_OPTIONS.map((vs) => (
                  <button
                    key={vs}
                    type="button"
                    className={controls.vsPosition === vs ? 'is-selected' : ''}
                    onClick={() => onAction('SET_SWITCH', 'VS', vs)}
                  >
                    {vs}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* 積熱電驛 TH1~TH3 獨立跳脫/復歸 */}
        <section className="panel-card">
          <div className="panel-card-header">
            <span>積熱電驛過載測試（TH1 / TH2 / TH3 獨立跳脫與復歸）</span>
          </div>
          <div className="th-row">
            {(
              [
                { id: 'TH1', label: 'TH1 (M1 15A)', tripped: controls.th1Tripped },
                { id: 'TH2', label: 'TH2 (M2 9A)', tripped: controls.th2Tripped },
                { id: 'TH3', label: 'TH3 (M3 9A)', tripped: controls.th3Tripped },
              ] as const
            ).map((th) => (
              <div key={th.id} className={`th-unit ${th.tripped ? 'is-tripped' : ''}`}>
                <span className="th-name">
                  {th.tripped && <IconAlertTriangle size={14} />}
                  {th.label}
                </span>
                <div className="th-actions">
                  <button
                    type="button"
                    className={`btn-mini ${th.tripped ? 'btn-danger' : ''}`}
                    onClick={() => onAction('TRIP', th.id)}
                  >
                    跳脫 Trip
                  </button>
                  <button
                    type="button"
                    className={`btn-mini ${!th.tripped ? 'btn-ok' : ''}`}
                    onClick={() => onAction('RESET', th.id)}
                  >
                    復歸 Reset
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
