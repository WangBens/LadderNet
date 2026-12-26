import { runTestbench, type GradeReport } from '@laddernet/core-grader';
import { extractIoMapping } from '@laddernet/core-wiring';
import { q1TestbenchSuite } from '@laddernet/questions';
import {
  IconAlertOctagon,
  IconCheck,
  IconChevronRight,
  IconCpu,
  IconLock,
  IconPlayerPlay,
  IconPlayerStop,
  IconPlugConnected,
  IconRotateClockwise,
  IconTopologyStar3,
} from '@tabler/icons-react';
import { useCallback, useMemo, useState } from 'react';
import { GraderPanel } from './components/GraderPanel.js';
import { LadderEditor } from './components/LadderEditor.js';
import { PlantPanel } from './components/PlantPanel.js';
import { WiringAuditPanel } from './components/WiringAuditPanel.js';
import { WiringBoard } from './components/WiringBoard.js';
import { useSimulationLoop } from './hooks/useSimulationLoop.js';
import { useLadderStore, useWiringStore } from './store/useWorkspaceStore.js';

export function App() {
  const [gradeReport, setGradeReport] = useState<GradeReport | null>(null);
  const [isGrading, setIsGrading] = useState(false);

  const stage = useWiringStore((s) => s.stage);
  const wiringStagePassed = useWiringStore((s) => s.wiringStagePassed);
  const wiringAuditResult = useWiringStore((s) => s.wiringAuditResult);
  const placedComponents = useWiringStore((s) => s.placedComponents);
  const netlist = useWiringStore((s) => s.netlist);

  const setStage = useWiringStore((s) => s.setStage);
  const placeComponent = useWiringStore((s) => s.placeComponent);
  const moveComponent = useWiringStore((s) => s.moveComponent);
  const removeComponent = useWiringStore((s) => s.removeComponent);
  const toggleComponentContactType = useWiringStore((s) => s.toggleComponentContactType);
  const addWire = useWiringStore((s) => s.addWire);
  const removeWire = useWiringStore((s) => s.removeWire);
  const runWiringAudit = useWiringStore((s) => s.runWiringAudit);
  const loadGoldenWiring = useWiringStore((s) => s.loadGoldenWiring);
  const clearWires = useWiringStore((s) => s.clearWires);

  const compiledProgram = useLadderStore((s) => s.compiledProgram);
  const dirtyRungIndices = useLadderStore((s) => s.dirtyRungIndices);
  const convertF4 = useLadderStore((s) => s.convertF4);

  const sim = useSimulationLoop(netlist, compiledProgram);

  const ioMapping = useMemo(() => extractIoMapping(netlist), [netlist]);

  const handleStartRun = useCallback(() => {
    if (!wiringStagePassed) return;
    if (dirtyRungIndices.length > 0) {
      const ok = convertF4();
      if (!ok) return;
      window.setTimeout(() => sim.startRun(), 0);
      return;
    }
    sim.startRun();
  }, [wiringStagePassed, dirtyRungIndices.length, convertF4, sim]);

  const handleRunGrade = useCallback(() => {
    if (!wiringStagePassed) return;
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
  }, [wiringStagePassed, dirtyRungIndices.length, convertF4, netlist]);

  const handleEnterStage2 = useCallback(() => {
    if (wiringStagePassed) {
      setStage(2);
    }
  }, [wiringStagePassed, setStage]);

  return (
    <div className="app-shell">
      <header className="top-bar">
        <div className="brand-block">
          <div className="brand-logo">
            <IconCpu size={18} />
          </div>
          <div>
            <h1>LadderNet</h1>
            <span className="brand-sub">01300 工業配線乙級 · 第 1 題「自動啟閉控制」</span>
          </div>
        </div>

        {/* 兩關卡闖關式 Stepper */}
        <nav className="stage-stepper" aria-label="闖關進度">
          <button
            type="button"
            className={`stage-step ${stage === 1 ? 'is-active' : ''} ${wiringStagePassed ? 'is-passed' : ''}`}
            onClick={() => {
              if (sim.isRunning) sim.stopRun();
              setStage(1);
            }}
          >
            <span className="step-num">
              {wiringStagePassed ? <IconCheck size={12} /> : '1'}
            </span>
            <IconPlugConnected size={14} />
            <span>關卡 1：外部接線</span>
          </button>

          <IconChevronRight size={15} className="stepper-arrow" />

          <button
            type="button"
            className={`stage-step ${stage === 2 ? 'is-active' : ''} ${!wiringStagePassed ? 'is-locked' : ''}`}
            disabled={!wiringStagePassed}
            title={
              wiringStagePassed
                ? '前往關卡 2：撰寫階梯圖與模擬驗收'
                : '通過關卡 1 外部接線審核後解鎖'
            }
            onClick={() => setStage(2)}
          >
            <span className="step-num">
              {wiringStagePassed ? '2' : <IconLock size={11} />}
            </span>
            <IconTopologyStar3 size={14} />
            <span>關卡 2：撰寫階梯圖與模擬驗收</span>
          </button>
        </nav>

        <div className="top-actions">
          {stage === 2 ? (
            <>
              <div className="sim-clock">
                <span>{sim.isRunning ? 'RUN 監控中' : 'STOP 編輯模式'}</span>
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
                  disabled={
                    !wiringStagePassed ||
                    sim.wiringResult.shortCircuit ||
                    sim.compileError !== null
                  }
                >
                  <IconPlayerPlay size={15} /> 啟動模擬 (RUN)
                </button>
              ) : (
                <button type="button" className="btn-stop-sim" onClick={sim.stopRun}>
                  <IconPlayerStop size={15} /> 停止模擬 (STOP)
                </button>
              )}

              <button type="button" className="btn-secondary" onClick={sim.resetMachine}>
                <IconRotateClockwise size={14} /> 機台復歸
              </button>
            </>
          ) : (
            <div className="stage1-status-pill">
              {wiringStagePassed ? (
                <span className="pill-ok">✓ 外部接線已通過審核</span>
              ) : (
                <span className="pill-pending">請完成接線並按右側「審核外部接線」</span>
              )}
            </div>
          )}
        </div>
      </header>

      {sim.wiringResult.shortCircuit && (
        <div className="short-circuit-banner" role="alert">
          <IconAlertOctagon size={17} />
          <strong>電源短路鎖定警報：</strong>
          <span>
            {sim.wiringResult.diagnostics[0]?.message}（請移除畫布上閃爍紅色短路導線）
          </span>
        </div>
      )}

      {stage === 1 ? (
        <main className="workbench-layout stage-1-layout">
          <section className="stage1-canvas-pane">
            <WiringBoard
              netlist={netlist}
              placedComponents={placedComponents}
              wiringResult={sim.wiringResult}
              polarityLabel={ioMapping.polarityLabel}
              plcMemory={sim.plcMemory}
              plantSnapshot={sim.plantSnapshot}
              onPlaceComponent={placeComponent}
              onMoveComponent={moveComponent}
              onRemoveComponent={removeComponent}
              onToggleContactType={toggleComponentContactType}
              onAddWire={addWire}
              onRemoveWire={removeWire}
              onLoadGolden={loadGoldenWiring}
              onClearWires={clearWires}
            />
          </section>

          <WiringAuditPanel
            auditResult={wiringAuditResult}
            liveIoMapping={ioMapping}
            wiringStagePassed={wiringStagePassed}
            onRunAudit={runWiringAudit}
            onEnterStage2={handleEnterStage2}
          />
        </main>
      ) : (
        <main className="workbench-layout stage-2-layout">
          <div className="workspace-main">
            <section className="upper-pane stage2-plant-pane">
              <PlantPanel
                snapshot={sim.plantSnapshot}
                isRunning={sim.isRunning}
                buzzerSoundEnabled={sim.buzzerSoundEnabled}
                onToggleBuzzerSound={sim.setBuzzerSoundEnabled}
                onAction={sim.dispatchAction}
              />
            </section>

            <section className="lower-pane">
              <div className="lower-pane-header">
                <strong>GX Works2 2D 柵格階梯圖（11 欄 · 指令直打 · 50 步復原）</strong>
                <span className="shortcut-hint">
                  直接打字（ld x0 / or y0 / out t0 k10）· F4 轉換 · ⌃方向鍵 拉收線 · Backspace/Del 刪格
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
            ioMapping={ioMapping}
            canGrade={wiringStagePassed}
          />
        </main>
      )}
    </div>
  );
}
