// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';

vi.mock('@/hooks/usePermission', () => ({ usePermission: () => true }));

import { StageFilterButton } from './StageFilterButton';

afterEach(cleanup);

describe('StageFilterButton', () => {
  it('is closed initially and shows the label', () => {
    render(<StageFilterButton color="#f00" label="Lost" visible onToggle={vi.fn()} />);
    expect(screen.getByText('Lost')).toBeTruthy();
    expect(screen.queryByText('Hide series')).toBeNull();
  });

  it('opens the menu with "Hide series" when visible, and toggles + closes', () => {
    const onToggle = vi.fn();
    render(<StageFilterButton color="#f00" label="Lost" visible onToggle={onToggle} />);
    fireEvent.click(screen.getByText('Lost'));
    fireEvent.click(screen.getByText('Hide series'));
    expect(onToggle).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Hide series')).toBeNull();
  });

  it('shows "Show series" and dimmed styling when hidden', () => {
    const { container } = render(<StageFilterButton color="#f00" label="Lost" visible={false} onToggle={vi.fn()} />);
    expect(screen.getByText('Lost').className).toContain('text-muted');
    expect((container.querySelector('span.rounded-full') as HTMLElement).style.opacity).toBe('0.3');
    fireEvent.click(screen.getByText('Lost'));
    expect(screen.getByText('Show series')).toBeTruthy();
  });

  it('uses full opacity and default text class when visible', () => {
    const { container } = render(<StageFilterButton color="#f00" label="Lost" visible onToggle={vi.fn()} />);
    expect((container.querySelector('span.rounded-full') as HTMLElement).style.opacity).toBe('1');
    expect(screen.getByText('Lost').className).not.toContain('text-muted');
  });

  it('closes on outside mousedown but not on inside mousedown', () => {
    render(<StageFilterButton color="#f00" label="Lost" visible onToggle={vi.fn()} />);
    fireEvent.click(screen.getByText('Lost'));
    fireEvent.mouseDown(screen.getByText('Hide series'));
    expect(screen.queryByText('Hide series')).not.toBeNull();
    fireEvent.mouseDown(document.body);
    expect(screen.queryByText('Hide series')).toBeNull();
  });

  it('toggles the menu closed on second click', () => {
    render(<StageFilterButton color="#f00" label="Lost" visible onToggle={vi.fn()} />);
    fireEvent.click(screen.getByText('Lost'));
    fireEvent.click(screen.getByText('Lost'));
    expect(screen.queryByText('Hide series')).toBeNull();
  });
});
