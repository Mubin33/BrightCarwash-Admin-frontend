// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { TeamMember } from '@/types/team';
import { AssignMemberItem } from '@/components/pages/lead-detail/AssignMemberItem';
import { GroupAccordionRow } from '@/components/pages/leads/groups/GroupAccordionRow';
import { HeroBackgroundImageItem } from '@/components/pages/website-cms/hero/HeroBackgroundImageItem';

/* #176: member role badges, group rows and hero images use contrast-safe text colours. */
vi.mock('next/image', () => ({
  default: ({ src, alt }: { src: string; alt: string }) => <span role="img" aria-label={alt} data-src={src} />,
}));
vi.mock('@/hooks/usePermission', () => ({ usePermission: () => true }));

afterEach(cleanup);

const member = (role: string) => ({ id: 'm1', name: 'Sam', email: 's@x.io', role, avatar: '' }) as unknown as TeamMember;

describe('AssignMemberItem', () => {
  it.each([
    ['Staff', 'text-[#8A5A00]'],
    ['View Only', 'text-muted'],
    ['Unknown role', 'text-[#8A5A00]'],
  ])('%s badge uses %s', (role, cls) => {
    const onSelect = vi.fn();
    render(<AssignMemberItem member={member(role)} isSelected={false} onSelect={onSelect} />);
    const badge = screen.getByText(role);
    expect(badge.className).toContain(cls);
    expect(badge.className).not.toContain('#777980');
    fireEvent.click(screen.getByRole('checkbox'));
    expect(onSelect).toHaveBeenCalled();
  });
});

describe('GroupAccordionRow', () => {
  const group = { id: 'g1', name: 'VIP', leadCount: 0, leads: [] } as unknown as React.ComponentProps<typeof GroupAccordionRow>['group'];
  const row = (over: Record<string, unknown> = {}) =>
    render(
      <table>
        <tbody>
          <GroupAccordionRow
            group={group}
            isExpanded
            groupLeads={[]}
            stages={[]}
            onToggle={vi.fn()}
            onStageChange={vi.fn()}
            onDelete={vi.fn()}
            onAddLead={vi.fn()}
            onDeleteGroup={vi.fn()}
            router={{ push: vi.fn() }}
            onExport={vi.fn()}
            exportDisabled={false}
            fetchGroupLeads={vi.fn().mockResolvedValue([])}
            {...over}
          />
        </tbody>
      </table>,
    );

  it('shows the group with muted text and no old grey', () => {
    const { container } = row();
    expect(screen.getByText('VIP')).toBeTruthy();
    expect(container.innerHTML).toContain('text-muted');
    expect(container.innerHTML).not.toContain('text-[#777980]');
  });

  it('asks the server for the group leads when expanded', () => {
    const fetch = vi.fn().mockResolvedValue([]);
    row({ fetchGroupLeads: fetch });
    expect(fetch).toHaveBeenCalledWith('g1', 1, 5);
  });
});

describe('HeroBackgroundImageItem', () => {
  it('shows the failed-image placeholder in muted text and reports removal', () => {
    const onRemove = vi.fn();
    const { container } = render(
      <HeroBackgroundImageItem url="/a.png" index={2} isDragging={false} onRemove={onRemove} onError={vi.fn()} hasError />,
    );
    expect(container.querySelector('.text-muted')).not.toBeNull();
    expect(container.innerHTML).not.toContain('text-[#777980]');
    const remove = container.querySelector('button');
    if (remove) {
      fireEvent.click(remove);
      expect(onRemove).toHaveBeenCalledWith(2);
    }
  });
});
