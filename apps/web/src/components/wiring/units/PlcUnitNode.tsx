import { Position, type Node, type NodeProps } from '@xyflow/react';
import {
  FX3U_32MR_COM_GROUPS,
  FX3U_MR_COMM_COM_GROUPS,
  FX3U_MT_COM_GROUPS,
  FX3U_MT_INPUT_ADDRESSES,
  PLC_COM_GROUPS,
  PLC_INPUT_ADDRESSES,
} from '../../../store/wiringCatalog.js';
import {
  ScrewVisual,
  TerminalHandle,
  type PlcUnitNodeData,
} from '../WiringContext.js';

/**
 * 盤內常駐主體 4：課本級三菱 FX PLC 主機
 * - FX3U_MR（第 1、2 題）：繼電器輸出型（+24V/0V/S/S/X0–X22；下排 C0–C5 AC 220V 黃線）
 * - FX3U_32MT（第 3 題）：電晶體汲極輸出型（隱藏內部 24V/0V；上排 S/S + X0–X17；下排 COM1–COM3 DC 0V 藍線）
 * - FX3U_32MR_COMM（第 4 題）：繼電器混壓通訊型（+24V/0V/S/S/X0–X17；下排 COM1–COM4 混壓 AC/DC；右側 CH2 RS-485 D+/D-/SG）
 * - FX3U_32MR（第 5 題）：純交流繼電器型（+24V/0V/S/S/X0–X17；下排 COM1–COM4 全 AC 220V 黃線；無 CH2 485）
 */
