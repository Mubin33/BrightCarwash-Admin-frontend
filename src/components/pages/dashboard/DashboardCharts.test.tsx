// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import { DashboardCharts } from './DashboardCharts';
import { DashboardMetrics } from './DashboardMetrics';
import { MetricsRow } from './MetricsRow';
import { RecentInquiriesTable } from './RecentInquiriesTable';

const spy = vi.hoisted(() => ({ inquiries: vi.fn(), mix: vi.fn(), metric: vi.fn(), table: vi.fn() }));

vi.mock('@/components/pages/dashboard/InquiriesChart', () => ({
  InquiriesChart: (p: any) => { spy.inquiries(p); return <div data-testid="inq" />; },
}));
vi.mock('@/components/pages/dashboard/ServiceMixChart', () => ({
  ServiceMixChart: (p: any) => { spy.mix(p); return <div data-testid="mix" />; },
}));
vi.mock('@/components/ui/MetricCard', () => ({
  MetricCard: ({ data }: any) => { spy.metric(data); return <div data-testid="metric">{data.heading}</div>; },
}));
vi.mock('@/components/ui/DataTable', () => ({
  DataTable: (p: any) => { spy.table(p); return <div data-testid="dt" />; },
}));
vi.mock('@/components/ui/Icon', () => ({ Icon: () => <i /> }));
vi.mock('@/components/ui/Button', () => ({ Button: ({ children }: any) => <button>{children}</button> }));
vi.mock('next/link', () => ({ default: ({ href, children }: any) => <a href={href}>{children}</a> }));

afterEach(() => { cleanup(); vi.clearAllMocks(); });

const data = (over: any = {}) => ({
  keyMetrics: {
    totalLeads: { current: 10, percentageChange: 5 },
    newThisWeek: { current: 3, percentageChange: 0 },
    conversionSuccessRate: { current: 40, percentageChange: -2 },
    depositRevenueCollected: { current: 1200, percentageChange: -10 },
  },
  performanceTrend: [{ month: 'Jan', total: 10, converted: 4, extra: 'x' }],
  statusDistribution: [
    { stageName: 'New', count: 1, color: '#000' },
    { stageName: 'Won', count: 2, color: '#111' },
  ],
  ...over,
});

describe('DashboardCharts', () => {
  it('maps trend points and computes rounded percentage shares', () => {
    render(<DashboardCharts data={data()} />);
    expect(spy.inquiries.mock.calls[0][0].data).toEqual([{ month: 'Jan', total: 10, converted: 4 }]);
    expect(spy.mix.mock.calls[0][0].data).toEqual([
      { name: 'New', percentage: 33 },
      { name: 'Won', percentage: 67 },
    ]);
  });

  it('returns 0% shares when the total is zero (no divide by zero)', () => {
    render(<DashboardCharts data={data({ statusDistribution: [{ stageName: 'New', count: 0, color: '#000' }] })} />);
    expect(spy.mix.mock.calls[0][0].data).toEqual([{ name: 'New', percentage: 0 }]);
  });
});

describe('DashboardMetrics / MetricsRow', () => {
  it('builds four cards with up/down direction from the sign of the change', () => {
    const { getAllByTestId } = render(<DashboardMetrics data={data()} />);
    expect(getAllByTestId('metric')).toHaveLength(4);
    const cards = spy.metric.mock.calls.map((c) => c[0]);
    expect(cards.map((c: any) => [c.id, c.value, c.changePercent, c.changeDirection])).toEqual([
      ['total-leads', '10', '5%', 'up'],
      ['new-this-week', '3', '0%', 'up'],
      ['conversion-rate', '40%', '-2%', 'down'],
      ['deposit-revenue', '$1200', '-10%', 'down'],
    ]);
  });

  it('marks negative changes on the first two cards as down', () => {
    const d = data();
    d.keyMetrics.totalLeads.percentageChange = -1;
    d.keyMetrics.newThisWeek.percentageChange = -1;
    d.keyMetrics.conversionSuccessRate.percentageChange = 1;
    d.keyMetrics.depositRevenueCollected.percentageChange = 1;
    render(<DashboardMetrics data={d} />);
    expect(spy.metric.mock.calls.map((c) => c[0].changeDirection)).toEqual(['down', 'down', 'up', 'up']);
  });

  it('MetricsRow renders nothing for an empty list', () => {
    const { queryAllByTestId } = render(<MetricsRow metrics={[]} />);
    expect(queryAllByTestId('metric')).toHaveLength(0);
  });
});

describe('RecentInquiriesTable', () => {
  it('links to leads and passes row keys and columns to the table', () => {
    const { container } = render(
      <RecentInquiriesTable data={[{ id: 'r1' } as any]} stages={[]} />,
    );
    expect(container.querySelector('a')!.getAttribute('href')).toBe('/leads');
    expect(container.textContent).toContain('Recent Inquiries');
    expect(container.textContent).toContain('View all');
    const props = spy.table.mock.calls[0][0];
    expect(props.columns).toHaveLength(6);
    expect(props.rowKey({ id: 'r1' })).toBe('r1');
    expect(props.data).toEqual([{ id: 'r1' }]);
  });
});
