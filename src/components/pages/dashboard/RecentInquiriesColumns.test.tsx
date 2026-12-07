// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, cleanup, fireEvent } from '@testing-library/react';
import { recentInquiriesColumns } from './RecentInquiriesColumns';
import type { RecentInquiry } from '@/types/dashboard';
import type { StageOption } from '@/components/ui/StageDropdown';

vi.mock('next/image', () => ({
  default: ({ src, alt, onError }: any) => <img data-testid="stage-img" src={src} alt={alt} onError={onError} />,
}));
vi.mock('@/components/ui/Icon', () => ({
  Icon: ({ name, color }: any) => <i data-testid="icon" data-name={name} data-color={color} />,
}));

const row: RecentInquiry = {
  id: '1', name: 'Jane Doe', avatar: null, service: 'Full Detail', email: 'jane@example.com',
  source: 'Website', deposit: 'none', stage: 'new', date: '2026-01-02',
};

const stage = (over: Partial<StageOption> = {}): StageOption => ({
  value: 'new', label: 'New Lead', color: '#FF0000', stageId: 's1', icon: null, ...over,
});

afterEach(() => cleanup());

const col = (stages: StageOption[], key: string) =>
  recentInquiriesColumns(stages).find((c) => c.key === key)!;

describe('recentInquiriesColumns', () => {
  it('defines the expected columns in order', () => {
    expect(recentInquiriesColumns([]).map((c) => [c.key, c.header])).toEqual([
      ['leadName', 'Lead Name'], ['service', 'Service'], ['email', 'Email'],
      ['source', 'Source'], ['stage', 'Stage'], ['date', 'Date'],
    ]);
  });

  it('renders simple text cells', () => {
    for (const [key, text] of [
      ['leadName', 'Jane Doe'], ['service', 'Full Detail'], ['email', 'jane@example.com'],
      ['source', 'Website'], ['date', '2026-01-02'],
    ]) {
      const { container, unmount } = render(<>{col([], key).render!(row)}</>);
      expect(container.textContent).toBe(text);
      unmount();
    }
  });

  it('stage without a matching option falls back to raw name, grey colour and default icon', () => {
    const { container, getByTestId } = render(<>{col([], 'stage').render!(row)}</>);
    expect(container.textContent).toBe('new');
    const icon = getByTestId('icon');
    expect(icon.getAttribute('data-name')).toBe('kanban-new');
    expect(icon.getAttribute('data-color')).toBe('#777980');
    const span = container.querySelector('span')!;
    expect(span.style.color).toBe('rgb(107, 109, 115)');
    expect(span.style.backgroundColor).toBe('rgba(119, 121, 128, 0.12)');
  });

  it('stage with a custom icon renders the image using the resolved URL', () => {
    const { container, getByTestId, queryByTestId } = render(
      <>{col([stage({ icon: 'star' })], 'stage').render!(row)}</>,
    );
    expect(getByTestId('stage-img').getAttribute('src')).toBe('/icons/svgs/star.svg');
    expect(queryByTestId('icon')).toBeNull();
    expect(container.textContent).toBe('New Lead');
    expect(container.querySelector('span')!.style.color).toBe('rgb(204, 0, 0)');
  });

  it('stage with a custom icon passes through absolute URLs', () => {
    const { getByTestId } = render(
      <>{col([stage({ icon: 'https://example.com/i.svg' })], 'stage').render!(row)}</>,
    );
    expect(getByTestId('stage-img').getAttribute('src')).toBe('https://example.com/i.svg');
  });

  it('falls back to the default icon when the custom icon fails to load', () => {
    const { getByTestId, queryByTestId } = render(
      <>{col([stage({ icon: 'https://example.com/broken.png', label: 'Lost' })], 'stage').render!(row)}</>,
    );
    fireEvent.error(getByTestId('stage-img'));
    expect(queryByTestId('stage-img')).toBeNull();
    expect(getByTestId('icon').getAttribute('data-name')).toBe('kanban-lost');
  });

  it('matches the stage by label, case-insensitively', () => {
    const { container } = render(
      <>{col([stage({ value: 'x', label: 'New Lead' })], 'stage').render!({ ...row, stage: 'new lead' })}</>,
    );
    expect(container.textContent).toBe('New Lead');
  });

  it('stage without icon uses the default icon for the label', () => {
    const { getByTestId, queryByTestId } = render(
      <>{col([stage({ label: 'Converted' })], 'stage').render!(row)}</>,
    );
    expect(queryByTestId('stage-img')).toBeNull();
    expect(getByTestId('icon').getAttribute('data-name')).toBe('kanban-convert');
    expect(getByTestId('icon').getAttribute('data-color')).toBe('#FF0000');
  });

  it('stage with an icon but empty colour uses the grey fallback', () => {
    const { getByTestId } = render(
      <>{col([stage({ color: '', label: 'Lost' })], 'stage').render!(row)}</>,
    );
    expect(getByTestId('icon').getAttribute('data-color')).toBe('#777980');
    expect(getByTestId('icon').getAttribute('data-name')).toBe('kanban-lost');
  });

  it('stage with a falsy resolved icon URL does not render an image', () => {
    // icon set but whitespace-free empty string is falsy -> treated as no custom icon
    const { queryByTestId } = render(
      <>{col([stage({ icon: '' })], 'stage').render!(row)}</>,
    );
    expect(queryByTestId('stage-img')).toBeNull();
  });
});
