// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ComponentType, ReactElement, ReactNode } from 'react';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';

/*
 * Route wiring: every App Router page renders the screen it is meant to, with the right props.
 * The screens themselves have their own tests; here each one is a stub that reports its name
 * and props, so a route pointing at the wrong screen (or dropping a prop) fails.
 */
const h = await vi.hoisted(async () => {
  const React = await import('react');
  const stub = (name: string) =>
    function Stub(props: Record<string, unknown>) {
      const { children, ...rest } = props as { children?: ReactNode };
      const entries = Object.entries(rest);
      const shown = Object.fromEntries(entries.filter(([, v]) => typeof v !== 'function'));
      // Callback props become buttons, so a test can fire them.
      const buttons = entries
        .filter(([, v]) => typeof v === 'function')
        .map(([k, v]) => React.createElement('button', { key: k, type: 'button', onClick: v as () => void }, k));
      return React.createElement(
        'section',
        { 'data-testid': 'screen', 'data-name': name, 'data-props': JSON.stringify(shown) },
        ...buttons,
        children as ReactNode,
      );
    };
  return { stub, redirect: vi.fn() };
});

vi.mock('next/navigation', () => ({ redirect: h.redirect }));
vi.mock('@/components/pages/payments/PaymentsContent', () => ({ PaymentsContent: h.stub('PaymentsContent') }));
vi.mock('@/components/pages/lead-detail/LeadDetailContent', () => ({ LeadDetailContent: h.stub('LeadDetailContent') }));
vi.mock('@/components/pages/activity-log', () => ({ ActivityLogContent: h.stub('ActivityLogContent') }));
vi.mock('@/components/shared/DashboardLayout', () => ({ DashboardLayout: h.stub('DashboardLayout') }));
vi.mock('@/components/pages/AiChatbox/campaigns/CampaignsContent', () => ({ CampaignsContent: h.stub('AiCampaignsContent') }));
vi.mock('@/components/pages/AiChatbox/knowledge/KnowledgeContent', () => ({ KnowledgeContent: h.stub('KnowledgeContent') }));
vi.mock('@/components/pages/AiChatbox/AiChatbox', () => ({ default: h.stub('AiChatbox') }));
vi.mock('@/components/pages/campaigns/create/editor/EmailEditor', () => ({ EmailEditor: h.stub('EmailEditor') }));
vi.mock('@/components/pages/campaigns/create/CampaignCreateContent', () => ({ CampaignCreateContent: h.stub('CampaignCreateContent') }));
vi.mock('@/components/pages/campaigns/create/editor/SimpleEditor', () => ({ SimpleEditor: h.stub('SimpleEditor') }));
vi.mock('@/components/pages/campaigns/page', () => ({ default: h.stub('CampaignsRootPage') }));
vi.mock('@/components/pages/dashboard/DashboardContent', () => ({ DashboardContent: h.stub('DashboardContent') }));
vi.mock('@/components/pages/leads/groups/GroupsContent', () => ({ GroupsContent: h.stub('GroupsContent') }));
vi.mock('@/components/pages/leads/LeadsContent', () => ({ LeadsContent: h.stub('LeadsContent') }));
vi.mock('@/components/pages/marketing/email-list/compose/ComposeEmailContent', () => ({ ComposeEmailContent: h.stub('ComposeEmailContent') }));
vi.mock('@/components/pages/marketing/email-list/EmailListContent', () => ({ EmailListContent: h.stub('EmailListContent') }));
vi.mock('@/components/pages/marketing/lead-groups/LeadGroupsContent', () => ({ LeadGroupsContent: h.stub('LeadGroupsContent') }));
vi.mock('@/components/pages/Queries/Queries', () => ({ default: h.stub('Queries') }));
vi.mock('@/components/pages/reports/ReportsContent', () => ({ ReportsContent: h.stub('ReportsContent') }));
vi.mock('@/components/pages/settings/SettingsContent', () => ({ SettingsContent: h.stub('SettingsContent') }));
vi.mock('@/components/pages/teams/TeamsContent', () => ({ TeamsContent: h.stub('TeamsContent') }));
vi.mock('@/components/pages/campaigns/create/templates/TemplatesList', () => ({ TemplatesList: h.stub('TemplatesList') }));
vi.mock('@/components/pages/website-cms/BusinessHours/BusinessHours', () => ({ default: h.stub('BusinessHours') }));
vi.mock('@/components/pages/website-cms/faq/FAQContent', () => ({ FAQContent: h.stub('FAQContent') }));
vi.mock('@/components/pages/website-cms/gallery/GalleryContent', () => ({ GalleryContent: h.stub('GalleryContent') }));
vi.mock('@/components/pages/website-cms/hero/HeroContent', () => ({ HeroContent: h.stub('HeroContent') }));
vi.mock('@/components/pages/website-cms/news/NewsContent', () => ({ NewsContent: h.stub('NewsContent') }));
vi.mock('@/components/pages/website-cms/testimonials/TestimonialsContent', () => ({ TestimonialsContent: h.stub('TestimonialsContent') }));
vi.mock('@/components/pages/website-cms/WashWithPurpose/WashWithPurpose', () => ({ default: h.stub('WashWithPurpose') }));
vi.mock('@/components/layouts/ForgotPasswordLayout', () => ({ ForgotPasswordLayout: h.stub('ForgotPasswordLayout') }));
vi.mock('@/components/layouts/LoginLayout', () => ({ LoginLayout: h.stub('LoginLayout') }));
vi.mock('@/components/layouts/ResetPasswordLayout', () => ({ ResetPasswordLayout: h.stub('ResetPasswordLayout') }));
vi.mock('@/components/layouts/SetPasswordLayout', () => ({ default: h.stub('SetPasswordLayout') }));
vi.mock('@/components/layouts/VerifyOtpLayout', () => ({ VerifyOtpLayout: h.stub('VerifyOtpLayout') }));

