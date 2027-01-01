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
  IconEye,
  IconEyeOff,
  IconInfoCircle,
  IconKey,
  IconPlugConnected,
  IconRefresh,
  IconRobot,
  IconSettings,
  IconShieldLock,
  IconSparkles,
  IconTrash,
  IconX,
} from '@tabler/icons-react';
import { useEffect, useMemo, useState } from 'react';
import { getQuestionUi } from '../questions/registry.js';
import {
  getCandidateComponentLabel,
  translateFailCode,
} from '../utils/graderPresentation.js';
import {
  AiClientError,
  buildCrossLayerDebugMessages,
  clearAiByokKeyOnly,
  clearDebugReplyCache,
  createDefaultAiConfig,
  formatPromptForClipboard,
  getCachedDebugReply,
  loadAiByokConfig,
  PROVIDER_DEFAULTS,
  requestAiCrossLayerDebug,
  saveAiByokConfig,
  type AiByokConfig,
  type AiDebugResponse,
  type AiProviderKind,
} from '../services/aiDebugClient.js';

interface AiDebugModalProps {
  /** null 表示僅開啟 BYOK 端點設定視窗；非 null 表示針對特定失敗項目進行跨層切片與 AI 除錯 */
  failure: FailureReportItem | null;
  questionId: string;
  hmiConfig?: HmiScreenConfig | null;
  netlist: Netlist;
  program: LadderProgram;
  initialOpenSettings?: boolean;
  onClose: () => void;
}

