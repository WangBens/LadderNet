import type { WiringStageValidationResult } from '@laddernet/core-grader';
import type {
  CommWiringStatus,
  IoMappingReport,
  Netlist,
  ProxWiringStatus,
  ServoWiringStatus,
} from '@laddernet/core-wiring';
import {
  IconAlertCircle,
  IconArrowRight,
  IconCheck,
  IconChevronDown,
  IconChevronRight,
  IconCircle,
  IconClipboardCheck,
  IconLock,
  IconPlayerTrackNext,
  IconShieldCheck,
} from '@tabler/icons-react';
import { useEffect, useMemo, useState } from 'react';
import { getQuestionUi } from '../questions/registry.js';
import { classifyWiringAuditResult } from '../utils/auditPresentation.js';
import { ConfirmModal } from './ConfirmModal.js';

interface WiringAuditPanelProps {
  questionId: string;
  auditResult: WiringStageValidationResult | null;
  netlist: Netlist;
  hasExistingWork: boolean;
  liveIoMapping: IoMappingReport;
  servoChannel?: ServoWiringStatus;
  commChannel?: CommWiringStatus;
  proxChannel?: ProxWiringStatus;
  q6PlcInputType?: 'PNP' | 'NPN';
  wiringStagePassed: boolean;
  allowPlcInternalDc24v: boolean;
  onRunAudit: () => void;
  onEnterStage2: () => void;
  onSkipWiringToStage2: () => void;
}

