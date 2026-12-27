import type {
  CommandPreviewHint,
  LadderCommandCatalogEntry,
} from '@laddernet/core-plc';
import { IconAlertCircle, IconKeyboard } from '@tabler/icons-react';
import type { KeyboardEvent as ReactKeyboardEvent, RefObject } from 'react';
import type { CommandBarState } from './ladderHelpers.js';

interface LadderCommandBarProps {
  cmdBar: CommandBarState;
  popoverRef: RefObject<HTMLDivElement | null>;
  inputRef: RefObject<HTMLInputElement | null>;
  commandPreview: CommandPreviewHint | null;
  visibleSuggestions: ReadonlyArray<LadderCommandCatalogEntry>;
  onValueChange: (nextVal: string) => void;
  onInputKeyDown: (e: ReactKeyboardEvent<HTMLInputElement>) => void;
  onSubmit: () => void;
  onQuickOctalFix: () => void;
  onSelectSuggestion: (entry: LadderCommandCatalogEntry) => void;
}

export function LadderCommandBar({
  cmdBar,
  popoverRef,
  inputRef,
  commandPreview,
  visibleSuggestions,
  onValueChange,
  onInputKeyDown,
  onSubmit,
  onQuickOctalFix,
  onSelectSuggestion,
}: LadderCommandBarProps) {
  return (
    <div
      ref={popoverRef}
      className={`gx-command-popover ${cmdBar.pos.placeAbove ? 'is-above' : ''} ${cmdBar.error ? 'has-error' : ''}`}
      style={{ top: cmdBar.pos.top, left: cmdBar.pos.left }}
      role="dialog"
      aria-label="GX Works2 指令直打輸入條"
    >
      <div className="gx-cmd-header">
        <span className="gx-cmd-loc">
          <IconKeyboard size={13} /> R{String(cmdBar.target.rungIdx).padStart(2, '0')} ({cmdBar.target.row}, {cmdBar.target.col})
        </span>
        <span className="gx-cmd-keys">
          <kbd>Tab</kbd> 補全 · <kbd>Enter</kbd> 寫入 · <kbd>Esc</kbd> 取消
        </span>
      </div>

      <div className="gx-cmd-input-row">
        <input
          ref={inputRef}
          type="text"
          className="gx-cmd-input"
          value={cmdBar.value}
          spellCheck={false}
          autoComplete="off"
          placeholder="輸入簡寫或指令，如 x0、y0、t0 k50、or y0、stl s0"
          onChange={(e) => onValueChange(e.target.value)}
          onKeyDown={onInputKeyDown}
        />
        <button
          type="button"
          className="gx-cmd-submit-btn"
          onClick={onSubmit}
          title="確認寫入 (Enter)"
        >
          寫入
        </button>
      </div>

      {commandPreview !== null && (
        <div className={`gx-cmd-preview kind-${commandPreview.kind.toLowerCase()}`}>
          <span className="gx-cmd-preview-badge">{commandPreview.badge}</span>
          <span className="gx-cmd-preview-text">{commandPreview.text}</span>
        </div>
      )}

      {cmdBar.error !== null && (
        <div className="gx-cmd-error" role="alert">
          <IconAlertCircle size={14} className="gx-cmd-err-icon" />
          <span className="gx-cmd-err-text">{cmdBar.error}</span>
          {cmdBar.suggestion !== null && cmdBar.badToken !== null && (
            <button
              type="button"
              className="gx-cmd-fix-btn"
              onClick={onQuickOctalFix}
            >
              改為 {cmdBar.suggestion}
            </button>
          )}
        </div>
      )}

      {visibleSuggestions.length > 0 && (
        <div
          className="gx-cmd-dropdown"
          style={{ maxHeight: cmdBar.pos.maxDropdownHeight }}
          role="listbox"
          aria-label="指令自動補全建議"
        >
          {visibleSuggestions.map((entry, idx) => {
            const isActive = idx === Math.min(cmdBar.activeIdx, visibleSuggestions.length - 1);
            return (
              <button
                key={entry.keyword}
                type="button"
                role="option"
                aria-selected={isActive}
                className={`gx-cmd-option ${isActive ? 'is-active' : ''}`}
                onMouseDown={(e) => {
                  e.preventDefault();
                  onSelectSuggestion(entry);
                }}
              >
                <span className="gx-opt-kw">{entry.keyword}</span>
                <span className="gx-opt-sym">{entry.symbol}</span>
                <span className="gx-opt-desc">{entry.description}</span>
                <span className="gx-opt-ex">{entry.example}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
