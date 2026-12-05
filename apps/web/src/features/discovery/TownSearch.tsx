import { Search } from 'lucide-react';
import { useId, useState, type KeyboardEvent } from 'react';
import { inputClasses } from '../../components/ui/Field';
import { tr } from '../../i18n';
import { cn } from '../../lib/cn';

const MAX_SHOWN = 8;

/** A search box for the town: typing suggests matches. There are too many to scroll through. */
export function TownSearch({
  towns,
  value,
  onChange,
}: {
  towns: string[];
  value: string;
  onChange: (town: string) => void;
}) {
  const id = useId();
  const listId = `${id}-list`;
  // Null while not typing: the box then shows the chosen town.
  const [typed, setTyped] = useState<string | null>(null);
  const [active, setActive] = useState(0);
  const needle = typed?.trim() ?? '';
  // Names that start with what was typed come before those that only contain it.
  const matches = needle
    ? towns
        .filter((t) => t.includes(needle))
        .sort((a, b) => Number(b.startsWith(needle)) - Number(a.startsWith(needle)))
        .slice(0, MAX_SHOWN)
    : [];
  const open = needle !== '';

  const pick = (town: string) => {
    onChange(town);
    setTyped(null);
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') setTyped(null);
    if (!matches.length) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const step = e.key === 'ArrowDown' ? 1 : -1;
      setActive((a) => (a + step + matches.length) % matches.length);
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      pick(matches[active]!);
    }
  };

  return (
    <div className="relative w-56">
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-ink">
        {tr('עיר')}
      </label>
      <div className="relative">
        <Search
          aria-hidden
          className="pointer-events-none absolute start-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-subtle"
        />
        <input
          id={id}
          type="text"
          role="combobox"
          autoComplete="off"
          aria-expanded={open}
          aria-controls={open ? listId : undefined}
          aria-activedescendant={open && matches[active] ? `${listId}-${active}` : undefined}
          placeholder={tr('חיפוש עיר')}
          value={typed ?? value}
          onFocus={(e) => e.target.select()}
          onChange={(e) => {
            setTyped(e.target.value);
            setActive(0);
          }}
          onBlur={() => setTyped(null)}
          onKeyDown={onKeyDown}
          className={cn(inputClasses(false), 'h-8 ps-8 text-sm')}
        />
      </div>
      {open && (
        <ul
          id={listId}
          role="listbox"
          aria-label={tr('עיר')}
          className="absolute inset-x-0 top-full z-40 mt-1 overflow-hidden rounded-xl border border-surface-border bg-surface py-1 shadow-lift"
        >
          {matches.map((town, i) => (
            <li
              key={town}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={town === value}
              onMouseMove={() => setActive(i)}
              // Before the blur, which would close the list.
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => pick(town)}
              className={cn(
                'cursor-pointer px-3 py-2 text-sm text-ink',
                i === active && 'bg-brand-50',
              )}
            >
              {town}
            </li>
          ))}
          {!matches.length && (
            <li role="presentation" className="px-3 py-2 text-sm text-ink-muted">
              {tr('לא נמצאו תוצאות')}
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
