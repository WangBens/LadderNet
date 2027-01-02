import { validateWiringStage } from '@laddernet/core-grader';
import type { HmiScreenConfig, PlcMemory } from '@laddernet/core-plc';
import type {
  CommWiringStatus,
  IoMappingReport,
  Netlist,
  ProxWiringStatus,
  ServoWiringStatus,
} from '@laddernet/core-wiring';
import { useMemo } from 'react';
import {
  extractHmiDeviceBindings,
  readPlcDeviceBit,
  readPlcRegisterFormatted,
  type HmiBindingCategory,
} from '../utils/deviceComments.js';

interface IoReferenceTableProps {
  questionId?: string;
  netlist?: Netlist;
  ioMapping: IoMappingReport;
  plcInputs: Record<string, boolean>;
  plcMemory: PlcMemory | null;
  hmiConfig?: HmiScreenConfig | null;
  servoChannel?: ServoWiringStatus | null;
  commChannel?: CommWiringStatus | null;
  proxChannel?: ProxWiringStatus | null;
  q6PlcInputType?: 'PNP' | 'NPN';
}

function categoryTag(cat: HmiBindingCategory): string {
  switch (cat) {
    case 'LAMP':
      return '燈';
    case 'SWITCH':
      return '鈕';
    case 'SELECTOR':
      return '切';
    case 'NUMERIC_IN':
      return '入';
    case 'NUMERIC_DISP':
      return '顯';
    case 'BLINK':
      return '閃';
    case 'ALARM':
      return '警';
  }
}

