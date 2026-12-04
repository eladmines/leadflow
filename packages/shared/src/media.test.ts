import { describe, expect, it } from 'vitest';
import { saveDraftRequestSchema } from './site';
import { renderSitePage, type MediaMap } from './site-render';
import { buildTemplateDraft, newSection, type SiteBusinessInfo } from './site-templates';

const b: SiteBusinessInfo = {
  name: 'מספרת שירן',
  industry: 'beauty',
  phone: null,
  address: null,
  serviceAreas: [],
  openingHours: null,
};
const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const C = '33333333-3333-4333-8333-333333333333';
const media: MediaMap = {
  [A]: { url: '/media/a.webp', width: 400, height: 200 },
  [B]: { url: '/media/b.webp', width: 1200, height: 800 },
};

describe('images in the site', () => {
  it('drafts saved before images existed still parse (defaults)', () => {
    const old = buildTemplateDraft('beauty', b);
    const legacy = JSON.parse(JSON.stringify(old)) as Record<string, unknown> & {
      theme: object;
      sections: object[];
    };
    delete (legacy.theme as Record<string, unknown>).logoAssetId;
    for (const s of legacy.sections as Array<Record<string, unknown>>) {
      delete s.imageAssetId;
      delete s.imageAlt;
    }
    const parsed = saveDraftRequestSchema.parse({ ...legacy, revision: 0 });
    expect(parsed.theme.logoAssetId).toBeNull();
    expect(parsed.sections[0]).toMatchObject({ type: 'hero', imageAssetId: null });
  });

  it('renders nothing for an empty gallery and ignores images without a map entry', () => {
    const draft = buildTemplateDraft('beauty', b);
    draft.theme.logoAssetId = C;
    draft.sections.push(newSection('gallery', 'gal'));
    const html = renderSitePage(draft, b, media);
    expect(html).not.toContain('class="logo"');
    expect(html).not.toContain('id="s-gal"');
  });
});
