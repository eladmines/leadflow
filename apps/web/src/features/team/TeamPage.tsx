import { zodResolver } from '@hookform/resolvers/zod';
import {
  can,
  INVITABLE_ROLES,
  inviteRequestSchema,
  roleLabels,
  type InviteRequest,
  type Member,
} from '@simplecatch/shared';
import { Mail, Plus, UserRound, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import {
  Alert,
  Button,
  DialogShell,
  Field,
  Select,
  SelectMenu,
  Spinner,
} from '../../components/ui';
import { HeadCell } from '../../components/ui/tableHead';
import { cn } from '../../lib/cn';
import { applyServerErrors, errorMessage } from '../auth/serverErrors';
import { useMe } from '../auth/api';
import { useMembers } from '../businesses/api';
import { formatDateTime } from '../leads/api';
import { useCurrentBusiness } from '../shell/CurrentBusiness';
import { NoPermission } from '../shell/NoPermission';
import { PageHeader } from '../shell/PageHeader';
import {
  useChangeRole,
  useInvitations,
  useInvite,
  useRemoveMember,
  useResendInvite,
  useRevokeInvite,
} from './api';
import { tr } from '../../i18n';
import { useConfirm } from '../../components/ui/ConfirmDialog';

/** Table-like columns on wide screens (D-236). */
const ROW =
  'lg:grid lg:grid-cols-[minmax(0,16rem)_minmax(0,18rem)_12rem_minmax(14rem,1fr)] lg:items-center';
const CELL =
  'lg:flex lg:min-h-11 lg:items-center lg:border-s lg:border-surface-border lg:px-3 lg:ps-9';

const roleOptions = INVITABLE_ROLES.map((r) => ({ value: r, label: tr(roleLabels[r]) }));

/** Invite a team member in a window from the page's "+" button (owner, 2026-11-28). */
function InviteDialog({
  businessId,
  open,
  onOpenChange,
}: {
  businessId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const invite = useInvite(businessId);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const form = useForm<InviteRequest>({
    resolver: zodResolver(inviteRequestSchema),
    defaultValues: { email: '', role: 'EMPLOYEE' },
  });
  const submit = form.handleSubmit(async (values) => {
    setFormError(null);
    setSentTo(null);
    try {
      await invite.mutateAsync(values);
      setSentTo(values.email);
      form.reset({ email: '', role: values.role });
    } catch (err) {
      setFormError(applyServerErrors(err, form.setError, ['email', 'role']));
    }
  });

  return (
    <DialogShell
      open={open}
      onOpenChange={(o) => {
        onOpenChange(o);
        if (!o) setSentTo(null);
      }}
      title={tr('הזמנת חבר/ת צוות')}
    >
      <form noValidate onSubmit={submit} className="flex flex-col gap-3">
        {formError && <Alert tone="danger">{formError}</Alert>}
        {sentTo && (
          <Alert tone="success">
            {tr('ההזמנה נשלחה אל')} <bdi dir="ltr">{sentTo}</bdi>
            {tr('. היא תקפה ל-7 ימים.')}
          </Alert>
        )}
        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_200px]">
          <Field
            label={tr('אימייל')}
            ltr
            type="email"
            error={form.formState.errors.email?.message}
            {...form.register('email')}
          />
          <Select label={tr('תפקיד')} options={roleOptions} {...form.register('role')} />
        </div>
        <p className="text-xs text-ink-muted">
          {tr(
            'עובד/ת רואה רק את הלידים שהוקצו לו/לה. מנהל/ת צוות רואה את כל הלידים ויכול/ה לשייך אותם.',
          )}
        </p>
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="submit" loading={form.formState.isSubmitting}>
            {tr('שליחת הזמנה')}
          </Button>
        </div>
      </form>
    </DialogShell>
  );
}

function MemberRow({
  m,
  manage,
  businessId,
  isMe,
}: {
  m: Member;
  manage: boolean;
  businessId: string;
  isMe: boolean;
}) {
  const changeRole = useChangeRole(businessId);
  const remove = useRemoveMember(businessId);
  const [confirm, setConfirm] = useState(false);
  const editable = manage && m.role !== 'OWNER';
  const error = changeRole.error ?? remove.error;

  return (
    <li className="flex flex-col px-4 hover:bg-surface-muted">
      <div
        className={cn('flex flex-wrap items-center gap-x-3 gap-y-2 py-2 lg:gap-x-0 lg:py-0', ROW)}
      >
        <div className="flex min-w-0 flex-1 items-center gap-2.5 lg:ps-6">
          <p className="truncate text-sm font-medium text-ink">
            {m.fullName}
            {isMe && <span className="ms-2 text-xs text-ink-muted">{tr('(את/ה)')}</span>}
          </p>
        </div>
        <div className={cn(CELL, 'w-full min-w-0 text-sm text-ink-muted lg:w-auto')}>
          <bdi dir="ltr" className="truncate">
            {m.email}
          </bdi>
        </div>
        <div className={CELL}>
          {editable ? (
            <SelectMenu
              id={`role-${m.userId}`}
              compact
              labelHidden
              className="w-40"
              label={`${tr('התפקיד של')} ${m.fullName}`}
              value={m.role}
              disabled={changeRole.isPending}
              onChange={(v) =>
                changeRole.mutate({ userId: m.userId, role: v as InviteRequest['role'] })
              }
              options={roleOptions}
            />
          ) : (
            <span className="rounded-md border border-surface-border bg-surface-sunken px-1.5 py-0.5 text-xs font-medium text-ink">
              {tr(roleLabels[m.role])}
            </span>
          )}
        </div>
        <div className={cn(CELL, 'gap-2')}>
          {editable &&
            (confirm ? (
              <span
                role="group"
                aria-label={tr('אישור הסרת {0}', m.fullName)}
                className="flex items-center gap-2"
              >
                <Button
                  variant="danger"
                  size="sm"
                  loading={remove.isPending}
                  onClick={() => remove.mutate(m.userId)}
                >
                  {tr('הסרה')}
                </Button>
                <Button variant="ghost" size="sm" onClick={() => setConfirm(false)}>
                  {tr('ביטול')}
                </Button>
              </span>
            ) : (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setConfirm(true)}
                aria-label={tr('הסרת {0} מהצוות', m.fullName)}
              >
                {tr('הסרה')}
              </Button>
            ))}
        </div>
      </div>
      {confirm && (
        <p className="py-1.5 text-xs text-ink-muted">
          {tr('הגישה לעסק תיחסם מיד. הלידים וההיסטוריה יישמרו.')}
        </p>
      )}
      {error && <Alert tone="danger">{errorMessage(error)}</Alert>}
    </li>
  );
}

