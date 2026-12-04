import { formatIsraeliPhone, type Business, type DiscoveryLead } from '@simplecatch/shared';
import { Copy } from 'lucide-react';
import { useState } from 'react';
import { Alert, Button, buttonClasses, DialogShell, EmojiTextarea } from '../../components/ui';
import { tr } from '../../i18n';

/** The business's own wording, remembered on this device (D-248). */
const storageKey = (businessId: string) => `simplecatch.discovery.reply.${businessId}`;

/** What the writer reads, so it follows the business's language (D-142), not the app's. */
function defaultReply({ name, phone, language }: Business, related: boolean) {
  const number = phone ? formatIsraeliPhone(phone) : null;
  // The writer didn't ask for us: offer, don't pretend they did (D-250).
  if (related) {
    return language === 'en'
      ? `Hi, congratulations on the event! We're ${name}, and if you haven't booked this yet we'd love to help.${number ? ` You can reach us at ${number}.` : ''}`
      : `היי, בהצלחה בתכנון האירוע! אנחנו ${name}, ואם עוד לא סגרתם נשמח להציע.${number ? ` אפשר לדבר איתנו: ${number}` : ''}`;
  }
  return language === 'en'
    ? `Hi! I saw your post. We're ${name} and we'd be happy to help.${number ? ` You can reach us at ${number}.` : ''}`
    : `היי! ראיתי את הפוסט שלך. אנחנו ${name} ונשמח לעזור.${number ? ` אפשר לדבר איתנו: ${number}` : ''}`;
}

function saved(businessId: string) {
  try {
    return localStorage.getItem(storageKey(businessId));
  } catch {
    return null;
  }
}

/**
 * A reply to a public post, written here and posted by the person themselves: Facebook has no way
 * to comment in a group from outside, so the text is copied and the post is opened.
 */
export function ReplyDialog({
  business,
  lead,
  onClose,
}: {
  business: Business;
  lead: DiscoveryLead;
  onClose: () => void;
}) {
  // The saved wording answers a direct request; a related post gets its own.
  const [text, setText] = useState(() =>
    lead.related
      ? defaultReply(business, true)
      : (saved(business.id) ?? defaultReply(business, false)),
  );
  const [result, setResult] = useState<'copied' | 'failed' | null>(null);

  const copy = () => {
    navigator.clipboard.writeText(text).then(
      () => setResult('copied'),
      () => setResult('failed'),
    );
  };
  const remember = () => {
    try {
      localStorage.setItem(storageKey(business.id), text);
    } catch {
      // Storage blocked: the wording lasts for this window only.
    }
  };

  return (
    <DialogShell open onOpenChange={onClose} title={tr('תגובה לפוסט')}>
      <p dir="auto" className="line-clamp-3 rounded-lg bg-surface-muted p-3 text-sm text-ink-muted">
        {lead.text}
      </p>
      <EmojiTextarea
        label={tr('התגובה שלכם')}
        dir="auto"
        rows={4}
        value={text}
        hint={tr('מעתיקים, מדביקים בתגובה בפוסט ושולחים בשם שלכם.')}
        onValueChange={(next) => {
          setText(next);
          setResult(null);
        }}
      />
      {result === 'copied' && <Alert tone="success">{tr('הטקסט הועתק. הדביקו אותו בפוסט.')}</Alert>}
      {result === 'failed' && (
        <Alert tone="danger">{tr('ההעתקה נכשלה. סמנו את הטקסט והעתיקו ידנית.')}</Alert>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        {!lead.related && (
          <Button variant="secondary" onClick={remember}>
            {tr('שמירה כנוסח קבוע')}
          </Button>
        )}
        {/* A real link, so the browser doesn't block the new tab. */}
        <a
          href={lead.url}
          target="_blank"
          rel="noopener noreferrer nofollow"
          onClick={copy}
          className={buttonClasses()}
        >
          <Copy aria-hidden className="h-4 w-4" />
          {tr('העתקה ופתיחת הפוסט')}
        </a>
      </div>
    </DialogShell>
  );
}