afterEach(() => {
  cleanup();
  h.redirect.mockClear();
});

type Page = { default: ComponentType<Record<string, unknown>> };

const ROUTES: Array<[route: string, load: () => Promise<Page>, screen: string, props?: Record<string, unknown>]> = [
  ['/payments', () => import('./(admin)/payments/page'), 'PaymentsContent'],
  ['/activity-log', () => import('./(admin)/activity-log/page'), 'ActivityLogContent'],
  ['/ai-chatbox', () => import('./(admin)/ai-chatbox/page'), 'AiChatbox'],
  ['/ai-chatbox/campaigns', () => import('./(admin)/ai-chatbox/campaigns/page'), 'AiCampaignsContent'],
  ['/ai-chatbox/knowledge', () => import('./(admin)/ai-chatbox/knowledge/page'), 'KnowledgeContent'],
  ['/campaigns', () => import('./(admin)/campaigns/page'), 'CampaignsRootPage'],
  ['/campaigns/create', () => import('./(admin)/campaigns/create/page'), 'CampaignCreateContent'],
  ['/campaigns/create/editor', () => import('./(admin)/campaigns/create/editor/page'), 'EmailEditor'],
  ['/campaigns/create/simple-editor', () => import('./(admin)/campaigns/create/simple-editor/page'), 'SimpleEditor'],
  ['/dashboard', () => import('./(admin)/dashboard/page'), 'DashboardContent'],
  ['/leads', () => import('./(admin)/leads/page'), 'LeadsContent'],
  ['/leads/groups', () => import('./(admin)/leads/groups/page'), 'GroupsContent', { groupModalOpen: false }],
  ['/marketing/campaigns', () => import('./(admin)/marketing/campaigns/page'), 'CampaignsRootPage'],
  ['/marketing/email-list', () => import('./(admin)/marketing/email-list/page'), 'EmailListContent'],
  ['/marketing/email-list/create', () => import('./(admin)/marketing/email-list/create/page'), 'ComposeEmailContent'],
  ['/marketing/lead-groups', () => import('./(admin)/marketing/lead-groups/page'), 'LeadGroupsContent'],
  ['/marketing/queries', () => import('./(admin)/marketing/queries/page'), 'Queries'],
  ['/reports', () => import('./(admin)/reports/page'), 'ReportsContent'],
  ['/settings', () => import('./(admin)/settings/page'), 'SettingsContent', { profile: true }],
  ['/settings/business', () => import('./(admin)/settings/business/page'), 'SettingsContent', { business: true }],
  ['/settings/business-hours', () => import('./(admin)/settings/business-hours/page'), 'SettingsContent', { businessHours: true }],
  ['/settings/security', () => import('./(admin)/settings/security/page'), 'SettingsContent', { security: true }],
  ['/teams', () => import('./(admin)/teams/page'), 'TeamsContent'],
  ['/templates', () => import('./(admin)/templates/page'), 'TemplatesList'],
  ['/website-cms/business-hours', () => import('./(admin)/website-cms/business-hours/page'), 'BusinessHours'],
  ['/website-cms/faq', () => import('./(admin)/website-cms/faq/page'), 'FAQContent'],
  ['/website-cms/gallery', () => import('./(admin)/website-cms/gallery/page'), 'GalleryContent'],
  ['/website-cms/hero-section', () => import('./(admin)/website-cms/hero-section/page'), 'HeroContent'],
  ['/website-cms/news-blog', () => import('./(admin)/website-cms/news-blog/page'), 'NewsContent'],
  ['/website-cms/testimonials', () => import('./(admin)/website-cms/testimonials/page'), 'TestimonialsContent'],
  ['/website-cms/wash-with-purpose', () => import('./(admin)/website-cms/wash-with-purpose/page'), 'WashWithPurpose'],
  ['/forgot-password', () => import('./(auth)/forgot-password/page'), 'ForgotPasswordLayout'],
  ['/login', () => import('./(auth)/login/page'), 'LoginLayout'],
  ['/reset-password', () => import('./(auth)/reset-password/page'), 'ResetPasswordLayout'],
  ['/set-password', () => import('./(auth)/set-password/page'), 'SetPasswordLayout'],
  ['/verify-otp', () => import('./(auth)/verify-otp/page'), 'VerifyOtpLayout'],
];

