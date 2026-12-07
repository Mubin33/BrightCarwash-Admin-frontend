// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, cleanup, fireEvent } from '@testing-library/react';
import { CampaignsTable } from './CampaignsTable';

const m = vi.hoisted(() => ({ cols: vi.fn(), table: vi.fn(), pager: vi.fn() }));
vi.mock('./CampaignColumns', () => ({ createCampaignColumns: (a: any) => { m.cols(a); return [{ key: 'k', header: 'K' }]; } }));
vi.mock('@/components/ui/DataTable', () => ({
  DataTable: (p: any) => { m.table(p); return <div data-testid="dt">{p.data.map((r: any) => p.rowKey(r)).join(',')}</div>; },
}));
vi.mock('@/components/ui/Pagination', () => ({
  Pagination: (p: any) => { m.pager(p); return <button data-testid="pg" onClick={() => p.onPageChange(2)} />; },
}));

const mk = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `c${i + 1}` })) as any[];
afterEach(() => { cleanup(); vi.clearAllMocks(); });

// Since #124 the server pages the campaign list: the table renders the page it is given and reports
// page changes to its parent.
describe('CampaignsTable', () => {
  it('passes handlers to the column factory', () => {
    const h = { onEdit: vi.fn(), onDelete: vi.fn(), onLaunch: vi.fn(), onStatusAction: vi.fn() };
    render(<CampaignsTable campaigns={mk(1)} currentPage={1} onPageChange={vi.fn()} {...h} deletingId="x" />);
    expect(m.cols).toHaveBeenCalledWith(h);
  });

  it('renders the server page as given and forwards page changes to the parent', () => {
    const onPageChange = vi.fn();
    const meta = { totalPages: 3, totalItems: 25, itemsPerPage: 10 } as any;
    const { getByTestId } = render(
      <CampaignsTable campaigns={mk(10)} meta={meta} currentPage={2} onPageChange={onPageChange} onEdit={vi.fn()} onDelete={vi.fn()} />,
    );
    expect(getByTestId('dt').textContent).toBe('c1,c2,c3,c4,c5,c6,c7,c8,c9,c10');
    expect(m.pager.mock.calls[0][0]).toMatchObject({ currentPage: 2, totalPages: 3, totalItems: 25, itemsPerPage: 10 });
    fireEvent.click(getByTestId('pg'));
    expect(onPageChange).toHaveBeenCalledWith(2);
  });

  it('without meta shows one page and counts the rows it has', () => {
    render(<CampaignsTable campaigns={mk(3)} currentPage={1} onPageChange={vi.fn()} onEdit={vi.fn()} onDelete={vi.fn()} />);
    expect(m.pager.mock.calls[0][0]).toMatchObject({ totalPages: 1, totalItems: 3 });
  });
});
