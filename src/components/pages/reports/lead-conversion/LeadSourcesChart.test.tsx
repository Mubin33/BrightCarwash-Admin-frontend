// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';

const h = vi.hoisted(() => ({ props: [] as Record<string, unknown>[] }));

vi.mock('@/components/ui/ChartCard', () => ({
  ChartCard: (p: Record<string, unknown>) => { h.props.push(p); return <div data-testid="chart" />; },
}));

import { LeadSourcesChart } from './LeadSourcesChart';

beforeEach(() => { h.props.length = 0; });
afterEach(cleanup);

describe('LeadSourcesChart', () => {
  const data = [{ source: 'Website', count: 5 }, { source: 'Referral', count: 3 }];

  it('passes labels, series and donut type to the chart', () => {
    render(<LeadSourcesChart data={data} />);
    const p = h.props[0] as { series: number[]; type: string; height: number; options: { labels: string[] } };
    expect(p.series).toEqual([5, 3]);
    expect(p.type).toBe('donut');
    expect(p.height).toBe(320);
    expect(p.options.labels).toEqual(['Website', 'Referral']);
  });

  it('computes the donut total label from the data', () => {
    render(<LeadSourcesChart data={data} />);
    const p = h.props[0] as {
      options: { plotOptions: { pie: { donut: { labels: { total: { formatter: () => string; label: string } } } } } };
    };
    const total = p.options.plotOptions.pie.donut.labels.total;
    expect(total.label).toBe('Total Leads');
    expect(total.formatter()).toBe('8');
  });

  it('renders the legend with counts and cycles colours', () => {
    const many = Array.from({ length: 6 }, (_, i) => ({ source: `S${i}`, count: i + 1 }));
    const { container } = render(<LeadSourcesChart data={many} />);
    expect(screen.getByText('Lead Sources')).toBeTruthy();
    expect(screen.getByText('S5')).toBeTruthy();
    const dots = Array.from(container.querySelectorAll('span.rounded-full')) as HTMLElement[];
    expect(dots.length).toBe(6);
    // 6th legend item wraps around to the first colour
    expect(dots[5].style.backgroundColor).toBe(dots[0].style.backgroundColor);
    expect(dots[1].style.backgroundColor).not.toBe(dots[0].style.backgroundColor);
  });

  it('handles empty data', () => {
    render(<LeadSourcesChart data={[]} />);
    const p = h.props[0] as { series: number[]; options: { plotOptions: { pie: { donut: { labels: { total: { formatter: () => string } } } } } } };
    expect(p.series).toEqual([]);
    expect(p.options.plotOptions.pie.donut.labels.total.formatter()).toBe('0');
  });
});
