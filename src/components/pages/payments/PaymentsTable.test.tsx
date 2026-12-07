// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { PaymentsTable } from './PaymentsTable';

vi.mock('@/components/ui/Pagination', () => ({
  Pagination: (p: { currentPage: number; totalPages: number; totalItems: number; itemsPerPage: number; isLoading: boolean; onPageChange: (n: number) => void }) => (
    <button
      data-testid="pagination"
      data-total-pages={p.totalPages}
      data-total-items={p.totalItems}
      data-per={p.itemsPerPage}
      data-loading={String(p.isLoading)}
      onClick={() => p.onPageChange(p.currentPage + 1)}
    />
  ),
}));
vi.mock('@/components/ui/FilterDropdown', () => ({
  FilterDropdown: (p: { value: string; options: { value: string }[]; onChange: (v: string) => void }) => (
    <button data-testid="filter" data-value={p.value} data-opts={p.options.map((o) => o.value).join(',')} onClick={() => p.onChange('FAILED')} />
  ),
}));

const payment = {
  id: 'p1', customerName: 'Jane Doe', service: 'Wash', transactionId: 'tx1',
  amount: 1000, currency: 'USD', status: 'PAID', date: '2024-03-10T12:00:00Z',
};

const setup = (over: Record<string, unknown> = {}) => {
  const props = {
    payments: [payment],
    search: 'abc',
    status: 'PAID',
    onSearchChange: vi.fn(),
    onSearchSubmit: vi.fn(),
    onStatusChange: vi.fn(),
    currentPage: 1,
    onPageChange: vi.fn(),
    ...over,
  };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  render(<PaymentsTable {...(props as any)} />);
  return props;
};

afterEach(cleanup);

describe('PaymentsTable', () => {
  it('renders rows and initial search value', () => {
    setup();
    expect(screen.getByText('Jane Doe')).toBeTruthy();
    expect((screen.getByPlaceholderText('Search payments...') as HTMLInputElement).value).toBe('abc');
    expect(screen.getByTestId('filter').dataset.opts).toBe('PAID,FAILED');
  });

  it('submits search on Enter with the typed value', () => {
    const p = setup();
    const input = screen.getByPlaceholderText('Search payments...');
    fireEvent.change(input, { target: { value: 'new' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(p.onSearchChange).toHaveBeenCalledWith('new');
    expect(p.onSearchSubmit).toHaveBeenCalledTimes(1);
  });

  it('ignores non-Enter keys', () => {
    const p = setup();
    fireEvent.keyDown(screen.getByPlaceholderText('Search payments...'), { key: 'a' });
    expect(p.onSearchChange).not.toHaveBeenCalled();
    expect(p.onSearchSubmit).not.toHaveBeenCalled();
  });

  it('submits search when the search button is clicked', () => {
    const p = setup();
    fireEvent.click(screen.getAllByRole('button')[0]);
    expect(p.onSearchChange).toHaveBeenCalledWith('abc');
    expect(p.onSearchSubmit).toHaveBeenCalled();
  });

  it('propagates status changes', () => {
    const p = setup();
    fireEvent.click(screen.getByTestId('filter'));
    expect(p.onStatusChange).toHaveBeenCalledWith('FAILED');
  });

  it('uses meta for pagination and forwards page change', () => {
    const p = setup({ meta: { totalItems: 42, totalPages: 5 }, isLoading: false });
    const pg = screen.getByTestId('pagination');
    expect(pg.dataset.totalPages).toBe('5');
    expect(pg.dataset.totalItems).toBe('42');
    expect(pg.dataset.per).toBe('10');
    fireEvent.click(pg);
    expect(p.onPageChange).toHaveBeenCalledWith(2);
  });

  it('falls back to 1 page and payments length without meta', () => {
    setup({ meta: null });
    const pg = screen.getByTestId('pagination');
    expect(pg.dataset.totalPages).toBe('1');
    expect(pg.dataset.totalItems).toBe('1');
  });

  it('shows loading overlay only when loading with data', () => {
    setup({ isLoading: true });
    expect(screen.getByText('Loading...')).toBeTruthy();
    expect(screen.getByTestId('pagination').dataset.loading).toBe('true');
  });

  it('hides loading overlay when loading with no data and shows empty state', () => {
    setup({ isLoading: true, payments: [] });
    expect(screen.queryByText('Loading...')).toBeNull();
    expect(screen.getByText('No data available')).toBeTruthy();
  });
});
