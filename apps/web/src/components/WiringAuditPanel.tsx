import type { WiringStageValidationResult } from '@laddernet/core-grader';
import type { IoMappingReport } from '@laddernet/core-wiring';
import {
  IconArrowRight,
  IconCheck,
  IconClipboardCheck,
  IconLock,
  IconShieldCheck,
  IconX,
} from '@tabler/icons-react';

interface WiringAuditPanelProps {
  auditResult: WiringStageValidationResult | null;
  liveIoMapping: IoMappingReport;
  wiringStagePassed: boolean;
  onRunAudit: () => void;
  onEnterStage2: () => void;
}

export function WiringAuditPanel({
  auditResult,
  liveIoMapping,
  wiringStagePassed,
  onRunAudit,
  onEnterStage2,
}: WiringAuditPanelProps) {
  const wiredInputCount = liveIoMapping.inputs.filter((i) => i.wired).length;
  const wiredOutputCount = liveIoMapping.outputs.filter((o) => o.wired).length;

  return (
    <aside className="wiring-audit-panel">
      <div className="audit-header">
        <div>
          <h2>關卡 1：外部接線審核</h2>
          <p className="grader-sub">01300 第一題 · 自由接線拓樸驗證（不綁定固定 X/Y）</p>
        </div>
      </div>

      {/* 即時極性與已接點數摘要 */}
      <div className="audit-live-summary">
        <div className="audit-summary-row">
          <span>偵測極性</span>
          <strong className={liveIoMapping.polarity === 'UNWIRED' || liveIoMapping.polarity === 'CONFLICT' ? 'is-warn' : 'is-ok'}>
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
        <button type="button" className="btn-audit-primary" onClick={onRunAudit}>
          <IconClipboardCheck size={16} /> 審核外部接線
        </button>

        {wiringStagePassed ? (
          <button type="button" className="btn-enter-stage2" onClick={onEnterStage2}>
            <IconShieldCheck size={16} /> 進入關卡 2：撰寫階梯圖 <IconArrowRight size={15} />
          </button>
        ) : (
          <div className="stage2-locked-hint">
            <IconLock size={13} /> 通過全部 7 項接線審核後即可解鎖關卡 2
          </div>
        )}
      </div>

      {/* 審核檢核清單 */}
      <div className="audit-checklist-wrap">
        {auditResult === null ? (
          <div className="audit-guide">
            <p>請完成以下外部配線後點擊「審核外部接線」：</p>
            <ul>
              <li>從上方託盤拖曳（或點擊）放置第 1 題全部 16 個器具，可自行規劃 X0–X22 與 Y0–Y17 位址</li>
              <li>將 PLC <code>S/S</code> 接至 <code>24V</code>（Sink）或 <code>0V</code>（Source）</li>
              <li><code>PB1/PB2/COS/SR</code> 皆可自由選接 <code>NO</code> 或 <code>NC</code>；<code>TH1–TH3</code> 須使用 <code>NC</code> 斷線跳脫</li>
              <li>馬達 <code>MC1–MC3</code> 須由安全電驛 <code>SR_NO1</code> 硬體切斷（如接 <code>COM1</code>），且 <code>PL4/PL5/BZ</code> 須於安全電驛斷開時仍可受電</li>
              <li><code>PL1–PL3</code> 須分別串接對應 <code>MC1–MC3</code> 常開輔助接點（13/14）</li>
            </ul>
            <p className="audit-tip">提示：可先按上方「載入第 1 題示範接線」觀察標準三菱 FX 4 點共用端接法。</p>
          </div>
        ) : (
          <div className="audit-results">
            <div className={`grade-banner ${auditResult.passed ? 'pass' : 'fail'}`}>
              <div className="grade-banner-title">
                {auditResult.passed ? <IconCheck size={18} /> : <IconX size={18} />}
                <strong>
                  {auditResult.passed
                    ? `外部接線審核通過（${auditResult.passedCount}/${auditResult.totalCount}）`
                    : `尚未通過（${auditResult.passedCount}/${auditResult.totalCount} 項通過）`}
                </strong>
              </div>
              <span className="grade-time">
                {auditResult.passed
                  ? '關卡 2 已解鎖，可前往撰寫階梯圖並對照即時 I/O 表'
                  : '請依下方未通過項目修正接線後重新審核'}
              </span>
            </div>

            <div className="audit-check-list">
              {auditResult.checks.map((item) => (
                <div
                  key={item.id}
                  className={`audit-check-item ${item.passed ? 'is-pass' : 'is-fail'}`}
                >
                  <div className="audit-check-head">
                    <span className={`audit-check-icon ${item.passed ? 'ok' : 'bad'}`}>
                      {item.passed ? <IconCheck size={12} /> : <IconX size={12} />}
                    </span>
                    <strong>{item.title}</strong>
                  </div>
                  <p className="audit-check-detail">{item.detail}</p>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
