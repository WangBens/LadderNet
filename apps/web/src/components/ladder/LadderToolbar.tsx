import { parseLadderCommand } from '@laddernet/core-plc';
import {
  IconArrowBackUp,
  IconArrowForwardUp,
  IconCheck,
  IconCode,
  IconEraser,
  IconLine,
  IconLock,
  IconPencil,
  IconPlayerStop,
  IconPlus,
  IconPointer,
  IconRefresh,
  IconSearch,
  IconTrash,
} from '@tabler/icons-react';
import type { EditorToolMode, GridCursor } from '../../store/gridEditOps.js';
import type { StampTool } from './ladderHelpers.js';

interface LadderToolbarProps {
  readOnly: boolean;
  lockedByRunMode: boolean;
  onStopSimulation?: () => void;
  dirtyCount: number;
  toolMode: EditorToolMode;
  stampTool: StampTool;
  toolbarLeftExists: boolean;
  cursor: GridCursor;
  currentRungCols: number;
  searchOpen: boolean;
  showDslDrawer: boolean;
  onTriggerF4: () => void;
  onSelectToolMode: (mode: EditorToolMode) => void;
  onSetStampTool: (tool: StampTool) => void;
  onOpenCommandBar: (prefill: string, opts?: { appOnlyWhenEmpty?: boolean }) => void;
  onApplyRet: () => void;
  onInsertHWire: () => void;
  onInsertVWire: () => void;
  onDeleteHWire: () => void;
  onDeleteVWire: () => void;
  onDeleteAtCursor: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onAddRow: () => void;
  onAddRung: () => void;
  onLoadGolden: () => void;
  onLoadGoldenStl: () => void;
  onClearProgram: () => void;
  onOpenSearch: () => void;
  onToggleDsl: () => void;
}

