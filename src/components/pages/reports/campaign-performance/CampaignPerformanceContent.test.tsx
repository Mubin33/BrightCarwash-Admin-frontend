// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';

const h = vi.hoisted(() => ({
  setPage: vi.fn(),
  page: 3,
  hl: { data: undefined as unknown, isLoading: false },
  tb: { data: undefined as unknown, isLoading: false },
  hlArgs: [] as unknown[],
  tbArgs: [] as unknown[],
  exportArgs: [] as unknown[],
  handleExport: vi.fn(),
  toast: { success: vi.fn(), warning: vi.fn() },
}));

vi.mock('react-toastify', () => ({ toast: h.toast }));
vi.mock('@/hooks/usePaymentPageState', () => ({ usePaymentPageState: () => ({ page: h.page, setPage: h.setPage }) }));
vi.mock('@/hooks/useExportExcel', () => ({
  useExportExcel: (a: unknown) => { h.exportArgs.push(a); return { handleExport: h.handleExport }; },
}));
vi.mock('@/services/reports.api', () => ({
  useGetCampaignHighlightsQuery: (a: unknown) => { h.hlArgs.push(a); return h.hl; },
  useGetCampaignTableQuery: (a: unknown) => { h.tbArgs.push(a); return h.tb; },
}));
vi.mock('@/components/ui/ExportDropdown', () => ({
  ExportDropdown: (p: { options: { label: string; onClick: () => void }[] }) => (
    <div>{p.options.map((o) => <button key={o.label} onClick={o.onClick}>{o.label}</button>)}</div>
  ),
}));
vi.mock('./CampaignHighlightCard', () => ({
  CampaignHighlightCard: (p: { highlight: { id: string }; index: number }) => <div data-testid="card">{p.highlight.id}:{p.index}</div>,
}));
vi.mock('./CampaignPerformanceTable', () => ({
  CampaignPerformanceTable: (p: { data: unknown[]; currentPage: number; totalPages: number; totalItems: number; onPageChange: (n: number) => void }) => (
    <button data-testid="table" data-n={p.data.length} data-cur={p.currentPage} data-tp={p.totalPages} data-ti={p.totalItems} onClick={() => p.onPageChange(9)} />
  ),
}));

import { CampaignPerformanceContent } from './CampaignPerformanceContent';

const rows = [
  { rowNumber: 1, id: 'a', campaignName: 'Camp A', sent: 10, openRate: 50, clickRate: 5 },
  { rowNumber: 2, id: 'b', campaignName: 'Camp B', sent: 20, openRate: 40, clickRate: 4 },
];

let blobs: Blob[];
let click: ReturnType<typeof vi.fn>;
const readBlob = (b: Blob) => new Promise<string>((res) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.readAsText(b); });

