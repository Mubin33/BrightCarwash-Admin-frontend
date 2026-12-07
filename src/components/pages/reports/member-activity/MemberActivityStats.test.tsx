// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';

vi.mock('@/components/ui/MetricCard', () => ({
  MetricCard: ({ data }: { data: Record<string, string> }) => (
    <div data-testid={`m-${data.id}`} data-heading={data.heading} data-value={data.value} data-change={data.changePercent} data-dir={data.changeDirection} />
  ),
}));

import { MemberActivityStats } from './MemberActivityStats';

afterEach(cleanup);

describe('MemberActivityStats', () => {
  it('renders the three highlight metrics', () => {
    render(<MemberActivityStats data={{ activeTeamMembers: 7, avgLeadsPerMember: 3.5, mostAssignedMember: { name: 'Ann Lee', assignedCount: 12 } }} />);
    expect(screen.getByTestId('m-activeTeamMembers').dataset).toMatchObject({ heading: 'Active Team Members', value: '7', change: 'Across All Roles', dir: 'none' });
    expect(screen.getByTestId('m-avgLeadsPerMember').dataset).toMatchObject({ value: '3.5', change: 'this month', dir: 'none' });
    expect(screen.getByTestId('m-mostAssignedMember').dataset).toMatchObject({ value: 'Ann Lee', change: '12 leads', dir: 'up' });
  });

  it('shows a dash when no member name is available', () => {
    render(<MemberActivityStats data={{ activeTeamMembers: 0, avgLeadsPerMember: 0, mostAssignedMember: { name: '', assignedCount: 0 } }} />);
    expect(screen.getByTestId('m-mostAssignedMember').dataset.value).toBe('—');
    expect(screen.getByTestId('m-mostAssignedMember').dataset.change).toBe('0 leads');
  });
});
