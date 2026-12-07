// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';

const h = vi.hoisted(() => ({
  setPage: vi.fn(),
  hl: { data: undefined as unknown, isLoading: false },
  tb: { data: undefined as unknown, isLoading: false },
  hlArgs: [] as unknown[][],
  tbArgs: [] as unknown[][],
  exportArgs: [] as unknown[],
  handleExport: vi.fn(),
  toast: { success: vi.fn(), warning: vi.fn() },
}));

vi.mock('react-toastify', () => ({ toast: h.toast }));
vi.mock('@/hooks/usePaymentPageState', () => ({ usePaymentPageState: () => ({ page: 2, setPage: h.setPage }) }));
vi.mock('@/hooks/useExportExcel', () => ({
  useExportExcel: (a: unknown) => { h.exportArgs.push(a); return { handleExport: h.handleExport }; },
}));
vi.mock('@/services/reports.api', () => ({
  useGetMemberHighlightsQuery: (...a: unknown[]) => { h.hlArgs.push(a); return h.hl; },
  useGetMemberTableQuery: (...a: unknown[]) => { h.tbArgs.push(a); return h.tb; },
}));
vi.mock('@/components/ui/ExportDropdown', () => ({
  ExportDropdown: (p: { options: { label: string; onClick: () => void }[] }) => (
    <div>{p.options.map((o) => <button key={o.label} onClick={o.onClick}>{o.label}</button>)}</div>
  ),
}));
vi.mock('./MemberActivityStats', () => ({ MemberActivityStats: (p: { data: { id: string } }) => <div data-testid="stats">{p.data.id}</div> }));
vi.mock('./MemberActivityTable', () => ({
  MemberActivityTable: (p: { data: unknown[]; currentPage: number; totalPages: number; totalItems: number; onPageChange: (n: number) => void }) => (
    <button data-testid="table" data-n={p.data.length} data-cur={p.currentPage} data-tp={p.totalPages} data-ti={p.totalItems} onClick={() => p.onPageChange(7)} />
  ),
}));

import { MemberActivityContent } from './MemberActivityContent';

const rows = [
  { id: '1', firstName: 'Ann', lastName: 'Lee', role: ['admin', 'sales'], assigned: 4, stageBreakdown: { Converted: 2, Lost: 1 } },
  { id: '2', firstName: '', lastName: '', role: [], assigned: undefined, stageBreakdown: undefined },
  { id: '3', firstName: 'Smith, Jr', lastName: 'Q', role: ['a'], assigned: 1, stageBreakdown: { 'Hot, Warm': 3 } },
];

let blobs: Blob[];
let click: ReturnType<typeof vi.fn>;
const readBlob = (b: Blob) => new Promise<string>((res) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.readAsText(b); });

