// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import React from 'react';
import { render, screen, cleanup } from '@testing-library/react';
import { buildActions, createCampaignColumns } from './CampaignColumns';
import { STATUS_FILTERS } from '@/types/campaign';
import type { Campaign } from '@/types/campaign';
import { isServerCampaignStatus } from '@/services/campaign.api';

vi.mock('@/hooks/usePermission', () => ({ usePermission: () => true }));

function campaign(status: string): Campaign {
	return {
		id: 'c1',
		name: 'Winter',
		tags: [],
		status: status as Campaign['status'],
		channelType: 'EMAIL',
		scheduledAt: null,
		emailConfig: { subject: 'Hi', senderEmail: 'a@b.c', leadGroup: { name: 'All' } },
		analytics: { PENDING: 0, SENT: 0, DELIVERED: 0, OPENED: 0, CLICKED: 0, BOUNCED: 0, FAILED: 0 },
		createdAt: '2026-10-01T10:00:00.000Z',
		updatedAt: '2026-10-01T10:00:00.000Z',
	};
}
const h = () => ({ onEdit: vi.fn(), onDelete: vi.fn(), onLaunch: vi.fn(), onStatusAction: vi.fn() });

afterEach(cleanup);

describe('N-66: DELETE_BLOCKED campaigns', () => {
	it('never offers Launch, Suspend or Restart, and cannot be edited', () => {
		const items = buildActions(campaign('DELETE_BLOCKED'), h());
		const labels = items.map((i) => i.label);
		expect(labels).not.toContain('Launch');
		expect(labels).not.toContain('Suspend');
		expect(labels).not.toContain('Restart');
		expect(items.find((i) => i.label === 'Edit')?.disabled).toBe(true);
	});

	it('keeps Delete available so the delete can be retried', () => {
		const del = buildActions(campaign('DELETE_BLOCKED'), h()).find((i) => i.label === 'Delete');
		expect(del?.disabled).toBeFalsy();
	});

	it('shows a distinct, readable badge with an explanation', () => {
		const col = createCampaignColumns(h()).find((c) => c.key === 'status')!;
		render(<>{col.render!(campaign('DELETE_BLOCKED'))}</>);
		const badge = screen.getByText('Delete blocked');
		expect(badge.getAttribute('title')).toMatch(/Brevo/);
	});

	it('lists DELETE_BLOCKED as a filter and never the hidden DELETED status', () => {
		expect(STATUS_FILTERS).toContain('DELETE_BLOCKED');
		expect((STATUS_FILTERS as string[]).includes('DELETED')).toBe(false);
		expect(isServerCampaignStatus('DELETE_BLOCKED')).toBe(true);
	});

	it('an unknown future status renders without crashing', () => {
		const col = createCampaignColumns(h()).find((c) => c.key === 'status')!;
		render(<>{col.render!(campaign('SOMETHING_NEW'))}</>);
		expect(screen.getByText('SOMETHING_NEW')).toBeTruthy();
	});
});

describe('status badge contrast (#176)', () => {
	it.each([
		['DRAFT', 'text-muted'],
		['DELETED', 'text-muted'],
		['SCHEDULED', 'text-[#8A5A00]'],
	])('%s uses a contrast-safe text colour', (status, cls) => {
		const col = createCampaignColumns(h()).find((c) => c.key === 'status')!;
		const { container } = render(<>{col.render!(campaign(status))}</>);
		const badge = container.querySelector('span') as HTMLElement;
		expect(badge.className).toContain(cls);
		expect(badge.className).not.toContain('#777980');
		expect(badge.className).not.toContain('text-[#FFAF00]');
	});
});
