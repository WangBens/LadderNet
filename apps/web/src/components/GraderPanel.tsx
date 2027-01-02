import type { FailureReportItem, GradeReport } from '@laddernet/core-grader';
import type { HmiScreenConfig, LadderProgram, PlcMemory } from '@laddernet/core-plc';
import type {
  CommWiringStatus,
  IoMappingReport,
  Netlist,
  ProxWiringStatus,
  ServoWiringStatus,
} from '@laddernet/core-wiring';
import {
  IconArrowDownRight,
  IconCheck,
  IconChevronDown,
  IconChevronRight,
  IconClipboardList,
  IconPlayerPlay,
  IconRobot,
  IconSettings,
  IconSparkles,
  IconTable,
  IconTargetArrow,
  IconX,
} from '@tabler/icons-react';
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { getQuestionUi } from '../questions/registry.js';
import {
  getCandidateComponentLabel,
  isComplianceCase,
  summarizeGradeForCandidate,
  translateFailCode,
  type PriorityFixSuggestion,
} from '../utils/graderPresentation.js';
import { IoReferenceTable } from './IoReferenceTable.js';

const AiDebugModal = lazy(() =>
  import('./AiDebugModal.js').then((m) => ({ default: m.AiDebugModal })),
);

interface GraderPanelProps {
  questionId: string;
  stageNumber?: number;
  hmiConfig?: HmiScreenConfig | null;
  netlist: Netlist;
  program: LadderProgram;
  report: GradeReport | null;
  isGrading: boolean;
  onRunGrade: () => void;
  plcMemory: PlcMemory | null;
  plcInputs: Record<string, boolean>;
  ioMapping: IoMappingReport;
  servoChannel?: ServoWiringStatus | null;
  commChannel?: CommWiringStatus | null;
  proxChannel?: ProxWiringStatus | null;
  q6PlcInputType?: 'PNP' | 'NPN';
  canGrade: boolean;
  usedDemoWiring?: boolean;
  usedDemoHmi?: boolean;
  usedDemoLadder?: boolean;
  defaultTab?: 'io' | 'grade';
}

type RightTab = 'io' | 'grade';

