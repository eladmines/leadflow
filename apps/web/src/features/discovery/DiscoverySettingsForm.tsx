import {
  DISCOVERY_CITIES,
  discoveryCityLabels,
  updateDiscoverySettingsSchema,
  discoveryMessages,
  INDUSTRY_GROUPS,
  industryLabels,
  type DiscoveryCity,
  type DiscoverySettings,
  type Industry,
} from '@simplecatch/shared';
import { useState, type FormEvent } from 'react';
import { Alert, Button, Checkbox, Field } from '../../components/ui';
import { tr } from '../../i18n';
import { errorMessage } from '../auth/serverErrors';
import { useSaveDiscoverySettings } from './api';

const words = (text: string) =>
  text
    .split(',')
    .map((w) => w.trim())
    .filter(Boolean);

/** What to look for. Saved as one object; the server also fills in recent matches. */
export function DiscoverySettingsForm({
  businessId,
  initial,
}: {
  businessId: string;
  initial: DiscoverySettings;
}) {
  const save = useSaveDiscoverySettings(businessId);
  const [categories, setCategories] = useState(initial.categories);
  const [areas, setAreas] = useState(initial.areas);
  const [keywords, setKeywords] = useState(initial.keywords.join(', '));
  const [excluded, setExcluded] = useState(initial.excludeKeywords.join(', '));
  const [related, setRelated] = useState(initial.includeRelated);
  const [problem, setProblem] = useState<string>();

  const toggle = <T,>(list: T[], item: T) =>
    list.includes(item) ? list.filter((x) => x !== item) : [...list, item];

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const body = {
      categories,
      areas,
      keywords: words(keywords),
      excludeKeywords: words(excluded),
      includeRelated: related,
    };
    const parsed = updateDiscoverySettingsSchema.safeParse(body);
    if (!parsed.success) return setProblem(parsed.error.issues[0]!.message);
    if (!body.categories.length && !body.keywords.length) {
      return setProblem(discoveryMessages.needsTarget);
    }
    setProblem(undefined);
    save.mutate(parsed.data);
  };

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-medium text-ink">{tr('תחומים')}</legend>
        <div className="flex max-h-72 flex-col gap-4 overflow-y-auto rounded-lg border border-surface-border p-3">
          {INDUSTRY_GROUPS.map((group) => {
            const options: Industry[] = group.industries.filter((i) => i !== 'other');
            const all = options.every((i) => categories.includes(i));
            return (
              <div key={group.label} role="group" aria-label={tr(group.label)}>
                <Checkbox
                  label={<strong>{`${tr(group.label)} (${tr('כל הקבוצה')})`}</strong>}
                  checked={all}
                  onChange={() =>
                    setCategories(
                      all
                        ? categories.filter((c) => !options.includes(c))
                        : [...new Set([...categories, ...options])],
                    )
                  }
                />
                <div className="mt-2 grid grid-cols-1 gap-2 ps-6 sm:grid-cols-2 lg:grid-cols-3">
                  {options.map((i) => (
                    <Checkbox
                      key={i}
                      label={tr(industryLabels[i])}
                      checked={categories.includes(i)}
                      onChange={() => setCategories(toggle(categories, i))}
                    />
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </fieldset>
      <Choices<DiscoveryCity>
        legend={tr('ערים (בלי בחירה: כל הארץ)')}
        options={DISCOVERY_CITIES}
        label={(c) => tr(discoveryCityLabels[c])}
        selected={areas}
        onToggle={(c) => setAreas(toggle(areas, c))}
      />
      <Field
        label={tr('מילות חיפוש נוספות (מופרדות בפסיק)')}
        value={keywords}
        onChange={(e) => setKeywords(e.target.value)}
      />
      <Field
        label={tr('מילים לסינון החוצה (מופרדות בפסיק)')}
        value={excluded}
        onChange={(e) => setExcluded(e.target.value)}
      />
      <Checkbox
        label={tr('להציג גם הזדמנויות קשורות (למשל מי שמתכנן אירוע), בלי התראה')}
        checked={related}
        onChange={() => setRelated((v) => !v)}
      />
      {problem && <Alert tone="danger">{tr(problem)}</Alert>}
      {save.isError && <Alert tone="danger">{errorMessage(save.error)}</Alert>}
      {save.isSuccess && !problem && <Alert tone="success">{tr('ההגדרות נשמרו')}</Alert>}
      <div>
        <Button type="submit" disabled={save.isPending}>
          {tr('שמירת ההגדרות')}
        </Button>
      </div>
    </form>
  );
}

function Choices<T extends string>({
  legend,
  options,
  label,
  selected,
  onToggle,
}: {
  legend: string;
  options: readonly T[];
  label: (option: T) => string;
  selected: readonly T[];
  onToggle: (option: T) => void;
}) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 text-sm font-medium text-ink">{legend}</legend>
      <div className="grid max-h-48 grid-cols-1 gap-2 overflow-y-auto rounded-lg border border-surface-border p-3 sm:grid-cols-2 lg:grid-cols-3">
        {options.map((option) => (
          <Checkbox
            key={option}
            label={label(option)}
            checked={selected.includes(option)}
            onChange={() => onToggle(option)}
          />
        ))}
      </div>
    </fieldset>
  );
}
