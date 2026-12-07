// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';

const h = vi.hoisted(() => ({ props: [] as Record<string, unknown>[] }));

vi.mock('@/components/pages/leads/groups/GroupsContent', () => ({
  GroupsContent: (p: Record<string, unknown>) => { h.props.push(p); return <div data-testid="groups" />; },
}));

import { LeadGroupsContent } from './LeadGroupsContent';

afterEach(cleanup);

describe('LeadGroupsContent', () => {
  it('renders GroupsContent with the modal closed and a no-op close handler', () => {
    render(<LeadGroupsContent />);
    expect(screen.getByTestId('groups')).toBeTruthy();
    const p = h.props[0] as { groupModalOpen: boolean; onGroupModalClose: () => unknown };
    expect(p.groupModalOpen).toBe(false);
    expect(p.onGroupModalClose()).toBeUndefined();
  });
});
