// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { paymentsColumns } from './PaymentsColumns';
import type { PaymentTransaction } from '@/types/payment';

const base = {
  id: 'p1',
  customerName: 'Jane Doe',
  service: 'Premium Wash',
  transactionId: 'txn_123',
  amount: 12345,
  currency: 'USD',
  status: 'PAID',
  date: '2024-03-10T12:00:00Z',
} as unknown as PaymentTransaction;

const col = (key: string) => paymentsColumns.find((c) => c.key === key)!;
const renderCell = (key: string, row: PaymentTransaction = base) =>
  render(<div data-testid="cell">{col(key).render!(row)}</div>);

afterEach(cleanup);

describe('paymentsColumns', () => {
  it('defines the expected columns in order', () => {
    expect(paymentsColumns.map((c) => c.key)).toEqual([
      'customerName', 'service', 'transactionId', 'amount', 'status', 'date',
    ]);
    expect(paymentsColumns.map((c) => c.header)).toEqual([
      'Customer Name', 'Service', 'Transaction ID', 'Amount', 'Status', 'Date',
    ]);
  });

  it('renders customer name with two-letter uppercase initials', () => {
    renderCell('customerName');
    expect(screen.getByText('Jane Doe')).toBeTruthy();
    expect(screen.getByText('JD')).toBeTruthy();
  });

  it('limits initials to two characters for long names', () => {
    renderCell('customerName', { ...base, customerName: 'mary jane watson' });
    expect(screen.getByText('MJ')).toBeTruthy();
  });

  // The API can return a null customer_name: the cell renders a placeholder instead of crashing.
  it('does not crash when customerName is null', () => {
    expect(() =>
      renderCell('customerName', { ...base, customerName: null } as unknown as PaymentTransaction),
    ).not.toThrow();
    expect(screen.getByText('Unknown customer')).toBeTruthy();
  });

  it('renders service with title attribute', () => {
    renderCell('service');
    const el = screen.getByText('Premium Wash');
    expect(el.getAttribute('title')).toBe('Premium Wash');
  });

  it('renders transaction id', () => {
    renderCell('transactionId');
    expect(screen.getByText('txn_123')).toBeTruthy();
  });

  // Amounts are dollars since #121 (they were cents).
  it('formats amount (dollars) as currency', () => {
    renderCell('amount');
    expect(screen.getByText('$12,345.00')).toBeTruthy();
  });

  it.each([
    ['PAID', 'text-[#006F1F]'],
    ['FAILED', 'text-[#C62828]'],
    ['PENDING', 'text-muted'],
  ])('styles status %s', (status, cls) => {
    renderCell('status', { ...base, status } as unknown as PaymentTransaction);
    expect(screen.getByText(status).className).toContain(cls);
  });

  it('formats the date as short month, day, year', () => {
    renderCell('date');
    expect(screen.getByText('Mar 10, 2024')).toBeTruthy();
  });

  // Payment dates are formatted in the business time zone (BUSINESS_TIMEZONE), not the browser's
  it('renders the same calendar date regardless of the browser timezone', () => {
    const original = process.env.TZ;
    const texts: string[] = [];
    try {
      for (const tz of ['Pacific/Pago_Pago', 'Pacific/Kiritimati']) {
        process.env.TZ = tz;
        const { unmount } = renderCell('date', { ...base, date: '2024-03-10T12:00:00Z' } as PaymentTransaction);
        texts.push(screen.getByTestId('cell').textContent || '');
        unmount();
      }
    } finally {
      if (original === undefined) delete process.env.TZ;
      else process.env.TZ = original;
    }
    expect(texts[0]).toBe(texts[1]);
  });
});
