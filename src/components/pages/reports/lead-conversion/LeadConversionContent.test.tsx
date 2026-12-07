// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';

const h = vi.hoisted(() => ({
  summary: { data: undefined as unknown, isLoading: false },
  breakdown: { data: undefined as unknown, isLoading: false },
  sources: { data: undefined as unknown, isLoading: false },
  args: { summary: [] as unknown[], breakdown: [] as unknown[], sources: [] as unknown[] },
  exportArgs: [] as unknown[],
  handleExport: vi.fn(),
  toast: { success: vi.fn() },
}));

vi.mock('@/services/stage.service', () => ({
  getStages: () => Promise.resolve([{ id: '1', name: 'New' }, { id: '2', name: 'Quote' }]),
}));
vi.mock('react-toastify', () => ({ toast: h.toast }));
vi.mock('@/hooks/useExportExcel', () => ({
  useExportExcel: (a: unknown) => { h.exportArgs.push(a); return { handleExport: h.handleExport }; },
}));
vi.mock('@/services/reports.api', () => ({
  useGetStageSummaryQuery: (a: unknown) => { h.args.summary.push(a); return h.summary; },
  useGetStageBreakdownQuery: (a: unknown) => { h.args.breakdown.push(a); return h.breakdown; },
  useGetLeadSourcesQuery: (a: unknown) => { h.args.sources.push(a); return h.sources; },
}));
vi.mock('@/components/ui/ExportDropdown', () => ({
  ExportDropdown: (p: { options: { label: string; onClick: () => void }[] }) => (
    <div>{p.options.map((o) => <button key={o.label} onClick={o.onClick}>{o.label}</button>)}</div>
  ),
}));
vi.mock('./LeadConversionStats', () => ({ LeadConversionStats: (p: { summary: { id: string } }) => <div data-testid="stats">{p.summary.id}</div> }));
vi.mock('./LeadSourcesChart', () => ({ LeadSourcesChart: (p: { data: unknown[] }) => <div data-testid="sources">{p.data.length}</div> }));
vi.mock('./LeadStageBreakdownChart', () => ({ LeadStageBreakdownChart: (p: { data: unknown[] }) => <div data-testid="breakdown">{p.data.length}</div> }));

import { LeadConversionContent } from './LeadConversionContent';

let blobs: Blob[];
let click: ReturnType<typeof vi.fn>;
const readBlob = (b: Blob) => new Promise<string>((res) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.readAsText(b); });

beforeEach(() => {
  vi.clearAllMocks();
  Object.values(h.args).forEach((a) => (a.length = 0));
  h.exportArgs.length = 0;
  h.summary = { data: { id: 'sum' }, isLoading: false };
  h.breakdown = { data: [{ stageName: 'Converted', count: 5, extra: 1 }, { stageName: 'Lost', count: 2 }], isLoading: false };
  h.sources = { data: [{ source: 'web', count: 3 }], isLoading: false };
  blobs = [];
  window.URL.createObjectURL = vi.fn((b: Blob) => { blobs.push(b); return 'blob:y'; });
  window.URL.revokeObjectURL = vi.fn();
  click = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(click as () => void);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('LeadConversionContent', () => {
  it('issues the three queries with the right arguments', async () => {
    render(<LeadConversionContent startDate="s" endDate="e" />);
    await waitFor(() => expect(h.args.breakdown.at(-1)).toEqual({ stages: ['New', 'Quote'], startDate: 's', endDate: 'e' }));
    expect(h.args.summary[0]).toEqual({ stageName: 'Converted', startDate: 's', endDate: 'e' });
    expect(h.args.sources[0]).toEqual({ startDate: 's', endDate: 'e' });
  });

  it.each(['summary', 'breakdown', 'sources'] as const)('shows skeleton while %s loads', (k) => {
    h[k] = { data: undefined, isLoading: true };
    const { container } = render(<LeadConversionContent startDate="s" endDate="e" />);
    expect(container.querySelectorAll('.animate-pulse').length).toBe(2);
    expect(screen.queryByText('Lead Conversion')).toBeNull();
  });

  it.each(['summary', 'breakdown', 'sources'] as const)('shows failure message when %s is missing', (k) => {
    h[k] = { data: undefined, isLoading: false };
    render(<LeadConversionContent startDate="s" endDate="e" />);
    expect(screen.getByText('Failed to load data or no data available.')).toBeTruthy();
    expect(h.exportArgs.length).toBeGreaterThan(0);
  });

  it('renders stats and charts when all data is present', () => {
    render(<LeadConversionContent startDate="s" endDate="e" />);
    expect(screen.getByTestId('stats').textContent).toBe('sum');
    expect(screen.getByTestId('breakdown').textContent).toBe('2');
    expect(screen.getByTestId('sources').textContent).toBe('1');
  });

  it('prepares excel export data containing only stage name and count', () => {
    render(<LeadConversionContent startDate="s" endDate="e" />);
    const cfg = h.exportArgs[h.exportArgs.length - 1] as { data: unknown[]; columns: { key: string }[]; filename: string };
    expect(cfg.data).toEqual([{ stageName: 'Converted', count: 5 }, { stageName: 'Lost', count: 2 }]);
    expect(cfg.columns.map((c) => c.key)).toEqual(['stageName', 'count']);
    expect(cfg.filename).toBe('lead-conversion-report');
    fireEvent.click(screen.getByText('Export as Excel (.xlsx)'));
    expect(h.handleExport).toHaveBeenCalledTimes(1);
  });

  it('uses empty export data while the breakdown is unavailable', () => {
    h.breakdown = { data: undefined, isLoading: false };
    render(<LeadConversionContent startDate="s" endDate="e" />);
    expect((h.exportArgs[0] as { data: unknown[] }).data).toEqual([]);
  });

  it('exports CSV', async () => {
    render(<LeadConversionContent startDate="s" endDate="e" />);
    fireEvent.click(screen.getByText('Export as CSV (.csv)'));
    expect(await readBlob(blobs[0])).toBe('Stage Name,Lead Count\nConverted,5\nLost,2');
    expect(click).toHaveBeenCalledTimes(1);
    expect(window.URL.revokeObjectURL).toHaveBeenCalledWith('blob:y');
    expect(h.toast.success).toHaveBeenCalledWith('CSV exported successfully');
  });
});
