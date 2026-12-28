import type { HmiValidationResult } from '@laddernet/core-plc';
import {
  IconAlertCircle,
  IconArrowRight,
  IconCheck,
  IconCircle,
  IconClipboardCheck,
  IconLock,
} from '@tabler/icons-react';

interface HmiAuditSidebarProps {
  auditResult: HmiValidationResult | null;
  hmiStagePassed: boolean;
  onRunAudit: () => void;
  onEnterLadder: () => void;
}

export function HmiAuditSidebar({
  auditResult,
  hmiStagePassed,
  onRunAudit,
  onEnterLadder,
}: HmiAuditSidebarProps) {
  return (
    <div className="hmi-audit-pane">
      <div className="hmi-audit-head">
        <strong>HMI 合規審核（5 項）</strong>
        <button type="button" className="btn-audit-primary hmi-audit-btn" onClick={onRunAudit}>
          <IconClipboardCheck size={15} /> 審核 HMI 設計
        </button>
      </div>

      {hmiStagePassed ? (
        <button type="button" className="btn-enter-stage2 hmi-next-btn" onClick={onEnterLadder}>
          進入關卡 3：撰寫階梯圖 <IconArrowRight size={15} />
        </button>
      ) : (
        <div className="stage2-locked-hint hmi-lock-hint">
          <IconLock size={13} /> 通過全部 5 項審核或點工具列「跳過 HMI」即解鎖關卡 3
        </div>
      )}

      <div className="hmi-audit-list">
        {auditResult === null ? (
          <div className="audit-guide hmi-guide-note">
            <p>官方 2-8～2-9 必過清單：</p>
            <ul>
              <li>7 顆指示燈（PL1–PL6、EMS）與合法軟元件</li>
              <li>2 顆按鈕（PB1、PB2）僅限 M 區（禁綁 X）</li>
              <li>1 顆 COS1 三段切換開關（脈衝或 3-Bit）</li>
              <li>14 處靜態文字＋姓名／崗位編號必填</li>
              <li>全頁面「未動作綠／動作或異常紅」配色</li>
            </ul>
          </div>
        ) : (
          auditResult.checks.map((chk) => {
            const cls = chk.passed ? 'is-pass' : 'is-error';
            return (
              <div key={chk.id} className={`hmi-audit-item ${cls}`}>
                <div className="hmi-audit-item-top">
                  <span className="hmi-audit-icon">
                    {chk.passed ? (
                      <IconCheck size={13} />
                    ) : (
                      <IconAlertCircle size={13} />
                    )}
                  </span>
                  <strong>{chk.title}</strong>
                </div>
                {!chk.passed && <p className="hmi-audit-detail">{chk.detail}</p>}
              </div>
            );
          })
        )}
        {auditResult !== null && auditResult.passed && (
          <div className="hmi-audit-pass-banner">
            <IconCircle size={0} style={{ display: 'none' }} />
            ✓ 5/5 項全數合規通過！
          </div>
        )}
      </div>
    </div>
  );
}