export function GraderPanel({
  questionId,
  stageNumber = 3,
  hmiConfig = null,
  netlist,
  program,
  report,
  isGrading,
  onRunGrade,
  plcMemory,
  plcInputs,
  ioMapping,
  servoChannel = null,
  commChannel = null,
  proxChannel = null,
  q6PlcInputType = 'PNP',
  canGrade,
  usedDemoWiring = false,
  usedDemoHmi = false,
  usedDemoLadder = false,
  defaultTab = 'grade',
}: GraderPanelProps) {
  const questionUi = useMemo(() => getQuestionUi(questionId), [questionId]);
  const isQ2 = questionId === 'q2';
  const isQ3 = questionId === 'q3';
  const isQ4 = questionId === 'q4';
  const isQ5 = questionId === 'q5';
  const isQ6 = questionId === 'q6';
  const caseCountLabel = questionUi.functionalCaseCountLabel;
  const complianceClauseLabel = questionUi.complianceClauseLabel;
  const [activeTab, setActiveTab] = useState<RightTab>(defaultTab);
  // Phase 3.6：11 大項（與 §4 合規項）預設全數摺疊為精簡單行清單，點擊才展開細項
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());
  const caseItemRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const [aiModalState, setAiModalState] = useState<{
    open: boolean;
    failure: FailureReportItem | null;
    openSettings: boolean;
  }>({ open: false, failure: null, openSettings: false });

  useEffect(() => {
    setExpandedIds(new Set());
  }, [report]);

  const candidateSummary = useMemo(
    () => (report !== null ? summarizeGradeForCandidate(report) : null),
    [report],
  );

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

  const handleJumpToPriorityFix = (fix: PriorityFixSuggestion): void => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      next.add(fix.firstCaseId);
      return next;
    });
    window.setTimeout(() => {
      const el = caseItemRefs.current.get(fix.firstCaseId);
      el?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 30);
  };

  return (
    <aside className="grader-panel">
      {/* 頂部常駐交卷批改與考生友善精簡結果 */}
      <div className="grader-header compact">
        <div className="grader-status-summary">
          <strong className="grader-panel-title">關卡 {stageNumber}：黑箱批改與監控</strong>
          {candidateSummary !== null && report !== null ? (
            <span className={`mini-grade-pill ${report.passed ? 'pass' : 'fail'}`}>
              {report.passed
                ? candidateSummary.secondaryOnlyFailedCaseCount === 0
                  ? `合格 · ${candidateSummary.fullyPassedFunctionalCount}/${candidateSummary.functionalCaseCount} 大項全過`
                  : `合格 · 主全過（${candidateSummary.secondaryOnlyFailedCaseCount} 項含次錯）`
                : candidateSummary.failedPrimaryCaseCount > 0
                  ? `不合格 · ${candidateSummary.failedPrimaryCaseCount}/${candidateSummary.functionalCaseCount} 項主要未過`
                  : !candidateSummary.compliancePassed
                    ? '不合格 · 合規項目未過'
                    : `不合格 · 次錯 ${report.secondaryFailed}/${report.secondaryMaxAllowed}`}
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
            title={
              canGrade
                ? `以 dt=20ms 無頭加速執行 ${caseCountLabel}評分`
                : '請先通過前置接線／HMI 審核與階梯圖 F4 轉換'
            }
          >
            <IconPlayerPlay size={14} />
            {isGrading ? '批改中...' : '交卷批改'}
          </button>
        </div>
      </div>

      {/* 雙分頁切換：黑箱自動批改 / 即時 I/O（與 HMI）對照 */}
      <div className="right-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'grade'}
          className={`right-tab ${activeTab === 'grade' ? 'is-active' : ''}`}
          onClick={() => setActiveTab('grade')}
        >
          <IconClipboardList size={14} /> 黑箱自動批改 ({caseCountLabel})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'io'}
          className={`right-tab ${activeTab === 'io' ? 'is-active' : ''}`}
          onClick={() => setActiveTab('io')}
        >
          <IconTable size={14} /> 即時 I/O{hmiConfig ? '/HMI' : ''} 對照
          <span className="tab-count">{wiredCount}</span>
        </button>
      </div>

      {activeTab === 'io' ? (
        <IoReferenceTable
          questionId={questionId}
          netlist={netlist}
          ioMapping={ioMapping}
          plcInputs={plcInputs}
          plcMemory={plcMemory}
          hmiConfig={hmiConfig}
          servoChannel={servoChannel}
          commChannel={commChannel}
          proxChannel={proxChannel}
          q6PlcInputType={q6PlcInputType}
        />
      ) : report === null || candidateSummary === null ? (
        <div className="grader-empty">
          <p>按「交卷批改」1 秒完成全項自動檢核：</p>
          {isQ6 ? (
            <ul>
              <li>{complianceClauseLabel} 合規檢查（PL3 代 SV、PB6 / SMC_OL / INV_OL 1b NC 斷線保護、§七 PNP/NPN 極性與變頻器乾接點隔離）</li>
              <li>官方 壹～柒 全部 {caseCountLabel}（自動 6 階遲滯與升降交錯、S5 警報消音、手動 SV/M1/M2 水位限制、COS=0 M8034 停機與 SMC/INV 雙過載）</li>
              <li>主要功能 0 容錯 ＋ 次要功能 69 項（門檻 ≤ {questionUi.testbenchSuite.secondaryMaxAllowed} 項）</li>
            </ul>
          ) : isQ5 ? (
            <ul>
              <li>{complianceClauseLabel} 合規檢查（PL1/PL2 經 MC、MC1↔MC2 外部互鎖、TH 1b NC）</li>
              <li>官方 壹～拾貳 全部 {caseCountLabel}（手動／自動 10s 預告、2s 反轉、活體防夾 PH、TH/PB3、§6.4 開機過載與 §6.5 輸出確認）</li>
              <li>主要功能 0 容錯 ＋ 次要功能 101 項（門檻 ≤ {questionUi.testbenchSuite.secondaryMaxAllowed} 項）</li>
            </ul>
          ) : isQ4 ? (
            <ul>
              <li>{complianceClauseLabel} 合規檢查（PB4 / TH 1b NC 斷線保護、RS-485 與混壓 COM 隔離）</li>
              <li>官方 壹～伍 全部 {caseCountLabel}（四段料位補償、手動 5s／LS-G、自動殘料 15s＋3 次計量、EMS/TH 與斷電 ≤5s/&gt;5s）</li>
              <li>主要功能 0 容錯 ＋ 次要功能 55 項（門檻 ≤ {questionUi.testbenchSuite.secondaryMaxAllowed} 項）</li>
            </ul>
          ) : isQ3 ? (
            <ul>
              <li>{complianceClauseLabel} 合規檢查（LSL/LSR Light-ON NC、DOG Dark-ON、EMS 1b、OPC/SG 與 X5 空置）</li>
              <li>官方 壹～玖 全部 {caseCountLabel}（送電 5s、寸動換算、DZRN 原點、MPG/SAVE、單步反向、連續循環與 EMS）</li>
              <li>主要功能 0 容錯 ＋ 次要功能 107 項（門檻 ≤ {questionUi.testbenchSuite.secondaryMaxAllowed} 項）</li>
            </ul>
          ) : isQ2 ? (
            <ul>
              <li>{complianceClauseLabel} 合規檢查（TH1/TH2/EMS 常閉 NC 與 7&quot; HMI）</li>
              <li>官方 一～九 全部 {caseCountLabel}（含 COS1 三模式、單雙過載與 §7.4 輸出確認）</li>
              <li>主要功能 0 容錯 ＋ 次要功能（門檻 ≤ {questionUi.testbenchSuite.secondaryMaxAllowed} 項）</li>
            </ul>
          ) : (
            <ul>
              <li>{complianceClauseLabel} 合規檢查（PL 串 MC、EMO 經 SR、TH 為 NC）</li>
              <li>官方 壹～拾壹 全部 {caseCountLabel}與安全電驛測試</li>
              <li>主要功能 0 容錯 ＋ 次要功能 65 項（容許 ≤ {questionUi.testbenchSuite.secondaryMaxAllowed}）</li>
            </ul>
          )}
        </div>
      ) : (
        <div className="grader-results">
          {/* 1. 結果結論卡（考生語言，先給結論） */}
          <div className={`grade-conclusion-card ${report.passed ? 'pass' : 'fail'}`}>
            <div className="grade-banner-title">
              {report.passed ? <IconCheck size={19} /> : <IconX size={19} />}
              <strong>
                {report.passed ? '術科評定：合格 (PASS)' : '術科評定：不合格'}
              </strong>
            </div>

            <div className="grade-rule-lines">
              <div
                className={`grade-rule-line ${
                  report.primaryFailed === 0 && candidateSummary.compliancePassed
                    ? 'is-ok'
                    : 'is-bad'
                }`}
              >
                <span className="rule-dot" aria-hidden="true" />
                <span>{candidateSummary.primaryHeadline}</span>
              </div>
              <div
                className={`grade-rule-line ${
                  candidateSummary.secondaryWithinLimit ? 'is-ok' : 'is-bad'
                }`}
              >
                <span className="rule-dot" aria-hidden="true" />
                <span>{candidateSummary.secondaryHeadline}</span>
              </div>
            </div>

            {(() => {
              const demoParts: string[] = [];
              if (usedDemoWiring) demoParts.push('外部接線');
              if (isQ2 && usedDemoHmi) demoParts.push('7 吋 HMI');
              if (usedDemoLadder) demoParts.push('階梯圖');
              if (demoParts.length === 0) return null;
              return (
                <div className="grade-demo-note">
                  註：{demoParts.join('、')}為套用示範（供練習與參考）
                </div>
              );
            })()}

            <details className="grade-tech-details">
              <summary>檢核詳情（{Math.round(report.elapsedWallMs)} ms）</summary>
              <div className="grade-tech-details-body">
                模擬時長 {(report.simulatedVirtualMs / 1000).toFixed(1)}s · 檢核點通過：主要{' '}
                {report.primaryPassed}/{report.primaryTotal}、次要 {report.secondaryPassed}/
                {report.secondaryTotal}
              </div>
            </details>
          </div>

          {/* 2. 不合格時：離合格還差／建議優先修復 Top-2 卡片 */}
          {!report.passed && candidateSummary.priorityFixes.length > 0 && (
            <div className="priority-fix-card" role="region" aria-label="建議優先修復項目">
              <div className="priority-fix-head">
                <IconTargetArrow size={16} />
                <strong>離合格還差 · 建議優先修復</strong>
              </div>
              {candidateSummary.prioritySummaryLine !== null && (
                <p className="priority-fix-lead">{candidateSummary.prioritySummaryLine}</p>
              )}
              <div className="priority-fix-list">
                {candidateSummary.priorityFixes.map((fix) => (
                  <div key={fix.componentId} className="priority-fix-row">
                    <button
                      type="button"
                      className="priority-fix-jump"
                      onClick={() => handleJumpToPriorityFix(fix)}
                      title="點擊展開並定位至該元件的首個未通過測項"
                    >
                      <span className="priority-fix-text">
                        <span className="priority-fix-name">{fix.displayName}</span>
                        <span className="priority-fix-meta">
                          影響 {fix.affectedCases} 個測項（
                          {fix.primaryHits > 0 ? `主 ${fix.primaryHits}` : ''}
                          {fix.primaryHits > 0 && fix.secondaryHits > 0 ? ' / ' : ''}
                          {fix.secondaryHits > 0 ? `次 ${fix.secondaryHits}` : ''}）
                        </span>
                      </span>
                      <IconArrowDownRight size={14} className="priority-jump-ico" />
                    </button>
                    <button
                      type="button"
                      className="btn-ai-debug is-compact"
                      onClick={() =>
                        setAiModalState({
                          open: true,
                          failure: fix.firstFailure,
                          openSettings: false,
                        })
                      }
                      title={`直接針對 ${fix.displayName} 啟動 AI 跨層除錯`}
                    >
                      <IconSparkles size={13} /> AI 除錯
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 3. 下方 11 大項（與 §4 合規項）預設全部摺疊為精簡單行清單，點擊任一項才展開 */}
          {(() => {
            const complianceCaseCount = report.caseResults.filter(isComplianceCase).length;
            return (
              <div className="case-list-heading">
                <span>各測項檢核結果（點擊展開細節）</span>
                <span className="case-list-counter">
                  功能 {candidateSummary.fullyPassedFunctionalCount}/
                  {candidateSummary.functionalCaseCount} 大項全過
                  {candidateSummary.secondaryOnlyFailedCaseCount > 0
                    ? `（另 ${candidateSummary.secondaryOnlyFailedCaseCount} 項僅次錯）`
                    : ''}
                  {complianceCaseCount > 0
                    ? `（另含硬體／HMI 合規 ${complianceCaseCount} 項）`
                    : ''}
                </span>
              </div>
            );
          })()}

          <div className="case-list">
            {report.caseResults.map((c) => {
              const expanded = expandedIds.has(c.caseId);
              const isComp = isComplianceCase(c);
              return (
                <div
                  key={c.caseId}
                  ref={(el) => {
                    if (el) caseItemRefs.current.set(c.caseId, el);
                    else caseItemRefs.current.delete(c.caseId);
                  }}
                  className={`case-item ${c.passed ? 'is-pass' : 'is-fail'} ${expanded ? 'is-expanded' : 'is-collapsed'}`}
                  data-case-id={c.caseId}
                >
                  <button
                    type="button"
                    className="case-item-header"
                    onClick={() => toggleExpand(c.caseId)}
                    aria-expanded={expanded}
                  >
                    <span className="case-item-left">
                      {expanded ? (
                        <IconChevronDown size={14} />
                      ) : (
                        <IconChevronRight size={14} />
                      )}
                      <span className={`case-dot ${c.passed ? 'ok' : 'bad'}`} />
                      <span className="case-title">{c.caseName}</span>
                    </span>
                    <span className="case-badge">
                      {c.passed
                        ? '通過'
                        : isComp
                          ? '合規未過'
                          : c.primaryFailed > 0
                            ? '主要未過'
                            : `次錯 ${c.secondaryFailed}`}
                    </span>
                  </button>

                  {expanded && (
                    <div className="case-expanded-body">
                      <div className="case-assert-meta">
                        檢核點統計：主要 {c.primaryTotal - c.primaryFailed}/{c.primaryTotal} ·
                        次要 {c.secondaryTotal - c.secondaryFailed}/{c.secondaryTotal}
                      </div>

                      {c.failures.length === 0 ? (
                        <p className="case-pass-note">
                          ✓ 本項全部時序與動作檢核均符合官方基準規格。
                        </p>
                      ) : (
                        <div className="failure-list">
                          {c.failures.map((f, idx) => (
                            <div key={idx} className="failure-card">
                              <div className="failure-top">
                                <span className={`tier-pill ${f.tier.toLowerCase()}`}>
                                  {f.tier === 'PRIMARY' ? '主要（0容錯）' : '次要'}
                                </span>
                                <span className="failure-code-zh">
                                  {translateFailCode(f.failCode)}
                                </span>
                                <span className="failure-comp">
                                  元件：{getCandidateComponentLabel(f.failedComponent)}
                                </span>
                                <span className="failure-t">
                                  t={(f.timeMs / 1000).toFixed(2)}s
                                </span>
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
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {aiModalState.open && (
        <Suspense
          fallback={
            <div className="modal-backdrop" role="status">
              <div className="stage-suspense-card">載入 AI 跨層除錯模組…</div>
            </div>
          }
        >
          <AiDebugModal
            failure={aiModalState.failure}
            questionId={questionId}
            hmiConfig={hmiConfig}
            netlist={netlist}
            program={program}
            initialOpenSettings={aiModalState.openSettings}
            onClose={() =>
              setAiModalState({ open: false, failure: null, openSettings: false })
            }
          />
        </Suspense>
      )}
    </aside>
  );
}
