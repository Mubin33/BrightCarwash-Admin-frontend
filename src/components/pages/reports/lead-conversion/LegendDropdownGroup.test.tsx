// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';

vi.mock('@/components/ui/FilterDropdown', () => ({
  FilterDropdown: (p: { label: string; value: string; options: { value: string; label: string }[]; onChange: (v: string | undefined) => void }) => (
    <div data-testid={`dd-${p.label}`} data-value={p.value} data-opts={p.options.map((o) => `${o.value}:${o.label}`).join('|')}>
      <button onClick={() => p.onChange('x')}>set-{p.label}</button>
      <button onClick={() => p.onChange(undefined)}>undef-{p.label}</button>
    </div>
  ),
}));

import { LegendDropdownGroup } from './LegendDropdownGroup';

afterEach(cleanup);

const stages = [
  { name: 'Converted', color: '#0f0', label: 'Conv' },
  { name: 'Lost', color: '#f00', label: 'Lost' },
];

describe('LegendDropdownGroup', () => {
  it('reflects visible stages as dropdown values', () => {
    render(<LegendDropdownGroup stages={stages} visibleStages={['Converted']} onToggle={vi.fn()} />);
    expect(screen.getByTestId('dd-Conv').dataset.value).toBe('Converted');
    expect(screen.getByTestId('dd-Lost').dataset.value).toBe('');
    expect(screen.getByTestId('dd-Conv').dataset.opts).toBe('Converted:Show|:Hide');
  });

  it('toggles the stage when a value is chosen', () => {
    const onToggle = vi.fn();
    render(<LegendDropdownGroup stages={stages} visibleStages={[]} onToggle={onToggle} />);
    fireEvent.click(screen.getByText('set-Lost'));
    expect(onToggle).toHaveBeenCalledWith('Lost');
  });

  it('does not toggle when the value is undefined', () => {
    const onToggle = vi.fn();
    render(<LegendDropdownGroup stages={stages} visibleStages={[]} onToggle={onToggle} />);
    fireEvent.click(screen.getByText('undef-Lost'));
    expect(onToggle).not.toHaveBeenCalled();
  });
});
