// @vitest-environment jsdom
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { render, cleanup, waitFor } from '@testing-library/react';
import { DashboardContent } from './DashboardContent';

const m = vi.hoisted(() => ({
  metrics: vi.fn(),
  leads: vi.fn(),
  refetch: vi.fn(),
  getStages: vi.fn(),
  table: vi.fn(),
}));

vi.mock('@/services/dashboard.api', () => ({ useGetDashboardMetricsQuery: () => m.metrics() }));
vi.mock('@/services/leads.api', () => ({ useGetLeadsQuery: (a: any) => m.leads(a) }));
vi.mock('@/services/stage.service', () => ({ getStages: () => m.getStages() }));
vi.mock('@/lib/stage-utils', () => ({ mapStagesToOptions: (s: any[]) => s.map((x) => ({ value: x.name })) }));
vi.mock('@/components/pages/dashboard/DashboardMetrics', () => ({ DashboardMetrics: () => <div data-testid="metrics" /> }));
vi.mock('@/components/pages/dashboard/DashboardCharts', () => ({ DashboardCharts: () => <div data-testid="charts" /> }));
vi.mock('@/components/pages/dashboard/RecentInquiriesTable', () => ({
  RecentInquiriesTable: (p: any) => { m.table(p); return <div data-testid="table" />; },
}));

const lead = (i: number, over: any = {}) => ({
  id: `l${i}`, name: `N${i}`, stageIcon: undefined, service: 's', email: `e${i}@example.com`,
  source: 'web', depositStatus: 'Paid', stage: 'new', date: 'd', ...over,
});

function setup({ metricsLoading = false, leadsLoading = false, metricsError = null as any, metricsData = { data: { ok: 1 } } as any, leadsData = { data: [lead(1)] } as any } = {}) {
  m.metrics.mockReturnValue({ data: metricsData, isLoading: metricsLoading, error: metricsError });
  m.leads.mockReturnValue({ data: leadsData, isLoading: leadsLoading, refetch: m.refetch });
}

beforeEach(() => {
  m.getStages.mockResolvedValue([{ name: 'new' }]);
});
afterEach(() => { cleanup(); vi.clearAllMocks(); m.metrics.mockReset(); m.leads.mockReset(); });

describe('DashboardContent', () => {
  it('shows a skeleton while metrics load', async () => {
    setup({ metricsLoading: true });
    const { container } = render(<DashboardContent />);
    expect(container.querySelector('.animate-pulse')).not.toBeNull();
    expect(container.querySelector('[data-testid="metrics"]')).toBeNull();
    await waitFor(() => expect(m.getStages).toHaveBeenCalled());
  });

  it('shows a skeleton while leads load', async () => {
    setup({ leadsLoading: true });
    const { container } = render(<DashboardContent />);
    expect(container.querySelector('.animate-pulse')).not.toBeNull();
    await waitFor(() => expect(m.getStages).toHaveBeenCalled());
  });

  it('shows the skeleton until stages resolve, then content; refetches leads on mount', async () => {
    setup();
    const { container, findByTestId } = render(<DashboardContent />);
    expect(container.querySelector('.animate-pulse')).not.toBeNull();
    await findByTestId('metrics');
    expect(m.refetch).toHaveBeenCalled();
    expect(container.textContent).toContain('Key Metrics');
    expect(container.querySelector('[data-testid="charts"]')).not.toBeNull();
    expect(m.table.mock.calls.at(-1)![0].stages).toEqual([{ value: 'new' }]);
  });

  it('shows the error state when the metrics query errors', async () => {
    setup({ metricsError: { status: 500 } });
    const { findByText, container } = render(<DashboardContent />);
    await findByText('Failed to load');
    expect(container.querySelector('[data-testid="metrics"]')).toBeNull();
  });

  it('shows the error state when metrics data is missing', async () => {
    setup({ metricsData: null });
    const { findByText } = render(<DashboardContent />);
    await findByText('Failed to load');
  });

  it('maps at most four recent leads with normalised deposit and icon', async () => {
    setup({
      leadsData: {
        data: [
          lead(1, { depositStatus: 'PAID', stageIcon: 'ic' }),
          lead(2, { depositStatus: '' }),
          lead(3), lead(4), lead(5),
        ],
      },
    });
    const { findByTestId } = render(<DashboardContent />);
    await findByTestId('table');
    const rows = m.table.mock.calls.at(-1)![0].data;
    expect(rows).toHaveLength(4);
    expect(rows[0]).toMatchObject({ id: 'l1', avatar: 'ic', deposit: 'paid', email: 'e1@example.com' });
    expect(rows[1]).toMatchObject({ avatar: null, deposit: 'none' });
  });

  it('handles an undefined leads response as an empty list', async () => {
    setup({ leadsData: null });
    const { findByTestId } = render(<DashboardContent />);
    await findByTestId('table');
    expect(m.table.mock.calls.at(-1)![0].data).toEqual([]);
  });
});
