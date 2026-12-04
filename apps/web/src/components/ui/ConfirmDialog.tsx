import { useState } from 'react';
import { tr } from '../../i18n';
import { Button } from './Button';
import { DialogShell } from './DialogShell';

interface Question {
  title: string;
  body?: string;
  confirmLabel?: string;
  onConfirm: () => void;
}

/**
 * A warning that pops up before anything is deleted. Call `ask` from the delete button and render
 * `dialog` once in the component.
 */
export function useConfirm() {
  const [question, setQuestion] = useState<Question | null>(null);
  const close = () => setQuestion(null);
  const dialog = question && (
    <DialogShell open onOpenChange={close} title={question.title}>
      <p className="text-sm text-ink-muted">{question.body ?? tr('אי אפשר לבטל את הפעולה.')}</p>
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="secondary" onClick={close}>
          {tr('ביטול')}
        </Button>
        <Button
          variant="danger"
          onClick={() => {
            close();
            question.onConfirm();
          }}
        >
          {question.confirmLabel ?? tr('מחיקה')}
        </Button>
      </div>
    </DialogShell>
  );
  return { ask: setQuestion, dialog };
}
