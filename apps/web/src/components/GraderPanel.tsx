import type { GradeReport } from '@laddernet/core-grader';
import type { PlcMemory } from '@laddernet/core-plc';
import type { IoMappingReport } from '@laddernet/core-wiring';
import {
  IconCheck,
  IconChevronDown,
  IconChevronRight,
  IconClipboardList,
  IconPlayerPlay,
  IconTable,
  IconX,
} from '@tabler/icons-react';
import { useState } from 'react';

interface GraderPanelProps {
  report: GradeReport | null;
  isGrading: boolean;
  onRunGrade: () => void;
  plcMemory: PlcMemory | null;
  plcInputs: Record<string, boolean>;
  ioMapping: IoMappingReport;
  canGrade: boolean;
}

type RightTab = 'io' | 'grade';

export function GraderPanel({
  report,
  isGrading,
  onRunGrade,
  plcMemory,
  plcInputs,
  ioMapping,
  canGrade,
}: GraderPanelProps) {
  // Phase 2.7：進入關卡 2 預設開啟「I/O 接線對照」，按交卷後自動切至「黑箱自動批改」
  const [activeTab, setActiveTab] = useState<RightTab>('io');
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());

  const wiredInputs = ioMapping.inputs.filter((i) => i.wired);
  const wiredOutputs = ioMapping.outputs.filter((o) => o.wired);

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
          <strong className="grader-panel-title">控制監控與驗收</strong>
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
        <button
          type="button"
          className="btn-grade"
          onClick={handleGradeClick}
          disabled={isGrading || !canGrade}
          title={canGrade ? '以 dt=20ms 無頭加速執行 11 大項評分' : '請先通過關卡 1 外部接線審核'}
        >
          <IconPlayerPlay size={14} />
          {isGrading ? '批改中...' : '交卷批改'}
        </button>
      </div>

      {/* 雙分頁切換：I/O 接線對照（預設） / 黑箱自動批改 (11 大項) */}
      <div className="right-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'io'}
          className={`right-tab ${activeTab === 'io' ? 'is-active' : ''}`}
          onClick={() => setActiveTab('io')}
        >
          <IconTable size={14} /> I/O 接線對照
          <span className="tab-count">{wiredInputs.length + wiredOutputs.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'grade'}
          className={`right-tab ${activeTab === 'grade' ? 'is-active' : ''}`}
          onClick={() => setActiveTab('grade')}
        >
          <IconClipboardList size={14} /> 黑箱自動批改 (11 大項)
        </button>
      </div>

      {activeTab === 'io' ? (
        <div className="io-reference-pane">
          {/* 極性與 COM 共用端摘要 */}
          <div className="io-meta-strip">
            <span className={`io-polarity-tag ${ioMapping.polarity.toLowerCase()}`}>
              {ioMapping.polarity === 'SINK'
                ? 'Sink 漏型 (S/S→24V)'
                : ioMapping.polarity === 'SOURCE'
                  ? 'Source 源型 (S/S→0V)'
                  : '未接 S/S'}
            </span>
            <div className="io-com-tags">
              {ioMapping.comGroups
                .filter((g) => g.powerSource !== 'NONE')
                .map((g) => (
                  <span key={g.comGroup} className="io-com-chip" title={g.label}>
                    {g.comGroup}: {g.seriesContacts.length > 0 ? `經${g.seriesContacts[0]!.componentId}` : g.powerSource === 'POWER_POS' ? '24V+' : '0V'}
                  </span>
                ))}
            </div>
          </div>

          {/* X 輸入對照表（緊湊免捲動） */}
          <div className="io-section">
            <div className="io-section-title">
              <span>X 輸入對照（已接 {wiredInputs.length} 點）</span>
              <span>即時狀態</span>
            </div>
            {wiredInputs.length === 0 ? (
              <div className="io-empty-note">尚未接任何外部輸入開關</div>
            ) : (
              <table className="io-map-table">
                <tbody>
                  {wiredInputs.map((item) => {
                    const isOn = Boolean(plcInputs[item.address]);
                    return (
                      <tr key={item.address} className={isOn ? 'is-on' : ''}>
                        <td className="col-addr">{item.address}</td>
                        <td className="col-chain">{item.chainLabel}</td>
                        <td className="col-state">
                          <span className={`io-led-pill ${isOn ? 'on' : 'off'}`}>
                            {isOn ? 'ON' : 'OFF'}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>

          {/* Y 輸出對照表（緊湊免捲動） */}
          <div className="io-section">
            <div className="io-section-title">
              <span>Y 輸出與串接鏈（已接 {wiredOutputs.length} 點）</span>
              <span>即時狀態</span>
            </div>
            {wiredOutputs.length === 0 ? (
              <div className="io-empty-note">尚未接任何外部輸出負載</div>
            ) : (
              <table className="io-map-table">
                <tbody>
                  {wiredOutputs.map((item) => {
                    const isOn = Boolean(plcMemory?.Y[item.address]);
                    return (
                      <tr key={item.address} className={isOn ? 'is-on' : ''}>
                        <td className="col-addr">
                          <span>{item.address}</span>
                          <small className="col-com-sub">{item.comGroup}</small>
                        </td>
                        <td className="col-chain">
                          <span>{item.chainLabel}</span>
                          {item.comContacts.length > 0 && (
                            <span className="col-sr-tag">SR切斷</span>
                          )}
                        </td>
                        <td className="col-state">
                          <span className={`io-led-pill ${isOn ? 'on' : 'off'}`}>
                            {isOn ? 'ON' : 'OFF'}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>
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
    </aside>
  );
}
