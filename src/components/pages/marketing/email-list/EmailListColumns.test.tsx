// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';

const h = vi.hoisted(() => ({ user: null as unknown }));

vi.mock('@/lib/store', () => ({ store: { getState: () => ({ auth: { user: h.user } }) } }));

import { createEmailListColumns } from './EmailListColumns';
import { PERMISSIONS } from '@/lib/permissions';
import type { EmailLog } from '@/types/email-list';

const log = {
  id: 'abcdef1234567890',
  subject: 'Hello',
  to: 'to@example.com',
  creator: { first_name: 'Ann', last_name: 'Lee', email: 'a@example.com' },
} as unknown as EmailLog;

const cell = (cols: ReturnType<typeof createEmailListColumns>, key: string, row = log) =>
  render(<div data-testid="c">{cols.find((c) => c.key === key)!.render!(row)}</div>);

beforeEach(() => { h.user = { role: 'user', permissions: [PERMISSIONS.mail_management.view_logs, PERMISSIONS.mail_management.delete_logs] }; });
afterEach(cleanup);

describe('createEmailListColumns', () => {
  it('defines the columns in order', () => {
    const cols = createEmailListColumns({ onDelete: vi.fn() });
    expect(cols.map((c) => c.key)).toEqual(['code', 'subject', 'recipients', 'createdBy', 'actions']);
  });

  it('renders the code as the uppercase first 8 chars of the id', () => {
    cell(createEmailListColumns({ onDelete: vi.fn() }), 'code');
    expect(screen.getByText('ABCDEF12')).toBeTruthy();
  });

  it('renders subject and recipients', () => {
    const cols = createEmailListColumns({ onDelete: vi.fn() });
    cell(cols, 'subject');
    cell(cols, 'recipients');
    expect(screen.getByText('Hello')).toBeTruthy();
    expect(screen.getByText('to@example.com')).toBeTruthy();
  });

  it('renders the creator name or falls back to Admin', () => {
    const cols = createEmailListColumns({ onDelete: vi.fn() });
    cell(cols, 'createdBy');
    expect(screen.getByText('Ann Lee')).toBeTruthy();
    cleanup();
    cell(cols, 'createdBy', { ...log, creator: null } as unknown as EmailLog);
    expect(screen.getByText('Admin')).toBeTruthy();
  });

  it('shows a delete button that calls onDelete with the row when permitted', () => {
    const onDelete = vi.fn();
    cell(createEmailListColumns({ onDelete }), 'actions');
    fireEvent.click(screen.getByTitle('Delete'));
    expect(onDelete).toHaveBeenCalledWith(log);
  });

  it('renders no delete button when the user lacks permission', () => {
    h.user = { role: 'user', permissions: [] };
    cell(createEmailListColumns({ onDelete: vi.fn() }), 'actions');
    expect(screen.queryByTitle('Delete')).toBeNull();
  });

  it('renders no delete button when there is no user', () => {
    h.user = null;
    cell(createEmailListColumns({ onDelete: vi.fn() }), 'actions');
    expect(screen.queryByTitle('Delete')).toBeNull();
  });

  // Deleting an email log needs mail-management:delete_logs (the backend guard), not the read-only view_logs
  it('does not offer delete to a user who can only view logs', () => {
    h.user = { role: 'user', permissions: [PERMISSIONS.mail_management.view_logs] };
    cell(createEmailListColumns({ onDelete: vi.fn() }), 'actions');
    expect(screen.queryByTitle('Delete')).toBeNull();
  });
});
