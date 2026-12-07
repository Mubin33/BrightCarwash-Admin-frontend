import type { PaymentStatsData } from '@/types/payment';
import type { MetricCard } from '@/types/dashboard';

type StatEntry = PaymentStatsData[keyof PaymentStatsData];

/**
 * The backend stores payment amounts in dollars (Prisma Decimal(10, 2)), and the
 * API sends them as a number or as a decimal string such as "12345.00".
 * Anything that is not a finite number is treated as 0.
 */
export function toDollarAmount(amount: number | string | null | undefined): number {
    const value = typeof amount === 'string' ? Number.parseFloat(amount) : amount;
    return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

/** Formats a dollar amount. The amount is already in dollars: it is not divided by 100. */
export function formatCurrency(amount: number | string | null | undefined, currency: string = 'USD'): string {
    return new Intl.NumberFormat('en-US', {
        style: 'currency',
        currency: currency || 'USD',
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    }).format(toDollarAmount(amount));
}


export function formatTransactionAmount(amount: number | string, currency: string = 'USD'): string {
    return formatCurrency(amount, currency);
}

/**
 * The backend reports "0%" only when the current and the previous period are both
 * zero (a real change of nothing between two non-zero periods is "+0.0%").
 */
export function isZeroAgainstZero(stat: StatEntry): boolean {
    return toDollarAmount(stat.value) === 0 && stat.percentage.trim() === '0%';
}

function trend(stat: StatEntry): MetricCard['changeDirection'] {
    if (isZeroAgainstZero(stat)) return 'none';
    return stat.status === 'up' ? 'up' : 'down';
}

/**
 * Only the figures checkout really records get a card. Checkout writes a payment
 * row once Square has captured the charge, so Pending and Failed are never
 * populated and have no card (UAT 6 Nov, bug 11). They return if checkout starts
 * recording unsettled or declined payments.
 */
export function mapStatsToMetrics(statsData: PaymentStatsData): MetricCard[] {
    return [
        {
            id: 'total-revenue',
            heading: 'Total Revenue',
            value: formatCurrency(statsData.totalRevenue.value),
            changePercent: statsData.totalRevenue.percentage,
            changeDirection: trend(statsData.totalRevenue),
            vsLabel: 'vs last period',
        },
        {
            id: 'paid-deposits',
            heading: 'Paid Deposits',
            value: String(statsData.paidDeposits.value || 0),
            changePercent: statsData.paidDeposits.percentage,
            changeDirection: trend(statsData.paidDeposits),
            vsLabel: 'vs last period',
        },
    ];
}

/** Formats the amount of every row that carries an amount and a currency, for the client-side export. */
export function formatRowsForExport(rows: Record<string, unknown>[]): Record<string, unknown>[] {
    return rows.map((record) => {
        if ('amount' in record && 'currency' in record) {
            return {
                ...record,
                amount: formatCurrency(record.amount as number | string, record.currency as string),
            };
        }
        return record;
    });
}

export const PAYMENT_EXPORT_COLUMNS = [
    { key: 'id', header: 'Transaction ID' },
    { key: 'amount', header: 'Amount' },
    { key: 'status', header: 'Status' },
    { key: 'method', header: 'Payment Method' },
    { key: 'customerName', header: 'Customer Name' },
    { key: 'date', header: 'Date' },
];
