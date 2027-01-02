import type { FailureReportItem, GradeReport } from '@laddernet/core-grader';
import type { HmiScreenConfig, LadderProgram, PlcMemory } from '@laddernet/core-plc';
import {
  buildTutorContext,
  computeTutorStateDiff,
  extractTutorActions,
  splitThinkingContent,
  type AnyTutorPlantSnapshot,
  type TutorAction,
  type TutorContextSnapshot,
  type TutorStageKey,
} from '@laddernet/core-slicer';
import type { Netlist, WiringSolveResult } from '@laddernet/core-wiring';
import {
  IconAlertTriangle,
  IconBook2,
  IconBulb,
  IconChevronDown,
  IconChevronRight,
  IconDeviceDesktopAnalytics,
  IconDeviceTablet,
  IconPlayerStop,
  IconPlugConnected,
  IconRobot,
  IconSend,
  IconSparkles,
  IconTopologyStar3,
  IconTrash,
  IconX,
} from '@tabler/icons-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from 'react';
import { getQuestionUi } from '../questions/registry.js';
import type { PlacedComponentState } from '../store/wiringCatalog.js';
import {
  streamTutorChat,
  TUTOR_SOCRATIC_SYSTEM_PROMPT,
  TutorClientError,
  type TutorChatPayloadMessage,
} from '../services/tutorClient.js';
import type { TutorRuntimeConfig } from '../services/tutorConfig.js';
import {
  getCandidateComponentLabel,
  translateFailCode,
} from '../utils/graderPresentation.js';
import {
  buildTutorActionWhitelist,
  formatWhitelistHintForPrompt,
} from '../utils/tutorWhitelist.js';

export interface TutorDrawerProps {
  open: boolean;
  config: TutorRuntimeConfig;
  questionId: string;
  stage: TutorStageKey;
  netlist: Netlist;
  wiringResult: WiringSolveResult;
  placedComponents: ReadonlyArray<PlacedComponentState>;
  program: LadderProgram;
  hmiConfig: HmiScreenConfig | null;
  plcMemory: PlcMemory | null;
  plantSnapshot: AnyTutorPlantSnapshot;
  gradeReport: GradeReport | null;
  focusedFailure: FailureReportItem | null;
  onClearFocusedFailure: () => void;
  q6PlcInputType: 'PNP' | 'NPN';
  activeRungIndex: number;
  onExecuteAction: (action: TutorAction) => string | null;
  onClose: () => void;
}

interface ChatTurnMessage {
  id: string;
  role: 'user' | 'assistant';
  /** 呈現給考生的自然語言（不含龐大快照原文） */
  displayText: string;
  /** 實際送給模型的完整 payload（第 1 輪附 5 層快照，第 2 輪起依 diff 決定是否附 [STATE-DIFF]） */
  wireContent: string;
  /** 助理串流來源之 reasoning_content（若有） */
  reasoningStream?: string;
  /** 該輪是否附帶完整快照或 [STATE-DIFF] */
  contextBadge?: 'FULL_SNAPSHOT' | 'STATE_DIFF' | null;
  isStreaming?: boolean;
  aborted?: boolean;
}

const STAGE_SUGGESTIONS: Readonly<Record<TutorStageKey, ReadonlyArray<string>>> = {
  guide: ['這題最容易扣分或直接不合格的紅線是什麼？', '幫我整理這題各模式的操作重點'],
  wiring: ['幫我檢查目前外部接線的電源域與 S/S 極性對嗎？', '有哪些安全保護開關一定要接 1b (NC)？'],
  hmi: ['幫我檢查目前的 7 吋 HMI 元件綁定與配色是否合規？', 'COS1 三段開關要怎麼綁定才不會錯？'],
  ladder: ['幫我看看目前階梯圖有沒有雙線圈或自保持邏輯盲點？', '這題建議怎麼規劃 STL 步進狀態？'],
  simulate: ['為什麼機台動作跟題目預期不一致？請帶我一步步查', '幫我判讀目前的批改結果，該從哪裡先修？'],
};

