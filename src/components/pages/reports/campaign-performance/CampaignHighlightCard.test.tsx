// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { CampaignHighlightCard } from './CampaignHighlightCard';

afterEach(cleanup);

const highlight = { id: 'c1', name: 'Spring Sale', openRate: 42, clickRate: 7 };

describe('CampaignHighlightCard', () => {
  it('renders name and rates', () => {
    render(<CampaignHighlightCard highlight={highlight} index={0} />);
    expect(screen.getByText('Spring Sale')).toBeTruthy();
    expect(screen.getByText('42%')).toBeTruthy();
    expect(screen.getByText('7%')).toBeTruthy();
    expect(screen.getByText('Open Rate')).toBeTruthy();
    expect(screen.getByText('Click Rate')).toBeTruthy();
  });

  it.each([
    [0, '#FFD700'],
    [1, '#C0C0C0'],
    [2, '#CD7F32'],
    [3, '#9B59B6'],
    [9, '#9B59B6'],
  ])('uses icon colour for index %i', (index, color) => {
    const { container } = render(<CampaignHighlightCard highlight={highlight} index={index} />);
    const fills = Array.from(container.querySelectorAll('path')).map((p) => p.getAttribute('fill'));
    expect(fills.every((f) => f === color)).toBe(true);
    expect(fills.length).toBe(3);
  });
});