describe('App Router pages render their screen', () => {
  it.each(ROUTES)('%s renders %s', async (_route, load, name, props = {}) => {
    const { default: Page } = await load();
    render(<Page />);
    const shown = screen.getByTestId('screen');
    expect(shown.dataset.name).toBe(name);
    expect(JSON.parse(shown.dataset.props!)).toEqual(props);
  });

  it('/leads/[id] passes the route id to the lead detail screen', async () => {
    const { default: LeadDetailPage } = await import('./(admin)/leads/[id]/page');
    render((await LeadDetailPage({ params: Promise.resolve({ id: 'lead-42' }) })) as ReactElement);
    expect(screen.getByTestId('screen').dataset.props).toBe(JSON.stringify({ leadId: 'lead-42' }));
  });

  it('/leads/groups keeps the group modal closed after the screen asks to close it', async () => {
    const { default: GroupsPage } = await import('./(admin)/leads/groups/page');
    render(<GroupsPage />);
    fireEvent.click(screen.getByRole('button', { name: 'onGroupModalClose' }));
    expect(JSON.parse(screen.getByTestId('screen').dataset.props!)).toEqual({ groupModalOpen: false });
  });

  it('activity log is revalidated every minute', async () => {
    expect((await import('./(admin)/activity-log/page')).revalidate).toBe(60);
  });

  it('/ sends the visitor to the sign-in page', async () => {
    const { default: HomePage } = await import('./page');
    HomePage();
    expect(h.redirect).toHaveBeenCalledWith('/login');
  });

  it('/website-cms shows the coming-soon placeholder', async () => {
    const { default: CmsPage } = await import('./(admin)/website-cms/page');
    render(<CmsPage />);
    expect(screen.getByRole('heading', { name: 'Website CMS' })).toBeTruthy();
    expect(screen.getByText('Coming soon')).toBeTruthy();
  });

  it('the templates page has its heading above the list', async () => {
    const { default: TemplatesPage } = await import('./(admin)/templates/page');
    render(<TemplatesPage />);
    expect(screen.getByRole('heading', { name: 'Templates' })).toBeTruthy();
  });
});

