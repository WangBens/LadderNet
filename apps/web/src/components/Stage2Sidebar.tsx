import type { HmiScreenConfig, PlcMemory } from '@laddernet/core-plc';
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
  hmiConfig?: HmiScreenConfig | null;
  stageNumber?: number;
  nextStageNumber?: number;
  nextStageLabel?: string;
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
  hmiConfig = null,
  stageNumber = 2,
  nextStageNumber = stageNumber + 1,
  nextStageLabel,
  compiledRungCount,
  dirtyCount,
  errorCount,
  ladderStagePassed,
  onConvertF4,
  onEnterStage3,
}: Stage2SidebarProps) {
  const readyForNext = ladderStagePassed && dirtyCount === 0 && errorCount === 0;
  const resolvedNextLabel =
    nextStageLabel ?? `進入關卡 ${nextStageNumber}：模擬與批改`;

  return (
    <aside className="grader-panel stage2-sidebar">
      <div className="grader-header compact">
        <div className="grader-status-summary">
          <strong className="grader-panel-title">
            關卡 {stageNumber}：{hmiConfig ? 'I/O 與 HMI 對照' : 'I/O 對照與轉換'}
          </strong>
          {errorCount > 0 ? (
            <span className="mini-grade-pill fail">轉換失敗：{errorCount} 處錯誤</span>
          ) : dirtyCount > 0 ? (
            <span className="mini-grade-pill warn">尚有 {dirtyCount} 條階梯未按 F4 轉換</span>
          ) : readyForNext ? (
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

      {/* 下一關解鎖引導區 */}
      <div className="stage2-gate-box">
        {readyForNext ? (
          <button
            type="button"
            className="btn-enter-stage3"
            onClick={onEnterStage3}
          >
            <IconPlayerPlay size={15} /> {resolvedNextLabel} <IconArrowRight size={15} />
          </button>
        ) : (
          <div className="stage2-locked-hint">
            <IconLock size={13} /> 寫完程式並按 F4 轉換通過即解鎖關卡 {nextStageNumber}
          </div>
        )}
      </div>

      {/* 即時 I/O ＋ HMI 雙對照表 */}
      <IoReferenceTable
        ioMapping={ioMapping}
        plcInputs={plcInputs}
        plcMemory={plcMemory}
        hmiConfig={hmiConfig}
      />
    </aside>
  );
}
