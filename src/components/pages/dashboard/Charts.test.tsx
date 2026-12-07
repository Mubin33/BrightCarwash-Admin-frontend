// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import { InquiriesChart } from './InquiriesChart';
import { ServiceMixChart } from './ServiceMixChart';

const dyn = vi.hoisted(() => ({ opts: null as any, chart: vi.fn(), card: vi.fn() }));

vi.mock('react-apexcharts', () => ({ default: () => null }));
vi.mock('next/dynamic', () => ({
  default: (loader: () => Promise<unknown>, opts: any) => {
    dyn.opts = opts;
    void loader();
    return (p: any) => { dyn.chart(p); return <div data-testid="apex" />; };
  },
}));
vi.mock('@/components/ui/ChartCard', () => ({
  ChartCard: (p: any) => { dyn.card(p); return <div data-testid="card" />; },
}));

afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe('InquiriesChart', () => {
  it('renders series and categories from data after mount', () => {
    const { container, getByTestId } = render(
      <InquiriesChart data={[{ month: 'Jan', total: 5, converted: 2 }, { month: 'Feb', total: 7, converted: 3 }]} />,
    );
    expect(getByTestId('apex')).toBeTruthy();
    expect(container.textContent).toContain('Performance Trend');
    const props = dyn.chart.mock.calls[0][0];
    expect(props.series).toEqual([
      { name: 'Total Leads', data: [5, 7] },
      { name: 'Converted', data: [2, 3] },
    ]);
    expect(props.options.xaxis.categories).toEqual(['Jan', 'Feb']);
    expect(props.type).toBe('area');
  });

  it('exposes a loading placeholder for the lazy chart', () => {
    render(<InquiriesChart data={[]} />);
    const { container } = render(<>{dyn.opts.loading()}</>);
    expect(container.querySelector('.animate-pulse')).not.toBeNull();
    expect(dyn.opts.ssr).toBe(false);
  });
});

describe('ServiceMixChart', () => {
  const items = Array.from({ length: 6 }, (_, i) => ({ name: `S${i}`, percentage: 10 + i }));

  it('passes labels/series to the chart and builds the donut total', () => {
    render(<ServiceMixChart data={items} />);
    const p = dyn.card.mock.calls[0][0];
    expect(p.series).toEqual([10, 11, 12, 13, 14, 15]);
    expect(p.options.labels).toEqual(['S0', 'S1', 'S2', 'S3', 'S4', 'S5']);
    expect(p.type).toBe('donut');
    expect(p.options.plotOptions.pie.donut.labels.total.formatter()).toBe('75%');
    expect(p.options.responsive).toHaveLength(2);
  });

  it('renders a legend entry per item and cycles colours', () => {
    const { container } = render(<ServiceMixChart data={items} />);
    expect(container.textContent).toContain('S5');
    expect(container.textContent).toContain('15%');
    const dots = Array.from(container.querySelectorAll('span.rounded-full')) as HTMLElement[];
    expect(dots).toHaveLength(6);
    expect(dots[0].style.backgroundColor).toBe(dots[5].style.backgroundColor);
    expect(dots[0].style.backgroundColor).not.toBe(dots[1].style.backgroundColor);
  });
});
