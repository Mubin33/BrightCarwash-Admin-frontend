// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';

vi.mock('./StageFilterButton', () => ({
  StageFilterButton: (p: { color: string; label: string; visible: boolean; onToggle: () => void }) => (
    <button data-testid={`stage-${p.label}`} data-color={p.color} data-visible={String(p.visible)} onClick={p.onToggle} />
  ),
}));

import { LeadStageHeader } from './LeadStageHeader';

afterEach(cleanup);

describe('LeadStageHeader', () => {
  it('renders one filter button per stage with visibility and colour', () => {
    render(<LeadStageHeader visibility={{ converted: true, contacted: false, lost: true }} onToggleStage={vi.fn()} />);
    expect(screen.getByText('Lead stage breakdown')).toBeTruthy();
    expect(screen.getByTestId('stage-Converted').dataset).toMatchObject({ color: '#0f7a3c', visible: 'true' });
    expect(screen.getByTestId('stage-Contacted').dataset).toMatchObject({ color: '#f5a623', visible: 'false' });
    expect(screen.getByTestId('stage-Lost').dataset).toMatchObject({ color: '#f74646', visible: 'true' });
  });

  it('toggles by stage key', () => {
    const onToggleStage = vi.fn();
    render(<LeadStageHeader visibility={{ converted: true, contacted: true, lost: true }} onToggleStage={onToggleStage} />);
    fireEvent.click(screen.getByTestId('stage-Converted'));
    fireEvent.click(screen.getByTestId('stage-Contacted'));
    fireEvent.click(screen.getByTestId('stage-Lost'));
    expect(onToggleStage.mock.calls.map((c) => c[0])).toEqual(['converted', 'contacted', 'lost']);
  });
});
