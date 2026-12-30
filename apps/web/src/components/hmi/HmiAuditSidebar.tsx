import type { HmiValidationResult } from '@laddernet/core-plc';
import {
  IconAlertCircle,
  IconArrowRight,
  IconCheck,
  IconCircleDashed,
  IconLock,
  IconPlayerTrackNext,
  IconShieldCheck,
} from '@tabler/icons-react';

interface HmiAuditSidebarProps {
  auditResult: HmiValidationResult | null;
  hmiStagePassed: boolean;
  elementCount: number;
  onRunAudit: () => void;
  onEnterLadderStage: () => void;
  onRequestSkipHmi: () => void;
}

export function HmiAuditSidebar({
  auditResult,
  hmiStagePassed,
  elementCount,
  onRunAudit,
  onEnterLadderStage,
  onRequestSkipHmi,
}: HmiAuditSidebarProps) {
  const isCheckMissingOnly = (detail: string): boolean =>
    detail.includes('缺少') ||
    detail.includes('尚未填寫') ||
    detail.includes('目前為');

  const hasSubstantiveError =
    auditResult !== null &&
    auditResult.checks.some((chk) => !chk.passed && !isCheckMissingOnly(chk.detail));

  return (
    <div className="hmi-audit-section">
      <div className="hmi-audit-head">
        <strong>HMI 設計合規審核（5 項）</strong>
        {auditResult !== null && (
          <span
            className={`mini-grade-pill ${
              auditResult.passed
                ? 'pass'
                : hasSubstantiveError
                  ? 'fail'
                  : 'warn'
            }`}
          >
            {auditResult.passedCount}/{auditResult.totalCount} 通過
          </span>
        )}
      </div>

      <div className="hmi-audit-actions">
        <button
          type="button"
          className="btn-audit-primary"
          onClick={onRunAudit}
        >
          <IconShieldCheck size={15} /> 審核 HMI 設計
        </button>

        {hmiStagePassed ? (
          <button
            type="button"
            className="btn-enter-stage2"
            onClick={onEnterLadderStage}
          >
            進入關卡 3：撰寫階梯圖 <IconArrowRight size={15} />
          </button>
        ) : (
          <div className="stage2-locked-hint">
            <IconLock size={12} /> 通過 5 項檢定規範後解鎖關卡 3
          </div>
        )}

        <button
          type="button"
          className="btn-skip-hmi"
          onClick={onRequestSkipHmi}
          title="套用第 2 題標準 7 吋 HMI 範本並直接進入關卡 3 撰寫階梯圖"
        >
          <IconPlayerTrackNext size={14} /> 套用示範並前進（進入關卡 3）
        </button>
      </div>

      <div className="hmi-audit-list">
        {auditResult === null ? (
          <div className="hmi-audit-hint">
            目前已配置 <strong>{elementCount}</strong> 個元件。完成 7 顆指示燈、2 顆按鈕、1 顆 COS1 與 14 處文字（含姓名／崗位）後點擊「審核 HMI 設計」。
          </div>
        ) : (
          auditResult.checks.map((chk) => {
            const isMissingOnly =
              !chk.passed &&
              (chk.detail.includes('缺少') ||
                chk.detail.includes('尚未填寫') ||
                chk.detail.includes('目前為'));
            const stateCls = chk.passed
              ? 'is-pass'
              : isMissingOnly
                ? 'is-pending'
                : 'is-error';
            return (
              <div key={chk.id} className={`audit-check-item ${stateCls}`}>
                <div className="audit-check-head">
                  <span className={`audit-check-icon ${stateCls}`}>
                    {chk.passed ? (
                      <IconCheck size={12} />
                    ) : isMissingOnly ? (
                      <IconCircleDashed size={12} />
                    ) : (
                      <IconAlertCircle size={12} />
                    )}
                  </span>
                  <span className="audit-check-title">{chk.title}</span>
                </div>
                {!chk.passed && <p className="audit-check-detail">{chk.detail}</p>}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
