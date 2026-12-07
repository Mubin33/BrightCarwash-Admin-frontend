// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import { EmailListSkeleton } from './EmailListSkeleton';

afterEach(cleanup);

describe('EmailListSkeleton', () => {
  it('renders only animated placeholders (no interactive content)', () => {
    const { container } = render(<EmailListSkeleton />);
    expect(container.querySelectorAll('.animate-pulse').length).toBe(4);
    expect(container.textContent).toBe('');
    expect(container.querySelector('button, input, a')).toBeNull();
  });
});
