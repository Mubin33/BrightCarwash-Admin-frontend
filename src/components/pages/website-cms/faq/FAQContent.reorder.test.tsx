// @vitest-environment jsdom
// A-34 (#226): reordering renumbers the list shown. A searched, filtered or capped view is not the whole
// list, so dragging must be off there or the hidden FAQs would be renumbered over.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';

const h = vi.hoisted(() => ({
  faqs: [] as { id: string; display_order: number }[],
  reorder: vi.fn(),
  onDragEnd: null as null | ((r: unknown) => Promise<void>),
  query: vi.fn(),
}));

vi.mock('react-toastify', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('@/hooks/usePermission', () => ({ usePermission: () => true }));
vi.mock('@/components/ui/Icon', () => ({ Icon: () => null }));
vi.mock('@/components/ui/FilterDropdown', () => ({
  FilterDropdown: ({ label, options, onChange }: { label: string; options: { value: string; label: string }[]; onChange: (v: string) => void }) => (
    <select aria-label={label} onChange={(e) => onChange(e.target.value)}>
      <option value="" />
      {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  ),
}));
vi.mock('./FAQModal', () => ({ FAQModal: () => null }));
vi.mock('./FAQRow', () => ({
  FAQRow: ({ faq, isDragDisabled }: { faq: { id: string }; isDragDisabled: boolean }) => (
    <div data-testid={`row-${faq.id}`} data-drag-disabled={String(isDragDisabled)} />
  ),
}));
vi.mock('@hello-pangea/dnd', () => ({
  DragDropContext: ({ children, onDragEnd }: { children: React.ReactNode; onDragEnd: (r: unknown) => Promise<void> }) => {
    h.onDragEnd = onDragEnd;
    return <>{children}</>;
  },
  Droppable: ({ children, isDropDisabled }: { children: (p: unknown) => React.ReactNode; isDropDisabled?: boolean }) => (
    <div data-testid="droppable" data-drop-disabled={String(!!isDropDisabled)}>
      {children({ innerRef: () => {}, droppableProps: {}, placeholder: null })}
    </div>
  ),
}));
vi.mock('@/services/faq.api', () => ({
  useGetFAQsQuery: (args: unknown) => {
    h.query(args);
    return { data: h.faqs, isLoading: false, refetch: vi.fn() };
  },
  useDeleteFAQMutation: () => [vi.fn()],
  useReorderFAQsMutation: () => [h.reorder],
}));

import { FAQContent } from './FAQContent';

const mk = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `f${i + 1}`, display_order: i + 1 }));
const move = () => h.onDragEnd!({ source: { index: 0 }, destination: { index: 1 } });

beforeEach(() => {
  vi.clearAllMocks();
  h.faqs = mk(3);
  h.reorder.mockReturnValue({ unwrap: () => Promise.resolve({}) });
});
afterEach(() => cleanup());

describe('A-34: FAQ reordering only on the whole list', () => {
  it('reorders the unfiltered list', async () => {
    render(<FAQContent />);
    expect(screen.getByTestId('row-f1').getAttribute('data-drag-disabled')).toBe('false');
    await move();
    expect(h.reorder).toHaveBeenCalledTimes(1);
  });

  it('turns dragging off and ignores a drop while a search is applied', async () => {
    render(<FAQContent />);
    fireEvent.change(screen.getByPlaceholderText('Search FAQs...'), { target: { value: 'hours' } });
    fireEvent.keyDown(screen.getByPlaceholderText('Search FAQs...'), { key: 'Enter' });
    expect(screen.getByTestId('row-f1').getAttribute('data-drag-disabled')).toBe('true');
    expect(screen.getByTestId('droppable').getAttribute('data-drop-disabled')).toBe('true');
    await move();
    expect(h.reorder).not.toHaveBeenCalled();
  });

  it('turns dragging off for a status filter or a re-sorted view', async () => {
    render(<FAQContent />);
    fireEvent.change(screen.getByLabelText('All Status'), { target: { value: 'true' } });
    expect(screen.getByTestId('row-f1').getAttribute('data-drag-disabled')).toBe('true');
    await move();
    expect(h.reorder).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('All Status'), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText('Sort by'), { target: { value: 'created_at_desc' } });
    expect(screen.getByTestId('row-f1').getAttribute('data-drag-disabled')).toBe('true');
  });

  it('turns dragging off when the list is capped at one page of 100', async () => {
    h.faqs = mk(100);
    render(<FAQContent />);
    expect(screen.getByTestId('row-f1').getAttribute('data-drag-disabled')).toBe('true');
    await move();
    expect(h.reorder).not.toHaveBeenCalled();
  });
});
