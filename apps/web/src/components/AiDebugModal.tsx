import type { FailureReportItem } from '@laddernet/core-grader';
import type { HmiScreenConfig, LadderProgram } from '@laddernet/core-plc';
import { sliceForFailure, type DebugSlice } from '@laddernet/core-slicer';
import type { Netlist } from '@laddernet/core-wiring';
import {
  IconAlertTriangle,
  IconBolt,
  IconBook2,
  IconCheck,
  IconCode,
  IconCopy,
  IconInfoCircle,
  IconPlugConnected,
  IconRobot,
  IconShieldLock,
  IconX,
} from '@tabler/icons-react';
import { useEffect, useMemo, useState } from 'react';
import { getQuestionUi } from '../questions/registry.js';
import {
  buildCrossLayerDebugMessages,
  formatPromptForClipboard,
} from '../services/aiDebugClient.js';
import {
  getCandidateComponentLabel,
  translateFailCode,
} from '../utils/graderPresentation.js';

interface AiDebugModalProps {
  failure: FailureReportItem | null;
  questionId: string;
  hmiConfig?: HmiScreenConfig | null;
  netlist: Netlist;
  program: LadderProgram;
  onClose: () => void;
}

/**
 * 純瀏覽器離線跨層除錯檢視器（GitHub Pages 公開版預設使用）：
 * - 100% 離線執行 core-slicer 反向切片、相關 X/Y 接線對照、01300 官方規則與確定性靜態提示；
 * - 零外部 API 依賴、絕不連線任何自架 AI 伺服器、不強迫輸入任何外部 API Key。
 */
