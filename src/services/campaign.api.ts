import { apiFetch } from '@/lib/api-fetch';
import { createApi } from '@reduxjs/toolkit/query/react';
import type {
	Campaign,
	CreateCampaignRequest,
	UpdateCampaignRequest,
	CampaignListResponse,
	CampaignResponse,
	CampaignListQuery,
	CampaignListParams,
	CampaignListResult,
} from '@/types/campaign';
import { APP_CONFIG } from '@/configs/app.config';
import axiosInstance from '@/lib/axios-instance';

function delay(ms: number): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Page size used by the campaign list. The backend accepts 1 to 100 and defaults to 10. */
export const CAMPAIGN_PAGE_SIZE = 10;

/** Statuses accepted by the backend list filter (Prisma enum CampaignStatus). */
export const SERVER_CAMPAIGN_STATUSES = [
	'DRAFT',
	'SCHEDULED',
	'RUNNING',
	'COMPLETED',
	'FAILED',
	'SUSPENDED',
	'DELETE_BLOCKED',
] as const;

export function isServerCampaignStatus(status: string): boolean {
	return (SERVER_CAMPAIGN_STATUSES as readonly string[]).includes(status);
}

/**
 * Builds the query for GET /admin/campaigns/campaigns (CampaignPaginationQueryDto:
 * page, limit, search, status). A status the backend does not know would be
 * rejected with a 400, so it is left out rather than sent.
 */
export function buildCampaignListParams({ page, limit, search, status }: CampaignListQuery): CampaignListParams {
	const params: CampaignListParams = {
		page: Math.max(1, Math.floor(page) || 1),
		limit: Math.min(100, Math.max(1, Math.floor(limit ?? CAMPAIGN_PAGE_SIZE) || CAMPAIGN_PAGE_SIZE)),
	};
	const term = search?.trim();
	if (term) params.search = term;
	if (status && isServerCampaignStatus(status)) params.status = status;
	return params;
}

/** Mock mode only: applies the same search, filter and paging the backend does. */
function pageLocally(campaigns: Campaign[], { page, limit, search, status }: CampaignListParams): CampaignListResult {
	const term = search?.toLowerCase();
	const matching = campaigns.filter(
		(c) => (!term || c.name.toLowerCase().includes(term)) && (!status || c.status === status)
	);
	const totalPages = Math.ceil(matching.length / limit);
	const rows = matching.slice((page - 1) * limit, page * limit);
	return {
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
	};
}

// Transform API response to match Campaign type
function transformCampaign(apiCampaign: Campaign): Campaign {
	return {
		id: apiCampaign.id,
		name: apiCampaign.name,
		tags: apiCampaign.tags || [],
		status: apiCampaign.status || 'DRAFT',
		channelType: apiCampaign.channelType || 'EMAIL',
		scheduledAt: apiCampaign.scheduledAt || null,
		emailConfig: {
			subject: apiCampaign.emailConfig?.subject || '',
			senderName: apiCampaign.emailConfig?.senderName || '',
			senderEmail: apiCampaign.emailConfig?.senderEmail || '',
			leadGroup: {
				name: apiCampaign.emailConfig?.leadGroup?.name || '',
			},
			leadGroupId: apiCampaign.emailConfig?.leadGroupId || null,
			templateId: apiCampaign.emailConfig?.templateId || null,
			htmlContent: apiCampaign.emailConfig?.htmlContent || '',
			...(apiCampaign.emailConfig?.provisioningState && { provisioningState: apiCampaign.emailConfig.provisioningState }),
		},
		analytics: {
			PENDING: apiCampaign.analytics?.PENDING || 0,
			SENT: apiCampaign.analytics?.SENT || 0,
			DELIVERED: apiCampaign.analytics?.DELIVERED || 0,
			OPENED: apiCampaign.analytics?.OPENED || 0,
			CLICKED: apiCampaign.analytics?.CLICKED || 0,
			BOUNCED: apiCampaign.analytics?.BOUNCED || 0,
			FAILED: apiCampaign.analytics?.FAILED || 0,
		},
		createdAt: apiCampaign.createdAt || new Date().toISOString(),
		updatedAt: apiCampaign.updatedAt || new Date().toISOString(),
	};
}