export function LadderToolbar({
  readOnly,
  lockedByRunMode,
  onStopSimulation,
  dirtyCount,
  toolMode,
  stampTool,
  toolbarLeftExists,
  searchOpen,
  showDslDrawer,
  onTriggerF4,
  onSelectToolMode,
  onSetStampTool,
  onOpenCommandBar,
  onApplyRet,
  onInsertHWire,
  onInsertVWire,
  onDeleteHWire,
  onDeleteVWire,
  onDeleteAtCursor,
  onUndo,
  onRedo,
  onAddRow,
  onAddRung,
  onLoadGolden,
  onLoadGoldenStl,
  onClearProgram,
  onOpenSearch,
  onToggleDsl,
}: LadderToolbarProps) {
  if (readOnly) {
    return (
      <div className={`ladder-toolbar readonly-bar ${lockedByRunMode ? 'is-run-locked' : ''}`}>
        <div className="ladder-tool-group">
          <span className="readonly-monitor-pill">
            <IconLock size={13} />
            {lockedByRunMode
              ? '模擬運轉中，按【停止 (STOP)】即可直接編輯階梯圖（即時電力流監控中）'
              : '唯讀階梯圖電力流監控'}
          </span>
          {lockedByRunMode && onStopSimulation && (
            <button
              type="button"
              className="btn-stop-to-edit"
              onClick={onStopSimulation}
            >
              <IconPlayerStop size={13} /> 停止模擬並編輯
            </button>
          )}
        </div>
        <div className="ladder-tool-group">
          <button
            type="button"
            className={`btn-secondary ${searchOpen ? 'btn-active' : ''}`}
            onClick={onOpenSearch}
            title="搜尋軟元件、指令或註解（Ctrl+F）"
          >
            <IconSearch size={13} /> 搜尋 <kbd>⌃F</kbd>
          </button>
          <button
            type="button"
            className={`btn-secondary ${showDslDrawer ? 'btn-active' : ''}`}
            onClick={onToggleDsl}
          >
            <IconCode size={13} /> DSL
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="ladder-toolbar">
      <div className="ladder-tool-group">
        <button
          type="button"
          className={`btn-convert ${dirtyCount > 0 ? 'is-dirty' : ''}`}
          onClick={onTriggerF4}
          title="執行 gridToAst() 嚴格拓樸驗證並寫入模擬引擎（快捷鍵 F4）"
        >
          <IconCheck size={14} /> <kbd>F4</kbd> 轉換
          {dirtyCount > 0 && <span className="dirty-count">{dirtyCount}</span>}
        </button>

        <div className="mode-pill-group">
          <button
            type="button"
            className={`btn-mode ${toolMode === 'SELECT' && stampTool === 'NONE' ? 'is-active' : ''}`}
            onClick={() => {
              onSelectToolMode('SELECT');
              onSetStampTool('NONE');
            }}
            title="選取游標 / 直接鍵盤打字輸入指令 / 往右下拖曳拉出並聯分支"
          >
            <IconPointer size={13} /> 選取/直打
          </button>
          <button
            type="button"
            className={`btn-mode ${toolMode === 'WIRE' ? 'is-active' : ''}`}
            onClick={() => onSelectToolMode('WIRE')}
            title="劃線筆：按住滑鼠拖曳畫出橫線／縱線"
          >
            <IconPencil size={13} /> 劃線筆
          </button>
          <button
            type="button"
            className={`btn-mode ${toolMode === 'ERASE' ? 'is-active' : ''}`}
            onClick={() => onSelectToolMode('ERASE')}
            title="橡皮擦：按住滑鼠拖曳刪除元件、橫線與縱線"
          >
            <IconEraser size={13} /> 橡皮擦
          </button>
        </div>

        <button
          type="button"
          className={`btn-tool ${stampTool === 'NO' ? 'is-stamped' : ''}`}
          onClick={() => {
            onSelectToolMode('SELECT');
            onOpenCommandBar(toolbarLeftExists ? 'AND ' : 'LD ');
          }}
          onContextMenu={(e) => {
            e.preventDefault();
            onSelectToolMode('SELECT');
            onSetStampTool(stampTool === 'NO' ? 'NONE' : 'NO');
          }}
          title="開啟浮動指令條輸入常開接點（右鍵切換點放模式）"
        >
          <kbd>F5</kbd> ┤ ├─
        </button>
        <button
          type="button"
          className={`btn-tool ${stampTool === 'NC' ? 'is-stamped' : ''}`}
          onClick={() => {
            onSelectToolMode('SELECT');
            onOpenCommandBar(toolbarLeftExists ? 'ANI ' : 'LDI ');
          }}
        >
          <kbd>F6</kbd> ┤/├─
        </button>
        <button type="button" className="btn-tool" onClick={() => onOpenCommandBar('OR ')}>
          <kbd>⇧F5</kbd> 並聯常開
        </button>
        <button type="button" className="btn-tool" onClick={() => onOpenCommandBar('ORI ')}>
          <kbd>⇧F6</kbd> 並聯常閉
        </button>
        <button
          type="button"
          className="btn-tool"
          onClick={() => onOpenCommandBar(toolbarLeftExists ? 'ANDP ' : 'LDP ')}
        >
          ┤↑├─
        </button>
        <button
          type="button"
          className="btn-tool"
          onClick={() => onOpenCommandBar(toolbarLeftExists ? 'ANDF ' : 'LDF ')}
        >
          ┤↓├─
        </button>
        <button type="button" className="btn-tool" onClick={() => onOpenCommandBar('OUT ')}>
          <kbd>F7</kbd> ( )
        </button>
        <button
          type="button"
          className="btn-tool"
          onClick={() => onOpenCommandBar('', { appOnlyWhenEmpty: true })}
          title="展開全部應用指令清單（SET / RST / OUT T / OUT C / PLS / PLF / ALTP / ZRST）"
        >
          <kbd>F8</kbd> 應用
        </button>
        <button
          type="button"
          className="btn-tool"
          onClick={() => onOpenCommandBar('STL ')}
          title="插入三菱 FX 步進狀態接點 [STL S0–S499]"
        >
          [STL]
        </button>
        <button
          type="button"
          className="btn-tool"
          onClick={() => {
            const parsed = parseLadderCommand('RET');
            if (parsed.ok) onApplyRet();
          }}
          title="插入步進結束指令 [RET]（返回主母線）"
        >
          [RET]
        </button>
      </div>

      <div className="ladder-tool-group">
        <button type="button" className="btn-tool" onClick={onInsertHWire} title="F9：於游標處畫水平橫線">
          <IconLine size={13} /> <kbd>F9</kbd> 橫線
        </button>
        <button type="button" className="btn-tool" onClick={onInsertVWire} title="Shift+F9：於游標左側畫垂直縱線">
          <kbd>⇧F9</kbd> 左縱線
        </button>
        <button type="button" className="btn-tool" onClick={onDeleteHWire} title="Ctrl+F9：刪除游標處水平橫線">
          <kbd>⌃F9</kbd> 刪橫
        </button>
        <button type="button" className="btn-tool" onClick={onDeleteVWire} title="Ctrl+F10：刪除游標左側垂直縱線">
          <kbd>⌃F10</kbd> 刪縱
        </button>
        <button type="button" className="btn-tool" onClick={onDeleteAtCursor}>
          <kbd>Del</kbd>
        </button>
        <button type="button" className="btn-tool" onClick={onUndo} title="Ctrl+Z 復原（50 步）">
          <IconArrowBackUp size={13} />
        </button>
        <button type="button" className="btn-tool" onClick={onRedo} title="Ctrl+Y 重做">
          <IconArrowForwardUp size={13} />
        </button>
        <button type="button" className="btn-secondary" onClick={onAddRow} title="於目前游標階梯底部新增 1 列">
          <IconPlus size={13} /> 補列
        </button>
        <button type="button" className="btn-secondary" onClick={onAddRung}>
          <IconPlus size={13} /> 階梯
        </button>
        <button
          type="button"
          className="btn-secondary"
          onClick={onLoadGolden}
          title="載入示範程式（傳統輔助繼電器寫法）"
        >
          <IconRefresh size={13} /> 示範程式（傳統型）
        </button>
        <button
          type="button"
          className="btn-secondary btn-stl-demo"
          onClick={onLoadGoldenStl}
          title="載入示範程式（三菱 FX 步進階梯圖 STL/RET）"
        >
          <IconRefresh size={13} /> 示範程式（步進 STL）
        </button>
        <button type="button" className="btn-secondary" onClick={onClearProgram}>
          <IconTrash size={13} /> 清空
        </button>
        <button
          type="button"
          className={`btn-secondary ${searchOpen ? 'btn-active' : ''}`}
          onClick={onOpenSearch}
          title="頁內搜尋軟元件、指令或階梯註解（Ctrl+F）"
        >
          <IconSearch size={13} /> 搜尋
        </button>
        <button
          type="button"
          className={`btn-secondary ${showDslDrawer ? 'btn-active' : ''}`}
          onClick={onToggleDsl}
        >
          <IconCode size={13} /> DSL
        </button>
      </div>
    </div>
  );
}
