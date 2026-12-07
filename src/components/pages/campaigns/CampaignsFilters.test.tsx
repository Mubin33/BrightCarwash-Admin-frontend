// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, cleanup, fireEvent } from '@testing-library/react';
import { CampaignsFilters } from './CampaignsFilters';

vi.mock('@/components/ui/FilterDropdown', () => ({
  FilterDropdown: ({ options, value, onChange }: any) => (
    <div data-testid="fd" data-value={value} data-options={options.map((o: any) => o.value).join('|')}>
      <button data-testid="pick" onClick={() => onChange('DRAFT')} />
      <button data-testid="clear" onClick={() => onChange('')} />
    </div>
  ),
}));

afterEach(() => cleanup());

const props = (over: any = {}) => ({
  searchQuery: '', onSearchChange: vi.fn(), typeFilter: 'All Campaign' as const, onTypeChange: vi.fn(),
  statusFilter: 'All' as const, onStatusChange: vi.fn(), ...over,
});

describe('CampaignsFilters', () => {
  it('shows the search value and forwards typing', () => {
    const p = props({ searchQuery: 'abc' });
    const { container } = render(<CampaignsFilters {...p} />);
    const input = container.querySelector('input')!;
    expect(input.value).toBe('abc');
    fireEvent.change(input, { target: { value: 'abcd' } });
    expect(p.onSearchChange).toHaveBeenCalledWith('abcd');
  });

  it('lists all statuses; "All" maps to an empty dropdown value', () => {
    const { getByTestId } = render(<CampaignsFilters {...props()} />);
    expect(getByTestId('fd').getAttribute('data-value')).toBe('');
    // Status list as of #123/#124 (ACTIVE is gone, FAILED was added).
    expect(getByTestId('fd').getAttribute('data-options')).toBe('COMPLETED|DRAFT|FAILED|RUNNING|SCHEDULED|SUSPENDED|DELETE_BLOCKED');
  });

  it('passes a concrete status and maps selections back (empty -> All)', () => {
    const p = props({ statusFilter: 'ACTIVE' });
    const { getByTestId } = render(<CampaignsFilters {...p} />);
    expect(getByTestId('fd').getAttribute('data-value')).toBe('ACTIVE');
    fireEvent.click(getByTestId('pick'));
    expect(p.onStatusChange).toHaveBeenCalledWith('DRAFT');
    fireEvent.click(getByTestId('clear'));
    expect(p.onStatusChange).toHaveBeenLastCalledWith('All');
  });
});
