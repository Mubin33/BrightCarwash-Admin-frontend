// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { contrastRatio } from '@/lib/contrast';
import ErrorBoundary from './error';
import GlobalError from './global-error';
import NotFound from './not-found';
import SelectTemplatePage from './(admin)/templates/select/page';
import CreateNewsPage from './(admin)/website-cms/news-blog/create/page';

/*
 * Error, 404 and the two CMS pages that were changed for contrast (#176) and a named Back button:
 * they render their messages, the buttons work, and the grey text uses the contrast-safe token
 * instead of the old #777980.
 */
const router = vi.hoisted(() => ({ push: vi.fn(), back: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));
vi.mock('@/hooks/usePermission', () => ({ usePermission: () => true }));
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock('@/components/pages/campaigns/create/templates/TemplatesList', () => ({
  TemplatesList: ({ onTemplateSelect }: { onTemplateSelect: (t: { id: string; name: string }) => void }) => (
    <button type="button" onClick={() => onTemplateSelect({ id: 't 1', name: 'Spring & Summer' })}>
      pick template
    </button>
  ),
}));
vi.mock('@/components/pages/website-cms/news/CreateNewsForm', () => ({
  CreateNewsForm: () => <form aria-label="news form" />,
}));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  router.push.mockClear();
  router.back.mockClear();
});

describe('contrast-safe text', () => {
  it('muted body text on the white card passes WCAG AA, the old grey did not', () => {
    expect(contrastRatio('#5e6068', '#ffffff')).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio('#777980', '#ffffff')).toBeLessThan(4.5);
  });
});

describe('app/error.tsx', () => {
  it('shows the message and the digest, logs the error and resets on Try Again', () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const reset = vi.fn();
    const error = Object.assign(new Error('boom'), { digest: 'abc123' });
    const { container } = render(<ErrorBoundary error={error} reset={reset} />);
    expect(screen.getByRole('heading', { name: 'Something went wrong' })).toBeTruthy();
    expect(screen.getByText('Digest: abc123').className).toContain('text-muted');
    expect(container.innerHTML).not.toContain('#777980');
    expect(log).toHaveBeenCalledWith('Unhandled App Router Error:', error);
    fireEvent.click(screen.getByRole('button', { name: /try again/i }));
    expect(reset).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('link', { name: /dashboard/i }).getAttribute('href')).toBe('/dashboard');
  });

  it('omits the digest line when the error has none', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<ErrorBoundary error={new Error('boom')} reset={() => {}} />);
    expect(screen.queryByText(/Digest:/)).toBeNull();
  });
});

describe('app/global-error.tsx', () => {
  // It renders its own <html> and <body>, which React 19 hoists onto the document.
  it('shows the fatal message and the reference with the muted token', () => {
    const err = Object.assign(new Error('fatal'), { digest: 'ref9' });
    const html = renderToStaticMarkup(<GlobalError error={err} reset={() => {}} />);
    expect(html).toContain('Critical Application Error');
    expect(html).toContain('Error Ref: ref9');
    expect(html).toContain('text-muted');
    expect(html).not.toContain('#777980');
  });

  it('omits the reference when there is no digest', () => {
    const html = renderToStaticMarkup(<GlobalError error={new Error('fatal')} reset={() => {}} />);
    expect(html).not.toContain('Error Ref:');
  });

  it('reloads through reset and logs the error', () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const reset = vi.fn();
    const err = new Error('fatal');
    const container = document.createElement('div');
    render(<GlobalError error={err} reset={reset} />, { container });
    expect(log).toHaveBeenCalledWith('Fatal Root Application Error:', err);
    const button = [...container.querySelectorAll('button')].find((b) => /reload application/i.test(b.textContent ?? ''));
    expect(button).toBeTruthy();
    act(() => button?.click());
    expect(reset).toHaveBeenCalledTimes(1);
  });
});

describe('app/not-found.tsx', () => {
  it('links back to the dashboard with the muted token', () => {
    render(<NotFound />);
    expect(screen.getByRole('heading', { name: 'Page Not Found' })).toBeTruthy();
    expect(screen.getByRole('link', { name: /back to dashboard/i }).getAttribute('href')).toBe('/dashboard');
    expect(screen.getByText(/might have been removed/).className).toContain('text-muted');
  });
});

describe('templates/select page', () => {
  it('has a named Back button that goes back', () => {
    render(<SelectTemplatePage />);
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(router.back).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('heading', { name: 'Select a Template' })).toBeTruthy();
  });

  it('returns to campaign create with the encoded template', () => {
    render(<SelectTemplatePage />);
    fireEvent.click(screen.getByText('pick template'));
    expect(router.push).toHaveBeenCalledWith('/campaigns/create?templateId=t 1&templateName=Spring%20%26%20Summer');
  });
});

describe('news-blog create page', () => {
  it('shows the breadcrumb back to News & Blog and the form', () => {
    render(<CreateNewsPage />);
    expect(screen.getByRole('link', { name: 'News & Blog' }).getAttribute('href')).toBe('/website-cms/news-blog');
    expect(screen.getByText('Add New Post').className).toContain('text-muted');
    expect(screen.getByRole('form', { name: 'news form' })).toBeTruthy();
  });
});
