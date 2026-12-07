// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';

const h = vi.hoisted(() => ({
  canExport: true,
  setPage: vi.fn(), setSearch: vi.fn(), setStatus: vi.fn(),
  pageState: { page: 2, search: 's', status: 'PAID' },
  stats: { data: undefined as unknown, isLoading: false },
  tx: { data: undefined as unknown, isLoading: false, isFetching: false, error: undefined as unknown },
  exportCSV: vi.fn(),
  handleExport: vi.fn(),
  txArgs: [] as unknown[],
  exportArgs: [] as unknown[],
  toast: { success: vi.fn(), error: vi.fn() },
}));

vi.mock('react-toastify', () => ({ toast: h.toast }));
vi.mock('@/hooks/usePermission', () => ({ usePermission: () => h.canExport }));
vi.mock('@/hooks/usePaymentPageState', () => ({
  usePaymentPageState: () => ({ ...h.pageState, setPage: h.setPage, setSearch: h.setSearch, setStatus: h.setStatus }),
}));
vi.mock('@/hooks/useExportCSV', () => ({ useExportCSV: () => ({ exportCSV: h.exportCSV }) }));
vi.mock('@/hooks/useExportExcel', () => ({
  useExportExcel: (a: unknown) => { h.exportArgs.push(a); return { handleExport: h.handleExport }; },
}));
vi.mock('@/services/payment.api', () => ({
  useGetPaymentStatsQuery: () => h.stats,
  useGetPaymentTransactionsQuery: (a: unknown) => { h.txArgs.push(a); return h.tx; },
}));
vi.mock('@/lib/payment-utils', () => ({
  mapStatsToMetrics: (s: { n: number }) => [{ id: 'm1', n: s.n }],
  PAYMENT_EXPORT_COLUMNS: [{ key: 'a', header: 'A' }],
}));
vi.mock('@/components/ui/MetricCard', () => ({ MetricCard: ({ data }: { data: { id: string } }) => <div data-testid="metric">{data.id}</div> }));
vi.mock('@/components/ui/ExportDropdown', () => ({
  ExportDropdown: (p: { permission: string; options: { label: string; onClick: () => void }[] }) => (
    <div data-testid="export" data-perm={p.permission}>
      {p.options.map((o) => <button key={o.label} onClick={o.onClick}>{o.label}</button>)}
    </div>
  ),
}));
vi.mock('@/components/pages/payments/PaymentsTable', () => ({
  PaymentsTable: (p: Record<string, unknown>) => (
    <div data-testid="table" data-page={String(p.currentPage)} data-search={String(p.search)} data-loading={String(p.isLoading)} data-count={(p.payments as unknown[]).length}>
      <button onClick={() => (p.onSearchChange as (v: string) => void)('typed')}>change</button>
      <button onClick={() => (p.onSearchSubmit as () => void)()}>submit</button>
      <button onClick={() => (p.onStatusChange as (v: string) => void)('FAILED')}>status</button>
      <button onClick={() => (p.onPageChange as (v: number) => void)(3)}>page</button>
    </div>
  ),
}));

import { PaymentsContent } from './PaymentsContent';

beforeEach(() => {
  vi.clearAllMocks();
  h.canExport = true;
  h.stats = { data: { n: 1 }, isLoading: false };
  h.tx = { data: { transactions: [{ id: '1' }, { id: '2' }], meta: {} }, isLoading: false, isFetching: false, error: undefined };
  h.txArgs.length = 0;
  h.exportArgs.length = 0;
});
afterEach(cleanup);

