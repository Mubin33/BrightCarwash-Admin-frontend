// @vitest-environment jsdom
import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { LegalPage } from './LegalPage';

describe('LegalPage', () => {
  it('renders the title, sections and a way back to login', () => {
    const { container } = render(
      <LegalPage title="Terms" intro="Intro" sections={[{ heading: 'H', body: 'B' }]} />,
    );
    expect(container.querySelector('h1')!.textContent).toBe('Terms');
    expect(container.textContent).toContain('B');
    expect(container.querySelector('a')!.getAttribute('href')).toBe('/login');
  });
});