export const campaignApi = createApi({
	reducerPath: 'campaignApi',
	baseQuery: async () => ({ data: null }),
	tagTypes: ['Campaigns', 'Campaign'],
	endpoints: (builder) => ({
		// GET one page of campaigns. The server pages, searches and filters (A-4).
		getCampaigns: builder.query<CampaignListResult, CampaignListQuery>({
			queryFn: async (query) => {
				try {
					const params = buildCampaignListParams(query);
					if (process.env.NODE_ENV !== "production" && APP_CONFIG.MOCK_MODE) {
						await delay(APP_CONFIG.MOCK_DELAY_MS);
						const { mockCampaigns } = await import('@/mocks/campaign.mock');
						return { data: pageLocally(mockCampaigns.map(transformCampaign), params) };
					}
					const { data } = await axiosInstance.get<CampaignListResponse>(
						'/admin/campaigns/campaigns',
						{ params }
					);
					return {
						data: {
							// DELETED campaigns are hidden by the server (N-66); drop them if an older one still sends them.
							campaigns: data.data.campaigns.filter((c) => c.status !== 'DELETED').map(transformCampaign),
							meta: data.data.meta,
						},
					};
				} catch (error) {
					return {
						error: {
							status: 500,
							data:
								error instanceof Error
									? error.message
									: 'Failed to fetch campaigns',
						},
					};
				}
			},
			providesTags: ['Campaigns'],
			keepUnusedDataFor: 60,
		}),

		// GET single campaign
		getCampaignById: builder.query<Campaign, string>({
			queryFn: async (id) => {
				try {
					if (process.env.NODE_ENV !== "production" && APP_CONFIG.MOCK_MODE) {
						await delay(APP_CONFIG.MOCK_DELAY_MS);
						const { mockCampaigns } = await import('@/mocks/campaign.mock');
						const mock = mockCampaigns.find((c) => c.id === id);
						if (!mock) throw new Error('Campaign not found');
						return { data: transformCampaign(mock) };
					}
					const { data } = await axiosInstance.get<CampaignResponse>(
						`/admin/campaigns/campaigns/${id}`
					);
					return { data: transformCampaign(data.data) };
				} catch (error) {
					return {
						error: {
							status: 500,
							data:
								error instanceof Error
									? error.message
									: 'Failed to fetch campaign',
						},
					};
				}
			},
			providesTags: (_result, _error, id) => [{ type: 'Campaign', id }],
			keepUnusedDataFor: 300,
		}),

		// CREATE campaign
		createCampaign: builder.mutation<Campaign, CreateCampaignRequest>({
			queryFn: async (campaignData) => {
				try {
					if (process.env.NODE_ENV !== "production" && APP_CONFIG.MOCK_MODE) {
						await delay(APP_CONFIG.MOCK_DELAY_MS);
						const mock: Campaign = {
							id: `cmp_${Date.now()}`,
							name: campaignData.name,
							tags: campaignData.tags || [],
							status: 'DRAFT',
							channelType: 'EMAIL',
							scheduledAt: campaignData.scheduledAt || null,
							emailConfig: {
								subject: campaignData.subject,
								senderName: campaignData.senderName,
								senderEmail: campaignData.senderEmail || '',
								leadGroup: { name: 'Mock Group' },
							},
							analytics: {
								PENDING: 0,
								SENT: 0,
								DELIVERED: 0,
								OPENED: 0,
								CLICKED: 0,
								BOUNCED: 0,
								FAILED: 0,
							},
							createdAt: new Date().toISOString(),
							updatedAt: new Date().toISOString(),
						};
						return { data: mock };
					}

					const response = await apiFetch('/admin/campaigns/campaigns', {
						method: 'POST',
						body: JSON.stringify(campaignData),
					});

					const responseData = await response.json();

					if (!response.ok) {
						return {
							error: {
								status: response.status,
								data: responseData.message || 'Failed to create campaign',
							},
						};
					}

					return { data: transformCampaign(responseData.data) };
				} catch (error) {
					return {
						error: {
							status: 500,
							data:
								error instanceof Error
									? error.message
									: 'Failed to create campaign',
						},
					};
				}
			},
			invalidatesTags: ['Campaigns'],
		}),

		// UPDATE campaign
		updateCampaign: builder.mutation<
			Campaign,
			{ id: string; data: UpdateCampaignRequest }
		>({
			queryFn: async ({ id, data }) => {
				try {
					if (process.env.NODE_ENV !== "production" && APP_CONFIG.MOCK_MODE) {
						await delay(APP_CONFIG.MOCK_DELAY_MS);
						const { mockCampaigns } = await import('@/mocks/campaign.mock');
						const mock = mockCampaigns.find((c) => c.id === id);
						if (!mock) throw new Error('Campaign not found');
						return { data: transformCampaign({ ...mock, ...data }) };
					}

					const response = await apiFetch(`/admin/campaigns/campaigns/${id}`, {
						method: 'PATCH',
						body: JSON.stringify(data),
					});

					const responseData = await response.json();

					if (!response.ok) {
						return {
							error: {
								status: response.status,
								data: responseData.message || 'Failed to update campaign',
							},
						};
					}

					return { data: transformCampaign(responseData.data) };
				} catch (error) {
					return {
						error: {
							status: 500,
							data:
								error instanceof Error
									? error.message
									: 'Failed to update campaign',
						},
					};
				}
			},
			invalidatesTags: (_result, _error, { id }) => [
				'Campaigns',
				{ type: 'Campaign', id },
			],
		}),

		// DELETE campaign
		deleteCampaign: builder.mutation<{ success: boolean }, string>({
			queryFn: async (id) => {
				try {
					if (APP_CONFIG.MOCK_MODE) {
						await delay(APP_CONFIG.MOCK_DELAY_MS);
						return { data: { success: true } };
					}

					const response = await apiFetch(`/admin/campaigns/campaigns/${id}`, {
						method: 'DELETE',
					});

					const responseData = await response.json();

					if (!response.ok) {
						return {
							error: {
								status: response.status,
								data: responseData.message || 'Failed to delete campaign',
							},
						};
					}

					return { data: { success: true } };
				} catch (error) {
					return {
						error: {
							status: 500,
							data:
								error instanceof Error
									? error.message
									: 'Failed to delete campaign',
						},
					};
				}
			},
			invalidatesTags: ['Campaigns'],
		}),

		// LAUNCH campaign
		launchCampaign: builder.mutation<{ success: boolean }, string>({
			queryFn: async (id) => {
				try {
					if (APP_CONFIG.MOCK_MODE) {
						await delay(APP_CONFIG.MOCK_DELAY_MS);
						return { data: { success: true } };
					}

					const response = await apiFetch(`/admin/campaigns/campaigns/${id}/launch`, {
						method: 'POST',
					});

					const responseData = await response.json();

					if (!response.ok) {
						return {
							error: {
								status: response.status,
								data: responseData.message || 'Failed to launch campaign',
							},
						};
					}

					return { data: { success: true } };
				} catch (error) {
					return {
						error: {
							status: 500,
							data:
								error instanceof Error
									? error.message
									: 'Failed to launch campaign',
						},
					};
				}
			},
			invalidatesTags: (_result, _error, id) => [
				'Campaigns',
				{ type: 'Campaign', id },
			],
		}),

		// CAMPAIGN status action (SUSPEND/RESTART)
		campaignStatusAction: builder.mutation<
			{ success: boolean },
			{ id: string; action: 'SUSPEND' | 'RESTART'; newScheduledAt?: string }
		>({
			queryFn: async ({ id, action, newScheduledAt }) => {
				try {
					if (APP_CONFIG.MOCK_MODE) {
						await delay(APP_CONFIG.MOCK_DELAY_MS);
						return { data: { success: true } };
					}

					const response = await apiFetch(`/admin/campaigns/campaigns/${id}/status-action`, {
						method: 'POST',
						body: JSON.stringify({ action, newScheduledAt }),
					});

					const responseData = await response.json();

					if (!response.ok) {
						return {
							error: {
								status: response.status,
								data: responseData.message || 'Failed to update campaign status',
							},
						};
					}

					return { data: { success: true } };
				} catch (error) {
					return {
						error: {
							status: 500,
							data:
								error instanceof Error
									? error.message
									: 'Failed to update campaign status',
						},
					};
				}
			},
			invalidatesTags: (_result, _error, { id }) => [
				'Campaigns',
				{ type: 'Campaign', id },
			],
		}),
	}),
});

export const {
	useGetCampaignsQuery,
	useGetCampaignByIdQuery,
	useCreateCampaignMutation,
	useUpdateCampaignMutation,
	useDeleteCampaignMutation,
	useLaunchCampaignMutation,
	useCampaignStatusActionMutation,
} = campaignApi;