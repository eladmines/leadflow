import type { Business, OutreachInstitution } from '@simplecatch/shared';
import { Copy, Eye, Mail } from 'lucide-react';
import { useState } from 'react';
import {
  Alert,
  Button,
  buttonClasses,
  DialogShell,
  EmojiTextarea,
  Field,
} from '../../components/ui';
import { tr } from '../../i18n';
import { introduction } from './introduction';

/**
 * A message to one institution, written here and sent by the person from their own mail (D-258):
 * the system sends nothing.
 */
export function SendBox({
  business,
  institution,
}: {
  business: Business;
  institution: OutreachInstitution;
}) {
  // The institution reads it, so it follows the business's language (D-142), not the app's.
  const [subject, setSubject] = useState(() =>
    business.language === 'en' ? `Hello from ${business.name}` : `היכרות: ${business.name}`,
  );
  const [text, setText] = useState(() => introduction(business));
  const [copied, setCopied] = useState<boolean | null>(null);
  const [preview, setPreview] = useState(false);
  const { email, name } = institution;
  const mailto = `mailto:${email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text)}`;

  return (
    <div role="group" aria-label={`${tr('הודעה אל')} ${name}`} className="space-y-2">
      <Field
        label={tr('נושא')}
        dir="auto"
        value={subject}
        onChange={(e) => setSubject(e.target.value)}
      />
      <EmojiTextarea
        label={tr('הודעה')}
        dir="auto"
        rows={2}
        value={text}
        onValueChange={(next) => {
          setText(next);
          setCopied(null);
        }}
      />
      <div className="flex flex-wrap items-center gap-2">
        <a href={mailto} className={buttonClasses('primary', 'sm')}>
          <Mail aria-hidden className="h-4 w-4" />
          {tr('שליחה במייל')}
        </a>
        <Button variant="secondary" size="sm" onClick={() => setPreview(true)}>
          <Eye aria-hidden className="h-4 w-4" />
          {tr('תצוגה מקדימה')}
        </Button>
        <Button
          variant="secondary"
          size="sm"
          onClick={() =>
            navigator.clipboard.writeText(text).then(
              () => setCopied(true),
              () => setCopied(false),
            )
          }
        >
          <Copy aria-hidden className="h-4 w-4" />
          {tr('העתקת ההודעה')}
        </Button>
        <span className="text-xs text-ink-muted">
          {tr('ההודעה נפתחת בתוכנת המייל שלכם, ואתם שולחים.')}
        </span>
      </div>
      {preview && (
        <DialogShell open onOpenChange={() => setPreview(false)} title={tr('תצוגה מקדימה')}>
          {/* As the institution gets it: its own direction, whatever the app's is. */}
          <div className="overflow-hidden rounded-xl border border-surface-border">
            <dl className="space-y-1 border-b border-surface-border bg-surface-muted p-3 text-sm">
              <div className="flex gap-2">
                <dt className="text-ink-muted">{tr('אל')}:</dt>
                <dd className="min-w-0 break-words text-ink">
                  <span dir="auto">{name}</span>
                  <span dir="ltr"> &lt;{email}&gt;</span>
                </dd>
              </div>
              <div className="flex gap-2">
                <dt className="text-ink-muted">{tr('נושא')}:</dt>
                <dd dir="auto" className="min-w-0 break-words font-medium text-ink">
                  {subject}
                </dd>
              </div>
            </dl>
            <p dir="auto" className="whitespace-pre-wrap break-words p-3 text-sm text-ink">
              {text}
            </p>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setPreview(false)}>
              {tr('חזרה לעריכה')}
            </Button>
            <a href={mailto} className={buttonClasses()}>
              <Mail aria-hidden className="h-4 w-4" />
              {tr('שליחה במייל')}
            </a>
          </div>
        </DialogShell>
      )}
      {copied === true && <Alert tone="success">{tr('הנוסח הועתק')}</Alert>}
      {copied === false && (
        <Alert tone="danger">{tr('ההעתקה נכשלה. סמנו את הטקסט והעתיקו ידנית.')}</Alert>
      )}
    </div>
  );
}
