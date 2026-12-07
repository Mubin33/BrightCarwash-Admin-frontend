// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, cleanup, fireEvent } from '@testing-library/react';
import { CampaignsHeader } from './CampaignsHeader';
import CampaignsSkeleton from './CampaignSkeleton';
import CampaignsRootPage from './page';

const m = vi.hoisted(() => ({ dispatch: vi.fn(), btn: vi.fn() }));
vi.mock('react-redux', () => ({ useDispatch: () => m.dispatch }));
vi.mock('next/link', () => ({
  default: ({ href, onClick, children }: any) => <a href={href} onClick={(e) => { e.preventDefault(); onClick?.(); }}>{children}</a>,
}));
vi.mock('@/components/ui/Icon', () => ({ Icon: () => <i /> }));
vi.mock('@/components/ui/Button', () => ({
  Button: ({ children, permission }: any) => { m.btn(permission); return <button>{children}</button>; },
}));
vi.mock('./CampaignsContent', () => ({ CampaignsContent: () => <div data-testid="content" /> }));

afterEach(() => { cleanup(); vi.clearAllMocks(); sessionStorage.clear(); });

describe('CampaignsHeader', () => {
  it('links to create and requires the create permission', () => {
    const { container } = render(<CampaignsHeader />);
    expect(container.querySelector('a')!.getAttribute('href')).toBe('/campaigns/create');
    expect(m.btn).toHaveBeenCalledWith('campaign:create');
    expect(container.textContent).toContain('Create Campaign');
  });

  it('clicking create clears the stored draft and resets the creation state', () => {
    sessionStorage.setItem('campaign_creation_draft', '{"x":1}');
    const { container } = render(<CampaignsHeader />);
    fireEvent.click(container.querySelector('a')!);
    expect(sessionStorage.getItem('campaign_creation_draft')).toBeNull();
    expect(m.dispatch).toHaveBeenCalledWith(expect.objectContaining({ type: expect.stringContaining('resetCampaignCreation') }));
  });

  it('still resets state when window is unavailable', () => {
    sessionStorage.setItem('campaign_creation_draft', '{"x":1}');
    const { container } = render(<CampaignsHeader />);
    const anchor = container.querySelector('a') as any;
    const propsKey = Object.keys(anchor).find((k) => k.startsWith('__reactProps'))!;
    vi.stubGlobal('window', undefined);
    try {
      anchor[propsKey].onClick({ preventDefault() {} });
    } finally {
      vi.unstubAllGlobals();
    }
    expect(sessionStorage.getItem('campaign_creation_draft')).toBe('{"x":1}');
    expect(m.dispatch).toHaveBeenCalled();
  });
});

describe('CampaignsSkeleton / page', () => {
  it('skeleton renders pulsing placeholders', () => {
    const { container } = render(<CampaignsSkeleton />);
    expect(container.querySelectorAll('.animate-pulse').length).toBeGreaterThanOrEqual(5);
  });

  it('page renders the campaigns content', () => {
    const { getByTestId } = render(<CampaignsRootPage />);
    expect(getByTestId('content')).toBeTruthy();
  });
});
