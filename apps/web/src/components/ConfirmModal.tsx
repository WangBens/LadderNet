import { IconAlertTriangle, IconX } from '@tabler/icons-react';
import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

export interface ConfirmModalProps {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  /** Phase 8.2 選填：提供第三顆操作按鈕（例如 Q6 切換 PNP/NPN 時「僅切換極性並保留現有導線」） */
  secondaryLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onSecondary?: () => void;
  onCancel: () => void;
}

/**
 * 全站統一深色工業風確認視窗（取代原生 window.confirm）：
 * - 開啟期間透過 capture-phase keydown 獨佔攔截鍵盤事件，
 *   徹底隔絕 WiringBoard（1/2/F/Delete）與 LadderEditor（F4–F8/A–Z/Ctrl+F）底層快捷鍵穿透。
 * - 支援 Enter 確認、Esc 取消、點擊背景遮罩取消。
 */
export function ConfirmModal({
  open,
  title,
  message,
  confirmLabel = '確認執行',
  secondaryLabel,
  cancelLabel = '取消',
  danger = true,
  onConfirm,
  onSecondary,
  onCancel,
}: ConfirmModalProps) {
  const confirmBtnRef = useRef<HTMLButtonElement | null>(null);
  const secondaryBtnRef = useRef<HTMLButtonElement | null>(null);
  const cancelBtnRef = useRef<HTMLButtonElement | null>(null);
  const hasSecondary = secondaryLabel !== undefined && onSecondary !== undefined;

  useEffect(() => {
    if (!open) return;

    document.body.dataset.confirmModalOpen = 'true';
    // 焦點優先落於取消按鈕以防連按 Enter 誤觸，同時保留鍵盤 Enter 直接確認
    cancelBtnRef.current?.focus();

    const onKeyDownCapture = (e: KeyboardEvent): void => {
      if (e.isComposing) return;
      e.stopImmediatePropagation();
      e.stopPropagation();

      if (e.key === 'Escape') {
        e.preventDefault();
        onCancel();
        return;
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        onConfirm();
        return;
      }
      if (e.key === 'Tab') {
        // 將 Tab / Shift+Tab 焦點鎖定於所有可見按鈕間循環（支援 2 鈕與 3 鈕模式）
        e.preventDefault();
        const focusables = [
          cancelBtnRef.current,
          ...(hasSecondary ? [secondaryBtnRef.current] : []),
          confirmBtnRef.current,
        ].filter((el): el is HTMLButtonElement => el !== null);
        if (focusables.length === 0) return;
        const idx = focusables.indexOf(document.activeElement as HTMLButtonElement);
        const delta = e.shiftKey ? -1 : 1;
        const nextIdx =
          idx < 0
            ? 0
            : (idx + delta + focusables.length) % focusables.length;
        focusables[nextIdx]!.focus();
        return;
      }
      // 阻擋其餘所有快捷鍵（1/2/F/F4–F10/A–Z/Delete/Backspace/Space）穿透底層畫布
      e.preventDefault();
    };

    window.addEventListener('keydown', onKeyDownCapture, true);
    return () => {
      window.removeEventListener('keydown', onKeyDownCapture, true);
      delete document.body.dataset.confirmModalOpen;
    };
  }, [open, hasSecondary, onConfirm, onCancel]);

  if (!open) return null;

  const modalUi = (
    <div
      className="confirm-modal-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div
        className={`confirm-modal-card ${danger ? 'is-danger' : ''} ${hasSecondary ? 'is-three-btn' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-modal-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="confirm-modal-head">
          <div className="confirm-modal-title-row">
            <span className={`confirm-modal-icon ${danger ? 'is-danger' : ''}`}>
              <IconAlertTriangle size={18} />
            </span>
            <h3 id="confirm-modal-title">{title}</h3>
          </div>
          <button
            type="button"
            className="confirm-modal-close"
            onClick={onCancel}
            aria-label="關閉確認視窗"
          >
            <IconX size={16} />
          </button>
        </div>

        <p className="confirm-modal-msg">{message}</p>

        <div className="confirm-modal-actions">
          <button
            ref={cancelBtnRef}
            type="button"
            className="confirm-btn-cancel"
            onClick={onCancel}
          >
            {cancelLabel} <kbd>Esc</kbd>
          </button>
          {hasSecondary && (
            <button
              ref={secondaryBtnRef}
              type="button"
              className="confirm-btn-secondary"
              onClick={onSecondary}
            >
              {secondaryLabel}
            </button>
          )}
          <button
            ref={confirmBtnRef}
            type="button"
            className={`confirm-btn-ok ${danger ? 'is-danger' : ''}`}
            onClick={onConfirm}
          >
            {confirmLabel} <kbd>Enter</kbd>
          </button>
        </div>
      </div>
    </div>
  );

  if (typeof document !== 'undefined' && document.body) {
    return createPortal(modalUi, document.body);
  }
  return modalUi;
}
