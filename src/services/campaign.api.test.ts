import { describe, it, expect, vi, beforeEach } from 'vitest';
import { configureStore } from '@reduxjs/toolkit';
import axiosInstance from '@/lib/axios-instance';
import { campaignApi, buildCampaignListParams, CAMPAIGN_PAGE_SIZE } from './campaign.api';
import type { Campaign, CampaignListParams, CampaignListResult, CampaignStatus } from '@/types/campaign';

vi.mock('@/lib/axios-instance', () => ({
	default: { get: vi.fn() },
}));

vi.mock('@/lib/api-fetch', () => ({
	apiFetch: vi.fn(),
}));

const STATUSES: CampaignStatus[] = ['DRAFT', 'SCHEDULED', 'COMPLETED', 'SUSPENDED', 'RUNNING'];

// 25 campaigns, newest first, as the backend orders them (createdAt desc).
const SERVER_CAMPAIGNS: Campaign[] = Array.from({ length: 25 }, (_, i) => {
	const n = 25 - i;
	return {
		id: `cmp_${String(n).padStart(2, '0')}`,
		name: n === 1 ? 'Oldest winter promo' : `Campaign ${n}`,
		tags: [],
		status: STATUSES[n % STATUSES.length],
		channelType: 'EMAIL',
		scheduledAt: null,
		emailConfig: { subject: `Subject ${n}`, senderEmail: 'hello@example.com', leadGroup: { name: 'All' } },
		analytics: { PENDING: 0, SENT: 0, DELIVERED: 0, OPENED: 0, CLICKED: 0, BOUNCED: 0, FAILED: 0 },
		createdAt: new Date(Date.UTC(2026, 0, n)).toISOString(),
		updatedAt: new Date(Date.UTC(2026, 0, n)).toISOString(),
	};
});

/** Fake of CampaignOrchestratorService.findAll: default limit 10, name search, status filter. */
function fakeServer(_url: string, config?: { params?: Partial<CampaignListParams> }) {
	const params = config?.params ?? {};
	const page = Number(params.page) || 1;
	const limit = Number(params.limit) || 10;
	const term = params.search?.toLowerCase();
	const matching = SERVER_CAMPAIGNS.filter(
		(c) => (!term || c.name.toLowerCase().includes(term)) && (!params.status || c.status === params.status),
	);
	const rows = matching.slice((page - 1) * limit, page * limit);
	const totalPages = Math.ceil(matching.length / limit);
	return Promise.resolve({
		data: {
			success: true,
			message: 'Campaigns retrieved successfully',
			data: {
				campaigns: rows,
				meta: {
					totalItems: matching.length,
					itemCount: rows.length,
					itemsPerPage: limit,
					totalPages,
					currentPage: page,
					hasNextPage: page < totalPages,
					hasPreviousPage: page > 1,
				},
			},
		},
	});
}

function createStore() {
	return configureStore({
		reducer: { [campaignApi.reducerPath]: campaignApi.reducer },
		middleware: (gdm) => gdm().concat(campaignApi.middleware),
	});
}

async function fetchPage(store: ReturnType<typeof createStore>, query: Parameters<typeof campaignApi.endpoints.getCampaigns.initiate>[0]) {
	const result = await store.dispatch(campaignApi.endpoints.getCampaigns.initiate(query));
	return result.data as CampaignListResult;
}

describe('AU3 / A-4: the campaign list is paged, searched and filtered by the server', () => {
	let store: ReturnType<typeof createStore>;

	beforeEach(() => {
		vi.mocked(axiosInstance.get).mockReset();
		vi.mocked(axiosInstance.get).mockImplementation(fakeServer as never);
		store = createStore();
	});

	it('sends page, limit, search and status to the server', async () => {
		await fetchPage(store, { page: 2, limit: 10, search: '  winter ', status: 'SCHEDULED' });
		expect(axiosInstance.get).toHaveBeenCalledWith('/admin/campaigns/campaigns', {
			params: { page: 2, limit: 10, search: 'winter', status: 'SCHEDULED' },
		});
	});

	it('reaches every one of 25 campaigns by paging', async () => {
		const seen = new Set<string>();
		let page = 1;
		let totalPages = 1;
		do {
			const result = await fetchPage(store, { page, limit: CAMPAIGN_PAGE_SIZE });
			result.campaigns.forEach((c) => seen.add(c.id));
			totalPages = result.meta.totalPages;
			page += 1;
		} while (page <= totalPages);
		expect(totalPages).toBe(3);
		expect(seen.size).toBe(25);
		expect(seen.has('cmp_01')).toBe(true);
	});

	it('finds the oldest campaign by searching, though it is not among the 10 newest', async () => {
		const result = await fetchPage(store, { page: 1, search: 'oldest' });
		expect(result.campaigns.map((c) => c.id)).toEqual(['cmp_01']);
		expect(result.meta.totalItems).toBe(1);
	});

	it('filters by status on the server across all pages', async () => {
		const result = await fetchPage(store, { page: 1, limit: 100, status: 'SUSPENDED' });
		const expected = SERVER_CAMPAIGNS.filter((c) => c.status === 'SUSPENDED').map((c) => c.id);
		expect(result.campaigns.map((c) => c.id)).toEqual(expected);
		expect(result.campaigns.every((c) => c.status === 'SUSPENDED')).toBe(true);
	});
});

describe('AU3 / A-4: buildCampaignListParams', () => {
	it('defaults the limit and drops an empty search', () => {
		expect(buildCampaignListParams({ page: 1, search: '   ' })).toEqual({ page: 1, limit: CAMPAIGN_PAGE_SIZE });
	});

	it('keeps page and limit inside what the backend accepts', () => {
		expect(buildCampaignListParams({ page: 0, limit: 500 })).toEqual({ page: 1, limit: 100 });
	});

	it('falls back to the default limit for a zero or non-numeric limit', () => {
		expect(buildCampaignListParams({ page: 1, limit: 0 }).limit).toBe(CAMPAIGN_PAGE_SIZE);
		expect(buildCampaignListParams({ page: 1, limit: Number.NaN }).limit).toBe(CAMPAIGN_PAGE_SIZE);
		expect(buildCampaignListParams({ page: Number.NaN, limit: 5 })).toEqual({ page: 1, limit: 5 });
	});

	it('never sends a status the backend would reject', () => {
		expect(buildCampaignListParams({ page: 1, status: 'ACTIVE' })).toEqual({ page: 1, limit: CAMPAIGN_PAGE_SIZE });
		expect(buildCampaignListParams({ page: 1, status: 'FAILED' }).status).toBe('FAILED');
	});
});
