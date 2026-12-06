import { describe, expect, it } from 'vitest';
import { ageOn, fullName, isComplete, missingFields, parsePortalFamily, passportState, todayInTexas, type FamilyPerson } from './family';

const TODAY = '2026-12-06';
const person: FamilyPerson = {
  id: null, relation: 'principal', first_name: 'Lan', middle_name: null, last_name: 'Nguyen',
  date_of_birth: '1988-03-10', country_of_birth: 'Vietnam', citizenship_country: 'Vietnam',
  passport_last4: '4567', passport_expires_on: '2030-01-01', applicant_status: 'principal',
  client_note: null, client_updated_at: null,
};

describe('ageOn', () => {
  it('counts whole years and waits for the birthday', () => {
    expect(ageOn('1988-03-10', TODAY)).toBe(38);
    expect(ageOn('1988-12-06', TODAY)).toBe(38);
    expect(ageOn('1988-12-07', TODAY)).toBe(37);
    expect(ageOn('2026-12-06', TODAY)).toBe(0);
  });
  it('returns null for a missing, malformed or future date', () => {
    expect(ageOn(null, TODAY)).toBeNull();
    expect(ageOn('1988-13-40', TODAY)).toBeNull();
    expect(ageOn('not a date', TODAY)).toBeNull();
    expect(ageOn('2027-01-01', TODAY)).toBeNull();
  });
  it('handles 29 February', () => {
    expect(ageOn('2012-02-29', '2026-02-28')).toBe(13);
    expect(ageOn('2012-02-29', '2026-03-01')).toBe(14);
  });
});

describe('passportState', () => {
  it('is missing without a date', () => expect(passportState(null, TODAY)).toBe('missing'));
  it('is expired before today', () => expect(passportState('2026-12-05', TODAY)).toBe('expired'));
  it('is expiring inside six months, ok from six months on', () => {
    expect(passportState('2026-12-06', TODAY)).toBe('expiring');
    expect(passportState('2027-06-05', TODAY)).toBe('expiring');
    expect(passportState('2027-06-06', TODAY)).toBe('ok');
  });
  it('clamps month ends (Aug 31 + 6 months = Feb 28)', () => {
    expect(passportState('2027-02-27', '2026-08-31')).toBe('expiring');
    expect(passportState('2027-02-28', '2026-08-31')).toBe('ok');
  });
});

describe('missingFields / isComplete', () => {
  it('is complete with everything and a valid passport', () => {
    expect(missingFields(person, TODAY)).toEqual([]);
    expect(isComplete(person, TODAY)).toBe(true);
  });
  it('lists what is missing in a fixed order; the website checks passport_last4 for the number', () => {
    expect(missingFields({ ...person, citizenship_country: ' ', passport_last4: null, date_of_birth: null }, TODAY))
      .toEqual(['date_of_birth', 'citizenship_country', 'passport_number']);
  });
  it('treats an expired passport as a missing expiry date; an expiring one is still complete', () => {
    expect(missingFields({ ...person, passport_expires_on: '2026-01-01' }, TODAY)).toEqual(['passport_expires_on']);
    expect(isComplete({ ...person, passport_expires_on: '2027-01-01' }, TODAY)).toBe(true);
  });
});

describe('fullName', () => {
  it('skips a blank middle name without a double space', () => {
    expect(fullName(person)).toBe('Lan Nguyen');
    expect(fullName({ ...person, middle_name: '  ' })).toBe('Lan Nguyen');
    expect(fullName({ ...person, middle_name: 'Thi' })).toBe('Lan Thi Nguyen');
  });
});

describe('todayInTexas', () => {
  it('uses the Chicago calendar date', () => {
    expect(todayInTexas(new Date('2026-12-07T03:00:00Z'))).toBe('2026-12-06');
  });
});

describe('parsePortalFamily', () => {
  it('keeps known keys only and drops broken rows', () => {
    const parsed = parsePortalFamily([
      {
        eb3_case_id: 'c1', stage: 'nvc',
        people: [
          { ...person, passport_number: 'C1234567', internal_note: 'secret' },
          { relation: 'cousin', first_name: 'x', last_name: 'y' },
          { id: 'd1', relation: 'child', first_name: 'Bao', middle_name: null, last_name: 'Tran', applicant_status: 'weird' },
        ],
        requests: [
          { id: 'r1', dependent_id: null, for_principal: true, person_label: 'Old Name', message: 'm', status: 'open', staff_reply: null, created_at: '2026-12-01T00:00:00Z', resolved_at: null },
          { id: 'r2', status: 'open' },
          { id: 'r3', dependent_id: null, person_label: 'No Flag', message: 'm', status: 'open', staff_reply: null, created_at: '2026-12-01T00:00:00Z', resolved_at: null },
        ],
      },
      'garbage',
    ]);
    expect(parsed).toHaveLength(1);
    expect(parsed[0].people).toHaveLength(2);
    expect(JSON.stringify(parsed)).not.toContain('secret');
    expect(JSON.stringify(parsed)).not.toContain('C1234567');
    expect(parsed[0].people[1].applicant_status).toBe('other');
    expect(parsed[0].requests.map((r) => r.person_label)).toEqual(['Old Name', 'No Flag']);
    expect(parsed[0].requests[1].for_principal).toBe(false);
    expect(parsed[0].requests[0].for_principal).toBe(true);
  });
  it('returns [] for non-arrays', () => {
    expect(parsePortalFamily(null)).toEqual([]);
  });
});
