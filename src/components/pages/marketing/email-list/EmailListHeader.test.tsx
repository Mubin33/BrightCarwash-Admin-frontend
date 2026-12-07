// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';

const h = vi.hoisted(() => ({ allowed: true, permArgs: [] as unknown[] }));

vi.mock('next/link', () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a>,
}));
vi.mock('@/hooks/usePermission', () => ({ usePermission: (p: unknown) => { h.permArgs.push(p); return h.allowed; } }));
vi.mock('@/components/ui/Icon', () => ({ Icon: ({ name }: { name: string }) => <i data-icon={name} /> }));

import { EmailListHeader } from './EmailListHeader';
import { PERMISSIONS } from '@/lib/permissions';

beforeEach(() => { h.allowed = true; h.permArgs.length = 0; });
afterEach(cleanup);

describe('EmailListHeader', () => {
  it('renders the search value and forwards changes', () => {
    const onSearchChange = vi.fn();
    render(<EmailListHeader search="abc" onSearchChange={onSearchChange} />);
    const input = screen.getByPlaceholderText('Search by subject or recipient...') as HTMLInputElement;
    expect(input.value).toBe('abc');
    fireEvent.change(input, { target: { value: 'xyz' } });
    expect(onSearchChange).toHaveBeenCalledWith('xyz');
  });

  it('shows the create button linking to the compose page when permitted', () => {
    render(<EmailListHeader search="" onSearchChange={vi.fn()} />);
    expect(screen.getByText(/Create Email List/)).toBeTruthy();
    expect(document.querySelector('a')!.getAttribute('href')).toBe('/marketing/email-list/create');
    expect(h.permArgs).toContain(PERMISSIONS.mail_management.send_email);
  });

  it('hides the create button without the send_email permission', () => {
    h.allowed = false;
    render(<EmailListHeader search="" onSearchChange={vi.fn()} />);
    expect(screen.queryByText(/Create Email List/)).toBeNull();
  });
});
