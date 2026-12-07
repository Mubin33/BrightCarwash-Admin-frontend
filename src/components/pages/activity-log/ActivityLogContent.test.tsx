// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi, beforeEach } from 'vitest';
import { render, cleanup, fireEvent } from '@testing-library/react';
import { ActivityLogContent } from './ActivityLogContent';
import * as barrel from './index';

const hook = vi.hoisted(() => ({ value: {} as any }));
vi.mock('@/hooks/useActivityLog', () => ({ useActivityLog: () => hook.value }));
vi.mock('./ActivityLogHeader', () => ({
  ActivityLogHeader: ({ onRefresh, isRefreshing }: any) => (
    <button data-testid="hdr" data-r={String(isRefreshing)} onClick={onRefresh} />
  ),
}));
vi.mock('./ActivityLogTable', () => ({
  ActivityLogTable: ({ logs, isLoading }: any) => <div data-testid="tbl" data-n={logs.length} data-l={String(isLoading)} />,
}));
vi.mock('@/components/ui/Pagination', () => ({
  Pagination: ({ currentPage, totalPages, totalItems, itemsPerPage, onPageChange }: any) => (
    <button data-testid="pg" data-c={currentPage} data-t={totalPages} data-i={totalItems} data-pp={itemsPerPage} onClick={() => onPageChange(2)} />
  ),
}));

const state = (over = {}) => ({
  logs: [{ id: '1' }], totalCount: 25, totalPages: 3, currentPage: 1, isLoading: false,
  refetch: vi.fn(), setPage: vi.fn(), filters: {}, ...over,
});

beforeEach(() => { hook.value = state(); });
afterEach(() => cleanup());

describe('ActivityLogContent', () => {
  it('wires hook data into header, table and pagination', () => {
    const { getByTestId } = render(<ActivityLogContent />);
    expect(getByTestId('tbl').getAttribute('data-n')).toBe('1');
    const pg = getByTestId('pg');
    expect(pg.getAttribute('data-t')).toBe('3');
    expect(pg.getAttribute('data-i')).toBe('25');
    expect(pg.getAttribute('data-pp')).toBe('10');
    fireEvent.click(pg);
    expect(hook.value.setPage).toHaveBeenCalledWith(2);
    fireEvent.click(getByTestId('hdr'));
    expect(hook.value.refetch).toHaveBeenCalled();
  });

  it('hides pagination while loading', () => {
    hook.value = state({ isLoading: true });
    const { queryByTestId, getByTestId } = render(<ActivityLogContent />);
    expect(queryByTestId('pg')).toBeNull();
    expect(getByTestId('hdr').getAttribute('data-r')).toBe('true');
  });

  it('hides pagination with a single page', () => {
    hook.value = state({ totalPages: 1 });
    const { queryByTestId } = render(<ActivityLogContent />);
    expect(queryByTestId('pg')).toBeNull();
  });

  it('barrel re-exports components', () => {
    expect(Object.keys(barrel).sort()).toEqual(
      ['ActivityLogContent', 'ActivityLogHeader', 'ActivityLogRow', 'ActivityLogTable'],
    );
  });
});
