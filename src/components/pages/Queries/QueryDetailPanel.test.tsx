// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi, test } from 'vitest';
import { render, cleanup, fireEvent, waitFor } from '@testing-library/react';
import QueryDetailPanel from './QueryDetailPanel';

const m = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));

vi.mock('react-toastify', () => ({ toast: { success: m.success, error: m.error } }));
vi.mock('@/components/ui/FilterDropdown', () => ({
  FilterDropdown: ({ value, onChange, buttonClassName }: any) => (
    <div data-testid="status" data-value={value} data-cls={buttonClassName}>
      <button data-testid="pick" onClick={() => onChange('closed')} />
      <button data-testid="clear" onClick={() => onChange('')} />
    </div>
  ),
}));

const data = {
  id: 'q1', full_name: 'Jane Doe', email: 'jane@example.com', phone: '555-0100',
  vehicle: 'Civic', status: 'new', date: '2026-03-05T10:00:00Z', message: 'Hello there',
};

const base = () => ({ isOpen: true, onClose: vi.fn(), data, onStatusChange: vi.fn(), onSendEmail: vi.fn(), onDelete: vi.fn() });

afterEach(() => {
  cleanup(); vi.clearAllMocks();
  document.body.style.overflow = '';
});

describe('QueryDetailPanel', () => {
  it('renders nothing without data', () => {
    const { container } = render(<QueryDetailPanel {...base()} data={null} />);
    expect(container.innerHTML).toBe('');
  });

  it('shows all query details', () => {
    const { container, getByTestId } = render(<QueryDetailPanel {...base()} />);
    const t = container.textContent!;
    for (const s of ['Jane Doe', 'jane@example.com', '555-0100', 'Civic', 'Hello there', 'Query Details']) {
      expect(t).toContain(s);
    }
    expect(t).toMatch(/\d{1,2} Mar, 2026/);
    expect(getByTestId('status').getAttribute('data-value')).toBe('new');
    expect(getByTestId('status').getAttribute('data-cls')).toContain('text-[#0098E8]');
  });

  it('omits the message block when there is no message and uses a blank style for unknown status', () => {
    const { container, getByTestId } = render(
      <QueryDetailPanel {...base()} data={{ ...data, message: undefined, status: 'weird' }} />,
    );
    expect(container.textContent).not.toContain('Message');
    expect(getByTestId('status').getAttribute('data-cls')).not.toContain('text-[#');
  });

  it('locks body scroll while open and unlocks when closed/unmounted', () => {
    const { rerender, unmount } = render(<QueryDetailPanel {...base()} />);
    expect(document.body.style.overflow).toBe('hidden');
    rerender(<QueryDetailPanel {...base()} isOpen={false} />);
    expect(document.body.style.overflow).toBe('unset');
    rerender(<QueryDetailPanel {...base()} isOpen />);
    expect(document.body.style.overflow).toBe('hidden');
    unmount();
    expect(document.body.style.overflow).toBe('unset');
  });

  it('applies hidden classes when closed', () => {
    const { container } = render(<QueryDetailPanel {...base()} isOpen={false} />);
    expect(container.innerHTML).toContain('translate-x-full');
    expect(container.innerHTML).toContain('pointer-events-none');
  });

  it('closes on Escape but not on other keys', () => {
    const p = base();
    render(<QueryDetailPanel {...p} />);
    fireEvent.keyDown(document, { key: 'Enter' });
    expect(p.onClose).not.toHaveBeenCalled();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(p.onClose).toHaveBeenCalledTimes(1);
  });

  it('closes via the backdrop and the X button', () => {
    const p = base();
    const { container } = render(<QueryDetailPanel {...p} />);
    fireEvent.click(container.firstElementChild!);
    expect(p.onClose).toHaveBeenCalledTimes(1);
    const x = container.querySelector('.border-\\[\\#777980\\]') as HTMLElement;
    fireEvent.click(x);
    expect(p.onClose).toHaveBeenCalledTimes(2);
  });

  it('copies email and phone to the clipboard', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    const { container } = render(<QueryDetailPanel {...base()} />);
    const copyBtns = Array.from(container.querySelectorAll('button')).filter((b) => b.querySelector('svg') && !b.textContent);
    // [close X, copy email, copy phone]
    fireEvent.click(copyBtns[1]);
    await waitFor(() => expect(m.success).toHaveBeenCalledWith('Email copied to clipboard'));
    expect(writeText).toHaveBeenCalledWith('jane@example.com');
    fireEvent.click(copyBtns[2]);
    await waitFor(() => expect(m.success).toHaveBeenCalledWith('Phone copied to clipboard'));
    expect(writeText).toHaveBeenLastCalledWith('555-0100');
  });

  it('toasts an error when the clipboard write fails', async () => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: vi.fn().mockRejectedValue(new Error('denied')) }, configurable: true });
    const { container } = render(<QueryDetailPanel {...base()} />);
    const copyBtns = Array.from(container.querySelectorAll('button')).filter((b) => b.querySelector('svg') && !b.textContent);
    fireEvent.click(copyBtns[1]);
    await waitFor(() => expect(m.error).toHaveBeenCalledWith('Failed to copy'));
    expect(m.success).not.toHaveBeenCalled();
  });

  it('forwards status changes, defaulting an empty selection to ""', () => {
    const p = base();
    const { getByTestId } = render(<QueryDetailPanel {...p} />);
    fireEvent.click(getByTestId('pick'));
    expect(p.onStatusChange).toHaveBeenCalledWith('q1', 'closed');
    fireEvent.click(getByTestId('clear'));
    expect(p.onStatusChange).toHaveBeenLastCalledWith('q1', '');
  });

  it('Send E-mail passes the address then closes; Delete passes the id', () => {
    const p = base();
    const { getByText } = render(<QueryDetailPanel {...p} />);
    fireEvent.click(getByText('Send E-mail'));
    expect(p.onSendEmail).toHaveBeenCalledWith('jane@example.com');
    expect(p.onClose).toHaveBeenCalledTimes(1);
    fireEvent.click(getByText('Delete'));
    expect(p.onDelete).toHaveBeenCalledWith('q1');
  });

  it('tolerates missing optional callbacks', () => {
    const { getByText, getByTestId } = render(
      <QueryDetailPanel isOpen onClose={vi.fn()} data={data} />,
    );
    fireEvent.click(getByTestId('pick'));
    fireEvent.click(getByText('Send E-mail'));
    fireEvent.click(getByText('Delete'));
    expect(m.error).not.toHaveBeenCalled();
  });

  // An empty/unparsable date falls back to the raw value (as the Queries table row does) instead of crashing
  test('does not crash when the query date is empty/invalid', () => {
    const { container, unmount } = render(<QueryDetailPanel {...base()} data={{ ...data, date: '' }} />);
    expect(container.textContent).toContain('Jane Doe');
    unmount();
    const again = render(<QueryDetailPanel {...base()} data={{ ...data, date: 'not-a-date' }} />);
    expect(again.container.textContent).toContain('not-a-date');
  });
});