beforeEach(() => {
  vi.clearAllMocks();
  h.hlArgs.length = 0; h.tbArgs.length = 0; h.exportArgs.length = 0;
  h.hl = { data: { id: 'hl' }, isLoading: false };
  h.tb = { data: { data: rows, meta: { totalPages: 3, totalItems: 25 } }, isLoading: false };
  blobs = [];
  window.URL.createObjectURL = vi.fn((b: Blob) => { blobs.push(b); return 'blob:z'; });
  window.URL.revokeObjectURL = vi.fn();
  click = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(click as () => void);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('MemberActivityContent', () => {
  it('queries with period and polling options', () => {
    render(<MemberActivityContent startDate="s" endDate="e" />);
    const opts = { refetchOnMountOrArgChange: true, refetchOnFocus: true, pollingInterval: 5000 };
    expect(h.hlArgs[0]).toEqual([{ startDate: 's', endDate: 'e' }, opts]);
    expect(h.tbArgs[0]).toEqual([{ page: 2, limit: 10, startDate: 's', endDate: 'e' }, opts]);
  });

  it.each(['hl', 'tb'] as const)('shows skeleton while %s loads', (k) => {
    h[k] = { data: undefined, isLoading: true };
    const { container } = render(<MemberActivityContent startDate="s" endDate="e" />);
    expect(container.querySelectorAll('.animate-pulse').length).toBe(4);
    expect(screen.queryByText('Member Activity')).toBeNull();
  });

  it('renders stats and table with meta', () => {
    render(<MemberActivityContent startDate="s" endDate="e" />);
    expect(screen.getByTestId('stats').textContent).toBe('hl');
    const t = screen.getByTestId('table');
    expect([t.dataset.n, t.dataset.cur, t.dataset.tp, t.dataset.ti]).toEqual(['3', '2', '3', '25']);
    fireEvent.click(t);
    expect(h.setPage).toHaveBeenCalledWith(7);
  });

  it('falls back to defaults when table data is missing', () => {
    h.tb = { data: undefined, isLoading: false };
    render(<MemberActivityContent startDate="s" endDate="e" />);
    const t = screen.getByTestId('table');
    expect([t.dataset.n, t.dataset.tp, t.dataset.ti]).toEqual(['0', '1', '0']);
  });

  it('falls back to 1 page / 0 items for zero meta values', () => {
    h.tb = { data: { data: [], meta: { totalPages: 0, totalItems: 0 } }, isLoading: false };
    render(<MemberActivityContent startDate="s" endDate="e" />);
    const t = screen.getByTestId('table');
    expect([t.dataset.tp, t.dataset.ti]).toEqual(['1', '0']);
  });

  it('builds excel columns and rows including dynamic stage columns', () => {
    render(<MemberActivityContent startDate="s" endDate="e" />);
    const cfg = h.exportArgs[h.exportArgs.length - 1] as { data: Record<string, unknown>[]; columns: { key: string; header: string }[]; filename: string };
    expect(cfg.filename).toBe('member-activity-report');
    expect(cfg.columns.map((c) => c.key)).toEqual(['firstName', 'lastName', 'role', 'assigned', 'Converted', 'Lost', 'Hot, Warm']);
    expect(cfg.data[0]).toEqual({ firstName: 'Ann', lastName: 'Lee', role: 'admin, sales', assigned: 4, Converted: 2, Lost: 1, 'Hot, Warm': 0 });
    expect(cfg.data[1]).toEqual({ firstName: '', lastName: '', role: '—', assigned: 0, Converted: 0, Lost: 0, 'Hot, Warm': 0 });
    fireEvent.click(screen.getByText('Export as Excel (.xlsx)'));
    expect(h.handleExport).toHaveBeenCalledTimes(1);
  });

  it('exports CSV quoting commas in headers and values', async () => {
    render(<MemberActivityContent startDate="s" endDate="e" />);
    fireEvent.click(screen.getByText('Export as CSV (.csv)'));
    const csv = await readBlob(blobs[0]);
    const lines = csv.split('\n');
    expect(lines[0]).toBe('First Name,Last Name,Role,Assigned,Converted,Lost,"Hot, Warm"');
    expect(lines[1]).toBe('Ann,Lee,"admin, sales",4,2,1,0');
    expect(lines[2]).toBe(',,—,0,0,0,0');
    expect(lines[3]).toBe('"Smith, Jr",Q,a,1,0,0,3');
    expect(click).toHaveBeenCalledTimes(1);
    expect(window.URL.revokeObjectURL).toHaveBeenCalledWith('blob:z');
    expect(h.toast.success).toHaveBeenCalledWith('CSV exported successfully');
  });

  it('warns instead of exporting an empty CSV', () => {
    h.tb = { data: { data: [], meta: { totalPages: 1, totalItems: 0 } }, isLoading: false };
    render(<MemberActivityContent startDate="s" endDate="e" />);
    fireEvent.click(screen.getByText('Export as CSV (.csv)'));
    expect(h.toast.warning).toHaveBeenCalledWith('No data to export');
    expect(blobs.length).toBe(0);
  });
});
