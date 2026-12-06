import {
  formatIsraeliPhone,
  type Asset,
  type Business,
  type DiscoveryGroup,
} from '@simplecatch/shared';
import { Copy, Download, ImagePlus, X } from 'lucide-react';
import { useState } from 'react';
import { Alert, Button, buttonClasses, DialogShell, EmojiTextarea } from '../../components/ui';
import { tr } from '../../i18n';
import { MediaPicker } from '../media/MediaPicker';
import { useMarkGroup } from './api';
import { copyImage } from './copyImage';
import { openPost } from './openPost';
import { sourceLabel } from './sourceLabel';

/** The business's own wording, remembered on this device. */
const storageKey = (businessId: string) => `simplecatch.discovery.group-post.${businessId}`;

/** What the group reads, so it follows the business's language (D-142), not the app's. */
function defaultPost({ name, phone, language }: Business) {
  const number = phone ? formatIsraeliPhone(phone) : null;
  return language === 'en'
    ? `Hi everyone! We're ${name}. Happy to help anyone looking for us.${number ? ` You can reach us at ${number}.` : ''}`
    : `היי לכולם! אנחנו ${name}. נשמח לעזור למי שמחפש אותנו.${number ? ` אפשר לדבר איתנו: ${number}` : ''}`;
}

function saved(businessId: string) {
  try {
    return localStorage.getItem(storageKey(businessId));
  } catch {
    return null;
  }
}

/**
 * D-259: one group after another, each with the post ready to copy. The person pastes and posts
 * themselves (nothing is posted from here), then marks it, and the next group comes up.
 * The groups are fixed when the round starts, so marking one doesn't shift the rest.
 */
export function PostingRound({
  business,
  groups,
  onClose,
}: {
  business: Business;
  groups: DiscoveryGroup[];
  onClose: () => void;
}) {
  const mark = useMarkGroup(business.id);
  const [index, setIndex] = useState(0);
  const [done, setDone] = useState(0);
  const [text, setText] = useState(() => saved(business.id) ?? defaultPost(business));
  const [copied, setCopied] = useState<'copied' | 'failed' | null>(null);
  const [image, setImage] = useState<Asset | null>(null);
  const [picking, setPicking] = useState(false);
  const [imageResult, setImageResult] = useState<'copied' | 'failed' | null>(null);
  const group = groups[index];

  const next = () => {
    setIndex((i) => i + 1);
    setCopied(null);
    setImageResult(null);
  };
  const posted = () => {
    if (!group) return;
    mark.mutate({
      id: group.id,
      joined: true,
      note: group.note,
      lastPostedAt: new Date().toISOString(),
    });
    setDone((n) => n + 1);
    next();
  };
  const remember = () => {
    try {
      localStorage.setItem(storageKey(business.id), text);
    } catch {
      // Storage blocked: the wording lasts for this round only.
    }
  };

  return (
    <DialogShell open onOpenChange={onClose} title={tr('סבב פרסום')}>
      {!group ? (
        <>
          <Alert tone="success">
            {tr('סיימתם את הסבב')}: {done} / {groups.length}
          </Alert>
          <div className="flex justify-end">
            <Button onClick={onClose}>{tr('סגירה')}</Button>
          </div>
        </>
      ) : (
        <>
          <div className="flex items-baseline justify-between gap-3">
            <p dir="auto" className="font-medium text-ink">
              {sourceLabel(group.name)}
            </p>
            <p className="shrink-0 text-sm text-ink-muted">
              {index + 1} / {groups.length}
            </p>
          </div>
          {group.note && (
            <Alert tone="warning">
              {tr('הערה שלכם על הקבוצה')}: {group.note}
            </Alert>
          )}
          <EmojiTextarea
            label={tr('הפוסט שלכם')}
            dir="auto"
            rows={4}
            value={text}
            hint={tr('כדאי להתאים את הנוסח לקבוצה. אותו פוסט בכל הקבוצות נראה כמו ספאם.')}
            onValueChange={(next) => {
              setText(next);
              setCopied(null);
            }}
          />
          {image ? (
            <div className="flex flex-wrap items-center gap-3">
              <img src={image.url} alt="" className="h-16 w-16 rounded-lg object-cover" />
              <Button
                variant="secondary"
                size="sm"
                onClick={() =>
                  copyImage(image.url).then(
                    () => setImageResult('copied'),
                    () => setImageResult('failed'),
                  )
                }
              >
                <Copy aria-hidden className="h-4 w-4" />
                {tr('העתקת התמונה')}
              </Button>
              <a href={image.url} download className={buttonClasses('secondary', 'sm')}>
                <Download aria-hidden className="h-4 w-4" />
                {tr('הורדה')}
              </a>
              <Button variant="ghost" size="sm" onClick={() => setImage(null)}>
                <X aria-hidden className="h-4 w-4" />
                {tr('בלי תמונה')}
              </Button>
            </div>
          ) : (
            <Button
              variant="secondary"
              size="sm"
              className="self-start"
              onClick={() => setPicking(true)}
            >
              <ImagePlus aria-hidden className="h-4 w-4" />
              {tr('הוספת תמונה')}
            </Button>
          )}
          {picking && (
            <MediaPicker
              open
              onOpenChange={setPicking}
              onSelect={(asset) => {
                setImage(asset);
                setImageResult(null);
                setPicking(false);
              }}
            />
          )}
          {imageResult === 'copied' && (
            <Alert tone="success">{tr('התמונה הועתקה. הדביקו אותה בתגובה.')}</Alert>
          )}
          {imageResult === 'failed' && (
            <Alert tone="danger">
              {tr('לא הצלחנו להעתיק את התמונה. הורידו אותה וצרפו לתגובה.')}
            </Alert>
          )}
          {copied === 'copied' && (
            <Alert tone="success">{tr('הטקסט הועתק. הדביקו אותו בקבוצה.')}</Alert>
          )}
          {copied === 'failed' && (
            <Alert tone="danger">{tr('ההעתקה נכשלה. סמנו את הטקסט והעתיקו ידנית.')}</Alert>
          )}
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="secondary" onClick={remember}>
              {tr('שמירה כנוסח קבוע')}
            </Button>
            <Button variant="ghost" onClick={next}>
              {tr('דילוג')}
            </Button>
            {/* A real link, so the browser doesn't block the new tab. */}
            <a
              href={group.url}
              target="_blank"
              rel="noopener noreferrer nofollow"
              onClick={(e) => {
                navigator.clipboard.writeText(text).then(
                  () => setCopied('copied'),
                  () => setCopied('failed'),
                );
                openPost(e);
              }}
              className={buttonClasses('secondary')}
            >
              <Copy aria-hidden className="h-4 w-4" />
              {tr('העתקה ופתיחת הקבוצה')}
            </a>
            <Button onClick={posted} disabled={mark.isPending}>
              {tr('פרסמתי, הבאה')}
            </Button>
          </div>
        </>
      )}
    </DialogShell>
  );
}
