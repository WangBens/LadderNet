import { Position, type Node, type NodeProps } from '@xyflow/react';
import {
  ScrewVisual,
  TerminalHandle,
  type PsuUnitNodeData,
} from '../WiringContext.js';

/**
 * 盤內常駐主體 2：課本直立藍框 DC 24V POWER 電源供應器（左側由上而下 5 顆十字螺絲 L / N / G / 24V / 0V）。
 */
export function PsuUnitNode({
  data,
}: NodeProps<Node<PsuUnitNodeData, 'psuUnit'>>) {
  const shortSet = new Set(data.shortNodeIds);
  const acLShort = shortSet.has('psu_ac_l');
  const acNShort = shortSet.has('psu_ac_n');
  const dcPosShort = shortSet.has('psu_dc_pos');
  const dcGndShort = shortSet.has('psu_dc_gnd');

  const rows: ReadonlyArray<{
    key: string;
    label: string;
    pinId?: string;
    kind: 'AC' | 'GND' | 'DC';
    short?: boolean;
    active?: boolean;
    title: string;
  }> = [
    {
      key: 'L',
      label: 'L',
      pinId: 'psu_ac_l',
      kind: 'AC',
      short: acLShort,
      title: 'DC 24V POWER 交流輸入 L（交流黃線）',
    },
    {
      key: 'N',
      label: 'N',
      pinId: 'psu_ac_n',
      kind: 'AC',
      short: acNShort,
      title: 'DC 24V POWER 交流輸入 N（交流黃線）',
    },
    {
      key: 'G',
      label: 'G',
      kind: 'GND',
      title: 'DC 24V POWER 接地端子 G',
    },
    {
      key: '24V',
      label: '24V',
      pinId: 'psu_dc_pos',
      kind: 'DC',
      short: dcPosShort,
      active: data.psuAcPowered,
      title: 'DC 24V POWER 直流正極 24V（直流藍線）',
    },
    {
      key: '0V',
      label: '0V',
      pinId: 'psu_dc_gnd',
      kind: 'DC',
      short: dcGndShort,
      active: data.psuAcPowered,
      title: 'DC 24V POWER 直流負極 0V（直流藍線）',
    },
  ];

  return (
    <div className={`psu-textbook-box ${data.psuAcPowered ? 'is-powered' : 'is-unpowered'}`}>
      <div className="psu-tb-strip">
        {rows.map((row) => (
          <div
            key={row.key}
            className={`psu-tb-row kind-${row.kind.toLowerCase()} ${row.short ? 'is-short' : ''}`}
          >
            {row.pinId !== undefined && (
              <TerminalHandle
                pinId={row.pinId}
                position={Position.Left}
                className={`left ${row.kind === 'AC' ? 'is-ac-pin' : 'is-dc-pin'}`}
                isActive={row.active}
                isShort={row.short}
                title={row.title}
              />
            )}
            <div className="psu-tb-screw-cell">
              <ScrewVisual ac={row.kind === 'AC'} short={row.short} />
            </div>
            <span className="psu-tb-lbl">{row.label}</span>
          </div>
        ))}
      </div>

      <div className="psu-tb-footer">
        <div className="psu-tb-title">
          <strong>DC 24V</strong>
          <strong>POWER</strong>
        </div>
        <span className={`psu-dc-led ${data.psuAcPowered ? 'on' : 'off'}`}>
          {data.psuAcPowered ? 'DC OK' : 'NO AC'}
        </span>
      </div>
    </div>
  );
}