export function IoReferenceTable({
  questionId,
  netlist,
  ioMapping,
  plcInputs,
  plcMemory,
  hmiConfig = null,
  servoChannel = null,
  commChannel = null,
  proxChannel = null,
  q6PlcInputType = 'PNP',
}: IoReferenceTableProps) {
  const wiredInputs = ioMapping.inputs.filter((i) => i.wired);
  const wiredOutputs = ioMapping.outputs.filter((o) => o.wired);
  const m8034Disabled = Boolean(plcMemory?.M[8034]);
  const hmiRows = useMemo(
    () => extractHmiDeviceBindings(hmiConfig),
    [hmiConfig],
  );
  const q5Protection = useMemo(() => {
    if (questionId !== 'q5' || netlist === undefined) return null;
    const res = validateWiringStage(netlist, 'q5');
    const byId = new Map(res.checks.map((c) => [c.id, c.passed]));
    const mc1FbWired = ioMapping.inputs.some(
      (i) => i.wired && i.contacts.some((c) => c.componentId === 'MC1'),
    );
    const mc2FbWired = ioMapping.inputs.some(
      (i) => i.wired && i.contacts.some((c) => c.componentId === 'MC2'),
    );
    return {
      plViaMc: byId.get('CHECK_Q5_PL_VIA_MC') === true,
      interlock: byId.get('CHECK_Q5_MC_INTERLOCK') === true,
      thNc: byId.get('CHECK_Q5_TH_FAILSAFE_NC') === true,
      outputConfirm:
        byId.get('CHECK_Q5_SERIES_BREAKERS') === true && mc1FbWired && mc2FbWired,
    };
  }, [questionId, netlist, ioMapping.inputs]);

  // 僅於接線或極性變更時執行一次 validateWiringStage，避免 RUN 期間每幀因 proxChannel 新參考重跑全套審核
  const q6WiringAuditFlags = useMemo(() => {
    if (questionId !== 'q6' || netlist === undefined) return null;
    const res = validateWiringStage(netlist, 'q6', { plcInputType: q6PlcInputType });
    const byId = new Map(res.checks.map((c) => [c.id, c.passed]));
    return {
      ssOk: byId.get('CHECK_Q6_SS_POLARITY') === true,
      pxsAllOk: byId.get('CHECK_Q6_PXS_WIRING') === true,
      emsOlOk:
        byId.get('CHECK_Q6_EMS_FAILSAFE_NC') === true &&
        byId.get('CHECK_Q6_OL_FAILSAFE_NC') === true,
    };
  }, [questionId, netlist, q6PlcInputType]);

  const q6Protection = useMemo(() => {
    if (q6WiringAuditFlags === null) return null;
    const sensors = Object.values(proxChannel?.sensors ?? {});
    const pxsOkCount = sensors.filter(
      (s) =>
        s.powerState === 'OK' &&
        s.outInputAddress !== null &&
        s.polarityMatchesSs &&
        s.polarity === q6PlcInputType,
    ).length;
    const invOk = Boolean(
      proxChannel?.invComConnected &&
        proxChannel.invFwdWired &&
        proxChannel.invSpsWired,
    );
    return {
      ...q6WiringAuditFlags,
      pxsOkCount,
      invOk,
    };
  }, [q6WiringAuditFlags, proxChannel, q6PlcInputType]);

  return (
    <div className="io-reference-pane">
      {/* 極性與 COM 共用端摘要 */}
      <div className="io-meta-strip">
        <span className={`io-polarity-tag ${ioMapping.polarity.toLowerCase()}`}>
          {ioMapping.polarity === 'SINK'
            ? 'Sink 漏型 (S/S→24V)'
            : ioMapping.polarity === 'SOURCE'
              ? 'Source 源型 (S/S→0V)'
              : '未接 S/S'}
        </span>
        <div className="io-com-tags">
          {ioMapping.comGroups
            .filter((g) => g.powerSource !== 'NONE' || g.powerDomain !== 'NONE')
            .map((g) => (
              <span
                key={g.comGroup}
                className={`io-com-chip ${g.powerDomain === 'AC' ? 'is-ac' : ''}`}
                title={g.label}
              >
                {g.comGroup}:{' '}
                {g.seriesContacts.length > 0
                  ? `經${g.seriesContacts[0]!.componentId}`
                  : g.powerSource === 'POWER_AC_L'
                    ? 'AC L'
                    : g.powerSource === 'POWER_AC_N'
                      ? 'AC N'
                      : g.powerSource === 'PSU_DC_POS'
                        ? 'PSU 24V+'
                        : g.powerSource === 'PSU_DC_GND'
                          ? 'PSU 0V'
                          : g.powerSource === 'POWER_POS'
                            ? '24V+'
                            : g.powerSource === 'POWER_GND'
                              ? '0V'
                              : 'INV COM'}
              </span>
            ))}
        </div>
      </div>

      {/* 第 3 題專屬：士林 SDE-010A2 伺服 CN1 即時狀態帶 */}
      {servoChannel !== null && servoChannel !== undefined && (
        <div className="io-servo-strip" aria-label="伺服 CN1 即時迴路狀態">
          <span className={`io-com-chip ${servoChannel.opcPowered ? 'is-ok' : ''}`}>
            OPC:{servoChannel.opcPowered ? '24V✓' : '未接'}
          </span>
          <span className={`io-com-chip ${servoChannel.sgGrounded ? 'is-ok' : ''}`}>
            SG:{servoChannel.sgGrounded ? '0V✓' : '未接'}
          </span>
          <span className={`io-com-chip ${servoChannel.pulseAxis !== null ? 'is-ok' : ''}`}>
            {servoChannel.pulseAxis === 1
              ? '軸一(Y0/Y4)'
              : servoChannel.pulseAxis === 2
                ? '軸二(Y1/Y5)'
                : '脈波未接'}
          </span>
          <span className={`io-com-chip ${servoChannel.rdyInputAddress ? 'is-ok' : ''}`}>
            RDY→{servoChannel.rdyInputAddress ?? '未接'}
          </span>
        </div>
      )}

      {/* 第 4 題專屬：永宏 FBs-1HLC5 CH2 RS-485 與 4 位 BCD 指撥 DSW 狀態帶 */}
      {commChannel !== null && commChannel !== undefined && (
        <div className="io-servo-strip" aria-label="秤重模組 RS-485 與 DSW 即時狀態">
          <span className={`io-com-chip ${commChannel.modulePowered ? 'is-ok' : ''}`}>
            FBs-1HLC5:{commChannel.modulePowered ? '24V✓' : '未供電'}
          </span>
          <span
            className={`io-com-chip ${
              commChannel.rs485Connected && !commChannel.polarityReversed && !commChannel.rs485Shorted
                ? 'is-ok'
                : ''
            }`}
          >
            RS-485:
            {commChannel.rs485Shorted
              ? '短路'
              : commChannel.polarityReversed
                ? '極性反接'
                : commChannel.rs485Connected
                  ? commChannel.rs485SgConnected
                    ? 'OK(St.1)'
                    : '欠SG'
                  : '未接'}
          </span>
          <span className={`io-com-chip ${commChannel.dswWired ? 'is-ok' : ''}`}>
            DSW:
            {commChannel.dswWired
              ? `${commChannel.dswDataStartX}/${commChannel.dswStrobeStartY}`
              : '未完成'}
          </span>
        </div>
      )}

      {/* 第 5 題專屬：§6.1–§6.5 硬體互鎖與保護即時狀態帶 */}
      {q5Protection !== null && (
        <div className="io-servo-strip" aria-label="第五題互鎖與安全保護狀態">
          <span className={`io-com-chip ${q5Protection.plViaMc ? 'is-ok' : ''}`}>
            §6.1 PL經MC:{q5Protection.plViaMc ? '✓' : '待檢'}
          </span>
          <span className={`io-com-chip ${q5Protection.interlock ? 'is-ok' : ''}`}>
            §6.2 外部互鎖:{q5Protection.interlock ? '✓' : '待檢'}
          </span>
          <span className={`io-com-chip ${q5Protection.thNc ? 'is-ok' : ''}`}>
            §6.3 TH 1b:{q5Protection.thNc ? '✓' : '待檢'}
          </span>
          <span className={`io-com-chip ${q5Protection.outputConfirm ? 'is-ok' : ''}`}>
            §6.5 回授/CB:{q5Protection.outputConfirm ? '✓' : '待檢'}
          </span>
        </div>
      )}

      {/* 第 6 題專屬：PNP/NPN 極性、PXS1–6 近接、INV 乾接點隔離與 EMS/OL 1b 狀態帶 */}
      {q6Protection !== null && (
        <div className="io-servo-strip" aria-label="第六題近接極性與變頻器保護狀態">
          <span className={`io-com-chip ${q6Protection.ssOk ? 'is-ok' : ''}`}>
            §七 {q6PlcInputType}:{q6Protection.ssOk ? '✓' : '不符'}
          </span>
          <span className={`io-com-chip ${q6Protection.pxsAllOk ? 'is-ok' : ''}`}>
            PXS1–6:{q6Protection.pxsOkCount}/6
          </span>
          <span className={`io-com-chip ${q6Protection.invOk ? 'is-ok' : ''}`}>
            INV乾接:{q6Protection.invOk ? '✓' : '待檢'}
          </span>
          <span className={`io-com-chip ${q6Protection.emsOlOk ? 'is-ok' : ''}`}>
            EMS/OL 1b:{q6Protection.emsOlOk ? '✓' : '待檢'}
          </span>
        </div>
      )}

      {/* X 輸入對照表 */}
      <div className="io-section">
        <div className="io-section-title">
          <span>X 輸入對照（已接 {wiredInputs.length} 點）</span>
          <span>即時狀態</span>
        </div>
        {wiredInputs.length === 0 ? (
          <div className="io-empty-note">尚未接任何外部輸入開關</div>
        ) : (
          <table className="io-map-table">
            <tbody>
              {wiredInputs.map((item) => {
                const isOn = Boolean(plcInputs[item.address]);
                return (
                  <tr key={item.address} className={isOn ? 'is-on' : ''}>
                    <td className="col-addr">{item.address}</td>
                    <td className="col-chain">{item.chainLabel}</td>
                    <td className="col-state">
                      <span className={`io-led-pill ${isOn ? 'on' : 'off'}`}>
                        {isOn ? 'ON' : 'OFF'}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* Y 輸出對照表 */}
      <div className="io-section">
        <div className="io-section-title">
          <span>Y 輸出與串接鏈（已接 {wiredOutputs.length} 點）</span>
          <span className="io-section-title-right">
            {m8034Disabled && (
              <span
                className="io-m8034-badge"
                title="M8034 (All Output Disable) 動作中：全部實體 Y 輸出均強制禁止為 OFF"
              >
                M8034 輸出禁止
              </span>
            )}
            <span>即時狀態</span>
          </span>
        </div>
        {wiredOutputs.length === 0 ? (
          <div className="io-empty-note">尚未接任何外部輸出負載</div>
        ) : (
          <table className={`io-map-table ${m8034Disabled ? 'is-m8034-inhibited' : ''}`}>
            <tbody>
              {wiredOutputs.map((item) => {
                const isOn = !m8034Disabled && Boolean(plcMemory?.Y[item.address]);
                return (
                  <tr key={item.address} className={isOn ? 'is-on' : ''}>
                    <td className="col-addr">
                      <span>{item.address}</span>
                      <small className="col-com-sub">{item.comGroup}</small>
                    </td>
                    <td className="col-chain">
                      <span>{item.chainLabel}</span>
                      {(item.comContacts.some((c) => c.componentId === 'SR') ||
                        item.seriesContacts.some((c) => c.componentId === 'SR')) && (
                        <span className="col-sr-tag">SR切斷</span>
                      )}
                    </td>
                    <td className="col-state">
                      <span
                        className={`io-led-pill ${isOn ? 'on' : 'off'}`}
                        title={m8034Disabled ? '受 M8034 禁止輸出遮罩強制 OFF' : undefined}
                      >
                        {m8034Disabled ? '禁出' : isOn ? 'ON' : 'OFF'}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* HMI 軟元件綁定對照表（支援 Q2 自繪與 Q3 內建雙頁數值／閃爍／警報對照） */}
      {hmiConfig !== null && (
        <div className="io-section is-hmi-section">
          <div className="io-section-title">
            <span>HMI 軟元件綁定對照（共 {hmiRows.length} 項）</span>
            <span>即時數值 / 狀態</span>
          </div>
          {hmiRows.length === 0 ? (
            <div className="io-empty-note">尚未於 HMI 設計器配置任何元件</div>
          ) : (
            <table className="io-map-table">
              <tbody>
                {hmiRows.map((row) => {
                  const isNumeric =
                    row.category === 'NUMERIC_IN' || row.category === 'NUMERIC_DISP';
                  const isOn = !isNumeric
                    ? readPlcDeviceBit(plcMemory, plcInputs, row.address)
                    : false;
                  const formattedVal = isNumeric
                    ? readPlcRegisterFormatted(plcMemory, row)
                    : '';
                  return (
                    <tr key={row.key} className={isOn ? 'is-on' : ''}>
                      <td className="col-addr">
                        <span>{row.address}</span>
                        <small className="col-com-sub">{categoryTag(row.category)}</small>
                      </td>
                      <td className="col-chain" title={row.detail}>
                        {row.label}
                      </td>
                      <td className="col-state">
                        {isNumeric ? (
                          <span className="io-reg-pill">{formattedVal}</span>
                        ) : (
                          <span
                            className={`io-led-pill ${isOn ? (row.category === 'ALARM' ? 'alarm' : 'on') : 'off'}`}
                          >
                            {isOn ? 'ON' : 'OFF'}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      )}
      {/* FX3U 軟元件一般區與停電保持區提醒（避免故障鎖定誤用 M500–M1023 導致斷電重啟不歸零） */}
      <div className="io-retention-note" aria-label="FX3U 軟元件停電保持區說明">
        <strong>FX3U 軟元件區段：</strong>
        <span>
          <code>M0–M499</code> 一般區（斷電歸零）｜{' '}
          <code>M500–M1023</code> 停電保持區（斷電不歸零）｜{' '}
          <code>C0–C99</code> 一般 · <code>C100–C199</code> 保持
        </span>
      </div>
    </div>
  );
}
