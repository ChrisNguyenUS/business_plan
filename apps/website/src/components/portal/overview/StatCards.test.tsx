// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { StatCards } from './StatCards';
import { PORTAL_COPY } from '@/lib/portal/copy';
import { eb3Case } from '@/lib/portal/test-fixtures';

afterEach(cleanup);

describe('StatCards family link', () => {
  it('links the family count to the Family page', () => {
    const copy = PORTAL_COPY.en;
    render(<StatCards eb3={eb3Case({ dependents_count: 2 })} pending={0} text={copy.eb3Portal} stageLabels={copy.eb3Stage} familyHref="/en/portal/family" />);
    const link = screen.getByRole('link', { name: /Family Members\s*3/ });
    expect(link.getAttribute('href')).toBe('/en/portal/family');
  });

  it('shows no link without a family href', () => {
    const copy = PORTAL_COPY.en;
    render(<StatCards eb3={eb3Case()} pending={0} text={copy.eb3Portal} stageLabels={copy.eb3Stage} />);
    expect(screen.queryByRole('link')).toBeNull();
  });
});
