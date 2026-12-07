import { describe, it, expect, vi, beforeEach } from 'vitest';
import { configureStore } from '@reduxjs/toolkit';

vi.mock('@/configs/app.config', () => ({
  APP_CONFIG: { MOCK_MODE: true, DASHBOARD_MOCK: false, MOCK_DELAY_MS: 0 },
}));
vi.mock('@/lib/axios-instance', () => ({ default: { get: vi.fn() } }));
vi.mock('@/lib/api-fetch', () => ({ apiFetch: vi.fn() }));

import axiosInstance from '@/lib/axios-instance';
import { campaignApi, buildCampaignListParams, CAMPAIGN_PAGE_SIZE } from './campaign.api';
import { mockCampaigns } from '@/mocks/campaign.mock';

async function list(arg: unknown) {
  const store = configureStore({
    reducer: { [campaignApi.reducerPath]: campaignApi.reducer },
    middleware: (g) => g({ serializableCheck: false, immutableCheck: false }).concat(campaignApi.middleware),
  });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (await store.dispatch((campaignApi.endpoints as any).getCampaigns.initiate(arg, { subscribe: false }))) as {
    data: { campaigns: Array<{ name: string; status: string }>; meta: { totalItems: number } };
  };
}

beforeEach(() => vi.clearAllMocks());

describe('campaign list paging and filters (mock mode mirrors the server)', () => {
  it('a page of 0 or NaN becomes page 1', () => {
    expect(buildCampaignListParams({ page: 0 })).toEqual({ page: 1, limit: CAMPAIGN_PAGE_SIZE });
    expect(buildCampaignListParams({ page: Number.NaN, limit: 500 })).toEqual({ page: 1, limit: 100 });
  });

  it('search and status narrow the list together', async () => {
    const scheduled = mockCampaigns.filter((c) => c.status === 'SCHEDULED');
    const target = scheduled[0];
    const term = target.name.slice(0, 4).toLowerCase();
    const r = await list({ page: 1, search: term, status: 'SCHEDULED' });
    const expected = mockCampaigns.filter((c) => c.status === 'SCHEDULED' && c.name.toLowerCase().includes(term));
    expect(r.data.campaigns.map((c) => c.name)).toEqual(expected.map((c) => c.name));
    expect(r.data.campaigns.every((c) => c.status === 'SCHEDULED')).toBe(true);
    expect(axiosInstance.get).not.toHaveBeenCalled();
  });

  it('a search that matches a name with a different status returns nothing', async () => {
    const completed = mockCampaigns.find((c) => c.status === 'COMPLETED')!;
    const r = await list({ page: 1, search: completed.name, status: 'SCHEDULED' });
    expect(r.data.campaigns).toEqual([]);
    expect(r.data.meta.totalItems).toBe(0);
  });
});

describe('N-66: hidden DELETED campaigns', () => {
  it('drops DELETED rows if a server ever returns them', async () => {
    const mocked = await import('@/configs/app.config');
    (mocked.APP_CONFIG as { MOCK_MODE: boolean }).MOCK_MODE = false;
    const base = { ...mockCampaigns[0] };
    (axiosInstance.get as ReturnType<typeof vi.fn>).mockResolvedValue({
      data: { data: { campaigns: [{ ...base, id: 'a', status: 'DRAFT' }, { ...base, id: 'b', status: 'DELETED' }, { ...base, id: 'c', status: 'DELETE_BLOCKED' }], meta: { totalItems: 3 } } },
    });
    const r = await list({ page: 1 });
    (mocked.APP_CONFIG as { MOCK_MODE: boolean }).MOCK_MODE = true;
    expect(r.data.campaigns.map((c: { status: string }) => c.status)).toEqual(['DRAFT', 'DELETE_BLOCKED']);
  });
});
