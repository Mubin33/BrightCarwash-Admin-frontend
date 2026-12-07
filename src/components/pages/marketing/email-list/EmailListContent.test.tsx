// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';

const h = vi.hoisted(() => ({
  hook: {} as Record<string, unknown>,
  handleDelete: vi.fn(),
  setSearch: vi.fn(),
  setPage: vi.fn(),
}));

vi.mock('@/hooks/usePermission', () => ({ usePermission: () => true }));
vi.mock('@/hooks/useEmailList', () => ({ useEmailList: () => h.hook }));
vi.mock('@/components/ui/Modal', () => ({
  Modal: ({ isOpen, onClose, title, children }: { isOpen: boolean; onClose: () => void; title: React.ReactNode; children: React.ReactNode }) =>
    isOpen ? (
      <div role="dialog">
        <div>{title}</div>
        <button onClick={onClose}>close-modal</button>
        {children}
      </div>
    ) : null,
}));
vi.mock('./EmailListHeader', () => ({
  EmailListHeader: (p: { search: string; onSearchChange: (v: string) => void }) => (
    <button data-testid="header" data-search={p.search} onClick={() => p.onSearchChange('q')} />
  ),
}));
vi.mock('./EmailListSkeleton', () => ({ EmailListSkeleton: () => <div data-testid="skeleton" /> }));
vi.mock('./EmailListTable', () => ({
  EmailListTable: (p: { logs: { id: string }[]; page: number; isLoading: boolean; onPageChange: (n: number) => void; onDelete: (l: unknown) => void }) => (
    <div data-testid="table" data-page={p.page} data-loading={String(p.isLoading)}>
      <button onClick={() => p.onPageChange(4)}>page</button>
      {p.logs.map((l) => <button key={l.id} onClick={() => p.onDelete(l)}>del-{l.id}</button>)}
    </div>
  ),
}));

import { EmailListContent } from './EmailListContent';

const logA = { id: 'abcdef1234', subject: 'Subj A', to: 'a@example.com' };
const logB = { id: 'bbbbbbbb99', subject: 'Subj B', to: '' };

beforeEach(() => {
  vi.clearAllMocks();
  h.hook = {
    logs: [logA, logB], meta: {}, isLoading: false, isFetching: true, search: 's',
    setSearch: h.setSearch, page: 2, setPage: h.setPage, handleDelete: h.handleDelete,
  };
  h.handleDelete.mockResolvedValue(undefined);
});
afterEach(cleanup);

describe('EmailListContent', () => {
  it('renders the skeleton while loading', () => {
    h.hook.isLoading = true;
    render(<EmailListContent />);
    expect(screen.getByTestId('skeleton')).toBeTruthy();
    expect(screen.queryByTestId('table')).toBeNull();
  });

  it('wires header, table, search and paging', () => {
    render(<EmailListContent />);
    expect(screen.getByTestId('header').dataset.search).toBe('s');
    expect(screen.getByTestId('table').dataset).toMatchObject({ page: '2', loading: 'true' });
    fireEvent.click(screen.getByTestId('header'));
    fireEvent.click(screen.getByText('page'));
    expect(h.setSearch).toHaveBeenCalledWith('q');
    expect(h.setPage).toHaveBeenCalledWith(4);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('opens the delete confirmation with log details (and recipient when present)', () => {
    render(<EmailListContent />);
    fireEvent.click(screen.getByText('del-abcdef1234'));
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(screen.getByText('Delete Email Log')).toBeTruthy();
    expect(screen.getByText('ABCDEF12')).toBeTruthy();
    expect(screen.getByText('Subj A')).toBeTruthy();
    expect(screen.getByText('To: a@example.com')).toBeTruthy();
  });

  it('omits the recipient line when the log has no recipient', () => {
    render(<EmailListContent />);
    fireEvent.click(screen.getByText('del-bbbbbbbb99'));
    expect(screen.queryByText(/^To:/)).toBeNull();
  });

  it('cancels without deleting', () => {
    render(<EmailListContent />);
    fireEvent.click(screen.getByText('del-abcdef1234'));
    fireEvent.click(screen.getByText('Cancel'));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(h.handleDelete).not.toHaveBeenCalled();
  });

  it('closes via the modal close handler when not deleting', () => {
    render(<EmailListContent />);
    fireEvent.click(screen.getByText('del-abcdef1234'));
    fireEvent.click(screen.getByText('close-modal'));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('deletes the selected log then closes the dialog', async () => {
    render(<EmailListContent />);
    fireEvent.click(screen.getByText('del-abcdef1234'));
    fireEvent.click(screen.getByText('Delete Log'));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(h.handleDelete).toHaveBeenCalledWith(logA);
  });

  // useEmailList.handleDelete catches its own errors (and toasts), so it always resolves. A rejecting mock
  // left an unhandled rejection behind and described a path the app cannot take.
  it('prevents closing while a delete is in flight, then closes when it settles', async () => {
    let resolve!: () => void;
    h.handleDelete.mockReturnValue(new Promise<void>((r) => { resolve = r; }));
    render(<EmailListContent />);
    fireEvent.click(screen.getByText('del-abcdef1234'));
    fireEvent.click(screen.getByText('Delete Log'));
    await waitFor(() => expect(screen.getByText('Deleting...')).toBeTruthy());
    fireEvent.click(screen.getByText('close-modal'));
    expect(screen.getByRole('dialog')).toBeTruthy();
    resolve();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });
});
