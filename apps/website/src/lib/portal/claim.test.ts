import { describe, expect, it } from 'vitest';
import { claimMessage, toClaimResult } from './claim';
import { PORTAL_COPY } from './copy';

describe('claim results', () => {
  it('accepts only the five known answers', () => {
    expect(toClaimResult('ok')).toBe('ok');
    expect(toClaimResult('expired')).toBe('expired');
    expect(toClaimResult('something else')).toBe('invalid');
    expect(toClaimResult(null)).toBe('invalid');
  });

  it('explains every failure in plain words', () => {
    const en = PORTAL_COPY.en;
    expect(claimMessage('expired', en)).toBe('This link has expired. Contact Manna or ask for a new invite.');
    expect(claimMessage('email_mismatch', en)).toBe('Sign in with the email this invite was sent to.');
    expect(claimMessage('already_linked', en)).toBe('This file is connected to another account. Contact Manna.');
    expect(claimMessage('invalid', en)).toBe("This link isn't valid.");
  });
});
