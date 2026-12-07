// @vitest-environment jsdom
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { render, cleanup, fireEvent, waitFor } from '@testing-library/react';
import Queries from './Queries';

const m = vi.hoisted(() => ({
  push: vi.fn(),
  setQueryState: vi.fn(),
  queryState: { status: '', search: '', page: '1', limit: '10' } as Record<string, string>,
  quotes: { data: undefined as any, isLoading: false, refetch: vi.fn() },
  detail: { data: undefined as any },
  detailArgs: vi.fn(),
  updateStatus: vi.fn(),
  deleteQuote: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
  panel: vi.fn(),
  alwaysRenderModal: false,
  ignoreDisabled: false,
  pagination: vi.fn(),
}));

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: m.push }) }));
vi.mock('@/hooks/useParams', () => ({ useParams: () => [m.queryState, m.setQueryState] }));
vi.mock('react-toastify', () => ({ toast: { success: m.success, error: m.error } }));
vi.mock('@/services/queries.api', () => ({
  useGetQuotesQuery: () => m.quotes,
  useQueriesDetailQuery: (a: any, o: any) => { m.detailArgs(a, o); return m.detail; },
  useUpdateStatusMutation: () => [m.updateStatus],
  useDeleteQuoteMutation: () => [m.deleteQuote],
}));
vi.mock('@/components/ui/Button', () => ({
  Button: ({ children, isLoading, loadingText, ...p }: any) => {
    const domProps = Object.fromEntries(Object.entries(p).filter(([key]) => key !== 'variant'));
    return (
      <button {...domProps} disabled={m.ignoreDisabled ? undefined : p.disabled}>{isLoading ? loadingText : children}</button>
    );
  },
}));
vi.mock('@/components/ui/Modal', () => ({
  Modal: ({ isOpen, onClose, title, children }: any) =>
    isOpen || m.alwaysRenderModal ? (
      <div data-testid="modal">
        <button data-testid="modal-close" onClick={onClose} />
        {title}
        {children}
      </div>
    ) : null,
}));
vi.mock('@/components/ui/Pagination', () => ({
  Pagination: (p: any) => { m.pagination(p); return <button data-testid="page" onClick={() => p.onPageChange(3)} />; },
}));
vi.mock('@/components/ui/FilterDropdown', () => ({
  FilterDropdown: ({ label, value, onChange }: any) => (
    <div data-testid={`fd-${label}`} data-value={value}>
      <button data-testid={`fd-${label}-pick`} onClick={() => onChange('replied')} />
      <button data-testid={`fd-${label}-clear`} onClick={() => onChange('')} />
    </div>
  ),
}));
vi.mock('@/components/ui/ActionsDropdown', () => ({
  ActionsDropdown: ({ items }: any) => (
    <div data-testid="actions">
      {items.map((i: any) => (
        <button key={i.label} data-variant={i.variant} onClick={i.onClick}>{i.label}</button>
      ))}
    </div>
  ),
}));
vi.mock('@/components/ui/DataTable', () => ({
  DataTable: ({ columns, data, rowKey, className }: any) => (
    <table data-cls={className}>
      <tbody>
        {data.map((row: any) => (
          <tr key={rowKey(row)} data-row={row.id}>
            {columns.map((c: any) => (
              <td key={c.key} data-col={c.key}>{c.render ? c.render(row) : row[c.key]}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  ),
}));
vi.mock('./QueryDetailPanel', () => ({
  default: (p: any) => {
    m.panel(p);
    return (
      <div data-testid="panel" data-open={String(p.isOpen)}>
        <button data-testid="p-close" onClick={p.onClose} />
        <button data-testid="p-status" onClick={() => p.onStatusChange('q1', 'closed')} />
        <button data-testid="p-email" onClick={() => p.onSendEmail('x@example.com')} />
        <button data-testid="p-delete-q1" onClick={() => p.onDelete('q1')} />
        <button data-testid="p-delete-det" onClick={() => p.onDelete('det1')} />
        <button data-testid="p-delete-unknown" onClick={() => p.onDelete('zzz')} />
      </div>
    );
  },
}));

const item = (id: string, over: any = {}) => ({
  id, full_name: `Name ${id}`, email: `${id}@example.com`, phone: '555-0100', vehicle: 'Civic',
  status: 'new', description: null, created_at: '', updated_at: '', date: '2026-03-05T10:00:00Z', ...over,
});
const quotes = (items: any[], total = items.length) => ({ data: { items, meta: { total } } });

beforeEach(() => {
  m.queryState = { status: '', search: '', page: '1', limit: '10' };
  m.quotes.data = quotes([item('q1'), item('q2', { status: 'weird' })]);
  m.quotes.isLoading = false;
  m.detail.data = undefined;
  m.updateStatus.mockReturnValue({ unwrap: () => Promise.resolve({}) });
  m.deleteQuote.mockReturnValue({ unwrap: () => Promise.resolve({}) });
  sessionStorage.clear();
});
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.unstubAllGlobals(); m.alwaysRenderModal = false; m.ignoreDisabled = false; });

const click = (el: Element | null) => fireEvent.click(el!);
const rowAction = (c: HTMLElement, id: string, label: string) =>
  Array.from(c.querySelectorAll(`tr[data-row="${id}"] [data-testid="actions"] button`)).find((b) => b.textContent === label)!;

describe('Queries — listing', () => {
  it('renders rows with formatted dates and defaults a missing status to "new"', () => {
    m.quotes.data = quotes([item('q1'), item('q3', { status: '' })]);
    const { container } = render(<Queries />);
    expect(container.textContent).toContain('Website Queries Overview');
    expect(container.querySelector('tr[data-row="q1"]')!.textContent).toContain('Name q1');
    expect(container.querySelector('tr[data-row="q1"] [data-col="date"]')!.textContent).toMatch(/\d{1,2} Mar, 2026/);
    expect(container.querySelector('tr[data-row="q3"] [data-testid="fd-Status"]')!.getAttribute('data-value')).toBe('new');
  });

  it('falls back to the raw date text when the date is invalid, and "" when empty', () => {
    m.quotes.data = quotes([item('q1', { date: 'not-a-date' }), item('q2', { date: '' })]);
    const { container } = render(<Queries />);
    expect(container.querySelector('tr[data-row="q1"] [data-col="date"]')!.textContent).toBe('not-a-date');
    expect(container.querySelector('tr[data-row="q2"] [data-col="date"]')!.textContent).toBe('');
  });

  it('renders an empty table when there is no data', () => {
    m.quotes.data = undefined;
    const { container } = render(<Queries />);
    expect(container.querySelectorAll('tr')).toHaveLength(0);
    expect(container.querySelector('[data-testid="page"]')).toBeNull();
    expect(container.querySelector('table')!.getAttribute('data-cls')).toContain('rounded-lg');
  });

  it('shows pagination when there are multiple pages and navigates', () => {
    m.quotes.data = quotes([item('q1')], 25);
    m.quotes.isLoading = true;
    const { container } = render(<Queries />);
    const p = m.pagination.mock.calls[0][0];
    expect([p.currentPage, p.totalPages, p.totalItems, p.itemsPerPage, p.isLoading]).toEqual([1, 3, 25, 10, true]);
    expect(container.querySelector('table')!.getAttribute('data-cls')).toContain('rounded-t-lg');
    click(container.querySelector('[data-testid="page"]'));
    expect(m.setQueryState).toHaveBeenCalledWith({ page: '3' });
  });

  it('search: Enter and the button submit the term and reset to page 1; other keys do not', () => {
    const { container } = render(<Queries />);
    const input = container.querySelector('input')!;
    fireEvent.change(input, { target: { value: 'civic' } });
    fireEvent.keyDown(input, { key: 'a' });
    expect(m.setQueryState).not.toHaveBeenCalled();
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(m.setQueryState).toHaveBeenCalledWith({ search: 'civic', page: '1' });
    m.setQueryState.mockClear();
    click(container.querySelector('button[type=button]'));
    expect(m.setQueryState).toHaveBeenCalledWith({ search: 'civic', page: '1' });
  });

  it('status filter updates the query state (empty selection clears it)', () => {
    const { getByTestId } = render(<Queries />);
    click(getByTestId('fd-All Status-pick'));
    expect(m.setQueryState).toHaveBeenCalledWith({ status: 'replied', page: '1' });
    click(getByTestId('fd-All Status-clear'));
    expect(m.setQueryState).toHaveBeenLastCalledWith({ status: '', page: '1' });
  });
});

describe('Queries — status updates', () => {
  it('updates a row status and refetches', async () => {
    const { container } = render(<Queries />);
    click(container.querySelector('tr[data-row="q1"] [data-testid="fd-Status-pick"]'));
    await waitFor(() => expect(m.success).toHaveBeenCalledWith('Query status updated successfully'));
    expect(m.updateStatus).toHaveBeenCalledWith({ id: 'q1', status: 'replied' });
    expect(m.quotes.refetch).toHaveBeenCalled();
  });

  it('sends an empty status when the dropdown is cleared', async () => {
    const { container } = render(<Queries />);
    click(container.querySelector('tr[data-row="q1"] [data-testid="fd-Status-clear"]'));
    await waitFor(() => expect(m.updateStatus).toHaveBeenCalledWith({ id: 'q1', status: '' }));
  });

  it.each([
    [{ data: 'Server text', message: 'm' }, 'Server text'],
    [{ message: 'Net down' }, 'Net down'],
    [{}, 'Failed to update query status'],
  ])('toasts failure %j', async (err, expected) => {
    m.updateStatus.mockReturnValue({ unwrap: () => Promise.reject(err) });
    const { getByTestId } = render(<Queries />);
    click(getByTestId('p-status'));
    await waitFor(() => expect(m.error).toHaveBeenCalledWith(expected));
    expect(m.quotes.refetch).not.toHaveBeenCalled();
  });
});

describe('Queries — details panel and email', () => {
  it('opens the panel for the selected id and loads its detail; Send email action opens it too', () => {
    const { container, getByTestId } = render(<Queries />);
    expect(getByTestId('panel').getAttribute('data-open')).toBe('false');
    expect(m.detailArgs.mock.calls.at(-1)).toEqual([{ id: '' }, { skip: true }]);
    click(rowAction(container, 'q1', 'View Details'));
    expect(getByTestId('panel').getAttribute('data-open')).toBe('true');
    expect(m.detailArgs.mock.calls.at(-1)).toEqual([{ id: 'q1' }, { skip: false }]);
    expect(m.quotes.refetch).toHaveBeenCalled();
    click(getByTestId('p-close'));
    expect(getByTestId('panel').getAttribute('data-open')).toBe('false');
    click(rowAction(container, 'q2', 'Send email'));
    expect(getByTestId('panel').getAttribute('data-open')).toBe('true');
    expect(m.detailArgs.mock.calls.at(-1)).toEqual([{ id: 'q2' }, { skip: false }]);
  });

  it('passes loaded detail (or null) to the panel', () => {
    m.detail.data = { data: { id: 'q1' } };
    render(<Queries />);
    expect(m.panel.mock.calls.at(-1)![0].data).toEqual({ id: 'q1' });
    cleanup();
    m.detail.data = undefined;
    render(<Queries />);
    expect(m.panel.mock.calls.at(-1)![0].data).toBeNull();
  });

  it('send-email stores the recipient and routes to compose', () => {
    const { getByTestId } = render(<Queries />);
    click(getByTestId('p-email'));
    expect(sessionStorage.getItem('compose_email_recipient')).toBe('x@example.com');
    expect(m.push).toHaveBeenCalledWith('/marketing/email-list/create');
  });
});

describe('Queries — delete flow', () => {
  it('row action opens a confirmation with the item summary; cancel closes it', () => {
    const { container, getByText, queryByTestId } = render(<Queries />);
    expect(rowAction(container, 'q1', 'Delete query').getAttribute('data-variant')).toBe('danger');
    click(rowAction(container, 'q1', 'Delete query'));
    const modal = queryByTestId('modal')!;
    expect(modal.textContent).toContain('Name q1');
    expect(modal.textContent).toContain('Civic');
    expect(modal.textContent).toContain('q1@example.com');
    expect(modal.textContent).toContain('555-0100');
    expect(modal.textContent).toMatch(/\d{1,2} Mar, 2026/);
    click(getByText('Cancel'));
    expect(queryByTestId('modal')).toBeNull();
  });

  it('modal summary tolerates missing fields and invalid dates', () => {
    m.quotes.data = quotes([item('q1', { full_name: '', vehicle: '', email: '', phone: '', date: 'bad-date' })]);
    const { container, queryByTestId } = render(<Queries />);
    click(rowAction(container, 'q1', 'Delete query'));
    const t = queryByTestId('modal')!.textContent!;
    expect(t).toContain('Unnamed');
    expect(t).not.toContain('Email:');
    expect(t).not.toContain('Phone:');
    expect(t).toContain('bad-date');
  });

  it('modal summary hides the date when empty', () => {
    m.quotes.data = quotes([item('q1', { date: '' })]);
    const { container, queryByTestId } = render(<Queries />);
    click(rowAction(container, 'q1', 'Delete query'));
    expect(queryByTestId('modal')!.textContent).not.toContain('Date:');
  });

  it('resolves a delete request by id from the list, from loaded detail, or a placeholder', () => {
    m.detail.data = { data: { id: 'det1', full_name: 'Detail Person', email: 'd@example.com', phone: '1', vehicle: 'V', status: 'new', date: '2026-01-01T00:00:00Z' } };
    const { getByTestId, queryByTestId } = render(<Queries />);
    click(getByTestId('p-delete-q1'));
    expect(queryByTestId('modal')!.textContent).toContain('Name q1');
    click(getByTestId('modal-close'));
    expect(queryByTestId('modal')).toBeNull();

    click(getByTestId('p-delete-det'));
    expect(queryByTestId('modal')!.textContent).toContain('Detail Person');
    click(getByTestId('modal-close'));

    click(getByTestId('p-delete-unknown'));
    expect(queryByTestId('modal')!.textContent).toContain('Query');
    expect(queryByTestId('modal')!.textContent).not.toContain('Name q1');
  });

  it('deleting a different query than the open panel keeps the panel open', async () => {
    const { container, getByTestId, getByText, queryByTestId } = render(<Queries />);
    click(rowAction(container, 'q1', 'View Details'));
    click(rowAction(container, 'q2', 'Delete query'));
    click(getByText('Delete Query', { selector: 'button' }));
    await waitFor(() => expect(m.success).toHaveBeenCalledWith('Query deleted successfully'));
    expect(m.deleteQuote).toHaveBeenCalledWith({ id: 'q2' });
    expect(getByTestId('panel').getAttribute('data-open')).toBe('true');
    expect(queryByTestId('modal')).toBeNull();
    expect(m.quotes.refetch).toHaveBeenCalled();
  });

  it('deleting the query shown in the panel closes the panel', async () => {
    const { container, getByTestId, getByText } = render(<Queries />);
    click(rowAction(container, 'q1', 'View Details'));
    click(rowAction(container, 'q1', 'Delete query'));
    click(getByText('Delete Query', { selector: 'button' }));
    await waitFor(() => expect(m.deleteQuote).toHaveBeenCalledWith({ id: 'q1' }));
    await waitFor(() => expect(getByTestId('panel').getAttribute('data-open')).toBe('false'));
    expect(m.detailArgs.mock.calls.at(-1)).toEqual([{ id: '' }, { skip: true }]);
  });

  it('keeps the modal open and toasts when deletion fails', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    m.deleteQuote.mockReturnValue({ unwrap: () => Promise.reject(new Error('boom')) });
    const { container, getByText, queryByTestId } = render(<Queries />);
    click(rowAction(container, 'q1', 'Delete query'));
    click(getByText('Delete Query', { selector: 'button' }));
    await waitFor(() => expect(m.error).toHaveBeenCalledWith('Failed to delete query. Please try again.'));
    expect(queryByTestId('modal')).not.toBeNull();
    expect(m.success).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it('cannot be dismissed while a deletion is in flight', async () => {
    let resolve!: () => void;
    m.deleteQuote.mockReturnValue({ unwrap: () => new Promise<void>((r) => { resolve = r; }) });
    const { container, getByText, getByTestId, queryByTestId } = render(<Queries />);
    click(rowAction(container, 'q1', 'Delete query'));
    click(getByText('Delete Query', { selector: 'button' }));
    await waitFor(() => expect(getByText('Deleting...')).toBeTruthy());
    click(getByText('Cancel'));
    click(getByTestId('modal-close'));
    expect(queryByTestId('modal')).not.toBeNull();
    resolve();
    await waitFor(() => expect(queryByTestId('modal')).toBeNull());
  });
});

describe('Queries — defensive guards', () => {
  it('confirming a delete with nothing selected does nothing', () => {
    m.alwaysRenderModal = true;
    const { getByText } = render(<Queries />);
    click(getByText('Delete Query', { selector: 'button' }));
    expect(m.deleteQuote).not.toHaveBeenCalled();
    expect(m.error).not.toHaveBeenCalled();
  });

  it('Cancel is a no-op while a deletion is in flight even if the click gets through', async () => {
    m.ignoreDisabled = true;
    m.deleteQuote.mockReturnValue({ unwrap: () => new Promise(() => {}) });
    const { container, getByText, queryByTestId } = render(<Queries />);
    click(rowAction(container, 'q1', 'Delete query'));
    click(getByText('Delete Query', { selector: 'button' }));
    await waitFor(() => expect(getByText('Deleting...')).toBeTruthy());
    click(getByText('Cancel'));
    expect(queryByTestId('modal')).not.toBeNull();
  });

  it('send-email still routes when sessionStorage/window is unavailable', () => {
    render(<Queries />);
    const { onSendEmail } = m.panel.mock.calls.at(-1)![0];
    // Restore window straight away: React itself reads window.event, so leaving it undefined breaks the
    // next render or cleanup.
    vi.stubGlobal('window', undefined);
    try {
      onSendEmail('x@example.com');
    } finally {
      vi.unstubAllGlobals();
    }
    expect(sessionStorage.getItem('compose_email_recipient')).toBeNull();
    expect(m.push).toHaveBeenCalledWith('/marketing/email-list/create');
  });
});
