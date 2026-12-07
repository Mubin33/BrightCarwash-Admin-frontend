// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import { LoginLayout } from './LoginLayout';
import { LoginFooter } from './LoginFooter';

vi.mock('next/image', () => ({ default: ({ src, alt }: any) => <img src={src} alt={alt} /> }));
vi.mock('@/components/ui/LanguageSelector', () => ({ LanguageSelector: () => <div data-testid="lang" /> }));
vi.mock('@/components/pages/auth-pages/login/LoginForm', () => ({ LoginForm: () => <div data-testid="form" /> }));

afterEach(() => cleanup());

describe('LoginLayout', () => {
  it('composes logo, language selector, heading, form, footer and preview image', () => {
    const { container, getByTestId, getByAltText } = render(<LoginLayout />);
    expect(getByAltText('Logo').getAttribute('src')).toBe('/images/logo.png');
    expect(getByAltText('Dashboard preview').getAttribute('src')).toBe('/images/dashboard.png');
    expect(getByTestId('lang')).toBeTruthy();
    expect(getByTestId('form')).toBeTruthy();
    expect(container.querySelector('h1')!.textContent).toBe('Hi, welcome back again!');
    expect(container.textContent).toContain('Copyright');
  });
});

describe('LoginFooter', () => {
  it('shows the copyright line', () => {
    const { container } = render(<LoginFooter />);
    expect(container.textContent).toContain('Copyright © 2026 Bright Side Car Wash');
  });
});

describe('LoginFooter links', () => {
  it('links to the privacy, terms and help pages', () => {
    const { container } = render(<LoginFooter />);
    const hrefs = Array.from(container.querySelectorAll('a')).map((a) => a.getAttribute('href'));
    expect(hrefs).toEqual(['/privacy', '/terms', '/help']);
  });
});
