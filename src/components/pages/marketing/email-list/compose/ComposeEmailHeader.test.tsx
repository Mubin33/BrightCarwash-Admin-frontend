// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';

const h = vi.hoisted(() => ({ back: vi.fn(), push: vi.fn() }));

vi.mock('@/hooks/usePermission', () => ({ usePermission: () => true }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ back: h.back, push: h.push }) }));

import { ComposeEmailHeader } from './ComposeEmailHeader';

afterEach(cleanup);

describe('ComposeEmailHeader', () => {
  it('shows the title', () => {
    render(<ComposeEmailHeader />);
    expect(screen.getByText('Compose Email')).toBeTruthy();
  });

  it('goes back in history from the chevron button', () => {
    render(<ComposeEmailHeader />);
    fireEvent.click(screen.getAllByRole('button')[0]);
    expect(h.back).toHaveBeenCalledTimes(1);
  });

  it('navigates to the email list from "Back to List"', () => {
    render(<ComposeEmailHeader />);
    fireEvent.click(screen.getByText('Back to List'));
    expect(h.push).toHaveBeenCalledWith('/marketing/email-list');
  });
});