describe('PaymentsContent', () => {
  it('shows skeleton while stats load (with export placeholder when permitted)', () => {
    h.stats = { data: undefined, isLoading: true };
    const { container } = render(<PaymentsContent />);
    expect(container.querySelectorAll('.animate-pulse').length).toBe(7);
    expect(screen.queryByText('Payments Overview')).toBeNull();
  });

  it('skeleton omits export placeholder without permission', () => {
    h.canExport = false;
    h.stats = { data: undefined, isLoading: true };
    const { container } = render(<PaymentsContent />);
    expect(container.querySelectorAll('.animate-pulse').length).toBe(6);
  });

  it('shows skeleton while first transactions load', () => {
    h.tx = { data: undefined, isLoading: true, isFetching: true, error: undefined };
    render(<PaymentsContent />);
    expect(screen.queryByTestId('table')).toBeNull();
  });

  it('shows error message when transactions fail', () => {
    h.tx = { data: undefined, isLoading: false, isFetching: false, error: { status: 500 } };
    render(<PaymentsContent />);
    expect(screen.getByText('Failed to load payments.')).toBeTruthy();
  });

  it('renders metrics, export dropdown and table', () => {
    render(<PaymentsContent />);
    expect(screen.getByText('Payments Overview')).toBeTruthy();
    expect(screen.getByTestId('metric').textContent).toBe('m1');
    expect(screen.getByTestId('export').dataset.perm).toBeTruthy();
    expect(screen.getByTestId('table').dataset.count).toBe('2');
    expect(screen.getByTestId('table').dataset.page).toBe('2');
    expect(h.txArgs[0]).toEqual({ page: 2, limit: 10, search: undefined, status: 'PAID' });
  });

  it('hides export controls without permission', () => {
    h.canExport = false;
    render(<PaymentsContent />);
    expect(screen.queryByTestId('export')).toBeNull();
  });

  it('renders no metrics and empty table when data is missing', () => {
    h.stats = { data: undefined, isLoading: false };
    h.tx = { data: undefined, isLoading: false, isFetching: true, error: undefined };
    render(<PaymentsContent />);
    expect(screen.queryByTestId('metric')).toBeNull();
    expect(screen.getByTestId('table').dataset.count).toBe('0');
    expect(screen.getByTestId('table').dataset.loading).toBe('true');
    expect((h.exportArgs[0] as { data: unknown[] }).data).toEqual([]);
  });

  it('search flow: change then submit queries with search and resets page', () => {
    render(<PaymentsContent />);
    fireEvent.click(screen.getByText('change'));
    expect(screen.getByTestId('table').dataset.search).toBe('typed');
    fireEvent.click(screen.getByText('submit'));
    expect(h.setSearch).toHaveBeenCalledWith('typed');
    expect(h.setPage).toHaveBeenCalledWith(1);
  });

  it('passes the typed search to the query only after submit', () => {
    render(<PaymentsContent />);
    fireEvent.click(screen.getByText('change'));
    expect((h.txArgs[h.txArgs.length - 1] as { search?: string }).search).toBeUndefined();
    fireEvent.click(screen.getByText('submit'));
    expect((h.txArgs[h.txArgs.length - 1] as { search?: string }).search).toBe('typed');
  });

  it('forwards status and page changes', () => {
    render(<PaymentsContent />);
    fireEvent.click(screen.getByText('status'));
    fireEvent.click(screen.getByText('page'));
    expect(h.setStatus).toHaveBeenCalledWith('FAILED');
    expect(h.setPage).toHaveBeenCalledWith(3);
  });

  it('exports Excel with success toast', async () => {
    h.handleExport.mockResolvedValue(undefined);
    render(<PaymentsContent />);
    fireEvent.click(screen.getByText('Export as Excel (.xlsx)'));
    await waitFor(() => expect(h.toast.success).toHaveBeenCalledWith('Excel exported'));
    expect((h.exportArgs[0] as { params: unknown }).params).toEqual({ search: 's', status: 'PAID' });
  });

  it('reports Excel export Error message', async () => {
    h.handleExport.mockRejectedValue(new Error('boom'));
    render(<PaymentsContent />);
    fireEvent.click(screen.getByText('Export as Excel (.xlsx)'));
    await waitFor(() => expect(h.toast.error).toHaveBeenCalledWith('boom'));
  });

  it('uses fallback message for non-Error Excel failure', async () => {
    h.handleExport.mockRejectedValue('x');
    render(<PaymentsContent />);
    fireEvent.click(screen.getByText('Export as Excel (.xlsx)'));
    await waitFor(() => expect(h.toast.error).toHaveBeenCalledWith('Excel export failed'));
  });

  it('exports CSV with current filters and success toast', async () => {
    h.exportCSV.mockResolvedValue(undefined);
    render(<PaymentsContent />);
    fireEvent.click(screen.getByText('Export as CSV (.csv)'));
    await waitFor(() => expect(h.toast.success).toHaveBeenCalledWith('CSV exported'));
    expect(h.exportCSV).toHaveBeenCalledWith('s', 'PAID');
  });

  it('reports CSV failures', async () => {
    h.exportCSV.mockRejectedValueOnce(new Error('csv bad'));
    render(<PaymentsContent />);
    fireEvent.click(screen.getByText('Export as CSV (.csv)'));
    await waitFor(() => expect(h.toast.error).toHaveBeenCalledWith('csv bad'));
    h.exportCSV.mockRejectedValueOnce(42);
    fireEvent.click(screen.getByText('Export as CSV (.csv)'));
    await waitFor(() => expect(h.toast.error).toHaveBeenCalledWith('CSV export failed'));
  });
});
