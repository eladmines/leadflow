import {
  DISCOVERY_CITIES,
  discoveryCityLabels,
  updateDiscoverySettingsSchema,
  discoveryMessages,
  INDUSTRIES,
  industryLabels,
  type DiscoveryCity,
  type DiscoverySettings,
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
      <Choices
        legend={tr('תחומים')}
        options={INDUSTRIES.filter((i) => i !== 'other')}
        label={(i) => tr(industryLabels[i])}
        selected={categories}
        onToggle={(i) => setCategories(toggle(categories, i))}
      />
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
