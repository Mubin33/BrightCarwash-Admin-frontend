// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, act } from '@testing-library/react';

vi.mock('@/hooks/usePermission', () => ({ usePermission: () => true }));

import { ReportTabSwitcher } from './ReportTabSwitcher';

beforeEach(() => {
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => { cb(0); return 1; });
  vi.stubGlobal('cancelAnimationFrame', vi.fn());
  Object.defineProperty(HTMLElement.prototype, 'offsetLeft', { configurable: true, get: () => 12 });
  Object.defineProperty(HTMLElement.prototype, 'offsetWidth', { configurable: true, get: () => 80 });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  // @ts-expect-error restore jsdom default (no layout)
  delete HTMLElement.prototype.offsetLeft;
  // @ts-expect-error restore jsdom default (no layout)
  delete HTMLElement.prototype.offsetWidth;
});

const tabs = [{ value: 'a', label: 'Tab A' }, { value: 'b', label: 'Tab B' }];
const slider = (c: HTMLElement) => c.querySelector('div.absolute') as HTMLElement;

describe('ReportTabSwitcher', () => {
  it('renders the default tabs when none are provided', () => {
    render(<ReportTabSwitcher activeTab="lead-conversion" onChange={vi.fn()} />);
    ['Lead Conversion', 'Campaign Performance', 'Member Activity'].forEach((t) => expect(screen.getByText(t)).toBeTruthy());
  });

  it('renders nothing for an empty tab list', () => {
    const { container } = render(<ReportTabSwitcher tabs={[]} activeTab="" onChange={vi.fn()} />);
    expect(container.firstChild).toBeNull();
  });

  it('calls onChange with the clicked tab value', () => {
    const onChange = vi.fn();
    render(<ReportTabSwitcher tabs={tabs} activeTab="a" onChange={onChange} />);
    fireEvent.click(screen.getByText('Tab B'));
    expect(onChange).toHaveBeenCalledWith('b');
  });

  it('highlights the active tab text', () => {
    render(<ReportTabSwitcher tabs={tabs} activeTab="b" onChange={vi.fn()} />);
    expect(screen.getByText('Tab B').className).toContain('text-white');
    expect(screen.getByText('Tab A').className).toContain('text-[#1B1B1B]');
  });

  it('positions the slider under the active tab', () => {
    const { container } = render(<ReportTabSwitcher tabs={tabs} activeTab="a" onChange={vi.fn()} />);
    const s = slider(container);
    expect(s.style.left).toBe('12px');
    expect(s.style.width).toBe('80px');
    expect(s.style.opacity).toBe('1');
  });

  it('hides the slider when the active tab is not in the list', () => {
    const { container } = render(<ReportTabSwitcher tabs={tabs} activeTab="zzz" onChange={vi.fn()} />);
    expect(slider(container).style.opacity).toBe('0');
  });

  it('cancels the pending animation frame on unmount', () => {
    const { unmount } = render(<ReportTabSwitcher tabs={tabs} activeTab="a" onChange={vi.fn()} />);
    act(() => unmount());
    expect(cancelAnimationFrame).toHaveBeenCalledWith(1);
  });
});
