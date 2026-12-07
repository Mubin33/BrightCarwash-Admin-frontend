import { describe, it, expect } from 'vitest';
import {
    formatCurrency,
    formatRowsForExport,
    mapStatsToMetrics,
    toDollarAmount,
} from './payment-utils';
import type { PaymentStatsData } from '@/types/payment';

const zero = { value: 0, percentage: '0%', status: 'up' as const };

function stats(overrides: Partial<PaymentStatsData> = {}): PaymentStatsData {
    return {
        totalRevenue: { value: 45, percentage: '+100%', status: 'up' },
        paidDeposits: { value: 1, percentage: '+100%', status: 'up' },
        pending: zero,
        failed: zero,
        ...overrides,
    };
}

describe('AU1 / A-2: payment amounts are dollars', () => {
    it('formats a stored 45.00 as $45.00, not $0.45', () => {
        expect(formatCurrency(45)).toBe('$45.00');
        expect(formatCurrency(45.0, 'USD')).toBe('$45.00');
    });

    it('formats the decimal string 12345.00 sent by the API as $12,345.00', () => {
        expect(formatCurrency('12345.00')).toBe('$12,345.00');
        expect(toDollarAmount('120.50')).toBe(120.5);
    });

    it('treats a missing or malformed amount as $0.00 and a missing currency as USD', () => {
        expect(formatCurrency(undefined)).toBe('$0.00');
        expect(formatCurrency('not a number')).toBe('$0.00');
        expect(formatCurrency(45, '')).toBe('$45.00');
    });

    it('shows the Total Revenue card in dollars', () => {
        const [revenue] = mapStatsToMetrics(stats({ totalRevenue: { value: 12345, percentage: '+10.0%', status: 'up' } }));
        expect(revenue.value).toBe('$12,345.00');
        expect(revenue.changeDirection).toBe('up');
    });

    it('formats the client-side export rows in dollars and leaves other rows alone', () => {
        const rows = formatRowsForExport([
            { id: 'a', amount: 45, currency: 'USD' },
            { id: 'b', amount: '12345.00', currency: 'USD' },
            { id: 'c', name: 'no amount' },
        ]);
        expect(rows[0].amount).toBe('$45.00');
        expect(rows[1].amount).toBe('$12,345.00');
        expect(rows[2]).toEqual({ id: 'c', name: 'no amount' });
    });
});

describe('UAT 6 Nov bug 11: only cards that checkout really records', () => {
    it('shows Total Revenue and Paid Deposits, and no "Not tracked" Pending or Failed card', () => {
        const metrics = mapStatsToMetrics(stats());
        expect(metrics.map((m) => m.id)).toEqual(['total-revenue', 'paid-deposits']);
        expect(metrics.some((m) => m.value === 'Not tracked' || m.vsLabel === 'No data recorded yet')).toBe(false);
    });

    it('ignores pending and failed figures from the API', () => {
        const metrics = mapStatsToMetrics(stats({ failed: { value: 2, percentage: '+100%', status: 'up' } }));
        expect(metrics).toHaveLength(2);
    });
});

describe('AU1 / A-2: zero-against-zero cards', () => {

    it('draws no trend arrow for zero against zero on the tracked cards', () => {
        const metrics = mapStatsToMetrics(stats({ totalRevenue: zero, paidDeposits: zero }));
        expect(metrics[0].value).toBe('$0.00');
        expect(metrics[0].changeDirection).toBe('none');
        expect(metrics[1].value).toBe('0');
        expect(metrics[1].changeDirection).toBe('none');
    });

    it('keeps the arrow for a real drop to zero', () => {
        const metrics = mapStatsToMetrics(stats({ paidDeposits: { value: 0, percentage: '-100.0%', status: 'down' } }));
        expect(metrics[1].changeDirection).toBe('down');
    });
});
