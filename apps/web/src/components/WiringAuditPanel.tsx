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
          <p className="grader-sub">01300 第一題 · 交直流雙電源域＋自由接線驗證（9 項）</p>
        </div>
      </div>

      {/* 即時受電、極性與已接點數摘要 */}
      <div className="audit-live-summary">
        <div className="audit-summary-row">
          <span>PLC 交流受電</span>
          <strong className={liveIoMapping.plcAcPowered ? 'is-ok' : 'is-warn'}>
            {liveIoMapping.plcAcPowered ? 'AC 220V 已受電' : '未接 L / N'}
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
        <button type="button" className="btn-audit-primary" onClick={onRunAudit}>
          <IconClipboardCheck size={16} /> 審核外部接線
        </button>

        {wiringStagePassed ? (
          <button type="button" className="btn-enter-stage2" onClick={onEnterStage2}>
            <IconShieldCheck size={16} /> 進入關卡 2：撰寫階梯圖 <IconArrowRight size={15} />
          </button>
        ) : (
          <div className="stage2-locked-hint">
            <IconLock size={13} /> 通過全部 9 項接線審核後即可解鎖關卡 2
          </div>
        )}
      </div>

      {/* 審核檢核清單 */}
      <div className="audit-checklist-wrap">
        {auditResult === null ? (
          <div className="audit-guide">
            <p>請依台灣 01300 工業配線規範完成外部接線後點擊「審核外部接線」：</p>
            <ul>
              <li>
                <strong>選色規範</strong>：直流 24V 控制迴路使用 <code>直流藍線 (1)</code>，交流 220V 受電與輸出負載迴路使用 <code>交流黃線 (2)</code>，嚴禁交直流混接。
              </li>
              <li>
                <strong>PLC 受電與極性</strong>：將左側 <code>AC 220V L / N</code> 接至 PLC <code>L / N</code>，並將 <code>S/S</code> 接至 <code>24V</code>（Sink）或 <code>0V</code>（Source）。
              </li>
              <li>
                <strong>自選電氣符號</strong>：從上方託盤挑選所需符號（含 a 常開 / b 常閉、3 腳 <code>COS</code>、獨立 <code>MC1-a～MC3-a</code> 輔點）擺放並直連端點；X/Y 位址可自由規劃。
              </li>
              <li>
                <strong>操作技巧</strong>：支援拖曳端點拉線或「點起點→點終點」連線；點擊既有導線可一鍵改藍／改黃或刪除。
              </li>
            </ul>
            <p className="audit-tip">
              提示：亦可先點上方「載入第 1 題示範接線」觀察標準 AC 黃線／DC 藍線與實心接點小圓點配線法。
            </p>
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
                  : '請依下方未通過項目修正接線或線色後重新審核'}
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
