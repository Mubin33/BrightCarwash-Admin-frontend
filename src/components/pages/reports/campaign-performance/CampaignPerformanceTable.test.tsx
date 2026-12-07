// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';

vi.mock('@/components/ui/Pagination', () => ({
  Pagination: (p: { currentPage: number; totalPages: number; totalItems: number; itemsPerPage: number; onPageChange: (n: number) => void }) => (
    <button data-testid="pg" data-cur={p.currentPage} data-tp={p.totalPages} data-ti={p.totalItems} data-pp={p.itemsPerPage} onClick={() => p.onPageChange(4)} />
  ),
}));

import { CampaignPerformanceTable } from './CampaignPerformanceTable';

afterEach(cleanup);

describe('CampaignPerformanceTable', () => {
  it('renders formatted rows', () => {
    render(
      <CampaignPerformanceTable
        data={[{ rowNumber: 1, id: 'a', campaignName: 'Camp A', sent: 12345, openRate: 50, clickRate: 10 }]}
        currentPage={2} totalPages={5} totalItems={44} onPageChange={vi.fn()}
      />,
    );
    expect(screen.getByText('Camp A')).toBeTruthy();
    expect(screen.getByText((12345).toLocaleString())).toBeTruthy();
    expect(screen.getByText('50%')).toBeTruthy();
    expect(screen.getByText('10%')).toBeTruthy();
    expect(screen.getByText('1')).toBeTruthy();
    ['#', 'Campaign Name', 'Sent', 'Open Rate', 'Click Rate'].forEach((h) => expect(screen.getByText(h)).toBeTruthy());
  });

  it('passes pagination props through and forwards page changes', () => {
    const onPageChange = vi.fn();
    render(<CampaignPerformanceTable data={[]} currentPage={2} totalPages={5} totalItems={44} onPageChange={onPageChange} />);
    const pg = screen.getByTestId('pg');
    expect([pg.dataset.cur, pg.dataset.tp, pg.dataset.ti, pg.dataset.pp]).toEqual(['2', '5', '44', '10']);
    fireEvent.click(pg);
    expect(onPageChange).toHaveBeenCalledWith(4);
    expect(screen.getByText('No data available')).toBeTruthy();
  });
});
