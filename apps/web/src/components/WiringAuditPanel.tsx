import type { WiringStageValidationResult } from '@laddernet/core-grader';
import type { IoMappingReport } from '@laddernet/core-wiring';
import {
  IconArrowRight,
  IconCheck,
  IconClipboardCheck,
  IconPlayerTrackNext,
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

  return (
    <aside className="wiring-audit-panel">
      <div className="audit-header">
        <div>
          <h2>關卡 1：外部接線審核</h2>
          <p className="grader-sub">01300 第一題 · FX3G/3U MR (C0–C5) ＋ DC 24V POWER ＋ XPS-AF 審核（10 項）</p>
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
                ? 'A1/A2 24VDC 正常'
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
        <button type="button" className="btn-audit-primary" onClick={onRunAudit}>
          <IconClipboardCheck size={16} /> 審核外部接線
        </button>

        {wiringStagePassed ? (
          <button type="button" className="btn-enter-stage2" onClick={onEnterStage2}>
            <IconShieldCheck size={16} /> 進入關卡 2：撰寫階梯圖 <IconArrowRight size={15} />
          </button>
        ) : (
          <>
            <button
              type="button"
              className="btn-skip-wiring-side"
              onClick={onSkipWiringToStage2}
              title="一鍵套用課本標準接線並直接進入關卡 2 練習階梯圖"
            >
              <IconPlayerTrackNext size={15} /> 一鍵跳過接線（專練 PLC 程式）
            </button>
            <div className="stage2-locked-hint">
              <IconLock size={13} /> 通過全部 10 項接線審核或點上方跳過即可進入關卡 2
            </div>
          </>
        )}
      </div>

      {/* 審核檢核清單 */}
      <div className="audit-checklist-wrap">
        {auditResult === null ? (
          <div className="audit-guide">
            <p>請依台灣 01300 官方配線規範完成外部接線後點擊「審核外部接線」：</p>
            <ul>
              <li>
                <strong>雙獨立直流域與 AC 220V 受電</strong>：將 <code>AC 220V (R1/T1)</code> 以 <code>交流黃線 (2)</code> 接至 PLC <code>L / N</code>、外掛 <code>DC 24V POWER (L / N)</code> 與 <code>C0–C5</code> 共用端；PLC 內部 <code>+24V/0V</code> 與外掛 <code>DC 24V POWER</code> 彼此獨立絕緣，切勿並聯！
              </li>
              <li>
                <strong>XPS-AF 安全電驛 A1/A2 供電</strong>：以 <code>直流藍線 (1)</code> 將 <code>DC 24V POWER 24V → A1</code>、<code>0V → A2</code>（切勿反接）。<code>13-14</code> 與 <code>23-24</code> 可直接從 <code>XPS-AF</code> 本體下方端子拉線，或放置託盤中的遠端直式接點符號。
              </li>
              <li>
                <strong>自由接線與直式電氣符號</strong>：輸入開關（<code>PB1/PB2/TH1–3/COS</code>）可採用 PLC 內部 <code>+24V/0V</code>（課本 Source 接法：<code>0V↔S/S</code>、<code>+24V</code> 供電）或外掛 PSU（Sink/Source 皆可）；<code>COS</code> 接雙腳（<code>X16/X17</code>）或單腳皆通過審核。
              </li>
              <li>
                <strong>Y / COM 交直流規範</strong>：第 1 題所有輸出負載（<code>BZ</code>、<code>MC1–3</code>、<code>PL1–5</code>）額定皆為 AC 220V 黃線；<code>SR 23-24</code> 串接於 <code>MC1–MC3</code> 共同回線 <code>T1</code> 端或切斷 <code>C1/C2</code> 端皆合格。
              </li>
            </ul>
            <p className="audit-tip">
              提示：可點上方「載入第 1 題示範接線」檢視課本 FX 3G/3U MR 標準正交接線（<code>X1–X17</code> / <code>Y0–Y15</code> / <code>C0–C5</code>）。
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
