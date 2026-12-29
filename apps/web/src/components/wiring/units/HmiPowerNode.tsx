import { Position, type Node, type NodeProps } from '@xyflow/react';
import {
  ScrewVisual,
  TerminalHandle,
  type HmiUnitNodeData,
} from '../WiringContext.js';

/**
 * 盤內常駐主體（第 2、3 題含人機介面題目共用）：7 吋 HMI DC 24V 電源端子座（24V / 0V / G）。
 */
export function HmiPowerNode({
  data,
}: NodeProps<Node<HmiUnitNodeData, 'hmiUnit'>>) {
  const shortSet = new Set(data.shortNodeIds);
  const posShort = shortSet.has('hmi_dc_pos');
  const gndShort = shortSet.has('hmi_dc_gnd');

  return (
    <div
      className={`hmi-power-unit-box ${
        data.hmiPolarityReversed
          ? 'is-reversed'
          : data.hmiDcPowered
            ? 'is-powered'
            : 'is-unpowered'
      }`}
    >
      <div className="hmi-pwr-top-pins">
        <div className={`hmi-pwr-pin-col ${posShort ? 'is-short' : ''}`}>
          <TerminalHandle
            pinId="hmi_dc_pos"
            position={Position.Top}
            compactHit
            className="top is-dc-pin"
            isActive={data.hmiDcPowered}
            isShort={posShort}
            title="HMI DC 24V 正極受電端（須以直流藍線接外掛 DC 24V POWER 24V）"
          />
          <ScrewVisual short={posShort} />
          <span>24V</span>
        </div>
        <div className={`hmi-pwr-pin-col ${gndShort ? 'is-short' : ''}`}>
          <TerminalHandle
            pinId="hmi_dc_gnd"
            position={Position.Top}
            compactHit
            className="top is-dc-pin"
            isActive={data.hmiDcPowered}
            isShort={gndShort}
            title="HMI DC 0V 負極受電端（須以直流藍線接外掛 DC 24V POWER 0V）"
          />
          <ScrewVisual short={gndShort} />
          <span>0V</span>
        </div>
        <div className="hmi-pwr-pin-col">
          <TerminalHandle
            pinId="hmi_dc_g"
            position={Position.Top}
            compactHit
            className="top is-gnd-pin"
            title="HMI 保護接地端子 G"
          />
          <ScrewVisual />
          <span>G</span>
        </div>
      </div>

      <div className="hmi-pwr-body">
        <strong>HMI</strong>
        <span className="hmi-pwr-sub">7&quot; 人機介面電源</span>
        <span
          className={`hmi-pwr-led ${
            data.hmiPolarityReversed
              ? 'is-err'
              : data.hmiDcPowered
                ? 'is-ok'
                : 'is-off'
          }`}
        >
          {data.hmiPolarityReversed
            ? '極性反接！'
            : data.hmiDcPowered
              ? 'HMI POWER OK'
              : 'HMI 欠電'}
        </span>
      </div>
    </div>
  );
}
