// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';

const h = vi.hoisted(() => ({ colArgs: [] as unknown[] }));

vi.mock('@/lib/store', () => ({ store: { getState: () => ({ auth: { user: { permissions: ['mail-management:view_logs', 'mail-management:delete_logs'] } } }) } }));
vi.mock('@/components/ui/Pagination', () => ({
  Pagination: (p: { currentPage: number; totalPages: number; totalItems: number; itemsPerPage: number; isLoading: boolean; onPageChange: (n: number) => void }) => (
    <button data-testid="pg" data-cur={p.currentPage} data-tp={p.totalPages} data-ti={p.totalItems} data-pp={p.itemsPerPage} data-l={String(p.isLoading)} onClick={() => p.onPageChange(3)} />
  ),
}));
vi.mock('./EmailListColumns', async (orig) => {
  const actual = await orig<typeof import('./EmailListColumns')>();
  return { createEmailListColumns: (a: unknown) => { h.colArgs.push(a); return actual.createEmailListColumns(a as Parameters<typeof actual.createEmailListColumns>[0]); } };
});

import { EmailListTable } from './EmailListTable';

const logs = [
  { id: 'aaaaaaaa11', subject: 'S1', to: 'a@example.com', creator: null },
  { id: 'bbbbbbbb22', subject: 'S2', to: 'b@example.com', creator: { first_name: 'B', last_name: 'C' } },
];
const meta = { totalItems: 30, totalPages: 3, currentPage: 2, itemsPerPage: 10 };

beforeEach(() => { h.colArgs.length = 0; });
afterEach(cleanup);

describe('EmailListTable', () => {
  it('renders log rows and pagination built from meta', () => {
    const onPageChange = vi.fn();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    render(<EmailListTable logs={logs as any} meta={meta} page={2} onPageChange={onPageChange} onDelete={vi.fn()} isLoading />);
    expect(screen.getByText('S1')).toBeTruthy();
    expect(screen.getByText('S2')).toBeTruthy();
    const pg = screen.getByTestId('pg');
    expect([pg.dataset.cur, pg.dataset.tp, pg.dataset.ti, pg.dataset.pp, pg.dataset.l]).toEqual(['2', '3', '30', '10', 'true']);
    fireEvent.click(pg);
    expect(onPageChange).toHaveBeenCalledWith(3);
  });

  it('wires row delete buttons to onDelete', () => {
    const onDelete = vi.fn();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    render(<EmailListTable logs={logs as any} meta={meta} page={1} onPageChange={vi.fn()} onDelete={onDelete} isLoading={false} />);
    fireEvent.click(screen.getAllByTitle('Delete')[1]);
    expect(onDelete).toHaveBeenCalledWith(logs[1]);
  });

  it('shows the empty state with no logs', () => {
    render(<EmailListTable logs={[]} meta={meta} page={1} onPageChange={vi.fn()} onDelete={vi.fn()} isLoading={false} />);
    expect(screen.getByText('No data available')).toBeTruthy();
  });

  it('memoises columns for a stable onDelete', () => {
    const onDelete = vi.fn();
    const { rerender } = render(<EmailListTable logs={[]} meta={meta} page={1} onPageChange={vi.fn()} onDelete={onDelete} isLoading={false} />);
    rerender(<EmailListTable logs={[]} meta={meta} page={2} onPageChange={vi.fn()} onDelete={onDelete} isLoading={false} />);
    expect(h.colArgs.length).toBe(1);
  });
});
