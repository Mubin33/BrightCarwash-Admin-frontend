// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { toast } from 'react-toastify';
import { useCampaignActions } from './useCampaignActions';
import type { Campaign } from '@/types/campaign';

const statusAction = vi.fn();
const unwrap = vi.fn();

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('react-toastify', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('@/services/campaign.api', () => ({
  useDeleteCampaignMutation: () => [vi.fn()],
  useLaunchCampaignMutation: () => [vi.fn()],
  useCampaignStatusActionMutation: () => [statusAction],
}));

const row = { id: 'cmp_9', name: 'Winter promo', status: 'SUSPENDED' } as Campaign;

describe('campaign status action errors', () => {
  beforeEach(() => {
    statusAction.mockReset().mockReturnValue({ unwrap });
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => vi.restoreAllMocks());

  it('joins a validation message list from the backend', async () => {
    unwrap.mockRejectedValue({ data: ['newScheduledAt must be in the future', 'action is invalid'] });
    const { result } = renderHook(() => useCampaignActions());
    await expect(result.current.handleStatusAction(row, 'RESTART', '2020-01-01T00:00:00Z')).resolves.toBe(false);
    expect(toast.error).toHaveBeenCalledWith('newScheduledAt must be in the future, action is invalid');
  });

  it('falls back to a generic restart message when the error has no text', async () => {
    unwrap.mockRejectedValue({});
    const { result } = renderHook(() => useCampaignActions());
    await expect(result.current.handleStatusAction(row, 'RESTART', '2030-01-01T00:00:00Z')).resolves.toBe(false);
    expect(toast.error).toHaveBeenCalledWith('Failed to restart campaign');
  });
});