describe('route layouts', () => {
  it('admin pages sit inside the dashboard shell and carry the admin metadata', async () => {
    const mod = await import('./(admin)/layout');
    render(<mod.default><p>child page</p></mod.default>);
    expect(screen.getByTestId('screen').dataset.name).toBe('DashboardLayout');
    expect(screen.getByText('child page')).toBeTruthy();
    expect(mod.metadata.title).toBe('Bright Car Wash Admin');
  });

  it('auth pages render bare, with the same metadata', async () => {
    const mod = await import('./(auth)/layout');
    render(<mod.default><p>sign-in form</p></mod.default>);
    expect(screen.getByText('sign-in form')).toBeTruthy();
    expect(mod.metadata.description).toBe('Premium Car Wash Administration Dashboard');
  });

  it('marketing pages are wrapped in a column', async () => {
    const { default: MarketingLayout } = await import('./(admin)/marketing/layout');
    render(<MarketingLayout><p>marketing child</p></MarketingLayout>);
    expect(screen.getByText('marketing child').parentElement?.className).toContain('flex-col');
  });

  it('an unknown URL shows the 404 page with a way back to the dashboard', async () => {
    const { default: NotFound } = await import('./not-found');
    render(<NotFound />);
    expect(screen.getByRole('heading', { name: 'Page Not Found' })).toBeTruthy();
    expect(screen.getByRole('link', { name: /Back to Dashboard/ }).getAttribute('href')).toBe('/dashboard');
  });
});

/*
 * #176: grey #777980 text is 4.3:1 on white (axe color-contrast, WCAG AA needs 4.5). Every screen a
 * route renders, and everything it imports, must use the text-muted token instead.
 */
describe('contrast-safe screens', () => {
  const SRC = path.resolve(import.meta.dirname, '..');
  const SPEC = /from\s+['"](@\/[^'"]+|\.{1,2}\/[^'"]+)['"]/g;
  const resolve = (spec: string, from: string) => {
    const base = spec.startsWith('@/') ? path.join(SRC, spec.slice(2)) : path.resolve(path.dirname(from), spec);
    return ['.tsx', '.ts', '/index.tsx', '/index.ts'].map((e) => base + e).find((f) => existsSync(f) && statSync(f).isFile());
  };
  const pages = (dir: string): string[] =>
    readdirSync(dir).flatMap((n) => {
      const f = path.join(dir, n);
      return statSync(f).isDirectory() ? pages(f) : n === 'page.tsx' || n === 'error.tsx' || n === 'not-found.tsx' ? [f] : [];
    });

  const reachable = () => {
    const seen = new Set<string>();
    const walk = (file: string) => {
      if (seen.has(file)) return;
      seen.add(file);
      for (const [, spec] of readFileSync(file, 'utf8').matchAll(SPEC)) {
        const next = resolve(spec, file);
        if (next && !next.endsWith('.test.tsx')) walk(next);
      }
    };
    pages(path.join(SRC, 'app')).forEach(walk);
    return [...seen];
  };

  it('walks the real screens, not just the pages', () => {
    const files = reachable().map((f) => path.relative(SRC, f).split(path.sep).join('/'));
    expect(files.length).toBeGreaterThan(150);
    expect(files).toContain('components/shared/Sidebar.tsx');
    expect(files).toContain('components/pages/leads/LeadsTable.tsx');
  });

  it('no screen uses the old low-contrast grey as a text colour', () => {
    const offenders = reachable()
      .filter((f) => /text-\[#777980\]/.test(readFileSync(f, 'utf8')))
      .map((f) => path.relative(SRC, f));
    expect(offenders).toEqual([]);
  });
});
