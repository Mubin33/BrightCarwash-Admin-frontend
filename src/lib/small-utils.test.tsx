// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, render, renderHook, screen } from '@testing-library/react';
import { getFullImageUrl } from './image-url';
import { formatUSPhoneNumber, fromBackendPhoneFormat, toBackendPhoneFormat, toLeadPhoneFormat } from './inputFormatters';
import {
  PriorityBadge,
  getPriorityBgColor,
  getPriorityBorderColor,
  getPriorityColor,
  getPriorityConfig,
  getPriorityLabel,
} from './priority-utils';
import { useRetryLockout } from '@/hooks/useRetryLockout';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe('getFullImageUrl', () => {
  it('returns an empty string for no URL and keeps absolute URLs', () => {
    expect(getFullImageUrl('')).toBe('');
    expect(getFullImageUrl('https://cdn.example.com/a.png')).toBe('https://cdn.example.com/a.png');
  });

  it('prefixes a storage path with the trimmed storage URL, or nothing when unset', () => {
    vi.stubEnv('NEXT_PUBLIC_STORAGE_URL', ' https://files.example.com ');
    expect(getFullImageUrl('/avatars/1.png')).toBe('https://files.example.com/avatars/1.png');
    vi.stubEnv('NEXT_PUBLIC_STORAGE_URL', '');
    expect(getFullImageUrl('/avatars/1.png')).toBe('/avatars/1.png');
  });
});

describe('US phone formatting while typing', () => {
  it.each([
    ['', ''],
    ['abc', ''],
    ['55', '(55'],
    ['5551', '(555) 1'],
    ['555123', '(555) 123'],
    ['5551234', '(555) 123-4'],
    ['555123456789', '(555) 123-4567'],
  ])('%j -> %j', (raw, shown) => {
    expect(formatUSPhoneNumber(raw)).toBe(shown);
  });

  it('sends +1 and ten digits, or nothing for an empty field', () => {
    expect(toBackendPhoneFormat('(555) 123-4567')).toBe('+15551234567');
    expect(toBackendPhoneFormat('')).toBe('');
    expect(fromBackendPhoneFormat('+15551234567')).toBe('(555) 123-4567');
  });
});

// A-25: lead forms default to the business's country (+1) and keep an explicit country code.
describe('toLeadPhoneFormat', () => {
  it.each([
    ['3125550100', '+13125550100'],
    ['(312) 555-0100', '+13125550100'],
    [' 312.555.0100 ', '+13125550100'],
    ['1 312 555 0100', '+13125550100'],
    ['+1 (312) 555-0100', '+13125550100'],
    ['+13125550100', '+13125550100'],
    ['+44 20 7946 0958', '+442079460958'],
    ['+880 1328-908206', '+8801328908206'],
    ['+290 1234', '+2901234'],
  ])('%j -> %j', (typed, sent) => {
    expect(toLeadPhoneFormat(typed)).toBe(sent);
  });

  it.each([
    '',
    '+',
    '12345',
    '31255501000',
    '0125550100',
    '1125550100',
    '312-555-01OO',
    '+0 123 456 789',
    '+1 312 555 010',
    '+1 012 555 0100',
    '+123456',
    '+1234567890123456',
    '+44 20 7946 0958 ext 2',
  ])('rejects %j', (typed) => {
    expect(toLeadPhoneFormat(typed)).toBeNull();
  });
});

describe('lead priority display', () => {
  it('maps each level case-insensitively', () => {
    expect(getPriorityLabel('urgent')).toBe('Urgent');
    expect(getPriorityColor('HIGH')).toBe('#FF6B00');
    expect(getPriorityBgColor('medium')).toBe('#FFF7E6');
    expect(getPriorityBorderColor('LOW')).toBe('#DFE1E7');
  });

  it('falls back to Low for unknown or missing values', () => {
    expect(getPriorityConfig('critical').label).toBe('Low');
    expect(getPriorityConfig(undefined as unknown as string).label).toBe('Low');
  });

  it('renders a badge in the level colours', () => {
    render(<PriorityBadge priority="URGENT" />);
    const badge = screen.getByText('Urgent');
    expect(badge.style.color).toBe('rgb(191, 50, 52)');
    expect(badge.style.border).toContain('1px solid');
  });
});

describe('useRetryLockout (429 countdown on the MFA screens)', () => {
  it('counts down each second and unlocks at zero', () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useRetryLockout());
    expect(result.current).toMatchObject({ isLocked: false, secondsLeft: 0 });

    act(() => result.current.lockFor(3));
    expect(result.current).toMatchObject({ isLocked: true, secondsLeft: 3 });

    act(() => vi.advanceTimersByTime(1000));
    expect(result.current.secondsLeft).toBe(2);

    act(() => vi.advanceTimersByTime(2000));
    expect(result.current).toMatchObject({ isLocked: false, secondsLeft: 0 });
  });

  it('locks for at least one second', () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useRetryLockout());
    act(() => result.current.lockFor(0));
    expect(result.current.secondsLeft).toBe(1);
  });
});
