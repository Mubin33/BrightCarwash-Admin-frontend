// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { toast } from 'react-toastify';
import { useCampaignActions } from './useCampaignActions';
import type { Campaign } from '@/types/campaign';

const unwrap = vi.fn();
const del = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('react-toastify', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('@/components/ui/ConfirmProvider', () => ({ useConfirm: () => vi.fn().mockResolvedValue(true) }));
vi.mock('@/services/campaign.api', () => ({
  useDeleteCampaignMutation: () => [del],
  useLaunchCampaignMutation: () => [vi.fn()],
  useCampaignStatusActionMutation: () => [vi.fn()],
}));

const row = { id: 'c1', name: 'Winter', status: 'SCHEDULED' } as Campaign;

describe('N-66: delete shows the server message (409 when Brevo refuses)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    del.mockReturnValue({ unwrap });
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  it('shows the 409 message from the server', async () => {
    unwrap.mockRejectedValue({ status: 409, data: 'Brevo did not confirm that remote campaign 12 was cancelled. The campaign is marked DELETE_BLOCKED and kept.' });
    const { result } = renderHook(() => useCampaignActions());
    await result.current.handleDelete(row);
    expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('DELETE_BLOCKED'));
  });

  it('falls back to the generic message when the error has no text', async () => {
    unwrap.mockRejectedValue({});
    const { result } = renderHook(() => useCampaignActions());
    await result.current.handleDelete(row);
    expect(toast.error).toHaveBeenCalledWith('Failed to delete campaign');
  });

  it('joins a list of validation messages', async () => {
    unwrap.mockRejectedValue({ data: ['first', 'second'] });
    const { result } = renderHook(() => useCampaignActions());
    await result.current.handleDelete(row);
    expect(toast.error).toHaveBeenCalledWith('first, second');
  });
});
