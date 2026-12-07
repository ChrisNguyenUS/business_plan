// apps/website/src/components/portal/profile/LanguageCard.test.tsx
// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { LanguageCard } from './LanguageCard';
import { PROFILE_COPY } from '@/lib/portal/profile-copy';

const saveLanguage = vi.fn();
const push = vi.fn();
vi.mock('@/lib/supabase', () => ({ supabase: {} }));
vi.mock('@/lib/portal/profile', async (orig) => ({ ...(await orig<typeof import('@/lib/portal/profile')>()), saveLanguage: (...a: unknown[]) => saveLanguage(...a) }));
vi.mock('next/navigation', () => ({ usePathname: () => '/vi/portal/profile', useRouter: () => ({ push }), useParams: () => ({ locale: 'vi' }) }));

const text = PROFILE_COPY.en;
beforeEach(() => {
  saveLanguage.mockReset();
  push.mockReset();
});
afterEach(cleanup);

describe('LanguageCard', () => {
  it('marks the saved language, none when never chosen', () => {
    render(<LanguageCard current="vi" text={text} onSaved={() => {}} />);
    expect(screen.getByRole('button', { name: 'Tiếng Việt' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: 'English' }).getAttribute('aria-pressed')).toBe('false');
    cleanup();
    render(<LanguageCard current={null} text={text} onSaved={() => {}} />);
    expect(screen.getByRole('button', { name: 'Tiếng Việt' }).getAttribute('aria-pressed')).toBe('false');
  });

  it('saves, then opens the same page in the new language', async () => {
    const onSaved = vi.fn();
    saveLanguage.mockResolvedValue(true);
    render(<LanguageCard current="vi" text={text} onSaved={onSaved} />);
    fireEvent.click(screen.getByRole('button', { name: 'English' }));
    await waitFor(() => expect(push).toHaveBeenCalledWith('/en/portal/profile'));
    expect(saveLanguage).toHaveBeenCalledWith('en');
    expect(onSaved).toHaveBeenCalledTimes(1);
  });

  it('shows an error and stays when saving fails', async () => {
    saveLanguage.mockResolvedValue(false);
    render(<LanguageCard current="vi" text={text} onSaved={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'English' }));
    expect((await screen.findByRole('alert')).textContent).toBe(text.languageFailed);
    expect(push).not.toHaveBeenCalled();
  });

  it('saves the current locale when the stored choice is empty', async () => {
    saveLanguage.mockResolvedValue(true);
    render(<LanguageCard current={null} text={text} onSaved={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Tiếng Việt' }));
    await waitFor(() => expect(saveLanguage).toHaveBeenCalledWith('vi'));
    await waitFor(() => expect(push).toHaveBeenCalledWith('/vi/portal/profile'));
  });

  it('only navigates, without saving, when the stored language differs from the URL', async () => {
    render(<LanguageCard current="en" text={text} onSaved={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'English' }));
    await waitFor(() => expect(push).toHaveBeenCalledWith('/en/portal/profile'));
    expect(saveLanguage).not.toHaveBeenCalled();
  });

  it('does nothing when the tapped language equals both stored and URL', () => {
    render(<LanguageCard current="vi" text={text} onSaved={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Tiếng Việt' }));
    expect(push).not.toHaveBeenCalled();
    expect(saveLanguage).not.toHaveBeenCalled();
  });

  it('keeps the buttons disabled after a successful save', async () => {
    saveLanguage.mockResolvedValue(true);
    render(<LanguageCard current="vi" text={text} onSaved={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'English' }));
    await waitFor(() => expect(push).toHaveBeenCalled());
    expect((screen.getByRole('button', { name: 'English' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Tiếng Việt' }));
    expect(saveLanguage).toHaveBeenCalledTimes(1);
  });
});
