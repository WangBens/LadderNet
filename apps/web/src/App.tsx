import { runTestbench, type GradeReport } from '@laddernet/core-grader';
import { q1TestbenchSuite } from '@laddernet/questions';
import {
  IconAlertOctagon,
  IconCpu,
  IconDeviceDesktopAnalytics,
  IconPlayerPlay,
  IconPlayerStop,
  IconPlugConnected,
  IconRotateClockwise,
} from '@tabler/icons-react';
import { useCallback, useState } from 'react';
import { GraderPanel } from './components/GraderPanel.js';
import { LadderEditor } from './components/LadderEditor.js';
import { PlantPanel } from './components/PlantPanel.js';
import { WiringBoard } from './components/WiringBoard.js';
import { useSimulationLoop } from './hooks/useSimulationLoop.js';
import { useLadderStore, useWiringStore } from './store/useWorkspaceStore.js';

type TopTab = 'plant' | 'wiring';

export function App() {
  const [topTab, setTopTab] = useState<TopTab>('plant');
  const [gradeReport, setGradeReport] = useState<GradeReport | null>(null);
  const [isGrading, setIsGrading] = useState(false);

  const netlist = useWiringStore((s) => s.netlist);
  const addWire = useWiringStore((s) => s.addWire);
  const removeWire = useWiringStore((s) => s.removeWire);
  const loadGoldenWiring = useWiringStore((s) => s.loadGoldenWiring);
  const clearWires = useWiringStore((s) => s.clearWires);

  const compiledProgram = useLadderStore((s) => s.compiledProgram);
  const dirtyRungIndices = useLadderStore((s) => s.dirtyRungIndices);
  const convertF4 = useLadderStore((s) => s.convertF4);

  const sim = useSimulationLoop(netlist, compiledProgram);

  const handleStartRun = useCallback(() => {
    // 若存在未轉換灰底 Rung，啟動前自動先執行 F4 轉換驗證；失敗則阻擋啟動並顯示紅框錯誤
    if (dirtyRungIndices.length > 0) {
      const ok = convertF4();
      if (!ok) return;
      // 等待最新 compiledProgram 寫入後啟動
      window.setTimeout(() => sim.startRun(), 0);
      return;
    }
    sim.startRun();
  }, [dirtyRungIndices.length, convertF4, sim]);

  const handleRunGrade = useCallback(() => {
    if (dirtyRungIndices.length > 0) {
      const ok = convertF4();
      if (!ok) return;
    }
    setIsGrading(true);
    window.setTimeout(() => {
      const latestProgram = useLadderStore.getState().compiledProgram;
      const report = runTestbench(netlist, latestProgram, q1TestbenchSuite, {
        nowMs: () => performance.now(),
      });
      setGradeReport(report);
      setIsGrading(false);
    }, 16);
  }, [dirtyRungIndices.length, convertF4, netlist]);

  return (
    <div className="app-shell">
      <header className="top-bar">
        <div className="brand-block">
          <div className="brand-logo">
            <IconCpu size={20} />
          </div>
          <div>
            <h1>LadderNet</h1>
            <span className="brand-sub">
              01300 工業配線乙級 · 第一題「自動啟閉控制」GX Works2 柵格模擬與自動批改平台
            </span>
          </div>
        </div>

        <div className="top-actions">
          <div className="sim-clock">
            <span>狀態：{sim.isRunning ? 'RUN 監控中' : 'STOP 編輯模式'}</span>
            <span>
              t = {((sim.plcMemory?.elapsedMs ?? 0) / 1000).toFixed(1)}s · Scan #
              {sim.plcMemory?.scanCount ?? 0}
            </span>
          </div>

          {!sim.isRunning ? (
            <button
              type="button"
              className="btn-run"
              onClick={handleStartRun}
              disabled={sim.wiringResult.shortCircuit || sim.compileError !== null}
            >
              <IconPlayerPlay size={16} /> 啟動模擬 (RUN)
            </button>
          ) : (
            <button type="button" className="btn-stop-sim" onClick={sim.stopRun}>
              <IconPlayerStop size={16} /> 停止模擬 (STOP)
            </button>
          )}

          <button type="button" className="btn-secondary" onClick={sim.resetMachine}>
            <IconRotateClockwise size={15} /> 機台復歸
          </button>
        </div>
      </header>

      {sim.wiringResult.shortCircuit && (
        <div className="short-circuit-banner" role="alert">
          <IconAlertOctagon size={18} />
          <strong>電源短路鎖定警報：</strong>
          <span>
            {sim.wiringResult.diagnostics[0]?.message}（請切至「外部 I/O 動態接線盤」移除紅色短路導線）
          </span>
        </div>
      )}

      <main className="workbench-layout">
        <div className="workspace-main">
          <section className="upper-pane">
            <div className="pane-tabs">
              <button
                type="button"
                className={`pane-tab ${topTab === 'plant' ? 'is-active' : ''}`}
                onClick={() => setTopTab('plant')}
              >
                <IconDeviceDesktopAnalytics size={16} /> 機台操作盤與輸送帶動畫
              </button>
              <button
                type="button"
                className={`pane-tab ${topTab === 'wiring' ? 'is-active' : ''}`}
                onClick={() => setTopTab('wiring')}
              >
                <IconPlugConnected size={16} /> 外部 I/O 動態接線盤（React Flow）
                {sim.wiringResult.shortCircuit && <span className="tab-dot-red" />}
              </button>
            </div>

            <div className="upper-pane-content">
              {topTab === 'plant' ? (
                <PlantPanel
                  snapshot={sim.plantSnapshot}
                  isRunning={sim.isRunning}
                  buzzerSoundEnabled={sim.buzzerSoundEnabled}
                  onToggleBuzzerSound={sim.setBuzzerSoundEnabled}
                  onAction={sim.dispatchAction}
                />
              ) : (
                <WiringBoard
                  netlist={netlist}
                  wiringResult={sim.wiringResult}
                  plcMemory={sim.plcMemory}
                  plantSnapshot={sim.plantSnapshot}
                  onAddWire={addWire}
                  onRemoveWire={removeWire}
                  onLoadGolden={loadGoldenWiring}
                  onClearWires={clearWires}
                />
              )}
            </div>
          </section>

          <section className="lower-pane">
            <div className="lower-pane-header">
              <strong>GX Works2 風格 2D 柵格階梯圖編輯器（11 欄 · 指令直打 · 50 步 Undo/Redo）</strong>
              <span className="shortcut-hint">
                直接鍵盤打字（ld x0 / or y0 / out t0 k10）· F4 轉換 · F5–F8 · F9/⇧F9/⌃方向鍵 畫線 · ⌃F9/⌃F10/Del 刪線
              </span>
            </div>
            <LadderEditor
              plcMemory={sim.plcMemory}
              isRunning={sim.isRunning}
              dslText={sim.dslText}
              compileError={sim.compileError}
            />
          </section>
        </div>

        <GraderPanel
          report={gradeReport}
          isGrading={isGrading}
          onRunGrade={handleRunGrade}
          plcMemory={sim.plcMemory}
          plcInputs={sim.wiringResult.plcInputs}
        />
      </main>
    </div>
  );
}
