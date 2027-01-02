import { parseLadderCommand } from '@laddernet/core-plc';
import {
  IconArrowBackUp,
  IconArrowForwardUp,
  IconCheck,
  IconChevronDown,
  IconCode,
  IconDots,
  IconDownload,
  IconEraser,
  IconFolderCode,
  IconLine,
  IconLock,
  IconPencil,
  IconPlayerStop,
  IconPlus,
  IconPointer,
  IconRefresh,
  IconSearch,
  IconTag,
  IconTrash,
  IconUpload,
} from '@tabler/icons-react';
import { useEffect, useRef, useState } from 'react';
import { getQuestionUi } from '../../questions/registry.js';
import type { EditorToolMode, GridCursor } from '../../store/gridEditOps.js';
import type { StampTool } from './ladderHelpers.js';

interface LadderToolbarProps {
  questionId?: string;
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
  showDeviceComments: boolean;
  hasProgramContent: boolean;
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
  onExportLadder: () => void;
  onRequestImportLadder: () => void;
  onClearProgram: () => void;
  onOpenSearch: () => void;
  onToggleDsl: () => void;
  onToggleDeviceComments: () => void;
}

type OpenDropdown = 'more' | 'presets' | null;

export function LadderToolbar({
  questionId = 'q1',
  readOnly,
  lockedByRunMode,
  onStopSimulation,
  dirtyCount,
  toolMode,
  stampTool,
  toolbarLeftExists,
  searchOpen,
  showDslDrawer,
  showDeviceComments,
  hasProgramContent,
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
  onExportLadder,
  onRequestImportLadder,
  onClearProgram,
  onOpenSearch,
  onToggleDsl,
  onToggleDeviceComments,
}: LadderToolbarProps) {
  const questionUi = getQuestionUi(questionId);
  const [openMenu, setOpenMenu] = useState<OpenDropdown>(null);
  const menusRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (openMenu === null) return;
    const onPointerDown = (e: MouseEvent) => {
      if (menusRef.current && !menusRef.current.contains(e.target as globalThis.Node)) {
        setOpenMenu(null);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpenMenu(null);
      }
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [openMenu]);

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
              title="停止目前模擬以立即解鎖直接編輯階梯圖"
            >
              <IconPlayerStop size={13} /> 停止模擬並編輯
            </button>
          )}
        </div>
        <div className="ladder-tool-group">
          <button
            type="button"
            className={`btn-secondary ${showDeviceComments ? 'btn-active' : ''}`}
            onClick={onToggleDeviceComments}
            title="切換顯示／隱藏各接點與線圈下方之實體元件中文註解"
          >
            <IconTag size={13} /> 註解
          </button>
          <button
            type="button"
            className={`btn-secondary ${searchOpen ? 'btn-active' : ''}`}
            onClick={onOpenSearch}
            title="搜尋軟元件、指令或註解（快捷鍵 Ctrl+F）"
          >
            <IconSearch size={13} /> 搜尋 <kbd>⌃F</kbd>
          </button>
          <button
            type="button"
            className={`btn-secondary ${showDslDrawer ? 'btn-active' : ''}`}
            onClick={onToggleDsl}
            title="顯示／隱藏編譯後 PLC-DSL 指令表"
          >
            <IconCode size={13} /> DSL
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="ladder-toolbar is-streamlined" ref={menusRef}>
      {/* 主排 1：F4 轉換 ＋ 6 大最常用接點與輸出指令 */}
      <div className="ladder-tool-group">
        <button
          type="button"
          className={`btn-convert ${dirtyCount > 0 ? 'is-dirty' : ''}`}
          onClick={onTriggerF4}
          title="F4：轉換編譯並自動壓縮排版，寫入模擬引擎"
        >
          <IconCheck size={14} /> <kbd>F4</kbd> 轉換
          {dirtyCount > 0 && <span className="dirty-count">{dirtyCount}</span>}
        </button>

        <span className="toolbar-sep" aria-hidden="true" />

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
          title="F5：常開接點 LD / AND（右鍵切換連續點放模式）"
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
          title="F6：常閉接點 LDI / ANI"
        >
          <kbd>F6</kbd> ┤/├─
        </button>
        <button
          type="button"
          className="btn-tool"
          onClick={() => onOpenCommandBar('OR ')}
          title="Shift+F5：並聯常開接點 OR"
        >
          <kbd>⇧F5</kbd> 並聯
        </button>
        <button
          type="button"
          className="btn-tool"
          onClick={() => onOpenCommandBar('ORI ')}
          title="Shift+F6：並聯常閉接點 ORI"
        >
          <kbd>⇧F6</kbd> 並聯閉
        </button>
        <button
          type="button"
          className="btn-tool"
          onClick={() => onOpenCommandBar('OUT ')}
          title="F7：輸出線圈 OUT（亦可直打 y0 或 t0 k50）"
        >
          <kbd>F7</kbd> ( )
        </button>
        <button
          type="button"
          className="btn-tool"
          onClick={() => onOpenCommandBar('', { appOnlyWhenEmpty: true })}
          title="F8：應用指令清單（SET / RST / OUT T / OUT C / PLS / PLF / ALTP / ZRST）"
        >
          <kbd>F8</kbd> 應用
        </button>

        <span className="toolbar-sep" aria-hidden="true" />

        {/* 模式與步進 */}
        <div className="mode-pill-group">
          <button
            type="button"
            className={`btn-mode ${toolMode === 'SELECT' && stampTool === 'NONE' ? 'is-active' : ''}`}
            onClick={() => {
              onSelectToolMode('SELECT');
              onSetStampTool('NONE');
            }}
            title="選取游標：支援直接鍵盤打字輸入指令（如 x0 / y0 / t0 k10）與拖曳並聯分支"
          >
            <IconPointer size={13} /> 選取
          </button>
          <button
            type="button"
            className={`btn-mode ${toolMode === 'WIRE' ? 'is-active' : ''}`}
            onClick={() => onSelectToolMode('WIRE')}
            title="劃線筆：按住滑鼠拖曳畫出橫線／縱線（鍵盤亦可用 Ctrl+方向鍵）"
          >
            <IconPencil size={13} /> 劃線
          </button>
          <button
            type="button"
            className={`btn-mode ${toolMode === 'ERASE' ? 'is-active' : ''}`}
            onClick={() => onSelectToolMode('ERASE')}
            title="橡皮擦：點擊或拖曳刪除元件、橫線與縱線"
          >
            <IconEraser size={13} /> 擦除
          </button>
        </div>

        <button
          type="button"
          className="btn-tool"
          onClick={() => onOpenCommandBar('STL ')}
          title="插入三菱 FX 步進狀態接點 [STL S0–S599]"
        >
          STL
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
          RET
        </button>
      </div>

      {/* 主排 2：復原／搜尋 ＋ 兩個進階收納下拉選單 */}
      <div className="ladder-tool-group">
        <button
          type="button"
          className="btn-tool icon-only"
          onClick={onUndo}
          title="Ctrl+Z：復原上一步（最多 50 步）"
          aria-label="復原"
        >
          <IconArrowBackUp size={14} />
        </button>
        <button
          type="button"
          className="btn-tool icon-only"
          onClick={onRedo}
          title="Ctrl+Y：重做下一步"
          aria-label="重做"
        >
          <IconArrowForwardUp size={14} />
        </button>
        <button
          type="button"
          className={`btn-secondary ${showDeviceComments ? 'btn-active' : ''}`}
          onClick={onToggleDeviceComments}
          title="切換於階梯圖元件下方顯示實體接線與 HMI 軟元件中文註解"
        >
          <IconTag size={13} /> 註解
        </button>
        <button
          type="button"
          className={`btn-secondary ${searchOpen ? 'btn-active' : ''}`}
          onClick={onOpenSearch}
          title="Ctrl+F：頁內搜尋軟元件、指令或階梯註解"
        >
          <IconSearch size={13} /> 搜尋
        </button>

        {/* 更多指令下拉選單（脈波接點、單格畫刪線、補列增階梯、DSL 檢視） */}
        <div className="toolbar-dropdown-anchor">
          <button
            type="button"
            className={`btn-secondary ${openMenu === 'more' ? 'btn-active' : ''}`}
            onClick={() => setOpenMenu((cur) => (cur === 'more' ? null : 'more'))}
            aria-expanded={openMenu === 'more'}
            aria-haspopup="menu"
            title="展開脈波接點、畫線／刪線、補列／階梯與 PLC-DSL 檢視"
          >
            <IconDots size={14} /> 更多指令 <IconChevronDown size={13} />
          </button>
          {openMenu === 'more' && (
            <div className="toolbar-dropdown-menu" role="menu" aria-label="更多階梯圖指令">
              <div className="dropdown-section-label">脈波接點</div>
              <button
                type="button"
                role="menuitem"
                className="dropdown-item"
                onClick={() => {
                  setOpenMenu(null);
                  onOpenCommandBar(toolbarLeftExists ? 'ANDP ' : 'LDP ');
                }}
              >
                <span>上升緣接點 ┤↑├─</span>
                <kbd>LDP / ANDP</kbd>
              </button>
              <button
                type="button"
                role="menuitem"
                className="dropdown-item"
                onClick={() => {
                  setOpenMenu(null);
                  onOpenCommandBar(toolbarLeftExists ? 'ANDF ' : 'LDF ');
                }}
              >
                <span>下降緣接點 ┤↓├─</span>
                <kbd>LDF / ANDF</kbd>
              </button>

              <div className="dropdown-divider" />
              <div className="dropdown-section-label">畫線／刪線</div>
              <button
                type="button"
                role="menuitem"
                className="dropdown-item"
                onClick={() => {
                  setOpenMenu(null);
                  onInsertHWire();
                }}
              >
                <span>
                  <IconLine size={13} /> 畫水平橫線
                </span>
                <kbd>F9</kbd>
              </button>
              <button
                type="button"
                role="menuitem"
                className="dropdown-item"
                onClick={() => {
                  setOpenMenu(null);
                  onInsertVWire();
                }}
              >
                <span>畫游標左側縱線</span>
                <kbd>⇧F9</kbd>
              </button>
              <button
                type="button"
                role="menuitem"
                className="dropdown-item"
                onClick={() => {
                  setOpenMenu(null);
                  onDeleteHWire();
                }}
              >
                <span>刪除游標橫線</span>
                <kbd>⌃F9</kbd>
              </button>
              <button
                type="button"
                role="menuitem"
                className="dropdown-item"
                onClick={() => {
                  setOpenMenu(null);
                  onDeleteVWire();
                }}
              >
                <span>刪除游標左側縱線</span>
                <kbd>⌃F10</kbd>
              </button>
              <button
                type="button"
                role="menuitem"
                className="dropdown-item"
                onClick={() => {
                  setOpenMenu(null);
                  onDeleteAtCursor();
                }}
              >
                <span>刪除游標格元件／線</span>
                <kbd>Del</kbd>
              </button>

              <div className="dropdown-divider" />
              <div className="dropdown-section-label">結構與檢視</div>
              <button
                type="button"
                role="menuitem"
                className="dropdown-item"
                onClick={() => {
                  setOpenMenu(null);
                  onAddRow();
                }}
              >
                <span>
                  <IconPlus size={13} /> 目前階梯底部補 1 列
                </span>
                <span className="dropdown-meta">+列</span>
              </button>
              <button
                type="button"
                role="menuitem"
                className="dropdown-item"
                onClick={() => {
                  setOpenMenu(null);
                  onAddRung();
                }}
              >
                <span>
                  <IconPlus size={13} /> 下方插入新階梯
                </span>
                <span className="dropdown-meta">+階梯</span>
              </button>
              <button
                type="button"
                role="menuitem"
                className={`dropdown-item ${showDslDrawer ? 'is-checked' : ''}`}
                onClick={() => {
                  setOpenMenu(null);
                  onToggleDsl();
                }}
              >
                <span>
                  <IconCode size={13} /> {showDslDrawer ? '隱藏 PLC-DSL 指令表' : '顯示 PLC-DSL 指令表'}
                </span>
                <span className="dropdown-meta">{showDslDrawer ? '開啟中' : 'DSL'}</span>
              </button>
            </div>
          )}
        </div>

        {/* 範例／重置下拉選單（兩套示範程式 ＋ 清空確認） */}
        <div className="toolbar-dropdown-anchor">
          <button
            type="button"
            className={`btn-secondary ${openMenu === 'presets' ? 'btn-active' : ''}`}
            onClick={() => setOpenMenu((cur) => (cur === 'presets' ? null : 'presets'))}
            aria-expanded={openMenu === 'presets'}
            aria-haspopup="menu"
            title="載入示範程式（傳統型／步進 STL）或清空階梯圖"
          >
            <IconFolderCode size={14} /> 範例／重置 <IconChevronDown size={13} />
          </button>
          {openMenu === 'presets' && (
            <div className="toolbar-dropdown-menu is-right" role="menu" aria-label="示範程式與重置">
              <div className="dropdown-section-label">
                載入{questionUi.shortTitle}示範程式
              </div>
              {questionUi.hasTraditionalDemo && (
                <button
                  type="button"
                  role="menuitem"
                  className="dropdown-item"
                  onClick={() => {
                    setOpenMenu(null);
                    onLoadGolden();
                  }}
                >
                  <span>
                    <IconRefresh size={13} /> 示範程式（傳統型）
                  </span>
                  <span className="dropdown-meta">輔助繼電器</span>
                </button>
              )}
              <button
                type="button"
                role="menuitem"
                className="dropdown-item is-accent"
                onClick={() => {
                  setOpenMenu(null);
                  onLoadGoldenStl();
                }}
              >
                <span>
                  <IconRefresh size={13} />{' '}
                  {questionId === 'q3'
                    ? '示範程式（69 階步進 STL ＋ 定位）'
                    : questionId === 'q2'
                      ? '示範程式（課本步進 STL ＋ CMP）'
                      : '示範程式（步進 STL）'}
                </span>
                <span className="dropdown-meta">
                  {questionId === 'q3'
                    ? 'DDRVA / DZRN'
                    : questionId === 'q2'
                      ? '含輸出確認'
                      : '課本雙步進'}
                </span>
              </button>

              <div className="dropdown-divider" />
              <div className="dropdown-section-label">匯出／匯入階梯圖</div>
              <button
                type="button"
                role="menuitem"
                className="dropdown-item"
                onClick={() => {
                  setOpenMenu(null);
                  onExportLadder();
                }}
              >
                <span>
                  <IconDownload size={13} /> 匯出階梯圖 (.json)
                </span>
                <span className="dropdown-meta">無損柵格</span>
              </button>
              <button
                type="button"
                role="menuitem"
                className="dropdown-item"
                onClick={() => {
                  setOpenMenu(null);
                  onRequestImportLadder();
                }}
              >
                <span>
                  <IconUpload size={13} /> 匯入階梯圖 (.json)
                </span>
                <span className="dropdown-meta">讀取檔案</span>
              </button>

              <div className="dropdown-divider" />
              <button
                type="button"
                role="menuitem"
                className="dropdown-item is-danger"
                disabled={!hasProgramContent}
                onClick={() => {
                  setOpenMenu(null);
                  onClearProgram();
                }}
              >
                <span>
                  <IconTrash size={13} /> 清空階梯圖...
                </span>
                <span className="dropdown-meta">需確認</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
