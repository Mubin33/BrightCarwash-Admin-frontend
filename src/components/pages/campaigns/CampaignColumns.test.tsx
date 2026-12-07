// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { buildActions, CampaignRowActions, createCampaignColumns } from './CampaignColumns';
import { hasPermission, PERMISSIONS } from '@/lib/permissions';
import { STATUS_FILTERS } from '@/types/campaign';
import type { Campaign, CampaignStatus } from '@/types/campaign';

// The menu checks each item with usePermission; this user decides what it holds (all by default).
const perms = vi.hoisted(() => ({ user: { permissions: ['*'] as string[] } }));

vi.mock('@/hooks/usePermission', () => ({
	usePermission: (permission: string | string[]) => hasPermission(perms.user, permission),
}));

function campaign(status: CampaignStatus): Campaign {
	return {
		id: `cmp_${status.toLowerCase()}`,
		name: `${status} campaign`,
		tags: [],
		status,
		channelType: 'EMAIL',
		scheduledAt: status === 'SCHEDULED' ? '2026-12-01T10:00:00.000Z' : null,
		emailConfig: { subject: 'Hello', senderEmail: 'hello@example.com', leadGroup: { name: 'All' } },
		analytics: { PENDING: 0, SENT: 0, DELIVERED: 0, OPENED: 0, CLICKED: 0, BOUNCED: 0, FAILED: 0 },
		createdAt: '2026-10-01T10:00:00.000Z',
		updatedAt: '2026-10-01T10:00:00.000Z',
	};
}

const handlers = () => ({
	onEdit: vi.fn(),
	onDelete: vi.fn(),
	onLaunch: vi.fn(),
	onStatusAction: vi.fn(),
});

function labels(status: CampaignStatus) {
	return buildActions(campaign(status), handlers()).map((i) => ({ label: i.label, disabled: !!i.disabled }));
}

describe('AU2 / A-3: campaign row actions follow the backend statuses', () => {
	afterEach(() => {
		cleanup();
		perms.user = { permissions: ['*'] };
	});

	it('offers Suspend for a scheduled campaign, gated by campaign:change_status', () => {
		const items = buildActions(campaign('SCHEDULED'), handlers());
		const suspend = items.find((i) => i.label === 'Suspend');
		expect(suspend).toBeDefined();
		expect(suspend!.disabled).toBe(false);
		expect(suspend!.permission).toBe(PERMISSIONS.campaign.change_status);
		expect(items.find((i) => i.label === 'Restart')).toBeUndefined();
	});

	it('calls the SUSPEND action for a scheduled campaign', () => {
		const h = handlers();
		const row = campaign('SCHEDULED');
		buildActions(row, h).find((i) => i.label === 'Suspend')!.onClick();
		expect(h.onStatusAction).toHaveBeenCalledWith(row, 'SUSPEND');
	});

	it('offers Restart, not Suspend, for a suspended campaign', () => {
		expect(labels('SUSPENDED').map((l) => l.label)).toEqual(['Edit', 'Restart', 'Delete']);
	});

	it('keeps Edit and Delete enabled for a scheduled campaign', () => {
		expect(labels('SCHEDULED').filter((l) => l.label === 'Edit' || l.label === 'Delete')).toEqual([
			{ label: 'Edit', disabled: false },
			{ label: 'Delete', disabled: false },
		]);
	});

	it('keeps Edit and Delete enabled for a running campaign (backend allows name/tags edit and delete)', () => {
		expect(labels('RUNNING')).toEqual([
			{ label: 'Edit', disabled: false },
			{ label: 'Delete', disabled: false },
		]);
	});

	it('gives draft, completed and failed their own menus', () => {
		expect(labels('DRAFT')).toEqual([
			{ label: 'Edit', disabled: false },
			{ label: 'Launch', disabled: false },
			{ label: 'Delete', disabled: false },
		]);
		expect(labels('COMPLETED')).toEqual([
			{ label: 'Edit', disabled: true },
			{ label: 'Delete', disabled: true },
		]);
		expect(labels('FAILED')).toEqual([
			{ label: 'Edit', disabled: false },
			{ label: 'Delete', disabled: false },
		]);
	});

	it('has no ACTIVE status: the filter lists exactly the backend statuses', () => {
		expect([...STATUS_FILTERS].sort()).toEqual(['COMPLETED', 'DELETE_BLOCKED', 'DRAFT', 'FAILED', 'RUNNING', 'SCHEDULED', 'SUSPENDED']);
	});

	it('renders a distinct status badge for a failed campaign', () => {
		const statusColumn = createCampaignColumns(handlers()).find((c) => c.key === 'status')!;
		const { container: failed } = render(<>{statusColumn.render!(campaign('FAILED'))}</>);
		expect(failed.textContent).toBe('FAILED');
		const failedClass = failed.querySelector('span')!.className;
		cleanup();
		const { container: draft } = render(<>{statusColumn.render!(campaign('DRAFT'))}</>);
		expect(failedClass).not.toBe(draft.querySelector('span')!.className);
	});

	it('restarts a suspended campaign with the date picked in the picker', async () => {
		const h = handlers();
		h.onStatusAction.mockResolvedValue(true);
		const row = campaign('SUSPENDED');
		render(<CampaignRowActions row={row} {...h} />);

		fireEvent.click(document.querySelector('.lucide-ellipsis')!.parentElement!);
		fireEvent.click(screen.getByText('Restart'));
		expect(h.onStatusAction).not.toHaveBeenCalled();
		expect(screen.getByText('Schedule Campaign')).toBeTruthy();

		fireEvent.click(screen.getByRole('button', { name: 'Schedule' }));
		await waitFor(() => expect(h.onStatusAction).toHaveBeenCalledTimes(1));
		const [calledRow, action, newScheduledAt] = h.onStatusAction.mock.calls[0];
		expect(calledRow).toBe(row);
		expect(action).toBe('RESTART');
		expect(new Date(newScheduledAt).getTime()).toBeGreaterThan(Date.now());
		await waitFor(() => expect(screen.queryByText('Schedule Campaign')).toBeNull());
	});
});

describe('A-27: Launch in the row menu needs campaign:launch, as the server does', () => {
	afterEach(() => {
		cleanup();
		perms.user = { permissions: ['*'] };
	});

	function openMenu(row: Campaign) {
		render(<CampaignRowActions row={row} {...handlers()} />);
		fireEvent.click(document.querySelector('.lucide-ellipsis')!.parentElement!);
	}

	it('gates the Launch item on campaign:launch, not campaign:update', () => {
		const launch = buildActions(campaign('DRAFT'), handlers()).find((i) => i.label === 'Launch');
		expect(launch!.permission).toBe(PERMISSIONS.campaign.launch);
	});

	it('shows no Launch item to a user with campaign:update but not campaign:launch', () => {
		perms.user = { permissions: ['campaign:read', 'campaign:update', 'campaign:delete'] };
		openMenu(campaign('DRAFT'));
		expect(screen.getByText('Edit')).toBeTruthy();
		expect(screen.getByText('Delete')).toBeTruthy();
		expect(screen.queryByText('Launch')).toBeNull();
	});

	it('shows Launch to a user holding campaign:launch', () => {
		perms.user = { permissions: ['campaign:read', 'campaign:launch'] };
		openMenu(campaign('DRAFT'));
		expect(screen.getByText('Launch')).toBeTruthy();
		expect(screen.queryByText('Edit')).toBeNull();
	});
});
