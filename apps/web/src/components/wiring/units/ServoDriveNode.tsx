import { Position, type Node, type NodeProps } from '@xyflow/react';
import {
  ScrewVisual,
  TerminalHandle,
  type ServoDriveNodeData,
} from '../WiringContext.js';

const CN1_PINS = [
  {
    id: 'sv_opc',
    pinNo: 'CN1-7',
    label: 'OPC',
    role: '24V上拉',
    tip: 'CN1-7 OPC：脈波光耦合 24V 上拉電源（須以藍線接外掛 PSU 24V+；斷線時滑台不動）',
  },
  {
    id: 'sv_pp',
    pinNo: 'CN1-8',
    label: 'PP',
    role: '脈波',
    tip: 'CN1-8 PP：脈波輸入（軸二接 Y1 或軸一接 Y0）',
  },
  {
    id: 'sv_np',
    pinNo: 'CN1-6',
    label: 'NP',
    role: '方向',
    tip: 'CN1-6 NP：方向訊號輸入（軸二接 Y5 或軸一接 Y4）',
  },
  {
    id: 'sv_son',
    pinNo: 'CN1-14',
    label: 'SON',
    role: '激磁',
    tip: 'CN1-14 SON：伺服激磁 ON（須接 PLC 汲極輸出點，如 Y10）',
  },
  {
    id: 'sv_rdy',
    pinNo: 'CN1-45',
    label: 'RDY',
    role: '備妥出',
    tip: 'CN1-45 RDY：伺服備妥開集極輸出（接回 PLC 輸入點，如 X10）',
  },
  {
    id: 'sv_sg',
    pinNo: 'CN1-24',
    label: 'SG',
    role: '0V共用',
    tip: 'CN1-24 SG：伺服控制訊號 0V 共用端（須以藍線接外掛 PSU 0V）',
  },
] as const;

/**
 * 盤內常駐主體（第 3 題專屬）：士林 SDE-010A2 伺服驅動器 CN1 四迴路端子組。
 */
export function ServoDriveNode({
  data,
}: NodeProps<Node<ServoDriveNodeData, 'servoDrive'>>) {
  const shortSet = new Set(data.shortNodeIds);
  const sc = data.servoChannel;
  const opcOk = sc?.opcPowered ?? false;
  const sgOk = sc?.sgGrounded ?? false;
  const sonOk = sc?.sonEnergized ?? false;
  const axisLabel =
    sc?.pulseAxis === 1
      ? '軸一 Y0/Y4'
      : sc?.pulseAxis === 2
        ? '軸二 Y1/Y5'
        : '脈波未對接';

  const pinActive = (id: string): boolean => {
    switch (id) {
      case 'sv_opc':
        return opcOk;
      case 'sv_sg':
        return sgOk;
      case 'sv_pp':
        return Boolean(sc?.pulseWired);
      case 'sv_np':
        return Boolean(sc?.dirWired);
      case 'sv_son':
        return sonOk;
      case 'sv_rdy':
        return data.servoReady;
      default:
        return false;
    }
  };

  return (
    <div
      className={`servo-drive-unit-box ${
        data.servoReady
          ? 'is-ready'
          : opcOk && sgOk
            ? 'is-wired'
            : 'is-unwired'
      }`}
    >
      <div className="servo-cn1-top-pins">
        {CN1_PINS.map((pin) => {
          const isShort = shortSet.has(pin.id);
          const active = pinActive(pin.id);
          return (
            <div
              key={pin.id}
              className={`servo-cn1-pin-col ${active ? 'is-on' : ''} ${isShort ? 'is-short' : ''}`}
            >
              <TerminalHandle
                pinId={pin.id}
                position={Position.Top}
                compactHit
                className="top is-dc-pin"
                isActive={active}
                isShort={isShort}
                title={pin.tip}
              />
              <ScrewVisual short={isShort} />
              <strong className="servo-pin-name">{pin.label}</strong>
              <span className="servo-pin-no">{pin.pinNo}</span>
              <span className="servo-pin-role">{pin.role}</span>
            </div>
          );
        })}
      </div>

      <div className="servo-drive-body">
        <div className="servo-drive-brand">
          <strong>SHIHILIN SDE-010A2</strong>
          <span>交流伺服驅動器 · CN1 位置控制介面（DC 24V 藍線）</span>
        </div>
        <div className="servo-loop-badges">
          <span className={`servo-badge ${opcOk ? 'is-ok' : 'is-off'}`}>
            OPC {opcOk ? '24V✓' : '未接'}
          </span>
          <span className={`servo-badge ${sgOk ? 'is-ok' : 'is-off'}`}>
            SG {sgOk ? '0V✓' : '未接'}
          </span>
          <span className={`servo-badge ${sc?.pulseAxis !== null && sc?.pulseAxis !== undefined ? 'is-ok' : 'is-off'}`}>
            {axisLabel}
          </span>
          <span className={`servo-badge ${data.servoReady ? 'is-ready' : sonOk ? 'is-ok' : 'is-off'}`}>
            {data.servoReady ? 'RDY ON' : sonOk ? 'SON ON' : 'SERVO OFF'}
          </span>
        </div>
      </div>
    </div>
  );
}
