import type { PlcMemory } from '@laddernet/core-plc';
import type { IoMappingReport } from '@laddernet/core-wiring';
import {
  IconArrowRight,
  IconCheck,
  IconLock,
  IconPlayerPlay,
} from '@tabler/icons-react';
import { IoReferenceTable } from './IoReferenceTable.js';

interface Stage2SidebarProps {
  ioMapping: IoMappingReport;
  plcInputs: Record<string, boolean>;
  plcMemory: PlcMemory | null;
  compiledRungCount: number;
  dirtyCount: number;
  errorCount: number;
  ladderStagePassed: boolean;
  onConvertF4: () => void;
  onEnterStage3: () => void;
}

export function Stage2Sidebar({
  ioMapping,
  plcInputs,
  plcMemory,
  compiledRungCount,
  dirtyCount,
  errorCount,
  ladderStagePassed,
  onConvertF4,
  onEnterStage3,
}: Stage2SidebarProps) {
  const readyForStage3 = ladderStagePassed && dirtyCount === 0 && errorCount === 0;

  return (
    <aside className="grader-panel stage2-sidebar">
      <div className="grader-header compact">
        <div className="grader-status-summary">
          <strong className="grader-panel-title">關卡 2：I/O 對照與轉換</strong>
          {errorCount > 0 ? (
            <span className="mini-grade-pill fail">轉換失敗：{errorCount} 處錯誤</span>
          ) : dirtyCount > 0 ? (
            <span className="mini-grade-pill warn">尚有 {dirtyCount} 條階梯未按 F4 轉換</span>
          ) : readyForStage3 ? (
            <span className="mini-grade-pill pass">轉換通過 · 共 {compiledRungCount} 條階梯</span>
          ) : (
            <span className="mini-grade-pill idle">尚未撰寫並轉換階梯圖</span>
          )}
        </div>
        <button
          type="button"
          className="btn-grade"
          onClick={onConvertF4}
          title="執行 F4 轉換並自動壓縮為最省空間排版"
        >
          <IconCheck size={14} /> F4 轉換
        </button>
      </div>

      {/* 關卡 3 解鎖引導區 */}
      <div className="stage2-gate-box">
        {readyForStage3 ? (
          <button
            type="button"
            className="btn-enter-stage3"
            onClick={onEnterStage3}
          >
            <IconPlayerPlay size={15} /> 進入關卡 3：模擬與批改 <IconArrowRight size={15} />
          </button>
        ) : (
          <div className="stage2-locked-hint">
            <IconLock size={12} /> 撰寫階梯圖（或載入示範程式）並按 F4 轉換 0 錯誤即解鎖關卡 3
          </div>
        )}
      </div>

      {/* 即時 I/O 接線對照表（免捲動全覽） */}
      <IoReferenceTable
        ioMapping={ioMapping}
        plcInputs={plcInputs}
        plcMemory={plcMemory}
      />
    </aside>
  );
}
