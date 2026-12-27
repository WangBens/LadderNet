import type { FailureReportItem, GradeReport } from '@laddernet/core-grader';
import type { LadderProgram, PlcMemory } from '@laddernet/core-plc';
import type { IoMappingReport, Netlist } from '@laddernet/core-wiring';
import {
  IconCheck,
  IconChevronDown,
  IconChevronRight,
  IconClipboardList,
  IconPlayerPlay,
  IconRobot,
  IconSettings,
  IconSparkles,
  IconTable,
  IconX,
} from '@tabler/icons-react';
import { useState } from 'react';
import { AiDebugModal } from './AiDebugModal.js';
import { IoReferenceTable } from './IoReferenceTable.js';

interface GraderPanelProps {
  questionId: string;
  netlist: Netlist;
  program: LadderProgram;
  report: GradeReport | null;
  isGrading: boolean;
  onRunGrade: () => void;
  plcMemory: PlcMemory | null;
  plcInputs: Record<string, boolean>;
  ioMapping: IoMappingReport;
  canGrade: boolean;
  defaultTab?: 'io' | 'grade';
}

type RightTab = 'io' | 'grade';

export function GraderPanel({
  questionId,
  netlist,
  program,
  report,
  isGrading,
  onRunGrade,
  plcMemory,
  plcInputs,
  ioMapping,
  canGrade,
  defaultTab = 'grade',
}: GraderPanelProps) {
  const [activeTab, setActiveTab] = useState<RightTab>(defaultTab);
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());
  const [aiModalState, setAiModalState] = useState<{
    open: boolean;
    failure: FailureReportItem | null;
    openSettings: boolean;
  }>({ open: false, failure: null, openSettings: false });

  const wiredCount =
    ioMapping.inputs.filter((i) => i.wired).length +
    ioMapping.outputs.filter((o) => o.wired).length;

  const toggleExpand = (id: string): void => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleGradeClick = (): void => {
    setActiveTab('grade');
    onRunGrade();
  };

  return (
    <aside className="grader-panel">
      {/* 頂部常駐交卷批改與合格摘要 */}
      <div className="grader-header compact">
        <div className="grader-status-summary">
          <strong className="grader-panel-title">關卡 3：黑箱批改與監控</strong>
          {report !== null ? (
            <span className={`mini-grade-pill ${report.passed ? 'pass' : 'fail'}`}>
              {report.passed
                ? `PASS · 主 ${report.primaryPassed}/${report.primaryTotal}`
                : `FAIL · 主錯 ${report.primaryFailed} / 次錯 ${report.secondaryFailed}`}
            </span>
          ) : (
            <span className="mini-grade-pill idle">尚未交卷批改</span>
          )}
        </div>
        <div className="grader-header-actions">
          <button
            type="button"
            className="btn-ai-settings-mini"
            onClick={() =>
              setAiModalState({ open: true, failure: null, openSettings: true })
            }
            title="設定 BYOK AI 除錯端點（Gemini / OpenAI 相容 / 本機 Ollama）"
          >
            <IconSettings size={13} /> AI 設定
          </button>
          <button
            type="button"
            className="btn-grade"
            onClick={handleGradeClick}
            disabled={isGrading || !canGrade}
            title={canGrade ? '以 dt=20ms 無頭加速執行 11 大項評分' : '請先通過接線審核與階梯圖 F4 轉換'}
          >
            <IconPlayerPlay size={14} />
            {isGrading ? '批改中...' : '交卷批改'}
          </button>
        </div>
      </div>

      {/* 雙分頁切換：黑箱自動批改 (11 大項) / 即時 I/O 燈號對照 */}
      <div className="right-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'grade'}
          className={`right-tab ${activeTab === 'grade' ? 'is-active' : ''}`}
          onClick={() => setActiveTab('grade')}
        >
          <IconClipboardList size={14} /> 黑箱自動批改 (11 大項)
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'io'}
          className={`right-tab ${activeTab === 'io' ? 'is-active' : ''}`}
          onClick={() => setActiveTab('io')}
        >
          <IconTable size={14} /> 即時 I/O 對照
          <span className="tab-count">{wiredCount}</span>
        </button>
      </div>

      {activeTab === 'io' ? (
        <IoReferenceTable
          ioMapping={ioMapping}
          plcInputs={plcInputs}
          plcMemory={plcMemory}
        />
      ) : report === null ? (
        <div className="grader-empty">
          <p>點擊上方「交卷批改」將於瀏覽器內以無頭虛擬時間（固定步長 `dt = 20ms`）高速執行：</p>
          <ul>
            <li>§4 硬體與接線合規檢核（PL 串 MC、EMO 經 SR、TH 為 NC）</li>
            <li>官方評審表 壹～拾壹 全部 11 大項（含 1Hz 反相交互閃爍與 CB1/CB2 安全電驛測試）</li>
            <li>主要功能 0 容錯 ＋ 次要功能 65 項（容許 ≤ 13 項）雙軌結算</li>
          </ul>
        </div>
      ) : (
        <div className="grader-results">
          <div className={`grade-banner ${report.passed ? 'pass' : 'fail'}`}>
            <div className="grade-banner-title">
              {report.passed ? <IconCheck size={18} /> : <IconX size={18} />}
              <strong>{report.passed ? '術科評定：合格 (PASS)' : '術科評定：不合格 (FAIL)'}</strong>
            </div>
            <span className="grade-time">
              耗時 {Math.round(report.elapsedWallMs)} ms · 模擬{' '}
              {(report.simulatedVirtualMs / 1000).toFixed(1)}s
            </span>
          </div>

          <div className="tier-cards">
            <div className={`tier-card ${report.primaryFailed === 0 ? 'ok' : 'bad'}`}>
              <span className="tier-title">主要功能（0 容錯）</span>
              <strong>
                {report.primaryPassed} / {report.primaryTotal}
              </strong>
              <span className="tier-foot">錯誤：{report.primaryFailed} 項</span>
            </div>
            <div
              className={`tier-card ${
                report.secondaryFailed <= report.secondaryMaxAllowed ? 'ok' : 'bad'
              }`}
            >
              <span className="tier-title">次要功能（門檻 ≤ {report.secondaryMaxAllowed}）</span>
              <strong>
                錯誤 {report.secondaryFailed} / {report.secondaryTotal}
              </strong>
              <span className="tier-foot">通過：{report.secondaryPassed} 項</span>
            </div>
          </div>

          <div className="case-list">
            {report.caseResults.map((c) => {
              const expanded = expandedIds.has(c.caseId) || !c.passed;
              return (
                <div
                  key={c.caseId}
                  className={`case-item ${c.passed ? 'is-pass' : 'is-fail'}`}
                >
                  <button
                    type="button"
                    className="case-item-header"
                    onClick={() => toggleExpand(c.caseId)}
                  >
                    <span className="case-item-left">
                      {expanded ? <IconChevronDown size={14} /> : <IconChevronRight size={14} />}
                      <span className={`case-dot ${c.passed ? 'ok' : 'bad'}`} />
                      <span className="case-title">{c.caseName}</span>
                    </span>
                    <span className="case-badge">
                      {c.passed
                        ? 'PASS'
                        : `P:${c.primaryFailed} / S:${c.secondaryFailed}`}
                    </span>
                  </button>

                  {expanded && c.failures.length > 0 && (
                    <div className="failure-list">
                      {c.failures.map((f, idx) => (
                        <div key={idx} className="failure-card">
                          <div className="failure-top">
                            <span className={`tier-pill ${f.tier.toLowerCase()}`}>
                              {f.tier}
                            </span>
                            <code>{f.failCode}</code>
                            <span className="failure-comp">元件：{f.failedComponent}</span>
                            <span className="failure-t">t={(f.timeMs / 1000).toFixed(2)}s</span>
                          </div>
                          <p className="failure-msg">{f.errorMsg}</p>
                          <div className="failure-diff">
                            <span>預期：{f.expected}</span>
                            <span>實際：{f.actual}</span>
                          </div>
                          <div className="failure-actions">
                            <button
                              type="button"
                              className="btn-ai-debug"
                              onClick={() =>
                                setAiModalState({
                                  open: true,
                                  failure: f,
                                  openSettings: false,
                                })
                              }
                              title="以 core-slicer 反向切片＋外部接線摘要進行跨層 AI 除錯（支援離線靜態提示與 BYOK）"
                            >
                              <IconSparkles size={13} />
                              <IconRobot size={13} /> AI 跨層除錯
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {aiModalState.open && (
        <AiDebugModal
          failure={aiModalState.failure}
          questionId={questionId}
          netlist={netlist}
          program={program}
          initialOpenSettings={aiModalState.openSettings}
          onClose={() =>
            setAiModalState({ open: false, failure: null, openSettings: false })
          }
        />
      )}
    </aside>
  );
}
