import { IconChevronDown, IconChevronUp, IconSearch, IconX } from '@tabler/icons-react';
import type { RefObject } from 'react';

interface LadderSearchBarProps {
  inputRef: RefObject<HTMLInputElement | null>;
  query: string;
  matchCount: number;
  safeIdx: number;
  onQueryChange: (next: string) => void;
  onPrev: () => void;
  onNext: () => void;
  onClose: () => void;
}

export function LadderSearchBar({
  inputRef,
  query,
  matchCount,
  safeIdx,
  onQueryChange,
  onPrev,
  onNext,
  onClose,
}: LadderSearchBarProps) {
  return (
    <div className="gx-search-bar" role="search" aria-label="階梯圖頁內搜尋">
      <IconSearch size={14} className="gx-search-icon" />
      <input
        ref={inputRef}
        type="text"
        className="gx-search-input"
        value={query}
        placeholder="搜尋軟元件 (X0/C1/T0)、指令 (STL/SET/ZRST) 或註解..."
        spellCheck={false}
        autoComplete="off"
        onChange={(e) => onQueryChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing || e.keyCode === 229) return;
          if (e.key === 'Escape') {
            e.preventDefault();
            onClose();
          } else if (e.key === 'Enter' || e.key === 'ArrowDown') {
            e.preventDefault();
            if (matchCount > 0) {
              if (e.shiftKey) onPrev();
              else onNext();
            }
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            if (matchCount > 0) onPrev();
          }
        }}
      />
      <span className={`gx-search-count ${query.trim() !== '' && matchCount === 0 ? 'is-empty' : ''}`}>
        {query.trim() === ''
          ? 'Ctrl+F'
          : matchCount > 0
            ? `${safeIdx + 1} / ${matchCount}`
            : '0 / 0'}
      </span>
      <button
        type="button"
        className="gx-search-nav-btn"
        disabled={matchCount === 0}
        title="上一筆（Shift+Enter / ↑）"
        onClick={onPrev}
      >
        <IconChevronUp size={13} />
      </button>
      <button
        type="button"
        className="gx-search-nav-btn"
        disabled={matchCount === 0}
        title="下一筆（Enter / ↓）"
        onClick={onNext}
      >
        <IconChevronDown size={13} />
      </button>
      <button
        type="button"
        className="gx-search-nav-btn"
        title="關閉搜尋列（Esc）"
        onClick={onClose}
      >
        <IconX size={13} />
      </button>
    </div>
  );
}
