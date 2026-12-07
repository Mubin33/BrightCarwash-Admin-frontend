// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, cleanup, fireEvent } from '@testing-library/react';
import { ActivityLogHeader } from './ActivityLogHeader';

vi.mock('@/components/ui/Button', () => ({
  Button: ({ children, onClick, isLoading, loadingText }: any) => (
    <button data-testid="refresh" onClick={onClick} data-loading={String(!!isLoading)} data-lt={loadingText}>
      {children}
    </button>
  ),
}));
vi.mock('@/components/ui/FilterDropdown', () => ({
  FilterDropdown: ({ label, options, value, onChange }: any) => (
    <div data-testid={`dd-${label}`} data-value={value} data-options={options.map((o: any) => o.value).join('|')}>
      <button data-testid={`pick-${label}`} onClick={() => onChange('picked')} />
      <button data-testid={`clear-${label}`} onClick={() => onChange('')} />
    </div>
  ),
}));

function makeFilters(over: Record<string, unknown> = {}) {
  return {
    search: '',
    action: 'All types',
    timeRange: 'All Time',
    ACTION_OPTIONS: ['All types', 'create', 'delete'],
    TIME_OPTIONS: ['All Time', 'Today'],
    setSearch: vi.fn(),
    setAction: vi.fn(),
    setTimeRange: vi.fn(),
    resetFilters: vi.fn(),
    ...over,
  } as any;
}

afterEach(() => cleanup());

describe('ActivityLogHeader', () => {
  it('hides reset/clear when unfiltered and strips the default option from dropdowns', () => {
    const { container, getByTestId } = render(
      <ActivityLogHeader filters={makeFilters()} onRefresh={vi.fn()} />,
    );
    expect(container.textContent).not.toContain('Reset filters');
    expect(container.querySelector('button[title="Clear search"]')).toBeNull();
    expect(getByTestId('dd-All types').getAttribute('data-options')).toBe('create|delete');
    expect(getByTestId('dd-All types').getAttribute('data-value')).toBe('');
    expect(getByTestId('dd-All Time').getAttribute('data-options')).toBe('Today');
  });

  it('forwards search typing and clear', () => {
    const filters = makeFilters({ search: 'abc' });
    const { container } = render(<ActivityLogHeader filters={filters} onRefresh={vi.fn()} />);
    const input = container.querySelector('input')!;
    fireEvent.change(input, { target: { value: 'xyz' } });
    expect(filters.setSearch).toHaveBeenCalledWith('xyz');
    fireEvent.click(container.querySelector('button[title="Clear search"]')!);
    expect(filters.setSearch).toHaveBeenLastCalledWith('');
  });

  it('maps dropdown selections and empty selections back to defaults', () => {
    const filters = makeFilters({ action: 'create', timeRange: 'Today' });
    const { getByTestId } = render(<ActivityLogHeader filters={filters} onRefresh={vi.fn()} />);
    expect(getByTestId('dd-All types').getAttribute('data-value')).toBe('create');
    expect(getByTestId('dd-All Time').getAttribute('data-value')).toBe('Today');
    fireEvent.click(getByTestId('pick-All types'));
    expect(filters.setAction).toHaveBeenCalledWith('picked');
    fireEvent.click(getByTestId('clear-All types'));
    expect(filters.setAction).toHaveBeenLastCalledWith('All types');
    fireEvent.click(getByTestId('pick-All Time'));
    expect(filters.setTimeRange).toHaveBeenCalledWith('picked');
    fireEvent.click(getByTestId('clear-All Time'));
    expect(filters.setTimeRange).toHaveBeenLastCalledWith('All Time');
  });

  it.each([
    [{ search: 'q' }],
    [{ action: 'create' }],
    [{ timeRange: 'Today' }],
  ])('shows reset button when filtered (%j) and calls resetFilters', (over) => {
    const filters = makeFilters(over);
    const { getByText } = render(<ActivityLogHeader filters={filters} onRefresh={vi.fn()} />);
    fireEvent.click(getByText('Reset filters'));
    expect(filters.resetFilters).toHaveBeenCalledTimes(1);
  });

  it('refresh button triggers onRefresh and reflects loading state', () => {
    const onRefresh = vi.fn();
    const { getByTestId } = render(
      <ActivityLogHeader filters={makeFilters()} onRefresh={onRefresh} isRefreshing />,
    );
    const btn = getByTestId('refresh');
    expect(btn.getAttribute('data-loading')).toBe('true');
    expect(btn.getAttribute('data-lt')).toBe('Refreshing...');
    fireEvent.click(btn);
    expect(onRefresh).toHaveBeenCalledTimes(1);
  });
});
