// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';

vi.mock('@/components/pages/reports/ReportsContent', () => ({
  ReportsContent: () => <div data-testid="reports-content" />,
}));

import ReportsPage from './page';

afterEach(cleanup);

describe('ReportsPage', () => {
  it('renders the reports content', () => {
    render(<ReportsPage />);
    expect(screen.getByTestId('reports-content')).toBeTruthy();
  });
});
