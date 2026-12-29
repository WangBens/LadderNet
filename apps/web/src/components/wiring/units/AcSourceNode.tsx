import { Position, type Node, type NodeProps } from '@xyflow/react';
import {
  ScrewVisual,
  TerminalHandle,
  type AcSourceNodeData,
} from '../WiringContext.js';

/**
 * 盤內常駐主體 1：單一控制電源 AC 220V（R1/L 與 T1/N 十字螺絲切齊外框底緣，黃線筆直連出）。
 */
export function AcSourceNode({
  data,
}: NodeProps<Node<AcSourceNodeData, 'acSource'>>) {
  const shortSet = new Set(data.shortNodeIds);
  const lShort = shortSet.has('pwr_ac_l');
  const nShort = shortSet.has('pwr_ac_n');

  return (
    <div className="ac-source-box is-flush-bottom">
      <div className="ac-source-head">
        <strong>AC 220V</strong>
        <span>控制電源</span>
      </div>
      <div className="ac-source-pins is-horizontal is-flush">
        <div className={`ac-source-col is-flush ${lShort ? 'is-short' : ''}`}>
          <span className="ac-pin-lbl">R1 / L</span>
          <ScrewVisual ac short={lShort} />
          <TerminalHandle
            pinId="pwr_ac_l"
            position={Position.Bottom}
            className="bottom is-ac-pin is-flush-edge"
            isShort={lShort}
            title="單一控制電源 AC 220V 相線 R1 / L（交流黃線）"
          />
        </div>
        <div className={`ac-source-col is-flush ${nShort ? 'is-short' : ''}`}>
          <span className="ac-pin-lbl">T1 / N</span>
          <ScrewVisual ac short={nShort} />
          <TerminalHandle
            pinId="pwr_ac_n"
            position={Position.Bottom}
            className="bottom is-ac-pin is-flush-edge"
            isShort={nShort}
            title="單一控制電源 AC 220V 中性線 T1 / N（交流黃線）"
          />
        </div>
      </div>
    </div>
  );
}
