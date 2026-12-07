// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import { ActivityLogTable } from './ActivityLogTable';
import type { ActivityLog } from '@/types/activity-log';

vi.mock('./ActivityLogRow', () => ({
  ActivityLogRow: ({ log }: { log: ActivityLog }) => (
    <tr data-testid="row"><td>{log.description}</td></tr>
  ),
}));

const mk = (id: string): ActivityLog => ({
  id, action: 'create', entity: 'lead', entityId: null, changes: null,
  metadata: { ip: '', userAgent: '' }, description: `desc-${id}`,
  createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), userId: null, user: null,
});

afterEach(() => cleanup());

describe('ActivityLogTable', () => {
  it('shows a spinner while loading and no table', () => {
    const { container } = render(<ActivityLogTable logs={[mk('1')]} isLoading />);
    expect(container.querySelector('.animate-spin')).not.toBeNull();
    expect(container.querySelector('table')).toBeNull();
  });

  it('shows an empty message when there are no logs', () => {
    const { container } = render(<ActivityLogTable logs={[]} />);
    expect(container.textContent).toContain('No activity logs found.');
    expect(container.querySelector('table')).toBeNull();
  });

  it('renders headers and a row per log', () => {
    const { container } = render(<ActivityLogTable logs={[mk('1'), mk('2')]} />);
    const headers = Array.from(container.querySelectorAll('th')).map((h) => h.textContent?.trim());
    expect(headers).toEqual(['User', 'Action', 'Time']);
    expect(container.querySelectorAll('[data-testid="row"]')).toHaveLength(2);
  });
});
