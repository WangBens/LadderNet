import { Position, type Node, type NodeProps } from '@xyflow/react';
import {
  ScrewVisual,
  TerminalHandle,
  type ThumbwheelNodeData,
} from '../WiringContext.js';

const DSW_DATA_PINS = [
  { id: 'dsw_b1', label: '1', tip: 'BCD 資料位元 1（接連續 4 個 PLC X 起點，藍線）' },
  { id: 'dsw_b2', label: '2', tip: 'BCD 資料位元 2（藍線）' },
  { id: 'dsw_b4', label: '4', tip: 'BCD 資料位元 4（藍線）' },
  { id: 'dsw_b8', label: '8', tip: 'BCD 資料位元 8（藍線）' },
] as const;

const DSW_STROBE_PINS = [
  { id: 'dsw_d0', label: '10⁻¹', tip: '第 1 位小數選位線（接連續 4 個 PLC Y 起點，藍線）' },
  { id: 'dsw_d1', label: '10⁰', tip: '個位數選位線（藍線）' },
  { id: 'dsw_d2', label: '10¹', tip: '十位數選位線（藍線）' },
  { id: 'dsw_d3', label: '10²', tip: '百位數選位線（藍線）' },
] as const;

/**
 * 盤內常駐主體（第 4 題專屬）：4 位數 BCD 指撥開關模組 DSW
 * - 底部 4 支 BCD 資料端子（1 / 2 / 4 / 8，垂直對齊 PLC X14–X17）
 * - 頂部 4 支位選掃描端子（10⁻¹ / 10⁰ / 10¹ / 10²，接 PLC 直流選位群組 Y）
 * - 即時顯示已偵測的資料／選位起點（不劇透答案）
 */
export function ThumbwheelNode({
  data,
}: NodeProps<Node<ThumbwheelNodeData, 'thumbwheelModule'>>) {
  const shortSet = new Set(data.shortNodeIds);
  const cc = data.commChannel;
  const wired = cc?.dswWired ?? false;
  const dataStart = cc?.dswDataStartX ?? null;
  const strobeStart = cc?.dswStrobeStartY ?? null;

  return (
    <div className={`dsw-unit-box ${wired ? 'is-ready' : ''}`}>
      {/* 頂部 4 支位選線（Y 輸出掃描） */}
      <div className="dsw-pin-row is-top">
        {DSW_STROBE_PINS.map((pin) => {
          const isShort = shortSet.has(pin.id);
          return (
            <div
              key={pin.id}
              className={`dsw-pin-col ${strobeStart !== null ? 'is-on' : ''} ${isShort ? 'is-short' : ''}`}
            >
              <TerminalHandle
                pinId={pin.id}
                position={Position.Top}
                compactHit
                className="top is-dc-pin"
                isActive={strobeStart !== null}
                isShort={isShort}
                title={pin.tip}
              />
              <ScrewVisual short={isShort} />
              <span className="dsw-pin-lbl">{pin.label}</span>
            </div>
          );
        })}
      </div>

      {/* 中央主體 */}
      <div className="dsw-unit-body">
        <div className="dsw-title-line">
          <strong>DSW 4 位 BCD 指撥</strong>
          <span className={`servo-badge ${wired ? 'is-ready' : 'is-off'}`}>
            {wired ? '接線完整' : '待接線'}
          </span>
        </div>
        <div className="dsw-detected-line">
          <span>資料：{dataStart ? `${dataStart} 起` : '未配妥'}</span>
          <span>選位：{strobeStart ? `${strobeStart} 起` : '未配妥'}</span>
        </div>
      </div>

      {/* 底部 4 支 BCD 資料線（1 / 2 / 4 / 8，直下對齊 PLC X14–X17） */}
      <div className="dsw-pin-row is-bottom">
        {DSW_DATA_PINS.map((pin) => {
          const isShort = shortSet.has(pin.id);
          return (
            <div
              key={pin.id}
              className={`dsw-pin-col ${dataStart !== null ? 'is-on' : ''} ${isShort ? 'is-short' : ''}`}
            >
              <span className="dsw-pin-lbl">BCD {pin.label}</span>
              <ScrewVisual short={isShort} />
              <TerminalHandle
                pinId={pin.id}
                position={Position.Bottom}
                compactHit
                className="bottom is-dc-pin"
                isActive={dataStart !== null}
                isShort={isShort}
                title={pin.tip}
              />
            </div>
          );
        })}
      </div>
    </div>
  );
}
