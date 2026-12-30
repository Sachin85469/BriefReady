import { useEffect, useRef } from 'react';
import { useLanguage } from '../i18n';
import { WORKSPACE_EXTRA } from '../i18n/workspaceExtra';
import type { PendingConfirmAction } from '../state/reducer';

interface ConfirmDialogProps {
  readonly action: PendingConfirmAction | null;
  readonly onConfirm: () => void;
  readonly onCancel: () => void;
}

export function ConfirmDialog({
  action,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const { language, t } = useLanguage();
  const tx = WORKSPACE_EXTRA[language];
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const cancelBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (action && !dialog.open) {
      dialog.returnValue = '';
      dialog.showModal();
      cancelBtnRef.current?.focus();
    } else if (!action && dialog.open) {
      dialog.close();
    }
  }, [action]);

  const handleClose = () => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const outcome = dialog.returnValue;
    dialog.returnValue = '';
    if (outcome === 'confirm') {
      onConfirm();
    } else {
      onCancel();
    }
  };

  const isReset = action?.kind === 'reset';
  const isMarkSent = action?.kind === 'mark_sent';

  const title = isMarkSent
    ? tx.markSentTitle
    : isReset
      ? t.dialog.clearTitle
      : t.dialog.replaceTitle;

  const copy = isMarkSent
    ? tx.markSentBody
    : isReset
      ? t.dialog.clearBody
      : t.dialog.replaceBody;

  const confirmLabel = isMarkSent
    ? tx.markSentConfirm
    : isReset
      ? t.dialog.clearConfirm
      : t.dialog.replaceConfirm;

  return (
    <dialog
      ref={dialogRef}
      className="confirm-dialog"
      aria-labelledby="confirm-dialog-title"
      aria-describedby="confirm-dialog-copy"
      onClose={handleClose}
    >
      <div className="confirm-dialog__body">
        <h1 id="confirm-dialog-title" className="confirm-dialog__title">
          {title}
        </h1>
        {isMarkSent && action.kind === 'mark_sent' && (
          <p className="confirm-dialog__snapshot">
            Draft rev {action.draftRevision}
          </p>
        )}
        <p id="confirm-dialog-copy" className="confirm-dialog__copy">
          {copy}
        </p>
        <div className="confirm-dialog__actions">
          <button
            ref={cancelBtnRef}
            type="button"
            className="btn btn-secondary"
            autoFocus
            onClick={() => dialogRef.current?.close('cancel')}
          >
            {isMarkSent ? tx.cancelLabel : t.dialog.keepDraft}
          </button>
          <button
            type="button"
            className={isMarkSent ? 'btn btn-primary' : 'btn btn-danger-solid'}
            onClick={() => dialogRef.current?.close('confirm')}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </dialog>
  );
}