export function PlcUnitNode({
  data,
}: NodeProps<Node<PlcUnitNodeData, 'plcUnit'>>) {
  const shortSet = new Set(data.shortNodeIds);
  const isMt = data.plcModel === 'FX3U_32MT';
  const isMrComm = data.plcModel === 'FX3U_32MR_COMM';
  const isMr32 = data.plcModel === 'FX3U_32MR';
  const internalDisabled = !data.allowPlcInternalDc24v;

  const inputAddresses: ReadonlyArray<string> =
    isMt || isMrComm || isMr32 ? FX3U_MT_INPUT_ADDRESSES : PLC_INPUT_ADDRESSES;

  const dcComSet = new Set(data.dcComGroups ?? []);
  const comGroups: ReadonlyArray<{
    comId: string;
    comGroup: string;
    label: string;
    isDcGroup: boolean;
    outputs: ReadonlyArray<string>;
  }> = isMt
    ? FX3U_MT_COM_GROUPS.map((g) => ({ ...g, isDcGroup: true }))
    : isMrComm
      ? FX3U_MR_COMM_COM_GROUPS.map((g) => ({ ...g, isDcGroup: g.domainHint === 'DC' }))
      : isMr32
        ? FX3U_32MR_COM_GROUPS.map((g) => ({
            ...g,
            isDcGroup: dcComSet.has(g.comGroup),
          }))
        : PLC_COM_GROUPS.map((g) => ({ ...g, isDcGroup: false }));

  const topTerminals: Array<{
    id: string;
    label: string;
    cls: string;
    led: boolean;
    badgeText?: string;
    tip: string;
  }> = [];

  if (!isMt) {
    topTerminals.push(
      {
        id: 'pwr_24v',
        label: '+24V',
        cls: `term-pwr-pos is-shaded-term ${internalDisabled ? 'is-disabled-internal' : ''}`,
        led: !internalDisabled && data.plcAcPowered,
        badgeText: internalDisabled ? '停用' : undefined,
        tip: internalDisabled
          ? 'PLC 內部 +24V（本題停用，請改用外掛 DC 24V POWER）'
          : 'PLC 內部隔離 +24V（與外掛 DC 24V POWER 獨立絕緣，切勿並聯）',
      },
      {
        id: 'pwr_0v',
        label: '0V',
        cls: `term-pwr-gnd is-shaded-term ${internalDisabled ? 'is-disabled-internal' : ''}`,
        led: false,
        badgeText: internalDisabled ? '停用' : undefined,
        tip: internalDisabled
          ? 'PLC 內部 0V（本題停用，請改用外掛 DC 24V POWER）'
          : 'PLC 內部隔離 0V（與外掛 DC 24V POWER 獨立絕緣，切勿並聯）',
      },
    );
  }

  topTerminals.push({
    id: 'plc_ss',
    label: 'S/S',
    cls: 'term-ss is-shaded-term',
    led: false,
    tip: isMt
      ? 'FX3U-32MT 輸入共用端 S/S（Sink 漏型架構須以藍線接外掛 PSU 24V+）'
      : 'PLC 輸入共用端 S/S（接內部 0V/+24V 或外掛 PSU 0V/24V，須與輸入開關同一電源域）',
  });

  for (const addr of inputAddresses) {
    const isReservedX5 = isMt && addr === 'X5';
    topTerminals.push({
      id: `plc_${addr.toLowerCase()}`,
      label: addr,
      cls: isReservedX5 ? 'term-in is-x5-reserved' : 'term-in',
      led: Boolean(data.xState[addr]),
      badgeText: isReservedX5 ? '保留' : undefined,
      tip: isReservedX5
        ? 'X5 為高速計數器 C253 保留端子，嚴禁接線佔用！'
        : `PLC 輸入點 ${addr}（直流藍線）`,
    });
  }

  const rs485Ok = Boolean(
    data.commChannel?.rs485Connected &&
      !data.commChannel?.polarityReversed &&
      !data.commChannel?.rs485Shorted,
  );
  const rs485Short = Boolean(data.commChannel?.rs485Shorted);

  return (
    <div
      className={`fx-plc-chassis ${isMt ? 'is-mt-chassis' : ''} ${isMrComm ? 'is-mr-comm-chassis' : ''}`}
    >
      <div className="fx-ac-strip">
        <div className="fx-ac-title">AC INPUT</div>
        <div className="fx-ac-terminals">
          {(
            [
              { id: 'plc_ac_l', lbl: 'L' },
              { id: 'plc_ac_g', lbl: 'G' },
              { id: 'plc_ac_n', lbl: 'N' },
            ] as const
          ).map((term) => {
            const isShort = shortSet.has(term.id);
            return (
              <div
                key={term.id}
                className={`fx-ac-term ${isShort ? 'is-short' : ''}`}
              >
                <TerminalHandle
                  pinId={term.id}
                  position={Position.Left}
                  compactHit
                  className="left is-ac-pin"
                  isShort={isShort}
                  title={`PLC 交流受電端 ${term.lbl}`}
                />
                <ScrewVisual ac short={isShort} />
                <span>{term.lbl}</span>
              </div>
            );
          })}
        </div>
        <div className="fx-ac-sub">AC 220V</div>
      </div>

      <div className="fx-plc-main">
        <div className="fx-rail-row fx-top-rail">
          {topTerminals.map((term) => {
            const isShort = shortSet.has(term.id);
            return (
              <div
                key={term.id}
                className={`fx-term-cell is-top-cell ${term.cls} ${term.led ? 'is-on' : ''} ${isShort ? 'is-short' : ''}`}
              >
                <TerminalHandle
                  pinId={term.id}
                  position={Position.Top}
                  className="top is-dc-pin"
                  isActive={term.led}
                  isShort={isShort}
                  title={term.tip}
                />
                <ScrewVisual short={isShort} />
                <span className="fx-term-lbl">{term.label}</span>
                {term.badgeText !== undefined ? (
                  <span
                    className={`fx-internal-off-tag ${term.badgeText === '保留' ? 'is-reserved' : ''}`}
                    title={term.tip}
                  >
                    {term.badgeText}
                  </span>
                ) : (
                  <span className={`fx-led ${term.led ? 'on' : ''}`} />
                )}
              </div>
            );
          })}
        </div>

        <div className="fx-plc-body-center">
          <div className="fx-brand">
            <span className="fx-model">{data.plcBannerLabel}</span>
            <span className="fx-desc">
              {isMt
                ? '上排 Sink 漏型輸入 S/S→24V+（藍線 · X5 保留給 C253） ／ 下排 COM1–COM3 電晶體汲極輸出 DC 0V（藍線）'
                : isMrComm
                  ? '上排 DC 24V 輸入與指撥資料 X14–X17（藍線） ／ 下排 COM1–COM2 AC 220V（黃線）· COM3 DC 指撥選位（藍線） ／ 右側 CH2 RS-485'
                  : isMr32
                    ? '上排 DC 24V 輸入（藍線 · 內建 +24V/0V 免外掛 PSU） ／ 下排 COM1–COM4 繼電器輸出 AC 220V（黃線）'
                    : '上排 DC 24V 輸入（藍線 · 內部 24V 與外掛 PSU 雙域隔離） ／ 下排 C0–C5 繼電器輸出 AC 220V（黃線）'}
            </span>
          </div>
          <div className="fx-status-strip">
            <span className={`fx-status-dot ${data.plcAcPowered ? 'on' : 'off'}`}>
              {data.plcAcPowered ? 'POWER ON' : 'NO AC PWR'}
            </span>
            <span className="fx-polarity-pill">{data.polarityLabel}</span>
          </div>
        </div>

        <div className="fx-rail-row fx-bottom-rail">
          {comGroups.map((grp) => {
            const comShort = shortSet.has(grp.comId);
            const pinColorCls = grp.isDcGroup ? 'is-dc-pin' : 'is-ac-pin';
            return (
              <div
                key={grp.comGroup}
                className={`fx-com-group ${grp.isDcGroup ? 'is-mt-sink-group' : ''}`}
              >
                <div
                  className={`fx-term-cell is-bot-cell term-com is-shaded-term ${grp.isDcGroup ? 'is-dc-com' : ''} ${comShort ? 'is-short' : ''}`}
                >
                  <span className={`fx-com-tag ${grp.isDcGroup ? 'is-dc' : ''}`}>
                    {grp.label}
                  </span>
                  <ScrewVisual ac={!grp.isDcGroup} short={comShort} />
                  <TerminalHandle
                    pinId={grp.comId}
                    position={Position.Bottom}
                    className={`bottom ${pinColorCls}`}
                    isShort={comShort}
                    title={
                      isMt
                        ? `FX3U-32MT 汲極共用端 ${grp.label}（須接 PSU 0V 藍線，負責 ${grp.outputs.join('、')}）`
                        : isMrComm && grp.isDcGroup
                          ? `FX3U-32MR 直流共用端 ${grp.label}（指撥選位群組，須接與 S/S 同域異極電源藍線）`
                          : `PLC 輸出共用端 ${grp.label}（負責 ${grp.outputs.join('、')}）`
                    }
                  />
                </div>
                {grp.outputs.map((yAddr) => {
                  const id = `plc_${yAddr.toLowerCase()}`;
                  const isOn = Boolean(data.yState[yAddr]);
                  const isShort = shortSet.has(id);
                  return (
                    <div
                      key={id}
                      className={`fx-term-cell is-bot-cell term-out ${isOn ? 'is-on' : ''} ${isShort ? 'is-short' : ''}`}
                    >
                      <span className={`fx-led out ${isOn ? 'on' : ''}`} />
                      <span className="fx-term-lbl">{yAddr}</span>
                      <ScrewVisual ac={!grp.isDcGroup} short={isShort} />
                      <TerminalHandle
                        pinId={id}
                        position={Position.Bottom}
                        className={`bottom ${pinColorCls}`}
                        isActive={isOn}
                        isShort={isShort}
                        title={
                          grp.isDcGroup
                            ? `PLC 直流輸出點 ${yAddr}（藍線）`
                            : `PLC 交流繼電器輸出點 ${yAddr}（黃線）`
                        }
                      />
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>

      {/* 第 4 題 FX3U-32MR 右側內建 CH2 RS-485 通訊端子座（D+ / D- / SG） */}
      {isMrComm && (
        <div className="fx-rs485-strip">
          <div className="fx-ac-title">CH2 485</div>
          <div className="fx-ac-terminals">
            {(
              [
                { id: 'plc_dp', lbl: 'D+', active: rs485Ok },
                { id: 'plc_dn', lbl: 'D-', active: rs485Ok },
                {
                  id: 'plc_sg',
                  lbl: 'SG',
                  active: Boolean(data.commChannel?.rs485SgConnected),
                },
              ] as const
            ).map((term) => {
              const isShort =
                shortSet.has(term.id) || (rs485Short && term.id !== 'plc_sg');
              return (
                <div
                  key={term.id}
                  className={`fx-rs485-term ${term.active ? 'is-on' : ''} ${isShort ? 'is-short' : ''}`}
                >
                  <span>{term.lbl}</span>
                  <ScrewVisual short={isShort} />
                  <TerminalHandle
                    pinId={term.id}
                    position={Position.Right}
                    compactHit
                    className="right is-dc-pin"
                    isActive={term.active}
                    isShort={isShort}
                    title={`PLC CH2 RS-485 ${term.lbl} 端子（以藍線接至 FBs-1HLC5）`}
                  />
                </div>
              );
            })}
          </div>
          <div className="fx-ac-sub">RS-485</div>
        </div>
      )}
    </div>
  );
}
