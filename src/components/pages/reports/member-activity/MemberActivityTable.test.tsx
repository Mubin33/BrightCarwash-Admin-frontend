// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';

vi.mock('@/components/ui/Pagination', () => ({
  Pagination: (p: { currentPage: number; totalPages: number; totalItems: number; itemsPerPage: number; onPageChange: (n: number) => void }) => (
    <button data-testid="pg" data-cur={p.currentPage} data-tp={p.totalPages} data-ti={p.totalItems} data-pp={p.itemsPerPage} onClick={() => p.onPageChange(2)} />
  ),
}));

import { MemberActivityTable } from './MemberActivityTable';

afterEach(cleanup);

const row = (over: Record<string, unknown> = {}) => ({
  id: 'r1', firstName: 'Ann', lastName: 'Lee', role: ['admin', 'sales'], assigned: 4,
  stageBreakdown: { Converted: 2, Contacted: 1, Lost: 0, Custom: 9 },
  ...over,
});

describe('MemberActivityTable', () => {
  it('renders member details and dynamic stage columns with colours', () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    render(<MemberActivityTable data={[row()] as any} currentPage={1} totalPages={3} totalItems={21} onPageChange={vi.fn()} />);
    expect(screen.getByText('Ann Lee')).toBeTruthy();
    expect(screen.getByText('admin, sales')).toBeTruthy();
    expect(screen.getByText('4')).toBeTruthy();
    ['Member Name', 'Role', 'Assigned', 'Converted', 'Contacted', 'Lost', 'Custom'].forEach((h) => expect(screen.getByText(h)).toBeTruthy());
    expect(screen.getByText('2').className).toContain('text-[#006F1F]');
    expect(screen.getByText('1').className).toContain('text-[#FFAF00]');
    expect(screen.getByText('0').className).toContain('text-[#FF4345]');
    expect(screen.getByText('9').className).toContain('text-[#1B1B1B]');
  });

  it('uses fallbacks for missing name, role, assigned and stage counts', () => {
    render(
      <MemberActivityTable
        data={[
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          row({ id: 'r2', firstName: '', lastName: '', role: [], assigned: undefined, stageBreakdown: { Converted: 1 } }) as any,
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          row({ id: 'r3', firstName: 'Solo', lastName: '', role: undefined, assigned: 0, stageBreakdown: undefined }) as any,
        ]}
        currentPage={1} totalPages={1} totalItems={2} onPageChange={vi.fn()}
      />,
    );
    expect(screen.getAllByText('—').length).toBe(3); // empty name, empty role, undefined role
    expect(screen.getByText('Solo')).toBeTruthy();
    // r2 assigned undefined -> 0 ; r3 assigned 0 ; r3 stage -> 0 ; total of 0s
    expect(screen.getAllByText('0').length).toBe(3);
  });

  it('renders only base columns when no row has a stage breakdown', () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    render(<MemberActivityTable data={[row({ stageBreakdown: undefined }) as any]} currentPage={1} totalPages={1} totalItems={1} onPageChange={vi.fn()} />);
    expect(document.querySelectorAll('th').length).toBe(3);
  });

  it('forwards pagination props', () => {
    const onPageChange = vi.fn();
    render(<MemberActivityTable data={[]} currentPage={2} totalPages={5} totalItems={44} onPageChange={onPageChange} />);
    const pg = screen.getByTestId('pg');
    expect([pg.dataset.cur, pg.dataset.tp, pg.dataset.ti, pg.dataset.pp]).toEqual(['2', '5', '44', '10']);
    fireEvent.click(pg);
    expect(onPageChange).toHaveBeenCalledWith(2);
  });
});
