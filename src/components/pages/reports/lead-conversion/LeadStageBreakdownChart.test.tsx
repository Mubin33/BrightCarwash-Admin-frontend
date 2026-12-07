// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';

const h = vi.hoisted(() => ({ props: [] as Record<string, unknown>[] }));

vi.mock('@/components/ui/ChartCard', () => ({
  ChartCard: (p: Record<string, unknown>) => { h.props.push(p); return <div data-testid="chart" />; },
}));

import { LeadStageBreakdownChart } from './LeadStageBreakdownChart';

beforeEach(() => { h.props.length = 0; });
afterEach(cleanup);

describe('LeadStageBreakdownChart', () => {
  it('maps stages to categories, series and known colours (default for unknown)', () => {
    render(
      <LeadStageBreakdownChart
        data={[
          { stageName: 'Converted', count: 4 },
          { stageName: 'Contacted', count: 3 },
          { stageName: 'Lost', count: 2 },
          { stageName: 'Custom', count: 1 },
        ]}
      />,
    );
    expect(screen.getByText('Lead Stage Breakdown')).toBeTruthy();
    const p = h.props[0] as { series: { name: string; data: number[] }[]; type: string; height: number; options: { xaxis: { categories: string[] }; colors: string[] } };
    expect(p.type).toBe('bar');
    expect(p.height).toBe(420);
    expect(p.series).toEqual([{ name: 'Leads', data: [4, 3, 2, 1] }]);
    expect(p.options.xaxis.categories).toEqual(['Converted', 'Contacted', 'Lost', 'Custom']);
    expect(p.options.colors).toEqual(['#0f7a3c', '#f5a623', '#f74646', '#0098E8']);
  });

  it('formats y-axis labels with thousands separators', () => {
    render(<LeadStageBreakdownChart data={[]} />);
    const p = h.props[0] as { options: { yaxis: { labels: { formatter: (v: number) => string } } } };
    expect(p.options.yaxis.labels.formatter(1234567)).toBe('1,234,567');
  });
});
