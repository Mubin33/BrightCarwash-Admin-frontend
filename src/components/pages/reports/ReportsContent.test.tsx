// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';

const h = vi.hoisted(() => ({
  perms: { 'report:stage': true, 'report:campaign': true, 'report:member': true } as Record<string, boolean>,
  state: { tab: 'lead-conversion', period: 'last30days' },
  setTab: vi.fn(),
  setPeriod: vi.fn(),
  rangeArgs: [] as unknown[],
}));

vi.mock('@/hooks/usePermission', () => ({ usePermission: (p: string) => h.perms[p] ?? false }));
vi.mock('@/hooks/useReportState', () => ({
  useReportState: () => ({ ...h.state, setTab: h.setTab, setPeriod: h.setPeriod }),
}));
vi.mock('@/lib/date-utils', () => ({
  getBusinessReportDateRange: (p: string) => { h.rangeArgs.push(p); return { startDate: `s-${p}`, endDate: `e-${p}` }; },
}));
vi.mock('@/components/ui/FilterDropdown', () => ({
  FilterDropdown: (p: { options: { value: string; label: string }[]; value: string; onChange: (v: string) => void }) => (
    <div data-testid="period" data-value={p.value} data-opts={p.options.map((o) => o.value).join(',')}>
      <button onClick={() => p.onChange('thisYear')}>pick-period</button>
    </div>
  ),
}));
vi.mock('./lead-conversion/ReportTabSwitcher', () => ({
  ReportTabSwitcher: (p: { tabs: { value: string }[]; activeTab: string; onChange: (t: string) => void }) => (
    <div data-testid="switcher" data-tabs={p.tabs.map((t) => t.value).join(',')} data-active={p.activeTab}>
      <button onClick={() => p.onChange('member-activity')}>switch</button>
    </div>
  ),
}));
vi.mock('./lead-conversion/LeadConversionContent', () => ({
  LeadConversionContent: (p: { startDate: string; endDate: string }) => <div data-testid="lead">{p.startDate}|{p.endDate}</div>,
}));
vi.mock('./campaign-performance/CampaignPerformanceContent', () => ({
  CampaignPerformanceContent: () => <div data-testid="campaign" />,
}));
vi.mock('./member-activity/MemberActivityContent', () => ({
  MemberActivityContent: () => <div data-testid="member" />,
}));

import { ReportsContent, PERIOD_OPTIONS } from './ReportsContent';

beforeEach(() => {
  vi.clearAllMocks();
  h.perms = { 'report:stage': true, 'report:campaign': true, 'report:member': true };
  h.state = { tab: 'lead-conversion', period: 'last30days' };
  h.rangeArgs.length = 0;
});
afterEach(cleanup);

describe('ReportsContent', () => {
  it('exposes the period options', () => {
    expect(PERIOD_OPTIONS.map((o) => o.value)).toEqual(['last30days', 'thisMonth', 'last6months', 'thisYear']);
  });

  it('renders all tabs and the lead conversion panel with the computed date range', () => {
    render(<ReportsContent />);
    expect(screen.getByTestId('switcher').dataset.tabs).toBe('lead-conversion,campaign-performance,member-activity');
    expect(screen.getByTestId('lead').textContent).toBe('s-last30days|e-last30days');
    expect(screen.queryByTestId('campaign')).toBeNull();
    expect(screen.queryByTestId('member')).toBeNull();
    expect(h.setTab).not.toHaveBeenCalled();
  });

  it('shows the campaign panel for the campaign tab', () => {
    h.state.tab = 'campaign-performance';
    render(<ReportsContent />);
    expect(screen.getByTestId('campaign')).toBeTruthy();
    expect(screen.queryByTestId('lead')).toBeNull();
  });

  it('shows the member panel for the member tab', () => {
    h.state.tab = 'member-activity';
    render(<ReportsContent />);
    expect(screen.getByTestId('member')).toBeTruthy();
  });

  it('forwards tab and period changes', () => {
    render(<ReportsContent />);
    fireEvent.click(screen.getByText('switch'));
    fireEvent.click(screen.getByText('pick-period'));
    expect(h.setTab).toHaveBeenCalledWith('member-activity');
    expect(h.setPeriod).toHaveBeenCalledWith('thisYear');
  });

  it('only lists tabs the user has permission for', () => {
    h.perms = { 'report:stage': false, 'report:campaign': true, 'report:member': false };
    h.state.tab = 'campaign-performance';
    render(<ReportsContent />);
    expect(screen.getByTestId('switcher').dataset.tabs).toBe('campaign-performance');
  });

  it('redirects (replace) to the first allowed tab when the current tab is not permitted', () => {
    h.perms = { 'report:stage': false, 'report:campaign': false, 'report:member': true };
    h.state.tab = 'lead-conversion';
    render(<ReportsContent />);
    expect(h.setTab).toHaveBeenCalledWith('member-activity', true);
    expect(screen.getByTestId('switcher').dataset.active).toBe('member-activity');
    expect(screen.queryByTestId('lead')).toBeNull();
    expect(screen.getByTestId('member')).toBeTruthy();
  });

  it('renders no panel and does not redirect when the user has no report permission', () => {
    h.perms = {};
    render(<ReportsContent />);
    expect(screen.getByTestId('switcher').dataset.active).toBe('');
    expect(screen.queryByTestId('lead')).toBeNull();
    expect(screen.queryByTestId('campaign')).toBeNull();
    expect(screen.queryByTestId('member')).toBeNull();
    expect(h.setTab).not.toHaveBeenCalled();
  });

  it('recomputes the date range from the selected period', () => {
    h.state.period = 'thisMonth';
    render(<ReportsContent />);
    expect(h.rangeArgs).toContain('thisMonth');
    expect(screen.getByTestId('lead').textContent).toBe('s-thisMonth|e-thisMonth');
  });
});