export function AiDebugModal({
  failure,
  questionId,
  hmiConfig = null,
  netlist,
  program,
  onClose,
}: AiDebugModalProps) {
  const [copiedNotice, setCopiedNotice] = useState(false);

  const slice: DebugSlice | null = useMemo(() => {
    if (failure === null) return null;
    return sliceForFailure(netlist, program, failure, {
      questionId,
      maxStlHops: 2,
      hmiConfig,
    });
  }, [failure, hmiConfig, netlist, program, questionId]);

  const ragRule = useMemo(() => {
    if (failure === null) return null;
    return getQuestionUi(questionId).lookupRagRule(failure);
  }, [failure, questionId]);

  const promptText = useMemo(() => {
    if (failure === null || slice === null || ragRule === null) return '';
    return formatPromptForClipboard(
      buildCrossLayerDebugMessages(failure, slice, ragRule),
    );
  }, [failure, slice, ragRule]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const handleCopyPrompt = async (): Promise<void> => {
    if (!promptText) return;
    try {
      await navigator.clipboard.writeText(promptText);
      setCopiedNotice(true);
      window.setTimeout(() => setCopiedNotice(false), 2000);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = promptText;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      setCopiedNotice(true);
      window.setTimeout(() => setCopiedNotice(false), 2000);
    }
  };

  if (failure === null || slice === null || ragRule === null) {
    return null;
  }

  const compressionPct =
    slice.totalRungCount > 0
      ? Math.max(
          0,
          Math.round(
            ((slice.totalRungCount - slice.rungs.length) / slice.totalRungCount) * 100,
          ),
        )
      : 0;

  return (
    <div
      className="ai-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="純離線跨層除錯診斷"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="ai-modal-shell">
        <header className="ai-modal-header">
          <div className="ai-modal-title-group">
            <div className="ai-modal-icon">
              <IconRobot size={18} />
            </div>
            <div>
              <h2>跨層除錯診斷（純瀏覽器離線模式 · core-slicer）</h2>
              <span className="ai-modal-sub">
                確定性反向切片反查 Netlist ＋ PLC-DSL 與 01300 官方規則，零外部 API 依賴
              </span>
            </div>
          </div>

          <div className="ai-modal-header-actions">
            <button
              type="button"
              className="btn-secondary"
              onClick={() => {
                void handleCopyPrompt();
              }}
              title="將精簡跨層除錯上下文複製到剪貼簿，可貼入其他 AI 工具使用"
            >
              {copiedNotice ? <IconCheck size={14} /> : <IconCopy size={14} />}
              {copiedNotice ? '已複製 Prompt' : '一鍵複製完整 Prompt'}
            </button>
            <button
              type="button"
              className="btn-icon-close"
              onClick={onClose}
              aria-label="關閉除錯視窗"
            >
              <IconX size={16} />
            </button>
          </div>
        </header>

        <div className="ai-modal-body">
          <div className="ai-debug-columns">
            {/* 左欄：確定性跨層上下文（切片＋接線對照＋官方規則） */}
            <div className="ai-context-col">
              <section className="ai-card">
                <div className="ai-card-head">
                  <strong>
                    <IconAlertTriangle size={14} /> 1. 批改失敗日誌（
                    {translateFailCode(failure.failCode)}）
                  </strong>
                  <span className={`tier-pill ${failure.tier.toLowerCase()}`}>
                    {failure.tier === 'PRIMARY' ? '主要 0 容錯' : '次要功能'}
                  </span>
                </div>
                <p className="ai-failure-desc">{failure.errorMsg}</p>
                <div className="ai-meta-grid">
                  <span>
                    測項：<strong>{failure.caseName}</strong>
                  </span>
                  <span>
                    異常元件：
                    <strong>
                      {getCandidateComponentLabel(failure.failedComponent, questionId)}
                    </strong>
                  </span>
                  <span>
                    反查目標：
                    <code>
                      {slice.targetOutputs.length > 0
                        ? slice.targetOutputs.join(', ')
                        : '無對應軟元件'}
                    </code>
                  </span>
                  <span>
                    時間點：<code>t = {(failure.timeMs / 1000).toFixed(2)}s</code>
                  </span>
                </div>
                <div className="ai-diff-box">
                  <div className="ai-diff-row expected">
                    <strong>預期：</strong>
                    <span>{failure.expected}</span>
                  </div>
                  <div className="ai-diff-row actual">
                    <strong>實際：</strong>
                    <span>{failure.actual}</span>
                  </div>
                </div>
              </section>

              <section className="ai-card">
                <div className="ai-card-head">
                  <strong>
                    <IconBook2 size={14} /> 2. 官方 01300 規則片段（Static RAG）
                  </strong>
                  <span className="ai-badge-muted">{ragRule.section}</span>
                </div>
                <p className="ai-rag-title">{ragRule.title}</p>
                <p className="ai-rag-body">{ragRule.officialRule}</p>
              </section>

              <section className="ai-card">
                <div className="ai-card-head">
                  <strong>
                    <IconPlugConnected size={14} /> 3. 跨層外部接線摘要（僅此切片相關 X / Y）
                  </strong>
                  <span className="ai-badge-muted">
                    X:{slice.relevantInputs.length} / Y:{slice.relevantOutputs.length}
                  </span>
                </div>
                <pre className="ai-code-block">{slice.wiringSummaryText}</pre>
              </section>

              <section className="ai-card">
                <div className="ai-card-head">
                  <strong>
                    <IconCode size={14} /> 4. 精簡 PLC-DSL 反向切片（core-slicer）
                  </strong>
                  <div className="ai-slice-badges">
                    <span className="ai-badge-accent">
                      {slice.rungs.length} / {slice.totalRungCount} 階梯
                      {compressionPct > 0 ? ` (-${compressionPct}%)` : ''}
                    </span>
                    <code className="ai-hash-pill" title="切片指紋">
                      #{slice.sliceHash}
                    </code>
                  </div>
                </div>
                <pre className="ai-code-block ai-dsl-scroll">{slice.dslSliceText}</pre>
              </section>
            </div>

            {/* 右欄：100% 離線確定性診斷提示與官方排錯檢核清單 */}
            <div className="ai-answer-col">
              <section className="ai-card">
                <div className="ai-card-head">
                  <strong>
                    <IconBolt size={14} /> 確定性跨層靜態診斷提示
                  </strong>
                  <span className="ai-badge-muted">
                    {slice.staticHints.length} 項線索
                  </span>
                </div>

                {slice.staticHints.length > 0 ? (
                  <ul className="ai-hints-list">
                    {slice.staticHints.map((h, i) => (
                      <li
                        key={`${h.code}-${i}`}
                        className={`ai-hint-item sev-${h.severity.toLowerCase()}`}
                      >
                        <div className="ai-hint-title">
                          {h.severity === 'HIGH' ? (
                            <IconAlertTriangle size={14} />
                          ) : (
                            <IconInfoCircle size={14} />
                          )}
                          <strong>{h.title}</strong>
                        </div>
                        <p>{h.detail}</p>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="ai-empty-note">
                    未偵測到明顯靜態接線衝突（如雙線圈或外接 NC 雙重反轉），請依下方官方檢核清單排查時序與邏輯條件。
                  </p>
                )}

                <div className="ai-offline-checklist">
                  <strong>對應官方排錯檢核清單：</strong>
                  <ul>
                    {ragRule.offlineChecklist.map((item, idx) => (
                      <li key={idx}>{item}</li>
                    ))}
                  </ul>
                </div>
              </section>

              <section className="ai-card">
                <div className="ai-card-head">
                  <strong>
                    <IconShieldLock size={14} /> 純瀏覽器離線模式說明
                  </strong>
                  <span className="ai-badge-muted">0 外部 API 依賴</span>
                </div>
                <div className="ai-response-placeholder">
                  <p>
                    目前為公開離線檢視模式：所有反向階梯切片（
                    <strong>{slice.rungs.length} 階</strong>）、外部接線反查與靜態衝突診斷皆於瀏覽器本機完成，無需填寫任何 API Key，亦不會發送任何資料至外部伺服器。
                  </p>
                  <p className="ai-placeholder-sub">
                    若需搭配其他 AI 工具深入分析，可直接點擊右上角「<strong>一鍵複製完整 Prompt</strong>」。
                  </p>
                </div>
              </section>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
