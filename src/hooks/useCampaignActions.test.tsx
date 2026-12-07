// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useCampaignActions } from './useCampaignActions';
import type { Campaign } from '@/types/campaign';

const statusAction = vi.fn();
const unwrap = vi.fn();
const confirm = vi.hoisted(() => vi.fn());

vi.mock('@/components/ui/ConfirmProvider', () => ({
	useConfirm: () => confirm,
}));

vi.mock('next/navigation', () => ({
	useRouter: () => ({ push: vi.fn() }),
}));

vi.mock('react-toastify', () => ({
	toast: { success: vi.fn(), error: vi.fn() },
}));

vi.mock('@/services/campaign.api', () => ({
	useDeleteCampaignMutation: () => [vi.fn()],
	useLaunchCampaignMutation: () => [vi.fn()],
	useCampaignStatusActionMutation: () => [statusAction],
}));

const row = { id: 'cmp_1', name: 'Autumn promo', status: 'SCHEDULED' } as Campaign;

describe('AU2 / A-3: suspend and restart call POST /status-action', () => {
	beforeEach(() => {
		statusAction.mockReset().mockReturnValue({ unwrap });
		unwrap.mockReset().mockResolvedValue({ success: true });
		confirm.mockReset().mockResolvedValue(true);
	});
	afterEach(() => vi.restoreAllMocks());

	it('suspends a scheduled campaign after confirmation', async () => {
		const { result } = renderHook(() => useCampaignActions());
		await expect(result.current.handleStatusAction(row, 'SUSPEND')).resolves.toBe(true);
		expect(statusAction).toHaveBeenCalledWith({ id: 'cmp_1', action: 'SUSPEND', newScheduledAt: undefined });
	});

	it('does nothing when the suspend is not confirmed', async () => {
		confirm.mockResolvedValue(false);
		const { result } = renderHook(() => useCampaignActions());
		await expect(result.current.handleStatusAction(row, 'SUSPEND')).resolves.toBe(false);
		expect(statusAction).not.toHaveBeenCalled();
	});

	it('asks through the in-app dialog, never the native browser confirm (UAT 6 Nov bug 7)', async () => {
		const native = vi.spyOn(window, 'confirm');
		const { result } = renderHook(() => useCampaignActions());
		await result.current.handleStatusAction(row, 'SUSPEND');
		expect(confirm).toHaveBeenCalledWith(
			expect.objectContaining({ title: 'Suspend campaign', confirmLabel: 'Suspend' }),
		);
		expect(native).not.toHaveBeenCalled();
	});

	it('restarts with the new date', async () => {
		const { result } = renderHook(() => useCampaignActions());
		const when = '2026-12-24T09:00:00.000Z';
		await expect(result.current.handleStatusAction({ ...row, status: 'SUSPENDED' }, 'RESTART', when)).resolves.toBe(true);
		expect(statusAction).toHaveBeenCalledWith({ id: 'cmp_1', action: 'RESTART', newScheduledAt: when });
	});

	it('reports a refused call as a failure', async () => {
		unwrap.mockRejectedValue({ data: 'Only future-scheduled campaigns can be suspended.' });
		vi.spyOn(console, 'error').mockImplementation(() => {});
		const { result } = renderHook(() => useCampaignActions());
		await expect(result.current.handleStatusAction(row, 'SUSPEND')).resolves.toBe(false);
	});
});
