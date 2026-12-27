import type { WiringStageValidationResult } from '@laddernet/core-grader';
import type { IoMappingReport } from '@laddernet/core-wiring';
import {
  IconArrowRight,
  IconCheck,
  IconChevronDown,
  IconChevronRight,
  IconClipboardCheck,
  IconLock,
  IconPlayerTrackNext,
  IconShieldCheck,
  IconX,
} from '@tabler/icons-react';
import { useEffect, useState } from 'react';

interface WiringAuditPanelProps {
  auditResult: WiringStageValidationResult | null;
  liveIoMapping: IoMappingReport;
  wiringStagePassed: boolean;
  allowPlcInternalDc24v: boolean;
  onRunAudit: () => void;
  onEnterStage2: () => void;
  onSkipWiringToStage2: () => void;
}

export function WiringAuditPanel({
  auditResult,
  liveIoMapping,
  wiringStagePassed,
  allowPlcInternalDc24v,
  onRunAudit,
  onEnterStage2,
  onSkipWiringToStage2,
}: WiringAuditPanelProps) {
  const wiredInputCount = liveIoMapping.inputs.filter((i) => i.wired).length;
  const wiredOutputCount = liveIoMapping.outputs.filter((o) => o.wired).length;
  const internalDcViolation = !allowPlcInternalDc24v && liveIoMapping.usesPlcInternalDc24v;

  // Phase 3.4：通過（✓）預設單行收合、失敗（✗）自動展開紅字詳情；每次重按「審核外部接線」皆自動重置
  const [expandedCheckIds, setExpandedCheckIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (auditResult === null) {
      setExpandedCheckIds(new Set());
      return;
    }
    setExpandedCheckIds(
      new Set(auditResult.checks.filter((c) => !c.passed).map((c) => c.id)),
    );
  }, [auditResult]);

  const handleRunAuditClick = () => {
    onRunAudit();
  };

  const toggleCheckExpand = (id: string) => {
    setExpandedCheckIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <aside className="wiring-audit-panel">
      <div className="audit-header">
        <div>
          <h2>外部接線審核</h2>
          <p className="grader-sub">01300 第一題 · 10 項外部配線檢核</p>
        </div>
      </div>

      {/* 即時受電、外掛 PSU、SR 極性與已接點數摘要 */}
      <div className="audit-live-summary">
        <div className="audit-summary-row">
          <span>PLC 交流受電</span>
          <strong className={liveIoMapping.plcAcPowered ? 'is-ok' : 'is-warn'}>
            {liveIoMapping.plcAcPowered ? 'AC 220V 已受電' : '未接 L / N'}
          </strong>
        </div>
        <div className="audit-summary-row">
          <span>DC 24V POWER</span>
          <strong
            className={
              internalDcViolation
                ? 'is-bad'
                : liveIoMapping.psuAcPowered
                  ? 'is-ok'
                  : 'is-warn'
            }
          >
            {internalDcViolation
              ? '誤接 PLC 內部 24V'
              : liveIoMapping.psuAcPowered
                ? 'DC 24V 輸出中'
                : '未接 AC L / N'}
          </strong>
        </div>
        <div className="audit-summary-row">
          <span>安全電驛 XPS-AF</span>
          <strong
            className={
              liveIoMapping.srPolarityReversed
                ? 'is-bad'
                : liveIoMapping.srPoweredByPsu
                  ? 'is-ok'
                  : 'is-warn'
            }
          >
            {liveIoMapping.srPolarityReversed
              ? 'A1/A2 極性反接！'
              : liveIoMapping.srPoweredByPsu
                ? 'A1/A2 供電正常'
                : '未由外掛 PSU 供電'}
          </strong>
        </div>
        <div className="audit-summary-row">
          <span>DC 輸入極性</span>
          <strong
            className={
              liveIoMapping.polarity === 'UNWIRED' || liveIoMapping.polarity === 'CONFLICT'
                ? 'is-warn'
                : 'is-ok'
            }
          >
            {liveIoMapping.polarity === 'SINK'
              ? 'Sink 漏型'
              : liveIoMapping.polarity === 'SOURCE'
                ? 'Source 源型'
                : liveIoMapping.polarity === 'CONFLICT'
                  ? '極性衝突'
                  : '未接 S/S'}
          </strong>
        </div>
        <div className="audit-summary-row">
          <span>已構成迴路</span>
          <strong>
            X：{wiredInputCount} 點 · Y：{wiredOutputCount} 點
          </strong>
        </div>
      </div>

      <div className="audit-actions">
        <button type="button" className="btn-audit-primary" onClick={handleRunAuditClick}>
          <IconClipboardCheck size={17} /> 審核外部接線
        </button>

        {wiringStagePassed ? (
          <button type="button" className="btn-enter-stage2" onClick={onEnterStage2}>
            <IconShieldCheck size={17} /> 進入關卡 2：撰寫階梯圖 <IconArrowRight size={16} />
          </button>
        ) : (
          <>
            <button
              type="button"
              className="btn-skip-wiring-side"
              onClick={onSkipWiringToStage2}
              title="一鍵套用課本標準接線並直接進入關卡 2 練習階梯圖"
            >
              <IconPlayerTrackNext size={16} /> 一鍵跳過接線（專練 PLC 程式）
            </button>
            <div className="stage2-locked-hint">
              <IconLock size={14} /> 通過全部 10 項審核或點上方跳過即解鎖關卡 2
            </div>
          </>
        )}
      </div>

      {/* 審核檢核清單（已通過單行收合、失敗自動展開） */}
      <div className="audit-checklist-wrap">
        {auditResult === null ? (
          <div className="audit-guide">
            <p>完成配線後按「審核外部接線」，4 大必過重點：</p>
            <ul>
              <li>
                <strong>交流黃線 (2)</strong>：接 <code>AC 220V</code> 至 PLC、PSU 與所有 <code>Y / C0–C5</code> 輸出負載。
              </li>
              <li>
                <strong>直流藍線 (1)</strong>：外掛 <code>PSU 24V/0V</code> 供電 <code>XPS-AF A1/A2</code>，切勿與 PLC 內部 24V 並聯。
              </li>
              <li>
                <strong>安全與過載</strong>：<code>TH1–3</code> 必接 <code>NC</code>；<code>SR 23-24</code> 串切馬達迴路。
              </li>
              <li>
                <strong>運轉燈合規</strong>：<code>PL1–PL3</code> 須外部串接對應 <code>MC1–3</code> 常開輔點。
              </li>
            </ul>
            <p className="audit-tip">
              也可按「載入第 1 題示範接線」檢視標準課本接法。
            </p>
          </div>
        ) : (
          <div className="audit-results">
            <div className={`grade-banner ${auditResult.passed ? 'pass' : 'fail'}`}>
              <div className="grade-banner-title">
                {auditResult.passed ? <IconCheck size={18} /> : <IconX size={18} />}
                <strong>
                  {auditResult.passed
                    ? `審核通過（${auditResult.passedCount}/${auditResult.totalCount}）`
                    : `尚未通過（${auditResult.passedCount}/${auditResult.totalCount}）`}
                </strong>
              </div>
              <span className="grade-time">
                {auditResult.passed
                  ? '關卡 2 已解鎖（點擊下方任一項目可展開細節）'
                  : '已自動展開未通過項目，請依紅字修正後重審'}
              </span>
            </div>

            <div className="audit-check-list">
              {auditResult.checks.map((item) => {
                const isExpanded = expandedCheckIds.has(item.id);
                return (
                  <div
                    key={item.id}
                    className={`audit-check-item ${item.passed ? 'is-pass' : 'is-fail'} ${isExpanded ? 'is-open' : 'is-collapsed'}`}
                  >
                    <button
                      type="button"
                      className="audit-check-toggle"
                      onClick={() => toggleCheckExpand(item.id)}
                      aria-expanded={isExpanded}
                    >
                      <span className={`audit-check-icon ${item.passed ? 'ok' : 'bad'}`}>
                        {item.passed ? <IconCheck size={12} /> : <IconX size={12} />}
                      </span>
                      <strong className="audit-check-title">{item.title}</strong>
                      <span className="audit-check-chev">
                        {isExpanded ? <IconChevronDown size={14} /> : <IconChevronRight size={14} />}
                      </span>
                    </button>
                    {isExpanded && <p className="audit-check-detail">{item.detail}</p>}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