export function TeamPage() {
  const business = useCurrentBusiness();
  const meId = useMe().data?.user.id;
  const allowed = can(business.role, 'members.view');
  const manage = can(business.role, 'members.manage');
  const members = useMembers(business.id, allowed);
  const invitations = useInvitations(business.id, manage);
  const resend = useResendInvite(business.id);
  const revoke = useRevokeInvite(business.id);
  const { ask, dialog } = useConfirm();
  const [inviteOpen, setInviteOpen] = useState(false);

  return (
    <>
      <section
        aria-label={tr('צוות')}
        className="overflow-hidden rounded-2xl border border-surface-border bg-surface shadow-card"
      >
        {dialog}
        <PageHeader
          inPanel
          title={tr('צוות')}
          description={tr('הנבחרת שלכם: מי בפנים ומה מותר לכל אחד ואחת.')}
          actions={
            allowed &&
            manage && (
              <Button onClick={() => setInviteOpen(true)}>
                <Plus aria-hidden className="h-4 w-4" />
                {tr('הזמנת חבר/ת צוות')}
              </Button>
            )
          }
        />
        {!allowed ? (
          <div className="p-4">
            <NoPermission what={tr('רשימת הצוות')} />
          </div>
        ) : (
          <>
            {manage && (
              <InviteDialog
                businessId={business.id}
                open={inviteOpen}
                onOpenChange={setInviteOpen}
              />
            )}
            {members.isPending ? (
              <Spinner center label={tr('טוענים את הצוות…')} />
            ) : members.isError ? (
              <Alert tone="danger" title={tr('לא הצלחנו לטעון את הצוות')}>
                {errorMessage(members.error)}
              </Alert>
            ) : (
              <div>
                <div
                  aria-hidden
                  className={cn(
                    'hidden border-b border-surface-border bg-surface-muted px-4 text-sm font-medium text-ink-muted',
                    ROW,
                  )}
                >
                  <HeadCell icon={UserRound} className="py-2.5">
                    {tr('שם')}
                  </HeadCell>
                  <HeadCell icon={Mail} className="px-3">
                    {tr('אימייל')}
                  </HeadCell>
                  <HeadCell icon={ShieldCheck} className="px-3">
                    {tr('תפקיד')}
                  </HeadCell>
                </div>
                <ul aria-label={tr('חברי הצוות')} className="divide-y divide-surface-border">
                  {members.data.map((m) => (
                    <MemberRow
                      key={m.userId}
                      m={m}
                      manage={manage}
                      businessId={business.id}
                      isMe={m.userId === meId}
                    />
                  ))}
                </ul>
              </div>
            )}
            {manage && invitations.data && invitations.data.length > 0 && (
              <div className="flex flex-col border-t border-surface-border">
                <h2 className="border-b border-surface-border bg-surface-muted px-4 py-2 text-sm font-semibold text-ink">
                  {tr('הזמנות שממתינות לאישור')}
                </h2>
                {(resend.error ?? revoke.error) && (
                  <Alert tone="danger">{errorMessage(resend.error ?? revoke.error)}</Alert>
                )}
                <ul
                  aria-label={tr('הזמנות ממתינות')}
                  className="flex flex-col divide-y divide-surface-border"
                >
                  {invitations.data.map((inv) => (
                    <li
                      key={inv.id}
                      className="flex flex-wrap items-center gap-3 px-4 py-2 hover:bg-surface-muted"
                    >
                      <Mail aria-hidden className="h-4 w-4 text-ink-subtle" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-ink">
                          <bdi dir="ltr">{inv.email}</bdi> · {tr(roleLabels[inv.role])}
                        </p>
                        <p className="text-xs text-ink-muted">
                          {tr('בתוקף עד')} {formatDateTime(inv.expiresAt)}
                        </p>
                      </div>
                      <Button
                        variant="secondary"
                        size="sm"
                        loading={resend.isPending && resend.variables === inv.id}
                        onClick={() => resend.mutate(inv.id)}
                      >
                        {tr('שליחה שוב')}
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        loading={revoke.isPending && revoke.variables === inv.id}
                        onClick={() =>
                          ask({
                            title: tr('לבטל את ההזמנה של {0}?', inv.email),
                            body: tr('הקישור שנשלח באימייל יפסיק לעבוד.'),
                            confirmLabel: tr('ביטול ההזמנה'),
                            onConfirm: () => revoke.mutate(inv.id),
                          })
                        }
                        aria-label={tr('ביטול ההזמנה של {0}', inv.email)}
                      >
                        {tr('ביטול')}
                      </Button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </>
        )}
      </section>
    </>
  );
}
