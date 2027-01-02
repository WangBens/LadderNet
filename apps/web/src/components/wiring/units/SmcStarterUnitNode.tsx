import { Position, type Node, type NodeProps } from '@xyflow/react';
import { IconSwitchHorizontal } from '@tabler/icons-react';
import {
  ScrewVisual,
  TerminalHandle,
  type SmcUnitNodeData,
} from '../WiringContext.js';

/**
 * 盤內常駐主體（第 6 題專屬）：緩啟動器 SMC（3HP 220V，3.0s 緩啟動）
 * - 頂部 DC 端子列：BYPASS 旁路常開接點（smc_bypass_a/b，選配）與 Tc-Tb 過載常閉接點（smc_ol_a/b，可切換 1b/1a 測試）
 * - 底部 AC 端子列：R / START 啟動線圈（smc_start_a/b）
 */
export function SmcStarterUnitNode({
  data,
}: NodeProps<Node<SmcUnitNodeData, 'smcUnit'>>) {
  const shortSet = new Set(data.shortNodeIds);
  const olContactType = data.olContactType ?? 'NC';
  const pct = Math.round(data.smcProgress * 100);

  return (
    <div
      className={[
        'q6-drive-unit-box is-smc',
        data.overloadTripped ? 'is-error' : data.m1State === 'RUNNING' ? 'is-ready' : '',
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {/* 頂部 DC 乾接點端子列（BYPASS 1a ＋ Tc-Tb 過載接點） */}
      <div className="q6-drive-pin-row top">
        <div className="q6-drive-pin-group">
          <span className="q6-drive-group-cap">BYPASS (1a 選配)</span>
          <div className="q6-drive-pin-pair">
            <div className="q6-drive-pin">
              <TerminalHandle
                pinId="smc_bypass_a"
                position={Position.Top}
                compactHit
                className="top is-dc-pin"
                isActive={data.bypassClosed}
                isShort={shortSet.has('smc_bypass_a')}
                title="SMC 緩啟動完成旁路接點 BYPASS 端 A（DC 藍線，選配）"
              />
              <ScrewVisual short={shortSet.has('smc_bypass_a')} />
              <span>BP1</span>
            </div>
            <div className="q6-drive-pin">
              <TerminalHandle
                pinId="smc_bypass_b"
                position={Position.Top}
                compactHit
                className="top is-dc-pin"
                isActive={data.bypassClosed}
                isShort={shortSet.has('smc_bypass_b')}
                title="SMC 緩啟動完成旁路接點 BYPASS 端 B（接 PLC X，例如 X7）"
              />
              <ScrewVisual short={shortSet.has('smc_bypass_b')} />
              <span>BP2</span>
            </div>
          </div>
        </div>

        <div className="q6-drive-pin-group is-ol">
          <div className="q6-drive-group-head">
            <span className="q6-drive-group-cap">
              OL {olContactType === 'NC' ? 'Tc-Tb (1b)' : 'Tc-Ta (1a)'}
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
                title="切換 SMC 過載接點 1b NC (Tc-Tb) / 1a NO (Tc-Ta)（§六.2 應採 1b）"
              >
                <IconSwitchHorizontal size={9} />
                <span>{olContactType === 'NC' ? '1b' : '1a'}</span>
              </button>
            )}
          </div>
          <div className="q6-drive-pin-pair">
            <div className="q6-drive-pin">
              <TerminalHandle
                pinId="smc_ol_a"
                position={Position.Top}
                compactHit
                className="top is-dc-pin"
                isActive={!data.overloadTripped}
                isShort={shortSet.has('smc_ol_a')}
                title="SMC 過載電驛端 Tc（DC 藍線）"
              />
              <ScrewVisual short={shortSet.has('smc_ol_a')} />
              <span>Tc</span>
            </div>
            <div className="q6-drive-pin">
              <TerminalHandle
                pinId="smc_ol_b"
                position={Position.Top}
                compactHit
                className="top is-dc-pin"
                isActive={!data.overloadTripped}
                isShort={shortSet.has('smc_ol_b')}
                title="SMC 過載電驛端 Tb（可串接 INV 過載進 PLC X17）"
              />
              <ScrewVisual short={shortSet.has('smc_ol_b')} />
              <span>{olContactType === 'NC' ? 'Tb' : 'Ta'}</span>
            </div>
          </div>
        </div>
      </div>

      {/* 中央機體資訊與即時啟動進度 */}
      <div className="q6-drive-body">
        <div className="q6-drive-brand">
          <strong>SMC 緩啟動器</strong>
          <span>3φ 220V · 3HP · 啟動 3.0s</span>
        </div>
        <div className="q6-drive-badges">
          <span
            className={`servo-badge ${
              data.overloadTripped
                ? 'is-err'
                : data.m1State === 'RUNNING'
                  ? 'is-ready'
                  : data.m1State === 'STARTING'
                    ? 'is-ok'
                    : 'is-off'
            }`}
          >
            {data.overloadTripped
              ? 'OL 跳脫'
              : data.m1State === 'RUNNING'
                ? 'BYPASS ON'
                : data.m1State === 'STARTING'
                  ? `啟動 ${pct}%`
                  : 'M1 待機'}
          </span>
          <span className={`servo-badge ${data.startEnergized ? 'is-ok' : 'is-off'}`}>
            {data.startEnergized ? 'R 激磁' : 'R OFF'}
          </span>
        </div>
      </div>

      {/* 底部 AC 啟動線圈端子（R / START） */}
      <div className="q6-drive-pin-row bottom">
        <span className="q6-drive-bottom-lbl">啟動控制電驛 R (AC 220V)</span>
        <div className="q6-drive-pin-pair">
          <div className="q6-drive-pin">
            <span>R-A</span>
            <ScrewVisual ac short={shortSet.has('smc_start_a')} />
            <TerminalHandle
              pinId="smc_start_a"
              position={Position.Bottom}
              compactHit
              className="bottom is-ac-pin"
              isActive={data.startEnergized}
              isShort={shortSet.has('smc_start_a')}
              title="SMC 啟動輔助電驛線圈 R 端 A（接 PLC Y，例如 Y13 黃線）"
            />
          </div>
          <div className="q6-drive-pin">
            <span>R-B</span>
            <ScrewVisual ac short={shortSet.has('smc_start_b')} />
            <TerminalHandle
              pinId="smc_start_b"
              position={Position.Bottom}
              compactHit
              className="bottom is-ac-pin"
              isActive={data.startEnergized}
              isShort={shortSet.has('smc_start_b')}
              title="SMC 啟動輔助電驛線圈 R 端 B（接 AC N 黃線）"
            />
          </div>
        </div>
      </div>
    </div>
  );
}