export function AiDebugModal({
  failure,
  questionId,
  hmiConfig = null,
  netlist,
  program,
  initialOpenSettings = false,
  onClose,
}: AiDebugModalProps) {
  const [config, setConfig] = useState<AiByokConfig>(() => loadAiByokConfig());
  const [showSettings, setShowSettings] = useState<boolean>(
    initialOpenSettings || failure === null,
  );
  const [showApiKey, setShowApiKey] = useState(false);
  const [settingsSavedNotice, setSettingsSavedNotice] = useState<string | null>(null);
  const [copiedNotice, setCopiedNotice] = useState(false);

  const [isLoading, setIsLoading] = useState(false);
  const [aiResponse, setAiResponse] = useState<AiDebugResponse | null>(null);
  const [aiError, setAiError] = useState<{
    kind: string;
    message: string;
  } | null>(null);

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

  // 切換失敗項目或端點時，若命中本機快取則零消耗直接呈現
  useEffect(() => {
    setAiError(null);
    if (slice === null) {
      setAiResponse(null);
      return;
    }
    const cached = getCachedDebugReply(slice, config);
    setAiResponse(cached);
  }, [slice, config.provider, config.model]);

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

  const handleProviderSwitch = (provider: AiProviderKind): void => {
    const def = PROVIDER_DEFAULTS[provider];
    const next: AiByokConfig = {
      provider,
      baseUrl: def.baseUrl,
      model: def.model,
      apiKey: provider === config.provider ? config.apiKey : '',
    };
    setConfig(next);
    setSettingsSavedNotice(null);
  };

  const handleSaveConfig = (): void => {
    saveAiByokConfig(config);
    setSettingsSavedNotice('已儲存至本機瀏覽器 localStorage（不會上傳至伺服器）');
  };

  const handleClearKey = (): void => {
    const next = clearAiByokKeyOnly();
    setConfig(next);
    setSettingsSavedNotice('已清除本機 API Key');
  };

  const handleResetDefaults = (): void => {
    const next = createDefaultAiConfig(config.provider);
    setConfig(next);
    saveAiByokConfig(next);
    setSettingsSavedNotice('已重設為預設端點參數');
  };

  const handleCopyPrompt = async (): Promise<void> => {
    if (!promptText) return;
    try {
      await navigator.clipboard.writeText(promptText);
      setCopiedNotice(true);
      window.setTimeout(() => setCopiedNotice(false), 2000);
    } catch {
      // 備援選取複製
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

  const handleRunAiDebug = async (bypassCache = false): Promise<void> => {
    if (failure === null || slice === null || ragRule === null) return;
    saveAiByokConfig(config);
    setIsLoading(true);
    setAiError(null);
    try {
      const resp = await requestAiCrossLayerDebug(config, failure, slice, ragRule, {
        bypassCache,
      });
      setAiResponse(resp);
    } catch (err) {
      if (err instanceof AiClientError) {
        setAiError({ kind: err.kind, message: err.message });
      } else {
        setAiError({
          kind: 'API_ERROR',
          message: err instanceof Error ? err.message : String(err),
        });
      }
    } finally {
      setIsLoading(false);
    }
  };

  const providerDef = PROVIDER_DEFAULTS[config.provider];
  const hasApiReady = !providerDef.requiresKey || config.apiKey.trim() !== '';
  const compressionPct =
    slice !== null && slice.totalRungCount > 0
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
      aria-label="跨層 AI 除錯助教與 BYOK 設定"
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
              <h2>
                {failure !== null
                  ? '跨層 AI 除錯助教（Program Slicer + 01300 RAG）'
                  : 'BYOK AI 除錯端點設定（僅存於本機瀏覽器）'}
              </h2>
              <span className="ai-modal-sub">
                確定性反向切片反查 Netlist + PLC-DSL，杜絕 AI 幻覺；支援免費離線檢核與自備 API 推論
              </span>
            </div>
          </div>

          <div className="ai-modal-header-actions">
            {failure !== null && (
              <>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => {
                    void handleCopyPrompt();
                  }}
                  title="將完整跨層上下文 Prompt（含外部接線、切片與規則）複製到剪貼簿，可貼到任意 AI 對話視窗使用"
                >
                  {copiedNotice ? <IconCheck size={14} /> : <IconCopy size={14} />}
                  {copiedNotice ? '已複製 Prompt' : '一鍵複製完整 Prompt'}
                </button>
                <button
                  type="button"
                  className={`btn-secondary ${showSettings ? 'btn-active' : ''}`}
                  onClick={() => setShowSettings((prev) => !prev)}
                >
                  <IconSettings size={14} /> BYOK 端點設定
                </button>
              </>
            )}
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
          {/* === BYOK 端點設定抽屜（金鑰僅存 localStorage，絕不入庫） === */}
          {showSettings && (
            <section className="ai-settings-card" aria-label="BYOK 端點設定">
              <div className="ai-settings-head">
                <strong>
                  <IconKey size={14} /> BYOK 推論端點設定（{providerDef.label}）
                </strong>
                <span className="ai-privacy-badge">
                  <IconShieldLock size={13} /> 金鑰僅存本機 localStorage，嚴禁外傳伺服器
                </span>
              </div>

              <div className="ai-provider-tabs" role="tablist">
                {(['gemini', 'openai_compatible', 'ollama'] as AiProviderKind[]).map((p) => (
                  <button
                    key={p}
                    type="button"
                    role="tab"
                    aria-selected={config.provider === p}
                    className={`ai-provider-tab ${config.provider === p ? 'is-active' : ''}`}
                    onClick={() => handleProviderSwitch(p)}
                  >
                    {PROVIDER_DEFAULTS[p].label}
                  </button>
                ))}
              </div>

              <p className="ai-provider-hint">{providerDef.hint}</p>

              <div className="ai-settings-grid">
                <label className="ai-field">
                  <span>API Base URL</span>
                  <input
                    type="text"
                    value={config.baseUrl}
                    onChange={(e) => setConfig({ ...config, baseUrl: e.target.value })}
                    placeholder={providerDef.baseUrl}
                    spellCheck={false}
                  />
                </label>

                <label className="ai-field">
                  <span>模型名稱（Model）</span>
                  <input
                    type="text"
                    value={config.model}
                    onChange={(e) => setConfig({ ...config, model: e.target.value })}
                    placeholder={providerDef.model}
                    spellCheck={false}
                  />
                </label>

                {providerDef.requiresKey && (
                  <label className="ai-field ai-field-full">
                    <span>
                      API Key（選填；未填時仍可免費使用離線靜態跨層提示與複製 Prompt）
                    </span>
                    <div className="ai-key-input-wrap">
                      <input
                        type={showApiKey ? 'text' : 'password'}
                        value={config.apiKey}
                        onChange={(e) => setConfig({ ...config, apiKey: e.target.value })}
                        placeholder={
                          config.provider === 'gemini' ? 'AIza...' : 'sk-...'
                        }
                        autoComplete="off"
                        spellCheck={false}
                      />
                      <button
                        type="button"
                        className="btn-secondary"
                        onClick={() => setShowApiKey((v) => !v)}
                        title={showApiKey ? '隱藏金鑰' : '顯示金鑰'}
                      >
                        {showApiKey ? <IconEyeOff size={14} /> : <IconEye size={14} />}
                      </button>
                      <button
                        type="button"
                        className="btn-secondary"
                        onClick={handleClearKey}
                        title="一鍵清除本機儲存的 API Key"
                      >
                        <IconTrash size={14} /> 清除金鑰
                      </button>
                    </div>
                  </label>
                )}
              </div>

              <div className="ai-settings-footer">
                <div className="ai-settings-actions">
                  <button
                    type="button"
                    className="btn-primary-sm"
                    onClick={handleSaveConfig}
                  >
                    <IconCheck size={14} /> 儲存設定至本機
                  </button>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={handleResetDefaults}
                  >
                    重設預設值
                  </button>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => {
                      clearDebugReplyCache();
                      setAiResponse(null);
                      setSettingsSavedNotice('已清空 AI 除錯回覆快取');
                    }}
                  >
                    清空回覆快取
                  </button>
                </div>
                {settingsSavedNotice !== null && (
                  <span className="ai-saved-notice">{settingsSavedNotice}</span>
                )}
              </div>
            </section>
          )}

          {/* === 針對特定失敗項目的透明上下文 ＋ 離線提示 ＋ AI 推論區 === */}
          {failure !== null && slice !== null && ragRule !== null && (
            <div className="ai-debug-columns">
              {/* 左欄：透明上下文檢視器（確定性核心產出，零幻覺可核對） */}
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
                      異常元件：<strong>{getCandidateComponentLabel(failure.failedComponent)}</strong>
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
                      <code className="ai-hash-pill" title="切片指紋（用於快取去重）">
                        #{slice.sliceHash}
                      </code>
                    </div>
                  </div>
                  <pre className="ai-code-block ai-dsl-scroll">{slice.dslSliceText}</pre>
                </section>
              </div>

              {/* 右欄：確定性離線跨層提示 ＋ BYOK AI 教學診斷 */}
              <div className="ai-answer-col">
                <section className="ai-card">
                  <div className="ai-card-head">
                    <strong>
                      <IconBolt size={14} /> 確定性跨層靜態提示（免費離線可用）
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

                <section className="ai-card ai-llm-card">
                  <div className="ai-card-head">
                    <strong>
                      <IconSparkles size={14} /> AI 助教深度跨層引導（BYOK）
                    </strong>
                    <div className="ai-llm-head-right">
                      <span className="ai-badge-muted">
                        {providerDef.label} · {config.model}
                      </span>
                      {aiResponse?.fromCache && (
                        <span className="ai-cache-hit-badge">
                          命中本機快取（0 API 消耗）
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="ai-llm-controls">
                    <button
                      type="button"
                      className="btn-ai-run"
                      onClick={() => {
                        void handleRunAiDebug(false);
                      }}
                      disabled={isLoading}
                    >
                      <IconSparkles size={15} />
                      {isLoading
                        ? '正在跨層分析中...'
                        : aiResponse !== null
                          ? '讀取／執行 AI 分析'
                          : '開始 AI 跨層除錯'}
                    </button>

                    {aiResponse !== null && (
                      <button
                        type="button"
                        className="btn-secondary"
                        onClick={() => {
                          void handleRunAiDebug(true);
                        }}
                        disabled={isLoading}
                        title="略過本機快取重新向模型推論"
                      >
                        <IconRefresh size={14} /> 重新推論
                      </button>
                    )}

                    {!hasApiReady && (
                      <button
                        type="button"
                        className="btn-secondary"
                        onClick={() => setShowSettings(true)}
                      >
                        <IconKey size={14} /> 填入 API Key / 切換 Ollama
                      </button>
                    )}
                  </div>

                  {aiError !== null && (
                    <div className="ai-error-box" role="alert">
                      <strong>無法完成 AI 推論：</strong>
                      <p>{aiError.message}</p>

                      {config.provider === 'ollama' &&
                        aiError.kind === 'CORS_OR_NETWORK' && (
                          <div className="ai-cors-troubleshoot">
                            <strong>本機 Ollama 跨網域（CORS）排查指引：</strong>
                            <ol>
                              <li>
                                確認本機已執行 <code>ollama serve</code> 且模型{' '}
                                <code>{config.model}</code> 已下載（
                                <code>ollama pull {config.model}</code>）。
                              </li>
                              <li>
                                若目前從 HTTPS（如 <code>https://wangbens.github.io</code>）連線本機 Ollama，請先設定環境變數允許來源並重啟 Ollama：
                                <pre>
                                  {
                                    'OLLAMA_ORIGINS="https://wangbens.github.io,http://localhost:*"'
                                  }
                                </pre>
                              </li>
                              <li>
                                或切換上方端點為 <strong>Google Gemini API</strong> /{' '}
                                <strong>OpenAI 相容 API</strong>，或直接點擊右上角{' '}
                                <strong>「一鍵複製完整 Prompt」</strong> 貼入外部 AI 視窗使用。
                              </li>
                            </ol>
                          </div>
                        )}
                    </div>
                  )}

                  {aiResponse !== null ? (
                    <div className="ai-response-content">{aiResponse.content}</div>
                  ) : (
                    !isLoading &&
                    aiError === null && (
                      <div className="ai-response-placeholder">
                        <p>
                          點擊「<strong>開始 AI 跨層除錯</strong>」將僅傳送左側已精簡之
                          <strong> {slice.rungs.length} 條階梯切片</strong>、
                          <strong>相關外部接線摘要</strong>與<strong>失敗日誌</strong>至您設定的{' '}
                          <code>{providerDef.label}</code> 端點，產出台灣 01300 技檢術語引導式修正教學。
                        </p>
                        <p className="ai-placeholder-sub">
                          尚未設定金鑰？可直接使用上方的免費離線跨層提示，或按右上角「一鍵複製完整 Prompt」免金鑰貼到任何 AI 工具。
                        </p>
                      </div>
                    )
                  )}
                </section>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
