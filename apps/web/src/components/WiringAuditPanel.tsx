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
  allowPlcInternalDc24v: boolean;
  onRunAudit: () => void;
  onEnterStage2: () => void;
}

export function WiringAuditPanel({
  auditResult,
  liveIoMapping,
  wiringStagePassed,
  allowPlcInternalDc24v,
  onRunAudit,
  onEnterStage2,
}: WiringAuditPanelProps) {
  const wiredInputCount = liveIoMapping.inputs.filter((i) => i.wired).length;
  const wiredOutputCount = liveIoMapping.outputs.filter((o) => o.wired).length;
  const internalDcViolation = !allowPlcInternalDc24v && liveIoMapping.usesPlcInternalDc24v;

  return (
    <aside className="wiring-audit-panel">
      <div className="audit-header">
        <div>
          <h2>關卡 1：外部接線審核</h2>
          <p className="grader-sub">01300 第一題 · 單一 AC 電源＋外掛 PSU＋Y/COM 審核（10 項）</p>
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
          <span>外掛 PSU 電源</span>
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
          <span>安全電驛 SR 24V</span>
          <strong
            className={
              liveIoMapping.srPolarityReversed
                ? 'is-bad'
                : liveIoMapping.srDcPowered
                  ? 'is-ok'
                  : 'is-warn'
            }
          >
            {liveIoMapping.srPolarityReversed
              ? '極性反接！'
              : liveIoMapping.srDcPowered
                ? '24VDC 正常'
                : '未接 24V+/0V'}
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
            <IconLock size={13} /> 通過全部 10 項接線審核後即可解鎖關卡 2
          </div>
        )}
      </div>

      {/* 審核檢核清單 */}
      <div className="audit-checklist-wrap">
        {auditResult === null ? (
          <div className="audit-guide">
            <p>請依台灣 01300 官方配線規範完成外部接線後點擊「審核外部接線」：</p>
            <ul>
              <li>
                <strong>單一 AC 電源與外掛 PSU</strong>：將左側 <code>AC 220V L / N</code> 以 <code>交流黃線 (2)</code> 接至 PLC <code>L / N</code>、外掛 <code>PSU AC L / N</code> 與輸出 <code>COM</code>；本題停用 PLC 內部 24V/0V。
              </li>
              <li>
                <strong>安全電驛 24VDC 極性</strong>：以 <code>直流藍線 (1)</code> 將 <code>PSU 24V+ → SR 24V+</code>、<code>PSU 0V → SR 0V</code>（切勿反接），並接妥 <code>S/S</code>（Sink 或 Source）。
              </li>
              <li>
                <strong>全直式現場元件</strong>：從上方託盤挑選所需直式電氣符號（含 a 常開 / b 常閉、3 腳 <code>COS</code>、獨立 <code>MC1-a～MC3-a</code> 輔點）擺放並直連，支援逐點分接呈現同色實心圓點。
              </li>
              <li>
                <strong>Y / COM 交直流規範</strong>：第 1 題所有輸出負載（MC1–3、PL1–5、BZ）額定皆為 AC 220V，其對應 <code>COM</code> 與 <code>Y</code> 迴路須接 AC 黃線且不可混接。
              </li>
            </ul>
            <p className="audit-tip">
              提示：亦可先點上方「載入第 1 題示範接線」觀察單一 AC 電源、外掛 PSU 與逐點串接（Daisy-Chain）標準配線。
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