function renderInlineCode(line: string, keyPrefix: string): ReactNode[] {
  const parts = line.split(/(`[^`]+`|\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code key={`${keyPrefix}-c-${idx}`} className="tutor-inline-code">
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return <strong key={`${keyPrefix}-b-${idx}`}>{part.slice(2, -2)}</strong>;
    }
    return <span key={`${keyPrefix}-t-${idx}`}>{part}</span>;
  });
}

function renderStructuredReply(text: string): ReactNode {
  if (!text.trim()) return null;
  const blocks = text.split(/(```[\s\S]*?```)/g);
  return blocks.map((block, bIdx) => {
    if (block.startsWith('```') && block.endsWith('```')) {
      const inner = block.replace(/^```[^\n]*\n?/, '').replace(/```$/, '');
      return (
        <pre key={`blk-${bIdx}`} className="tutor-code-block">
          <code>{inner}</code>
        </pre>
      );
    }
    const lines = block.split('\n');
    return (
      <div key={`blk-${bIdx}`} className="tutor-prose-block">
        {lines.map((line, lIdx) => {
          const trimmed = line.trim();
          if (!trimmed) {
            return <div key={`ln-${bIdx}-${lIdx}`} className="tutor-line-gap" />;
          }
          return (
            <p key={`ln-${bIdx}-${lIdx}`} className="tutor-prose-line">
              {renderInlineCode(line, `${bIdx}-${lIdx}`)}
            </p>
          );
        })}
      </div>
    );
  });
}

function getActionIcon(type: TutorAction['type']): ReactNode {
  switch (type) {
    case 'JUMP_WIRING':
      return <IconPlugConnected size={13} />;
    case 'JUMP_LADDER':
      return <IconTopologyStar3 size={13} />;
    case 'JUMP_HMI':
      return <IconDeviceTablet size={13} />;
    case 'HIGHLIGHT_PLANT':
      return <IconDeviceDesktopAnalytics size={13} />;
    case 'OPEN_GUIDE_CARD':
      return <IconBook2 size={13} />;
  }
}

export function TutorDrawer({
  open,
  config,
  questionId,
  stage,
  netlist,
  wiringResult,
  placedComponents,
  program,
  hmiConfig,
  plcMemory,
  plantSnapshot,
  gradeReport,
  focusedFailure,
  onClearFocusedFailure,
  q6PlcInputType,
  activeRungIndex,
  onExecuteAction,
  onClose,
}: TutorDrawerProps) {
  const [messages, setMessages] = useState<ChatTurnMessage[]>([]);
  const [inputText, setInputText] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [expandedThinkIds, setExpandedThinkIds] = useState<Set<string>>(new Set());

  const abortRef = useRef<AbortController | null>(null);
  const lastSnapshotRef = useRef<TutorContextSnapshot | null>(null);
  const prevQuestionRef = useRef<string>(questionId);
  const msgEndRef = useRef<HTMLDivElement | null>(null);
  const noticeTimerRef = useRef<number | null>(null);
  const seqRef = useRef<number>(1);

  const questionUi = useMemo(() => getQuestionUi(questionId), [questionId]);

  const whitelist = useMemo(
    () =>
      buildTutorActionWhitelist({
        questionUi,
        netlist,
        placedComponents,
        program,
        hmiConfig,
      }),
    [questionUi, netlist, placedComponents, program, hmiConfig],
  );

  // 聚焦失敗項時，確定性計算跨層切片與靜態提示（0 API 消耗立即顯示）
  const focusedSnapshot = useMemo(() => {
    if (focusedFailure === null) return null;
    return buildTutorContext({
      questionId,
      stage,
      netlist,
      wiringResult,
      program,
      hmiConfig,
      plcMemory,
      plantSnapshot,
      gradeReport,
      focusedFailure,
      q6PlcInputType,
      activeRungIndex,
    });
  }, [
    focusedFailure,
    questionId,
    stage,
    netlist,
    wiringResult,
    program,
    hmiConfig,
    plcMemory,
    plantSnapshot,
    gradeReport,
    q6PlcInputType,
    activeRungIndex,
  ]);

  // 切換題目時清空舊對話與快照指紋，避免跨題污染
  useEffect(() => {
    if (prevQuestionRef.current !== questionId) {
      prevQuestionRef.current = questionId;
      abortRef.current?.abort();
      abortRef.current = null;
      lastSnapshotRef.current = null;
      setMessages([]);
      setIsStreaming(false);
      setErrorMsg(null);
      setExpandedThinkIds(new Set());
    }
  }, [questionId]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      if (noticeTimerRef.current !== null) {
        window.clearTimeout(noticeTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (open) {
      msgEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [messages, open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.isComposing) {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const handleStopStream = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
  }, []);

  const handleResetChat = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    lastSnapshotRef.current = null;
    setMessages([]);
    setIsStreaming(false);
    setErrorMsg(null);
    setActionNotice(null);
    setExpandedThinkIds(new Set());
  }, []);

  const sendMessage = useCallback(
    async (rawPrompt: string, overrideFailure?: FailureReportItem | null) => {
      const prompt = rawPrompt.trim();
      if (!prompt || isStreaming) return;

      setErrorMsg(null);
      setActionNotice(null);

      const effectiveFailure =
        overrideFailure !== undefined ? overrideFailure : focusedFailure;

      const currentSnapshot = buildTutorContext({
        questionId,
        stage,
        netlist,
        wiringResult,
        program,
        hmiConfig,
        plcMemory,
        plantSnapshot,
        gradeReport,
        focusedFailure: effectiveFailure,
        q6PlcInputType,
        activeRungIndex,
      });

      const isFirstTurn = lastSnapshotRef.current === null || messages.length === 0;
      let wireContent = prompt;
      let contextBadge: ChatTurnMessage['contextBadge'] = null;

      if (isFirstTurn) {
        const actionHint = formatWhitelistHintForPrompt(whitelist);
        wireContent = `${currentSnapshot.text}\n\n${actionHint}\n\n[學生提問]\n${prompt}`;
        contextBadge = 'FULL_SNAPSHOT';
      } else {
        const diffBlock = computeTutorStateDiff(lastSnapshotRef.current!, currentSnapshot);
        if (diffBlock !== null) {
          wireContent = `${diffBlock}\n\n[學生追問]\n${prompt}`;
          contextBadge = 'STATE_DIFF';
        }
      }
      lastSnapshotRef.current = currentSnapshot;

      const userId = `u-${seqRef.current++}`;
      const assistantId = `a-${seqRef.current++}`;
      const userTurn: ChatTurnMessage = {
        id: userId,
        role: 'user',
        displayText: prompt,
        wireContent,
        contextBadge,
      };
      const assistantTurn: ChatTurnMessage = {
        id: assistantId,
        role: 'assistant',
        displayText: '',
        wireContent: '',
        reasoningStream: '',
        isStreaming: true,
      };

      const historyPayload: TutorChatPayloadMessage[] = [
        { role: 'system', content: TUTOR_SOCRATIC_SYSTEM_PROMPT },
        ...messages.map((m) => ({ role: m.role, content: m.wireContent })),
        { role: 'user', content: wireContent },
      ];

      setMessages((prev) => [...prev, userTurn, assistantTurn]);
      setInputText('');
      setIsStreaming(true);

      const controller = new AbortController();
      abortRef.current = controller;

      try {
        const res = await streamTutorChat({
          config,
          messages: historyPayload,
          signal: controller.signal,
          onContentDelta: (delta) => {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId
                  ? {
                      ...m,
                      displayText: m.displayText + delta,
                      wireContent: m.wireContent + delta,
                    }
                  : m,
              ),
            );
          },
          onReasoningDelta: (delta) => {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId
                  ? {
                      ...m,
                      reasoningStream: (m.reasoningStream ?? '') + delta,
                    }
                  : m,
              ),
            );
          },
        });

        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId
              ? {
                  ...m,
                  displayText: res.content || m.displayText,
                  wireContent: res.content || m.wireContent,
                  reasoningStream: res.reasoning || m.reasoningStream,
                  isStreaming: false,
                  aborted: res.aborted,
                }
              : m,
          ),
        );
      } catch (err) {
        const msg =
          err instanceof TutorClientError
            ? err.message
            : err instanceof Error
              ? err.message
              : String(err);
        setErrorMsg(msg);
        setMessages((prev) =>
          prev.filter((m) => !(m.id === assistantId && !m.displayText && !m.reasoningStream)),
        );
      } finally {
        if (abortRef.current === controller) {
          abortRef.current = null;
        }
        setIsStreaming(false);
      }
    },
    [
      isStreaming,
      focusedFailure,
      questionId,
      stage,
      netlist,
      wiringResult,
      program,
      hmiConfig,
      plcMemory,
      plantSnapshot,
      gradeReport,
      q6PlcInputType,
      activeRungIndex,
      messages,
      whitelist,
      config,
    ],
  );

  const handleTriggerAction = (action: TutorAction): void => {
    const notice = onExecuteAction(action);
    if (notice !== null) {
      setActionNotice(notice);
      if (noticeTimerRef.current !== null) {
        window.clearTimeout(noticeTimerRef.current);
      }
      noticeTimerRef.current = window.setTimeout(() => {
        setActionNotice(null);
      }, 3200);
    }
  };

  const toggleThink = (id: string): void => {
    setExpandedThinkIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleKeyDown = (e: ReactKeyboardEvent<HTMLTextAreaElement>): void => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void sendMessage(inputText);
    }
  };

  if (!open) return null;

  const focusedSlice = focusedSnapshot?.slice ?? null;

  return (
    <aside
      className="tutor-drawer"
      role="complementary"
      aria-label="LadderNet 專屬 AI 助教側邊抽屜"
      data-testid="tutor-drawer"
    >
      <header className="tutor-drawer-header">
        <div className="tutor-drawer-title">
          <span className="tutor-drawer-avatar" aria-hidden="true">
            <IconRobot size={17} />
          </span>
          <div className="tutor-drawer-heading">
            <strong>01300 AI 助教</strong>
            <span className="tutor-drawer-sub">
              {questionUi.shortTitle} · 多輪跨層引導
            </span>
          </div>
        </div>
        <div className="tutor-drawer-head-actions">
          <button
            type="button"
            className="btn-tutor-icon"
            onClick={handleResetChat}
            title="清空並重新開始對話"
            aria-label="清空對話"
          >
            <IconTrash size={14} />
          </button>
          <button
            type="button"
            className="btn-tutor-icon"
            onClick={onClose}
            title="收合 AI 助教（Esc）"
            aria-label="關閉 AI 助教"
          >
            <IconX size={15} />
          </button>
        </div>
      </header>

      {/* 批改失敗項聚焦卡：立即呈現確定性 core-slicer 切片與靜態線索 */}
      {focusedFailure !== null && (
        <section className="tutor-focus-card" aria-label="目前聚焦之批改失敗項">
          <div className="tutor-focus-head">
            <span className="tutor-focus-title">
              <IconAlertTriangle size={14} />
              <strong>{translateFailCode(focusedFailure.failCode)}</strong>
            </span>
            <button
              type="button"
              className="tutor-focus-dismiss"
              onClick={onClearFocusedFailure}
              title="解除聚焦"
              aria-label="解除失敗項聚焦"
            >
              <IconX size={13} />
            </button>
          </div>
          <div className="tutor-focus-meta">
            <span>元件：{getCandidateComponentLabel(focusedFailure.failedComponent, questionId)}</span>
            <span>t = {(focusedFailure.timeMs / 1000).toFixed(2)}s</span>
            {focusedSlice !== null && (
              <span>
                切片：{focusedSlice.rungs.length}/{focusedSlice.totalRungCount} 階
              </span>
            )}
          </div>
          {focusedSlice !== null && focusedSlice.staticHints.length > 0 && (
            <ul className="tutor-focus-hints">
              {focusedSlice.staticHints.slice(0, 2).map((h, i) => (
                <li key={`${h.code}-${i}`}>
                  <strong>[{h.severity}]</strong> {h.title}
                </li>
              ))}
            </ul>
          )}
          <button
            type="button"
            className="btn-tutor-ask-focus"
            disabled={isStreaming}
            onClick={() => {
              const compLabel = getCandidateComponentLabel(
                focusedFailure.failedComponent,
                questionId,
              );
              void sendMessage(
                `批改在「${focusedFailure.caseName}」回報 ${compLabel} 失敗（${translateFailCode(focusedFailure.failCode)}），請帶我從外部接線與階梯圖切片一步步找出原因。`,
                focusedFailure,
              );
            }}
          >
            <IconSparkles size={14} /> 一鍵送出詢問此失敗項
          </button>
        </section>
      )}

      {actionNotice !== null && (
        <div className="tutor-action-notice" role="status">
          {actionNotice}
        </div>
      )}

      <div className="tutor-messages" role="log" aria-live="polite">
        {messages.length === 0 ? (
          <div className="tutor-welcome">
            <div className="tutor-welcome-lead">
              <IconBulb size={16} />
              <span>
                可邊改接線／階梯圖邊提問！首輪自動帶入精簡 5 層狀態快照，追問時僅傳送實際變更的差異。
              </span>
            </div>
            <div className="tutor-suggestions">
              {STAGE_SUGGESTIONS[stage].map((q) => (
                <button
                  key={q}
                  type="button"
                  className="tutor-suggestion-chip"
                  disabled={isStreaming}
                  onClick={() => {
                    void sendMessage(q);
                  }}
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((msg) => {
            if (msg.role === 'user') {
              return (
                <div key={msg.id} className="tutor-msg is-user">
                  <div className="tutor-bubble is-user">
                    <p className="tutor-prose-line">{msg.displayText}</p>
                    {msg.contextBadge === 'FULL_SNAPSHOT' && (
                      <span className="tutor-ctx-pill">已附 5 層精簡快照</span>
                    )}
                    {msg.contextBadge === 'STATE_DIFF' && (
                      <span className="tutor-ctx-pill is-diff">已附最新 [STATE-DIFF]</span>
                    )}
                  </div>
                </div>
              );
            }

            const split = splitThinkingContent(msg.displayText);
            const combinedThinking = [msg.reasoningStream?.trim(), split.thinking]
              .filter(Boolean)
              .join('\n\n');
            const extracted = extractTutorActions(split.answer, whitelist, {
              isStreaming: msg.isStreaming === true,
            });
            const isThinkExpanded = expandedThinkIds.has(msg.id);

            return (
              <div key={msg.id} className="tutor-msg is-assistant">
                <div className="tutor-bubble is-assistant">
                  {combinedThinking.length > 0 && (
                    <div className="tutor-think-capsule">
                      <button
                        type="button"
                        className="tutor-think-toggle"
                        aria-expanded={isThinkExpanded}
                        onClick={() => toggleThink(msg.id)}
                      >
                        {isThinkExpanded ? (
                          <IconChevronDown size={13} />
                        ) : (
                          <IconChevronRight size={13} />
                        )}
                        <span>
                          {msg.isStreaming && split.isThinkingOpen
                            ? '推演思考中…（點擊檢視）'
                            : '檢視推演過程'}
                        </span>
                      </button>
                      {isThinkExpanded && (
                        <pre className="tutor-think-body">{combinedThinking}</pre>
                      )}
                    </div>
                  )}

                  {extracted.displayText ? (
                    <div className="tutor-answer-body">
                      {renderStructuredReply(extracted.displayText)}
                    </div>
                  ) : msg.isStreaming ? (
                    <div className="tutor-streaming-placeholder">正在分析電路與階梯邏輯…</div>
                  ) : combinedThinking.length > 0 ? (
                    <div className="tutor-streaming-placeholder">
                      （推演達長度上限或已提前結束，可點擊上方「檢視推演過程」檢閱）
                    </div>
                  ) : null}

                  {extracted.hasPendingActionBlock && msg.isStreaming && (
                    <div className="tutor-pending-actions">正在產生一鍵跳轉按鈕…</div>
                  )}

                  {extracted.actions.length > 0 && (
                    <div className="tutor-actions-bar" aria-label="助教建議跳轉動作">
                      {extracted.actions.map((act, idx) => (
                        <button
                          key={`${msg.id}-act-${idx}`}
                          type="button"
                          className="tutor-action-chip"
                          onClick={() => handleTriggerAction(act)}
                        >
                          {getActionIcon(act.type)}
                          <span>{act.label}</span>
                        </button>
                      ))}
                    </div>
                  )}

                  {msg.aborted && (
                    <div className="tutor-aborted-tag">（已手動停止生成）</div>
                  )}
                </div>
              </div>
            );
          })
        )}

        {errorMsg !== null && (
          <div className="tutor-error-banner" role="alert">
            <IconAlertTriangle size={14} />
            <span>{errorMsg}</span>
          </div>
        )}
        <div ref={msgEndRef} />
      </div>

      <footer className="tutor-input-bar">
        <textarea
          className="tutor-textarea"
          rows={2}
          value={inputText}
          onChange={(e) => setInputText(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="輸入問題（Enter 送出 · Shift+Enter 換行）…"
          aria-label="向 AI 助教發問"
        />
        {isStreaming ? (
          <button
            type="button"
            className="btn-tutor-stop"
            onClick={handleStopStream}
            title="停止目前串流生成"
          >
            <IconPlayerStop size={15} />
            <span>停止</span>
          </button>
        ) : (
          <button
            type="button"
            className="btn-tutor-send"
            disabled={inputText.trim().length === 0}
            onClick={() => {
              void sendMessage(inputText);
            }}
            title="送出問題"
          >
            <IconSend size={15} />
            <span>送出</span>
          </button>
        )}
      </footer>
    </aside>
  );
}
