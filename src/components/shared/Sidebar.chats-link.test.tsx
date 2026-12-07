// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';

/*
 * A top-level link to the chats root (/ai-chatbox) is active on that exact path only: its
 * children (/ai-chatbox/knowledge, /ai-chatbox/campaigns) are other pages with their own links.
 */
const h = vi.hoisted(() => ({ pathname: '/ai-chatbox' }));

vi.mock('react-redux', () => ({
  useSelector: (sel: (s: unknown) => unknown) =>
    sel({ auth: { user: { role: 'Super Admin', permissions: [] }, isLoading: false } }),
}));
vi.mock('next/navigation', () => ({ usePathname: () => h.pathname }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ logout: vi.fn() }) }));
vi.mock('@/services/settings.api', () => ({ useGetBusinessProfileQuery: () => ({ data: undefined }) }));
vi.mock('next/image', () => ({ default: ({ src, alt }: { src: string; alt: string }) => <span role="img" aria-label={alt} data-src={src} /> }));
vi.mock('next/link', () => ({
  default: ({ href, children, className }: { href: string; children: React.ReactNode; className?: string }) => (
    <a href={href} className={className}>
      {children}
    </a>
  ),
}));
vi.mock('@/configs/navigation.config', () => ({
  NAVIGATION_CONFIG: [
    {
      title: 'MENU',
      items: [
        { id: 'chats', label: 'All Chats', icon: 'chat', href: '/ai-chatbox' },
        {
          id: 'tools',
          label: 'Chat tools',
          icon: 'chat',
          href: '',
          // A placeholder entry without a link never makes the group active.
          subItems: [
            { id: 'blank', label: 'Soon', icon: 'chat', href: '' },
            { id: 'root', label: 'Overview', icon: 'chat', href: '/ai-chatbox' },
            { id: 'kb', label: 'Knowledge', icon: 'chat', href: '/ai-chatbox/knowledge' },
          ],
        },
      ],
    },
  ],
}));

import { Sidebar } from './Sidebar';

afterEach(cleanup);

const chatsLink = () => screen.getByText('All Chats').closest('a') as HTMLAnchorElement;

describe('Sidebar link to /ai-chatbox', () => {
  it('is highlighted on the chats page', () => {
    h.pathname = '/ai-chatbox';
    render(<Sidebar isOpen onClose={() => {}} />);
    expect(chatsLink().className).toContain('bg-[#B23730]');
  });

  it('is not highlighted on a page below it', () => {
    h.pathname = '/ai-chatbox/knowledge';
    render(<Sidebar isOpen onClose={() => {}} />);
    expect(chatsLink().className).not.toContain('bg-[#B23730]');
  });
});

describe('Sidebar group with a placeholder and a chats root sub link', () => {
  const groupButton = () => screen.getByText('Chat tools').closest('button') as HTMLButtonElement;

  it('opens the group for a page below the chats root and highlights only its own sub link', () => {
    h.pathname = '/ai-chatbox/knowledge';
    render(<Sidebar isOpen onClose={() => {}} />);
    expect(groupButton().className).toContain('bg-white/5'); // expanded: the route is inside the group
    expect(screen.getByText('Knowledge')).toBeTruthy();
    expect(screen.getByText('Overview').closest('a')?.className).not.toContain('text-white font');
  });

  it('opens the group on the chats root itself', () => {
    h.pathname = '/ai-chatbox';
    render(<Sidebar isOpen onClose={() => {}} />);
    expect(groupButton().className).toContain('bg-white/5');
  });
});
