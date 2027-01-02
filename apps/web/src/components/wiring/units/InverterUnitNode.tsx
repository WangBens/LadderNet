import { Position, type Node, type NodeProps } from '@xyflow/react';
import { IconSwitchHorizontal } from '@tabler/icons-react';
import {
  ScrewVisual,
  TerminalHandle,
  type InvUnitNodeData,
} from '../WiringContext.js';

/**
 * 盤內常駐主體（第 6 題專屬）：變頻器 INV（0.75kW 220V，40% 24Hz / 100% 60Hz）
 * - 頂部 DC 端子列：Tc-Tb 過載常閉接點（inv_ol_a/b，可切換 1b/1a 測試）
 * - 左側無電壓乾接點邏輯端子列：COM / FWD / SPS（獨立藍線接 PLC COM4 / Y14 / Y15，嚴禁接 AC 220V）
 */
export function InverterUnitNode({
  data,
}: NodeProps<Node<InvUnitNodeData, 'invUnit'>>) {
  const shortSet = new Set(data.shortNodeIds);
  const olContactType = data.olContactType ?? 'NC';
  const pc = data.proxChannel;
  const invWiredAll = Boolean(pc?.invComConnected && pc.invFwdWired && pc.invSpsWired);

  const logicPins = [
    {
      id: 'inv_com',
      label: 'COM',
      active: Boolean(pc?.invComConnected),
      tip: '變頻器邏輯共點 COM（以藍線接獨立 PLC COM4，嚴禁接 AC 220V！）',
    },
    {
      id: 'inv_fwd',
      label: 'FWD',
      active: data.fwdActive,
      tip: '變頻器正轉指令 FWD（以藍線接 COM4 同組輸出如 Y14；僅 FWD = 100% 60Hz）',
    },
    {
      id: 'inv_sps',
      label: 'SPS',
      active: data.spsActive,
      tip: '變頻器多段速 SPS（以藍線接 COM4 同組輸出如 Y15；FWD+SPS = 40% 24Hz）',
    },
  ] as const;

  return (
    <div
      className={[
        'q6-drive-unit-box is-inv',
        data.overloadTripped
          ? 'is-error'
          : invWiredAll
            ? 'is-ready'
            : '',
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {/* 頂部過載接點端子列（Tc-Tb 1b NC） */}
      <div className="q6-drive-pin-row top">
        <div className="q6-drive-pin-group is-ol is-full">
          <div className="q6-drive-group-head">
            <span className="q6-drive-group-cap">
              INV OL {olContactType === 'NC' ? 'Tc-Tb (1b)' : 'Tc-Ta (1a)'}
            </span>
            {data.onToggleOlContactType !== undefined && (
              <button
                type="button"
                className="q6-unit-ab-btn nodrag nopan"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  data.onToggleOlContactType?.();
                }}
                title="切換 INV 過載接點 1b NC (Tc-Tb) / 1a NO (Tc-Ta)（§六.2 應採 1b）"
              >
                <IconSwitchHorizontal size={9} />
                <span>{olContactType === 'NC' ? '1b' : '1a'}</span>
              </button>
            )}
          </div>
          <div className="q6-drive-pin-pair">
            <div className="q6-drive-pin">
              <TerminalHandle
                pinId="inv_ol_a"
                position={Position.Top}
                compactHit
                className="top is-dc-pin"
                isActive={!data.overloadTripped}
                isShort={shortSet.has('inv_ol_a')}
                title="INV 過載電驛端 Tc（DC 藍線）"
              />
              <ScrewVisual short={shortSet.has('inv_ol_a')} />
              <span>Tc</span>
            </div>
            <div className="q6-drive-pin">
              <TerminalHandle
                pinId="inv_ol_b"
                position={Position.Top}
                compactHit
                className="top is-dc-pin"
                isActive={!data.overloadTripped}
                isShort={shortSet.has('inv_ol_b')}
                title="INV 過載電驛端 Tb（接 PLC X17）"
              />
              <ScrewVisual short={shortSet.has('inv_ol_b')} />
              <span>{olContactType === 'NC' ? 'Tb' : 'Ta'}</span>
            </div>
          </div>
        </div>
      </div>

      {/* 下半部：左側無電壓邏輯端子 ＋ 右側主機頻率狀態 */}
      <div className="q6-inv-main-row">
        <div className="q6-inv-logic-strip">
          <div className="q6-inv-strip-head">乾接點</div>
          {logicPins.map((p) => {
            const isShort = shortSet.has(p.id);
            return (
              <div
                key={p.id}
                className={`q6-inv-logic-term ${p.active ? 'is-on' : ''} ${isShort ? 'is-short' : ''}`}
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

        <div className="q6-drive-body is-inv-body">
          <div className="q6-drive-brand">
            <strong>INV 變頻器</strong>
            <span>0.75kW · 40% 24Hz / 100% 60Hz</span>
          </div>
          <div className="q6-inv-freq-readout">
            {data.actualFreqHz.toFixed(1)} <small>Hz</small>
          </div>
          <div className="q6-drive-badges">
            <span className={`servo-badge ${data.overloadTripped ? 'is-err' : invWiredAll ? 'is-ready' : 'is-off'}`}>
              {data.overloadTripped
                ? 'OL 跳脫'
                : invWiredAll
                  ? '無壓隔離 OK'
                  : '限接無壓藍線'}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
