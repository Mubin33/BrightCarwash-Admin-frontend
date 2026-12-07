// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { render, screen, cleanup, renderHook } from '@testing-library/react';
import { paymentsColumns } from './PaymentsColumns';
import { MetricCard } from '@/components/ui/MetricCard';
import { mapStatsToMetrics } from '@/lib/payment-utils';
import { useExportExcel } from '@/hooks/useExportExcel';
import type { PaymentTransaction } from '@/types/payment';

const exportToExcel = vi.fn();

vi.mock('@/lib/excel-export', () => ({
    exportToExcel: (...args: unknown[]) => exportToExcel(...args),
}));

vi.mock('react-toastify', () => ({
    toast: { success: vi.fn(), warning: vi.fn(), error: vi.fn() },
}));

vi.mock('@/components/ui/Icon', () => ({
    Icon: ({ name }: { name: string }) => <span data-testid="trend-icon" data-name={name} />,
}));

function tx(id: string, amount: number): PaymentTransaction {
    return {
        id,
        transactionId: `sq-${id}`,
        customerName: 'Jane Doe',
        service: 'Full detail',
        amount,
        currency: 'USD',
        status: 'PAID',
        date: '2026-10-01T10:00:00.000Z',
        leadId: 'lead-1',
    };
}

const amountColumn = paymentsColumns.find((c) => c.key === 'amount')!;

describe('AU1 / A-2: table, card and export show the same dollar amounts', () => {
    beforeEach(() => exportToExcel.mockClear());
    afterEach(() => cleanup());

    it('renders the table amount 45.00 as $45.00', () => {
        render(<>{amountColumn.render!(tx('a', 45))}</>);
        expect(screen.getByText('$45.00')).toBeTruthy();
    });

    it('renders the table amount 12345.00 as $12,345.00', () => {
        render(<>{amountColumn.render!(tx('b', 12345))}</>);
        expect(screen.getByText('$12,345.00')).toBeTruthy();
    });

    it('exports 45.00 and 120.50 as $45.00 and $120.50 from the client-side fallback', async () => {
        const { result } = renderHook(() =>
            useExportExcel({
                data: [tx('a', 45), tx('b', 120.5)],
                columns: [{ key: 'amount', header: 'Amount' }],
                filename: 'payments-export',
            }),
        );
        await result.current.handleExport();
        expect(exportToExcel).toHaveBeenCalledTimes(1);
        const rows = exportToExcel.mock.calls[0][0] as Record<string, unknown>[];
        expect(rows.map((r) => r.amount)).toEqual(['$45.00', '$120.50']);
    });

    it('shows the revenue card in dollars with a trend arrow, and has no Failed card', () => {
        const metrics = mapStatsToMetrics({
            totalRevenue: { value: 165.5, percentage: '+100%', status: 'up' },
            paidDeposits: { value: 2, percentage: '+100%', status: 'up' },
            pending: { value: 0, percentage: '0%', status: 'up' },
            failed: { value: 0, percentage: '0%', status: 'up' },
        });
        const { container: revenue } = render(<MetricCard data={metrics[0]} />);
        expect(revenue.textContent).toContain('$165.50');
        expect(revenue.querySelector('[data-testid="trend-icon"]')).not.toBeNull();
        cleanup();

        expect(metrics).toHaveLength(2);
        expect(metrics.some((m) => m.id === 'failed' || m.id === 'pending')).toBe(false);
    });
});
