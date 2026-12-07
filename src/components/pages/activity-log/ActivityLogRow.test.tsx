// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import { ActivityLogRow } from './ActivityLogRow';
import type { ActivityLog } from '@/types/activity-log';

const base: ActivityLog = {
  id: 'l1',
  action: 'create',
  entity: 'lead',
  entityId: 'e1',
  changes: null,
  metadata: { ip: '127.0.0.1', userAgent: 'test' },
  description: 'Created a lead',
  createdAt: new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString(),
  updatedAt: new Date().toISOString(),
  userId: 'u1',
  user: { first_name: 'Jane', last_name: 'Doe', avatar: null },
};

function renderRow(log: ActivityLog) {
  return render(
    <table>
      <tbody>
        <ActivityLogRow log={log} />
      </tbody>
    </table>,
  );
}

afterEach(() => cleanup());

describe('ActivityLogRow', () => {
  it('shows the user full name, initial, description, action, entity and relative time', () => {
    const { container } = renderRow(base);
    const text = container.textContent ?? '';
    expect(text).toContain('Jane Doe');
    expect(text).toContain('Created a lead');
    expect(text).toContain('lead');
    expect(text).toContain('about 3 hours ago');
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('td div div')?.textContent).toBe('J');
  });

  it('renders the avatar image when the user has one', () => {
    const { container } = renderRow({
      ...base,
      user: { first_name: 'Jane', last_name: 'Doe', avatar: 'https://example.com/a.png' },
    });
    const img = container.querySelector('img')!;
    expect(img.getAttribute('src')).toBe('https://example.com/a.png');
    expect(img.getAttribute('alt')).toBe('Jane Doe');
  });

  it('uses the placeholder name and no avatar when there is no userId', () => {
    const { container } = renderRow({ ...base, userId: null, user: null });
    expect(container.textContent).toContain('User Name');
    expect(container.querySelector('img')).toBeNull();
  });

  it('applies known action/entity colours', () => {
    const { container } = renderRow({ ...base, action: 'delete', entity: 'campaign' });
    const spans = Array.from(container.querySelectorAll('span'));
    expect(spans.find((s) => s.textContent === 'delete')?.className).toContain('text-[#FF4345]');
    expect(spans.find((s) => s.textContent === 'campaign')?.className).toContain('text-[#7C3AED]');
  });

  it('falls back to neutral colours for unknown action/entity', () => {
    const { container } = renderRow({ ...base, action: 'weird', entity: 'unknown' });
    const spans = Array.from(container.querySelectorAll('span'));
    expect(spans.find((s) => s.textContent === 'weird')?.className).toContain('text-muted');
    expect(spans.find((s) => s.textContent === 'unknown')?.className).toContain('bg-[#F8FAFB]');
  });
});
