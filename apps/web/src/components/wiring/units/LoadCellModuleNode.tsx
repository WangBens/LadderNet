import { Position, type Node, type NodeProps } from '@xyflow/react';
import {
  ScrewVisual,
  TerminalHandle,
  type LoadCellModuleNodeData,
} from '../WiringContext.js';

/**
 * 盤內常駐主體（第 4 題專屬）：永宏 FBs-1HLC5 獨立式稱重模組
 * - 左側 RS-485 端子（D+ / D- / SG）與 PLC CH2 水平對齊
 * - 底部 DC 24V 供電端子（24V+ / 24V-）
 * - 內建荷重元電橋預接 VR 模擬器視覺標記，並顯示即時通訊與供電狀態燈
 */
export function LoadCellModuleNode({
  data,
}: NodeProps<Node<LoadCellModuleNodeData, 'loadCellModule'>>) {
  const shortSet = new Set(data.shortNodeIds);
  const cc = data.commChannel;
  const pwrOk = cc?.modulePowered ?? false;
  const pwrRev = cc?.modulePolarityReversed ?? false;
  const rs485Ok = Boolean(cc?.rs485Connected && !cc?.polarityReversed && !cc?.rs485Shorted);
  const rs485Rev = Boolean(cc?.polarityReversed);
  const rs485Short = Boolean(cc?.rs485Shorted);
  const sgOk = Boolean(cc?.rs485SgConnected);

  const rsPins = [
    {
      id: 'lc_dp',
      label: 'D+',
      active: rs485Ok,
      tip: 'FBs-1HLC5 RS-485 D+（以藍線接至 PLC CH2 D+）',
    },
    {
      id: 'lc_dn',
      label: 'D-',
      active: rs485Ok,
      tip: 'FBs-1HLC5 RS-485 D-（以藍線接至 PLC CH2 D-）',
    },
    {
      id: 'lc_sg',
      label: 'SG',
      active: sgOk,
      tip: 'FBs-1HLC5 RS-485 參考地 SG（以藍線接至 PLC CH2 SG）',
    },
  ] as const;

  return (
    <div
      className={`loadcell-unit-box ${
        pwrOk && rs485Ok && sgOk
          ? 'is-ready'
          : pwrRev || rs485Rev || rs485Short
            ? 'is-error'
            : ''
      }`}
    >
      <div className="loadcell-top-row">
        {/* 左側 RS-485 通訊端子列 */}
        <div className="loadcell-rs485-strip">
          <div className="loadcell-strip-head">RS-485</div>
          {rsPins.map((p) => {
            const isShort = shortSet.has(p.id) || (rs485Short && p.id !== 'lc_sg');
            return (
              <div
                key={p.id}
                className={`loadcell-rs-term ${p.active ? 'is-on' : ''} ${isShort ? 'is-short' : ''}`}
              >
                <TerminalHandle
                  pinId={p.id}
                  position={Position.Left}
                  compactHit
                  className="left is-dc-pin"
                  isActive={p.active}
                  isShort={isShort}
                  title={p.tip}
                />
                <ScrewVisual short={isShort} />
                <span>{p.label}</span>
              </div>
            );
          })}
        </div>

        {/* 右側主機面板資訊與即時燈號 */}
        <div className="loadcell-body">
          <div className="loadcell-brand">
            <strong>FATEK FBs-1HLC5</strong>
            <span>獨立式稱重模組 · Station 1 · 19200 bps</span>
          </div>

          <div className="loadcell-vr-note">
            <span>荷重元電橋：已預接 VR 模擬器（0–200 kg）</span>
          </div>

          <div className="loadcell-status-pills">
            <span
              className={`servo-badge ${
                pwrOk ? 'is-ready' : pwrRev ? 'is-err' : 'is-off'
              }`}
            >
              {pwrOk ? '24V OK' : pwrRev ? '24V 反接' : '24V 未接'}
            </span>
            <span
              className={`servo-badge ${
                rs485Ok && sgOk
                  ? 'is-ready'
                  : rs485Rev || rs485Short
                    ? 'is-err'
                    : rs485Ok
                      ? 'is-ok'
                      : 'is-off'
              }`}
            >
              {rs485Short
                ? 'RS-485 短路'
                : rs485Rev
                  ? 'RS-485 極性反接'
                  : rs485Ok && sgOk
                    ? 'RS-485 OK'
                    : rs485Ok
                      ? '欠 SG 地線'
                      : 'RS-485 未接'}
            </span>
          </div>
        </div>
      </div>

      {/* 底部 DC 24V 電源端子 */}
      <div className="loadcell-pwr-bar">
        <div
          className={`loadcell-pwr-pin ${shortSet.has('lc_24v') ? 'is-short' : ''}`}
        >
          <span className="lc-pwr-lbl">24V+</span>
          <ScrewVisual short={shortSet.has('lc_24v')} />
          <TerminalHandle
            pinId="lc_24v"
            position={Position.Bottom}
            compactHit
            className="bottom is-dc-pin"
            isActive={pwrOk}
            isShort={shortSet.has('lc_24v')}
            title="FBs-1HLC5 直流供電正極 24V+（接外掛 PSU 24V+ 藍線）"
          />
        </div>
        <div
          className={`loadcell-pwr-pin ${shortSet.has('lc_0v') ? 'is-short' : ''}`}
        >
          <span className="lc-pwr-lbl">24V-</span>
          <ScrewVisual short={shortSet.has('lc_0v')} />
          <TerminalHandle
            pinId="lc_0v"
            position={Position.Bottom}
            compactHit
            className="bottom is-dc-pin"
            isActive={pwrOk}
            isShort={shortSet.has('lc_0v')}
            title="FBs-1HLC5 直流供電負極 24V-（接外掛 PSU 0V 藍線）"
          />
        </div>
        <span className="lc-reg-note">Modbus 42307</span>
      </div>
    </div>
  );
}