export function WiringAuditPanel({
  questionId,
  auditResult,
  netlist,
  hasExistingWork,
  liveIoMapping,
  servoChannel,
  commChannel,
  proxChannel,
  q6PlcInputType = 'PNP',
  wiringStagePassed,
  allowPlcInternalDc24v,
  onRunAudit,
  onEnterStage2,
  onSkipWiringToStage2,
}: WiringAuditPanelProps) {
  const questionUi = useMemo(() => getQuestionUi(questionId), [questionId]);
  const hasExternalPsu = questionUi.hasExternalPsu ?? true;
  const hasHmiPowerUnit = questionUi.hasHmiPowerUnit ?? questionUi.hasHmi;
  const hasServoDrive = questionUi.hasServoDrive ?? false;
  const hasLoadCellModule = questionUi.hasLoadCellModule ?? false;
  const hasSmcStarter = questionUi.hasSmcStarter ?? false;
  const questionNoLabel =
    questionId === 'q6'
      ? '第 6 題'
      : questionId === 'q5'
        ? '第 5 題'
        : questionId === 'q4'
          ? '第 4 題'
          : questionId === 'q3'
            ? '第 3 題'
            : questionId === 'q2'
              ? '第 2 題'
              : '第 1 題';
  const wiredInputCount = liveIoMapping.inputs.filter((i) => i.wired).length;
  const wiredOutputCount = liveIoMapping.outputs.filter((o) => o.wired).length;
  const internalDcViolation = !allowPlcInternalDc24v && liveIoMapping.usesPlcInternalDc24v;

  const [skipConfirmOpen, setSkipConfirmOpen] = useState(false);

  // Phase 3.6：三態分類（pass 綠勾 / pending 灰圈待辦 / error 紅驚嘆號異常），優先依結構化診斷碼與拓樸判定
  const presentation = useMemo(() => {
    if (auditResult === null) return null;
    return classifyWiringAuditResult(
      auditResult,
      netlist,
      liveIoMapping,
      allowPlcInternalDc24v,
      q6PlcInputType,
    );
  }, [auditResult, netlist, liveIoMapping, allowPlcInternalDc24v, q6PlcInputType]);

  // 僅自動展開實質 error 項目；pending（待辦）與 pass（已通過）預設單行收合，不以紅框轟炸
  const [expandedCheckIds, setExpandedCheckIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (presentation === null) {
      setExpandedCheckIds(new Set());
      return;
    }
    setExpandedCheckIds(
      new Set(
        presentation.checks
          .filter((c) => c.severity === 'error')
          .map((c) => c.item.id),
      ),
    );
  }, [presentation]);

  const toggleCheckExpand = (id: string) => {
    setExpandedCheckIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSkipClick = () => {
    if (hasExistingWork) {
      setSkipConfirmOpen(true);
    } else {
      onSkipWiringToStage2();
    }
  };

  return (
    <aside className="wiring-audit-panel">
      <div className="audit-header">
        <div>
          <h2>外部接線審核</h2>
          <p className="grader-sub">
            {questionUi.code} · {questionUi.stageWiringCheckCount} 項外部配線檢核
          </p>
        </div>
      </div>

      {/* 即時受電、外掛 PSU、SR 極性與已接點數摘要 */}
      <div className="audit-live-summary">
        <div className="audit-summary-row">
          <span>PLC 交流受電</span>
          <strong className={liveIoMapping.plcAcPowered ? 'is-ok' : 'is-muted'}>
            {liveIoMapping.plcAcPowered ? 'AC 220V 已受電' : '尚未接 L / N'}
          </strong>
        </div>
        {hasExternalPsu ? (
          <div className="audit-summary-row">
            <span>DC 24V POWER</span>
            <strong
              className={
                internalDcViolation
                  ? 'is-bad'
                  : liveIoMapping.psuAcPowered
                    ? 'is-ok'
                    : 'is-muted'
              }
            >
              {internalDcViolation
                ? '誤接 PLC 內部 24V'
                : liveIoMapping.psuAcPowered
                  ? 'DC 24V 輸出中'
                  : '尚未接 AC L / N'}
            </strong>
          </div>
        ) : (
          <div className="audit-summary-row">
            <span>PLC 內建 DC 24V</span>
            <strong className={liveIoMapping.plcAcPowered ? 'is-ok' : 'is-muted'}>
              {liveIoMapping.plcAcPowered ? '內建 +24V/0V 就緒' : '待接 PLC AC 220V'}
            </strong>
          </div>
        )}
        {questionUi.hasSafetyRelay ? (
          <div className="audit-summary-row">
            <span>安全電驛 XPS-AF</span>
            <strong
              className={
                liveIoMapping.srPolarityReversed
                  ? 'is-bad'
                  : liveIoMapping.srPoweredByPsu
                    ? 'is-ok'
                    : 'is-muted'
              }
            >
              {liveIoMapping.srPolarityReversed
                ? 'A1/A2 極性反接！'
                : liveIoMapping.srPoweredByPsu
                  ? 'A1/A2 供電正常'
                  : '待由外掛 PSU 供電'}
            </strong>
          </div>
        ) : hasHmiPowerUnit ? (
          <div className="audit-summary-row">
            <span>人機介面 HMI</span>
            <strong
              className={
                liveIoMapping.hmiPolarityReversed
                  ? 'is-bad'
                  : liveIoMapping.hmiPoweredByPsu
                    ? 'is-ok'
                    : 'is-muted'
              }
            >
              {liveIoMapping.hmiPolarityReversed
                ? '24V/0V 極性反接！'
                : liveIoMapping.hmiPoweredByPsu
                  ? '外掛 PSU 24V 正常'
                  : '待由外掛 PSU 供電'}
            </strong>
          </div>
        ) : null}
        {hasServoDrive && (
          <div className="audit-summary-row">
            <span>伺服 SDE-010A2</span>
            <strong
              className={
                servoChannel?.opcPowered &&
                servoChannel.sgGrounded &&
                servoChannel.pulseAxis !== null
                  ? 'is-ok'
                  : 'is-muted'
              }
            >
              {servoChannel?.opcPowered &&
              servoChannel.sgGrounded &&
              servoChannel.pulseAxis !== null
                ? `OPC/SG✓ · 軸${servoChannel.pulseAxis === 1 ? '一' : '二'} · RDY→${servoChannel.rdyInputAddress ?? '?'}`
                : '待接 CN1 四迴路'}
            </strong>
          </div>
        )}
        {hasLoadCellModule && (
          <>
            <div className="audit-summary-row">
              <span>秤重 FBs-1HLC5</span>
              <strong
                className={
                  commChannel?.polarityReversed ||
                  commChannel?.rs485Shorted ||
                  commChannel?.modulePolarityReversed
                    ? 'is-bad'
                    : commChannel?.modulePowered &&
                        commChannel.rs485Connected &&
                        commChannel.rs485SgConnected
                      ? 'is-ok'
                      : 'is-muted'
                }
              >
                {commChannel?.rs485Shorted
                  ? 'RS-485 短路！'
                  : commChannel?.polarityReversed
                    ? 'RS-485 極性反接！'
                    : commChannel?.modulePolarityReversed
                      ? '24V 極性反接！'
                      : commChannel?.modulePowered &&
                          commChannel.rs485Connected &&
                          commChannel.rs485SgConnected
                        ? '24V✓ · RS-485 OK'
                        : '待接 24V 與 CH2 485'}
              </strong>
            </div>
            <div className="audit-summary-row">
              <span>4 位指撥 DSW</span>
              <strong className={commChannel?.dswWired ? 'is-ok' : 'is-muted'}>
                {commChannel?.dswWired
                  ? `${commChannel.dswDataStartX} / ${commChannel.dswStrobeStartY} ✓`
                  : '待接 4X + 4Y'}
              </strong>
            </div>
          </>
        )}
        {hasSmcStarter && (() => {
          const sensors = Object.values(proxChannel?.sensors ?? {});
          const okProxCount = sensors.filter(
            (s) =>
              s.powerState === 'OK' &&
              s.outInputAddress !== null &&
              s.polarityMatchesSs &&
              s.polarity === q6PlcInputType,
          ).length;
          const badProx = sensors.some(
            (s) =>
              s.powerState === 'REVERSED' ||
              (s.outInputAddress !== null &&
                (!s.polarityMatchesSs || s.polarity !== q6PlcInputType)),
          );
          const invOk = Boolean(
            proxChannel?.invComConnected &&
              proxChannel.invFwdWired &&
              proxChannel.invSpsWired,
          );
          return (
            <>
              <div className="audit-summary-row">
                <span>PLC 輸入型式</span>
                <strong className="is-ok">
                  {q6PlcInputType === 'PNP'
                    ? 'PNP 源型 (S/S→0V)'
                    : 'NPN 漏型 (S/S→+24V)'}
                </strong>
              </div>
              <div className="audit-summary-row">
                <span>3 線近接 PXS1–6</span>
                <strong className={badProx ? 'is-bad' : okProxCount === 6 ? 'is-ok' : 'is-muted'}>
                  {badProx
                    ? '極性或電源反接！'
                    : okProxCount === 6
                      ? `6/6 ${q6PlcInputType} 就緒`
                      : `${okProxCount}/6 已接就緒`}
                </strong>
              </div>
              <div className="audit-summary-row">
                <span>變頻器乾接點</span>
                <strong className={invOk ? 'is-ok' : 'is-muted'}>
                  {invOk ? 'COM / FWD / SPS ✓' : '待接 COM4 / Y14 / Y15'}
                </strong>
              </div>
            </>
          );
        })()}
        <div className="audit-summary-row">
          <span>DC 輸入極性</span>
          <strong
            className={
              liveIoMapping.polarity === 'CONFLICT'
                ? 'is-bad'
                : liveIoMapping.polarity === 'UNWIRED'
                  ? 'is-muted'
                  : 'is-ok'
            }
          >
            {liveIoMapping.polarity === 'SINK'
              ? 'Sink 漏型'
              : liveIoMapping.polarity === 'SOURCE'
                ? 'Source 源型'
                : liveIoMapping.polarity === 'CONFLICT'
                  ? '極性衝突'
                  : '待接 S/S'}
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
          <IconClipboardCheck size={17} /> 審核外部接線
        </button>

        {wiringStagePassed ? (
          <button type="button" className="btn-enter-stage2" onClick={onEnterStage2}>
            <IconShieldCheck size={17} />{' '}
            {questionUi.hasHmi ? '進入關卡 2：繪製 HMI' : '進入關卡 2：撰寫階梯圖'}{' '}
            <IconArrowRight size={16} />
          </button>
        ) : (
          <>
            <button
              type="button"
              className="btn-skip-wiring-side"
              onClick={handleSkipClick}
              title={
                questionUi.hasHmi
                  ? '套用標準接線並直接進入關卡 2 繪製 7 吋 HMI'
                  : '套用課本標準接線並直接進入關卡 2 練習階梯圖'
              }
            >
              <IconPlayerTrackNext size={16} />{' '}
              {questionUi.hasHmi
                ? '套用示範並前進（進入關卡 2 HMI）'
                : '套用示範並前進（進入關卡 2 階梯圖）'}
            </button>
            <div className="stage2-locked-hint">
              <IconLock size={14} /> 通過全部 {questionUi.stageWiringCheckCount} 項審核或點上方「套用示範並前進」即解鎖關卡 2
            </div>
          </>
        )}
      </div>

      {/* 三態審核檢核清單：已通過(✓綠勾收合) / 待辦(○灰圈不搶戲) / 實質錯誤(!紅驚嘆號展開) */}
      <div className="audit-checklist-wrap">
        {presentation === null ? (
          <div className="audit-guide">
            <p>完成配線後按「審核外部接線」，4 大必過重點：</p>
            {questionId === 'q6' ? (
              <ul>
                <li>
                  <strong>PLC 內建 DC 24V 與 §七極性</strong>：<code>AC 220V</code> 黃線接 <code>L/N</code> 與 <code>COM1–COM3</code>；輸入採 PLC 內建 <code>+24V/0V</code> 藍線（免外掛 PSU），<code>S/S</code> 須符合所選 <code>PNP (0V)</code> 或 <code>NPN (+24V)</code>。
                </li>
                <li>
                  <strong>3 線近接開關 PXS1–PXS6</strong>：棕 <code>+24V</code>、藍 <code>0V</code>、黑 <code>OUT</code> 接對應 <code>X</code> 點，且感測器極性須與 <code>S/S</code> 一致。
                </li>
                <li>
                  <strong>SMC / INV 無壓乾接點隔離</strong>：<code>COM4</code> 與 <code>Y14 / Y15</code> 僅以藍線接變頻器 <code>COM / FWD / SPS</code>（禁混接 AC 220V）；<code>SMC</code> 運轉與 <code>BYPASS</code> 接 AC 黃線。
                </li>
                <li>
                  <strong>Fail-Safe 1b NC (§六.2–§六.3)</strong>：緊急停止 <code>PB6</code>、<code>SMC 過載</code> 與 <code>INV 過載</code> 皆須採常閉 <code>b</code> 接點達成斷線即觸發保護。
                </li>
              </ul>
            ) : questionId === 'q5' ? (
              <ul>
                <li>
                  <strong>交流受電與純 AC COM</strong>：<code>AC 220V</code> 黃線接 PLC <code>L/N</code> 與 <code>COM1–COM3</code>；輸入採 PLC 內建 <code>+24V/0V</code> 藍線（免外掛 PSU）。
                </li>
                <li>
                  <strong>PL1 / PL2 經 MC (§6.1)</strong>：<code>PL1</code> 經 <code>MC1a-2 // MC1b-2</code>、<code>PL2</code> 經 <code>MC2a-2 // MC2b-2</code>（禁 PLC 直驅）。
                </li>
                <li>
                  <strong>外部常閉互鎖 (§6.2)</strong>：<code>MC1</code> 串 <code>CB1 → MC2b-1</code>、<code>MC2</code> 串 <code>CB2 → MC1b-1</code>。
                </li>
                <li>
                  <strong>TH 1b 與回授 (§6.3 / §6.5)</strong>：<code>TH</code> 必採常閉 <code>b</code> 接點，<code>MC1a-1</code>/<code>MC2a-1</code> 獨立接回 PLC <code>X</code> 點。
                </li>
              </ul>
            ) : questionId === 'q4' ? (
              <ul>
                <li>
                  <strong>混壓 COM 分組</strong>：<code>COM1–COM2</code> 接 <code>AC 220V</code> 黃線驅動 <code>BZ/PL/MC</code>；<code>COM3</code> 接與 <code>S/S</code> 同直流域異極藍線供指撥選位。
                </li>
                <li>
                  <strong>FBs-1HLC5 供電與 CH2 RS-485</strong>：外掛 <code>PSU 24V/0V</code> 藍線供電 <code>FBs-1HLC5</code> 與 <code>HMI</code>，並正確連接 <code>CH2 D+ / D- / SG</code>（不可反接或短路）。
                </li>
                <li>
                  <strong>4 位 BCD 指撥 DSW</strong>：<code>DSW</code> 4 點資料線接連續八進位 <code>X</code>（如 <code>X14–X17</code>）、4 點選位線接連續 <code>Y</code>（如 <code>Y10–Y13</code>）。
                </li>
                <li>
                  <strong>Fail-Safe 1b NC (§2)</strong>：緊急停止 <code>PB4 (EMS)</code> 與積熱電驛 <code>TH</code> 均須選用常閉 <code>b</code> 接點達成斷線保護。
                </li>
              </ul>
            ) : questionId === 'q3' ? (
              <ul>
                <li>
                  <strong>電晶體汲極架構</strong>：<code>FX3U-32MT</code> 須採 <code>S/S → PSU 24V+</code>、<code>COM1–COM3 → PSU 0V</code>（全數控制迴路藍線，僅 PLC/PSU 受電黃線）。
                </li>
                <li>
                  <strong>伺服 CN1 四迴路</strong>：<code>OPC→24V+</code>、<code>SG→0V</code>、<code>PP/NP</code> 成對接軸二 <code>Y1/Y5</code>（或軸一 <code>Y0/Y4</code>）、<code>SON→Y10</code>、<code>RDY→X10</code>。
                </li>
                <li>
                  <strong>四端子槽型光電 (§9)</strong>：<code>LSL/LSR</code> 須將 <code>L</code> 跨接 <code>V+</code>（Light-ON NC 斷線保護）；原點 <code>DOG</code> 之 <code>L</code> 懸空（Dark-ON NO）。
                </li>
                <li>
                  <strong>手搖輪與急停</strong>：<code>MPG A→X3</code>、<code>B→X4</code> 且 <strong><code>X5</code> 不可佔用</strong>；<code>EMS</code> 須為常閉 <code>b</code> 接點。
                </li>
              </ul>
            ) : questionUi.hasHmi ? (
              <ul>
                <li>
                  <strong>交流黃線 (2)</strong>：<code>AC 220V</code> 接 PLC、PSU 與 <code>C0–C2</code>（<code>BZ</code>、<code>CB1→MC1</code>、<code>CB2→MC2</code>）。
                </li>
                <li>
                  <strong>HMI 獨立供電</strong>：外掛 <code>DC 24V POWER</code> 以藍線獨立供電 <code>HMI 24V/0V</code>，切勿與 PLC 內部 24V 並聯。
                </li>
                <li>
                  <strong>Fail-Safe NC (§7.3)</strong>：<code>TH1</code>、<code>TH2</code> 與 <code>EMS</code> 皆須選用常閉 <code>b</code> 接點。
                </li>
                <li>
                  <strong>輸出確認 (§7.4)</strong>：<code>MC1-a</code>/<code>MC2-a</code> 接回 PLC 輸入，<code>CB1</code>/<code>CB2</code> 串接於線圈前。
                </li>
              </ul>
            ) : (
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
            )}
            <p className="audit-tip">
              也可按「載入{questionNoLabel}示範接線」檢視標準課本接法。
            </p>
          </div>
        ) : (
          <div className="audit-results">
            <div
              className={`grade-banner ${
                presentation.overallState === 'pass'
                  ? 'pass'
                  : presentation.overallState === 'error'
                    ? 'fail'
                    : 'pending'
              }`}
            >
              <div className="grade-banner-title">
                {presentation.overallState === 'pass' ? (
                  <IconCheck size={18} />
                ) : presentation.overallState === 'error' ? (
                  <IconAlertCircle size={18} />
                ) : (
                  <IconCircle size={17} />
                )}
                <strong>
                  {presentation.overallState === 'pass'
                    ? `審核通過（${presentation.passCount}/${presentation.totalCount}）`
                    : presentation.overallState === 'error'
                      ? `發現 ${presentation.errorCount} 項接線異常`
                      : `尚有 ${presentation.pendingCount} 項待完成配線`}
                </strong>
              </div>
              <span className="grade-time">
                {presentation.overallState === 'pass'
                  ? '關卡 2 已解鎖（點擊下方任一項目可展開細節）'
                  : presentation.overallState === 'error'
                    ? `另有 ${presentation.pendingCount} 項待辦 · 已自動展開紅色異常項`
                    : `已完成 ${presentation.passCount}/${presentation.totalCount} 項，目前無接線錯誤（點任一待辦可看提示）`}
              </span>
            </div>

            <div className="audit-check-list">
              {presentation.checks.map(({ item, severity }) => {
                const isExpanded = expandedCheckIds.has(item.id);
                return (
                  <div
                    key={item.id}
                    className={`audit-check-item is-${severity} ${isExpanded ? 'is-open' : 'is-collapsed'}`}
                    data-audit-severity={severity}
                  >
                    <button
                      type="button"
                      className="audit-check-toggle"
                      onClick={() => toggleCheckExpand(item.id)}
                      aria-expanded={isExpanded}
                    >
                      <span className={`audit-check-icon is-${severity}`}>
                        {severity === 'pass' ? (
                          <IconCheck size={12} />
                        ) : severity === 'error' ? (
                          <IconAlertCircle size={13} />
                        ) : (
                          <IconCircle size={11} />
                        )}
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

      <ConfirmModal
        open={skipConfirmOpen}
        title="確認套用示範並前進關卡 2？"
        message={
          questionUi.hasHmi
            ? '畫布目前已有您擺放的元件或導線，將以標準課本接線覆蓋並直接進入關卡 2 繪製 7 吋 HMI（批改結論卡將柔和標註為示範接線）。'
            : '畫布目前已有您擺放的元件或導線，將以標準課本接線覆蓋並直接進入關卡 2 撰寫階梯圖（批改結論卡將柔和標註為示範接線）。'
        }
        confirmLabel="套用示範並前進"
        danger={false}
        onConfirm={() => {
          setSkipConfirmOpen(false);
          onSkipWiringToStage2();
        }}
        onCancel={() => setSkipConfirmOpen(false)}
      />
    </aside>
  );
}