beforeEach(() => {
  vi.clearAllMocks();
  h.hlArgs.length = 0; h.tbArgs.length = 0; h.exportArgs.length = 0;
  h.hl = { data: [{ id: 'h1' }, { id: 'h2' }], isLoading: false };
  h.tb = { data: { data: rows, meta: { totalPages: 4, totalItems: 31 } }, isLoading: false };
  blobs = [];
  window.URL.createObjectURL = vi.fn((b: Blob) => { blobs.push(b); return 'blob:x'; });
  window.URL.revokeObjectURL = vi.fn();
  click = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(click as () => void);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('CampaignPerformanceContent', () => {
  it('queries with the period and page', () => {
    render(<CampaignPerformanceContent startDate="2024-01-01" endDate="2024-01-31" />);
    expect(h.hlArgs[0]).toEqual({ startDate: '2024-01-01', endDate: '2024-01-31' });
    expect(h.tbArgs[0]).toEqual({ page: 3, limit: 10, startDate: '2024-01-01', endDate: '2024-01-31' });
  });

  it.each([['highlights'], ['table']])('shows skeleton while %s load', (which) => {
    if (which === 'highlights') h.hl = { data: undefined, isLoading: true };
    else h.tb = { data: undefined, isLoading: true };
    const { container } = render(<CampaignPerformanceContent startDate="a" endDate="b" />);
    expect(container.querySelectorAll('.animate-pulse').length).toBe(5);
    expect(screen.queryByText('Campaign Performance')).toBeNull();
  });

  it('renders cards and table with meta', () => {
    render(<CampaignPerformanceContent startDate="a" endDate="b" />);
    expect(screen.getAllByTestId('card').map((c) => c.textContent)).toEqual(['h1:0', 'h2:1']);
    const t = screen.getByTestId('table');
    expect([t.dataset.n, t.dataset.cur, t.dataset.tp, t.dataset.ti]).toEqual(['2', '3', '4', '31']);
    fireEvent.click(t);
    expect(h.setPage).toHaveBeenCalledWith(9);
  });

  it('falls back to defaults when data is missing', () => {
    h.hl = { data: undefined, isLoading: false };
    h.tb = { data: undefined, isLoading: false };
    render(<CampaignPerformanceContent startDate="a" endDate="b" />);
    expect(screen.queryByTestId('card')).toBeNull();
    const t = screen.getByTestId('table');
    expect([t.dataset.n, t.dataset.tp, t.dataset.ti]).toEqual(['0', '1', '0']);
  });

  it('falls back to 1 page / 0 items when meta values are zero', () => {
    h.tb = { data: { data: [], meta: { totalPages: 0, totalItems: 0 } }, isLoading: false };
    render(<CampaignPerformanceContent startDate="a" endDate="b" />);
    const t = screen.getByTestId('table');
    expect([t.dataset.tp, t.dataset.ti]).toEqual(['1', '0']);
  });

  it('configures the excel export and triggers it', () => {
    render(<CampaignPerformanceContent startDate="a" endDate="b" />);
    const cfg = h.exportArgs[0] as { data: unknown[]; filename: string; columns: { key: string }[] };
    expect(cfg.filename).toBe('campaign-performance-report');
    expect(cfg.data).toEqual(rows);
    expect(cfg.columns.map((c) => c.key)).toEqual(['rowNumber', 'campaignName', 'sent', 'openRate', 'clickRate']);
    fireEvent.click(screen.getByText('Export as Excel (.xlsx)'));
    expect(h.handleExport).toHaveBeenCalledTimes(1);
  });

  it('exports CSV with header and rows', async () => {
    render(<CampaignPerformanceContent startDate="a" endDate="b" />);
    fireEvent.click(screen.getByText('Export as CSV (.csv)'));
    expect(await readBlob(blobs[0])).toBe(
      '#,Campaign Name,Sent,Open Rate (%),Click Rate (%)\n1,Camp A,10,50,5\n2,Camp B,20,40,4',
    );
    expect(click).toHaveBeenCalledTimes(1);
    expect(window.URL.revokeObjectURL).toHaveBeenCalledWith('blob:x');
    expect(h.toast.success).toHaveBeenCalledWith('CSV exported successfully');
  });

  // CSV fields are quoted per RFC 4180 (commas, quotes, line breaks) and formula-sanitized (CWE-1236)
  it('quotes campaign names containing commas in the CSV export', async () => {
    h.tb = { data: { data: [{ ...rows[0], campaignName: 'Sale, Spring' }], meta: { totalPages: 1, totalItems: 1 } }, isLoading: false };
    render(<CampaignPerformanceContent startDate="a" endDate="b" />);
    fireEvent.click(screen.getByText('Export as CSV (.csv)'));
    const lines = (await readBlob(blobs[0])).split('\n');
    expect(lines[1]).toBe('1,"Sale, Spring",10,50,5');
  });

  it('escapes embedded quotes and line breaks, and neutralises formulas in the CSV export', async () => {
    h.tb = {
      data: {
        data: [
          { ...rows[0], campaignName: 'The "Big" Sale' },
          { ...rows[1], campaignName: '=HYPERLINK("http://evil","x")' },
          { ...rows[1], rowNumber: 3, campaignName: 'Two\nLines' },
        ],
        meta: { totalPages: 1, totalItems: 3 },
      },
      isLoading: false,
    };
    render(<CampaignPerformanceContent startDate="a" endDate="b" />);
    fireEvent.click(screen.getByText('Export as CSV (.csv)'));
    expect(await readBlob(blobs[0])).toBe(
      '#,Campaign Name,Sent,Open Rate (%),Click Rate (%)\n' +
        '1,"The ""Big"" Sale",10,50,5\n' +
        '2,"\'=HYPERLINK(""http://evil"",""x"")",20,40,4\n' +
        '3,"Two\nLines",20,40,4',
    );
  });

  it('warns instead of exporting an empty CSV', () => {
    h.tb = { data: { data: [], meta: { totalPages: 1, totalItems: 0 } }, isLoading: false };
    render(<CampaignPerformanceContent startDate="a" endDate="b" />);
    fireEvent.click(screen.getByText('Export as CSV (.csv)'));
    expect(h.toast.warning).toHaveBeenCalledWith('No data to export');
    expect(blobs.length).toBe(0);
    expect(click).not.toHaveBeenCalled();
  });
});
