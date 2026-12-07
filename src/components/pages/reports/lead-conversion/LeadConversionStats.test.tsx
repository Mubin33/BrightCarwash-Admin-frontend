// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';

vi.mock('@/components/ui/MetricCard', () => ({
  MetricCard: ({ data }: { data: Record<string, string> }) => (
    <div data-testid={`m-${data.id}`} data-dir={data.changeDirection} data-value={data.value} data-change={data.changePercent} data-heading={data.heading} data-vs={data.vsLabel} />
  ),
}));

import { LeadConversionStats } from './LeadConversionStats';

afterEach(cleanup);

const mk = (over: Record<string, unknown> = {}) => ({
  totalLeads: { current: 100, lastPeriod: 80, percentageChange: 25 },
  stagedLeads: { current: 20, lastPeriod: 25, percentageChange: -20 },
  stagedLeadRate: { current: 20, lastPeriod: 15, pointDifference: 5 },
  ...over,
});

const get = (id: string) => screen.getByTestId(`m-${id}`).dataset;

describe('LeadConversionStats', () => {
  it('renders three metrics with formatted values', () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    render(<LeadConversionStats summary={mk() as any} />);
    expect(get('totalLeads')).toMatchObject({ heading: 'Total Leads', value: '100', change: '25%', dir: 'up', vs: 'vs last period' });
    expect(get('converted')).toMatchObject({ heading: 'Converted', value: '20', change: '-20%', dir: 'down' });
    expect(get('conversionRate')).toMatchObject({ heading: 'Conversion Rate', value: '20%', change: '+5 pts', dir: 'up' });
  });

  it('treats zero change as up and omits plus sign for zero/negative point differences', () => {
    render(
      <LeadConversionStats
        summary={mk({
          totalLeads: { current: 1, lastPeriod: 1, percentageChange: 0 },
          stagedLeads: { current: 1, lastPeriod: 1, percentageChange: 0 },
          stagedLeadRate: { current: 3, lastPeriod: 3, pointDifference: 0 },
        }) as any}
      />,
    );
    expect(get('totalLeads').dir).toBe('up');
    expect(get('converted').dir).toBe('up');
    expect(get('conversionRate')).toMatchObject({ change: '0 pts', dir: 'up' });
  });

  it('marks a negative total-leads change as down', () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    render(<LeadConversionStats summary={mk({ totalLeads: { current: 5, lastPeriod: 10, percentageChange: -50 } }) as any} />);
    expect(get('totalLeads')).toMatchObject({ change: '-50%', dir: 'down' });
  });

  it('shows negative point difference as down', () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    render(<LeadConversionStats summary={mk({ stagedLeadRate: { current: 3, lastPeriod: 8, pointDifference: -5 } }) as any} />);
    expect(get('conversionRate')).toMatchObject({ change: '-5 pts', dir: 'down' });
  });
});
