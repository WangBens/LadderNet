import type { GradeReport } from '@laddernet/core-grader';
import type { PlcMemory } from '@laddernet/core-plc';
import {
  IconCheck,
  IconChevronDown,
  IconChevronRight,
  IconPlayerPlay,
  IconX,
} from '@tabler/icons-react';
import { useState } from 'react';

interface GraderPanelProps {
  report: GradeReport | null;
  isGrading: boolean;
  onRunGrade: () => void;
  plcMemory: PlcMemory | null;
  plcInputs: Record<string, boolean>;
}

const MONITOR_X = ['X0', 'X1', 'X2', 'X3', 'X4', 'X5', 'X6'] as const;
const MONITOR_Y = ['Y0', 'Y1', 'Y2', 'Y3', 'Y4', 'Y5', 'Y6', 'Y7', 'Y10'] as const;

export function GraderPanel({
  report,
  isGrading,
  onRunGrade,
  plcMemory,
  plcInputs,
}: GraderPanelProps) {
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());

  const toggleExpand = (id: string): void => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <aside className="grader-panel">
      <div className="grader-header">
        <div>
          <h2>黑箱自動批改（11 大項）</h2>
          <p className="grader-sub">01300-10802101 雙軌評分 · 固定步長 dt = 20ms</p>
        </div>
        <button
          type="button"
          className="btn-grade"
          onClick={onRunGrade}
          disabled={isGrading}
        >
          <IconPlayerPlay size={16} />
          {isGrading ? '批改中...' : '交卷批改'}
        </button>
      </div>

      {/* 即時 I/O 與關鍵內部狀態監視 */}
      <div className="io-monitor">
        <div className="io-row">
          <span className="io-label">X 輸入</span>
          <div className="io-pills">
            {MONITOR_X.map((addr) => (
              <span key={addr} className={`io-pill ${plcInputs[addr] ? 'on' : ''}`}>
                {addr}
              </span>
            ))}
          </div>
        </div>
        <div className="io-row">
          <span className="io-label">Y 輸出</span>
          <div className="io-pills">
            {MONITOR_Y.map((addr) => (
              <span key={addr} className={`io-pill ${plcMemory?.Y[addr] ? 'on' : ''}`}>
                {addr}
              </span>
            ))}
          </div>
        </div>
      </div>

      {report === null ? (
        <div className="grader-empty">
          <p>點擊「交卷批改」將於瀏覽器內以無頭虛擬時間高速執行：</p>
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
              {report.passed ? <IconCheck size={20} /> : <IconX size={20} />}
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
