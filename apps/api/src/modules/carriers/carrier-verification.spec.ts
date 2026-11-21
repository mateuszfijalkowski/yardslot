import { evaluateEligibility } from './carrier-verification.js';

const company = (contract: string, ocp: string, status = 'ACTIVE') => ({
  status,
  contractValidUntil: new Date(`${contract}T00:00:00.000Z`),
  ocpValidUntil: new Date(`${ocp}T00:00:00.000Z`),
});

describe('evaluateEligibility (reguły umowy i OCP)', () => {
  it('aktywna firma z ważną umową i OCP – rezerwacja możliwa, bez ostrzeżeń', () => {
    expect(evaluateEligibility(company('2027-06-30', '2027-06-30'), '2026-12-01')).toEqual({
      canBook: true,
      problems: [],
      warnings: [],
      ocpDaysLeft: 211,
      contractDaysLeft: 211,
    });
  });

  it('OCP wygasa za 10 dni – ostrzeżenie, ale rezerwacja możliwa', () => {
    const result = evaluateEligibility(company('2027-06-30', '2026-12-11'), '2026-12-01');
    expect(result).toMatchObject({ canBook: true, warnings: ['OCP_EXPIRING'], ocpDaysLeft: 10 });
  });

  it('OCP ważne dziś, ale nie w dniu awizacji – blokada', () => {
    const result = evaluateEligibility(
      company('2027-06-30', '2026-12-05'),
      '2026-12-01',
      '2026-12-06',
    );
    expect(result).toMatchObject({ canBook: false, problems: ['OCP_EXPIRED'] });
  });

  it('dzień ważności włącznie (OCP do 06.12 obejmuje awizację 06.12)', () => {
    expect(
      evaluateEligibility(company('2027-06-30', '2026-12-06'), '2026-12-01', '2026-12-06').canBook,
    ).toBe(true);
  });

  it('umowa wygasła i firma zawieszona – wszystkie powody naraz', () => {
    const result = evaluateEligibility(
      company('2026-11-30', '2027-01-31', 'SUSPENDED'),
      '2026-12-01',
    );
    expect(result.problems).toEqual(['SUSPENDED', 'CONTRACT_EXPIRED']);
    expect(result.contractDaysLeft).toBe(-1);
  });
});
