import { tr } from '../../i18n';

/** The group's own name, without the prefix it was added with; a bare number is no name. */
export const sourceLabel = (name: string) => {
  const group = /^Facebook group (.+)$/i.exec(name)?.[1];
  if (!group) return name;
  return /^\d+$/.test(group) ? tr('לא זמינה') : group;
};
