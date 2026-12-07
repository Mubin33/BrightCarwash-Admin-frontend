// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';

const h = vi.hoisted(() => ({ pathname: '/settings', canRead: true, permArgs: [] as unknown[] }));

vi.mock('next/navigation', () => ({ usePathname: () => h.pathname }));
vi.mock('next/link', () => ({
  default: ({ href, children, className }: { href: string; children: React.ReactNode; className: string }) => (
    <a href={href} className={className}>{children}</a>
  ),
}));
vi.mock('@/hooks/usePermission', () => ({
  usePermission: (p: unknown) => { h.permArgs.push(p); return h.canRead; },
}));

import { SettingsTabs } from './SettingsTabs';

beforeEach(() => { h.pathname = '/settings'; h.canRead = true; h.permArgs.length = 0; });
afterEach(cleanup);

const isActive = (label: string) => screen.getByText(label).className.includes('bg-white');

describe('SettingsTabs', () => {
  it('shows all tabs with correct links when permitted', () => {
    render(<SettingsTabs />);
    expect(screen.getByText('Profile Setting').getAttribute('href')).toBe('/settings');
    expect(screen.getByText('Security Setting').getAttribute('href')).toBe('/settings/security');
    expect(screen.getByText('Business Hours').getAttribute('href')).toBe('/settings/business-hours');
    expect(h.permArgs.length).toBeGreaterThan(0);
  });

  it('hides Business Hours without section.read permission', () => {
    h.canRead = false;
    render(<SettingsTabs />);
    expect(screen.queryByText('Business Hours')).toBeNull();
    expect(screen.getByText('Profile Setting')).toBeTruthy();
    expect(screen.getByText('Security Setting')).toBeTruthy();
  });

  it('marks profile active only on the exact /settings path', () => {
    render(<SettingsTabs />);
    expect(isActive('Profile Setting')).toBe(true);
    expect(isActive('Security Setting')).toBe(false);
  });

  it('marks security active on /settings/security and profile inactive', () => {
    h.pathname = '/settings/security';
    render(<SettingsTabs />);
    expect(isActive('Profile Setting')).toBe(false);
    expect(isActive('Security Setting')).toBe(true);
  });

  it('marks business hours active by prefix', () => {
    h.pathname = '/settings/business-hours/edit';
    render(<SettingsTabs />);
    expect(isActive('Business Hours')).toBe(true);
    expect(isActive('Profile Setting')).toBe(false);
  });
});
