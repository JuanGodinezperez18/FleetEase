import { quotaLimit, quotaMessage, quotaPlan, quotaReached } from '@/lib/plan-capacity';

describe('plan capacity', () => {
  test('Free always has one slot for vehicles and users', () => {
    expect(quotaLimit('free', 'vehicles', 4)).toBe(1);
    expect(quotaLimit('free', 'users', null)).toBe(1);
  });

  test('uses the effective company-specific limit instead of the tier label', () => {
    expect(quotaLimit('enterprise', 'vehicles', 30)).toBe(30);
    expect(quotaLimit('pro', 'users', 2)).toBe(2);
    expect(quotaLimit('pro', 'users', null)).toBe(3);
    expect(quotaLimit('enterprise', 'users', -1)).toBeNull();
    expect(quotaLimit('pro', 'vehicles', null)).toBeNull();
  });

  test('blocks at and beyond the limit, but not below or without a limit', () => {
    expect(quotaReached(1, 0)).toBe(false);
    expect(quotaReached(1, 1)).toBe(true);
    expect(quotaReached(1, 2)).toBe(true);
    expect(quotaReached(0, 0)).toBe(true);
    expect(quotaReached(null, 100)).toBe(false);
  });

  test('names the real resource, limit and tier', () => {
    expect(quotaMessage('vehicles', 'free', 1)).toContain('1 vehículo.');
    expect(quotaMessage('users', 'pro', 2)).toContain('2 usuarios.');
    expect(quotaPlan('constructor')).toBe('free');
  });
});
