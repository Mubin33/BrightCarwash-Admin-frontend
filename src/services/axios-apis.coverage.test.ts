import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { configureStore } from '@reduxjs/toolkit';

const flags = vi.hoisted(() => {
  process.env.NEXT_PUBLIC_AI_BASE_URL = 'https://ai.example.com/';
  return { mock: false, dash: false };
});

vi.mock('@/configs/app.config', () => ({
  APP_CONFIG: {
    get MOCK_MODE() {
      return flags.mock;
    },
    get DASHBOARD_MOCK() {
      return flags.dash;
    },
    MOCK_DELAY_MS: 0,
  },
}));
vi.mock('@/lib/axios-instance', () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn(), request: vi.fn() },
}));
vi.mock('@/lib/api-fetch', () => ({ fetchFromBackend: vi.fn(), apiFetch: vi.fn() }));

import axiosInstance from '@/lib/axios-instance';
import { apiFetch } from '@/lib/api-fetch';
import { activityLogApi } from './activity-log.api';
import { chatboxApis } from './ai-Chatbox.api';
import { aiCampaignApi } from './ai-campaign.api';
import { dashboardApi } from './dashboard.api';
import { knowledgeApi } from './knowledge.api';
import { notificationApi } from './notification.api';
import { paymentApi } from './payment.api';
import { reportsApi } from './reports.api';
import { settingsApi } from './settings.api';
import { emailListApi } from './email-list.api';
import { mockTransactions, mockStats } from '@/mocks/payment.mock';
import { mockStageBreakdown, mockLeadSources } from '@/mocks/reports.mock';
import { mockDashboardData } from '@/mocks/dashboard.mock';

/* eslint-disable @typescript-eslint/no-explicit-any */
const ax = axiosInstance as unknown as Record<'get' | 'post' | 'patch' | 'delete', ReturnType<typeof vi.fn>>;
const apiFetchMock = vi.mocked(apiFetch);
const AI = 'https://ai.example.com';

function makeStore(api: any) {
  return configureStore({
    reducer: { [api.reducerPath]: api.reducer },
    middleware: (g) => g({ serializableCheck: false, immutableCheck: false }).concat(api.middleware),
  });
}
async function run(api: any, ep: string, arg?: unknown) {
  const store = makeStore(api);
  return (await store.dispatch(api.endpoints[ep].initiate(arg, { subscribe: false, forceRefetch: true }) as any)) as any;
}
async function refetchedAfter(api: any, q: [string, unknown], m: [string, unknown], count: () => number) {
  const store = makeStore(api);
  const sub = store.dispatch(api.endpoints[q[0]].initiate(q[1]) as any) as any;
  await sub;
  const before = count();
  await store.dispatch(api.endpoints[m[0]].initiate(m[1]) as any);
  await new Promise((r) => setTimeout(r, 20));
  const after = count();
  sub.unsubscribe();
  return after > before;
}
const axiosErr = (status: number | undefined, message?: string, msg2?: string) => ({
  response: status === undefined ? undefined : { status, data: message === undefined ? {} : { message } },
  message: msg2,
});

beforeEach(() => {
  vi.resetAllMocks();
  flags.mock = false;
  flags.dash = false;
});
afterEach(() => {
  vi.unstubAllEnvs();
});

describe('activityLogApi.getActivityLogs', () => {
  it('sends trimmed filters and omits "All types"/"All Time" sentinels', async () => {
    ax.get.mockResolvedValue({ data: { logs: [] } });
    const res = await run(activityLogApi, 'getActivityLogs', { page: 3, limit: 20, search: '  bob ', action: ' LOGIN ', timeRange: ' 7d ' });
    expect(res.data).toEqual({ logs: [] });
    expect(ax.get).toHaveBeenCalledWith('/admin/activity-log', { params: { page: 3, limit: 20, search: 'bob', action: 'LOGIN', timeRange: '7d' } });
    await run(activityLogApi, 'getActivityLogs', { search: '   ', action: 'All types', timeRange: 'All Time' });
    expect(ax.get).toHaveBeenLastCalledWith('/admin/activity-log', { params: { page: 1, limit: 10 } });
  });
  it('uses default params when arg is undefined', async () => {
    ax.get.mockResolvedValue({ data: {} });
    await run(activityLogApi, 'getActivityLogs', undefined);
    expect(ax.get).toHaveBeenLastCalledWith('/admin/activity-log', { params: { page: 1, limit: 10 } });
  });
  it('maps server error status/message and falls back to 500 + default text', async () => {
    ax.get.mockRejectedValueOnce(axiosErr(403, 'Forbidden'));
    expect((await run(activityLogApi, 'getActivityLogs', {})).error).toEqual({ status: 403, data: 'Forbidden' });
    ax.get.mockRejectedValueOnce(new Error('net'));
    expect((await run(activityLogApi, 'getActivityLogs', {})).error).toEqual({ status: 500, data: 'Failed to fetch activity logs' });
  });
});

describe('chatboxApis', () => {
  it('getUsers passes page_size default 20 and optional cursor/search under the AI base url', async () => {
    ax.get.mockResolvedValue({ data: { data: [1] } });
    expect((await run(chatboxApis, 'getUsers', {})).data).toEqual({ data: [1] });
    expect(ax.get).toHaveBeenLastCalledWith(`${AI}/admin/users/`, { params: { page_size: 20 } });
    await run(chatboxApis, 'getUsers', { cursor: 'c1', pageSize: 5, search: 'ann' });
    expect(ax.get).toHaveBeenLastCalledWith(`${AI}/admin/users/`, { params: { page_size: 5, cursor: 'c1', search: 'ann' } });
  });
  it('getUserSessions / getSessionChats / solveInquiry hit the right urls', async () => {
    ax.get.mockResolvedValue({ data: { data: ['s'] } });
    expect((await run(chatboxApis, 'getUserSessions', 'u1')).data).toEqual({ data: ['s'] });
    expect(ax.get).toHaveBeenLastCalledWith(`${AI}/admin/users/u1/sessions/`);
    await run(chatboxApis, 'getSessionChats', 's9');
    expect(ax.get).toHaveBeenLastCalledWith(`${AI}/admin/sessions/s9/`);
    ax.post.mockResolvedValue({ data: { data: { id: 'u1' } } });
    expect((await run(chatboxApis, 'solveInquiry', { userId: 'u1' })).data).toEqual({ data: { id: 'u1' } });
    expect(ax.post).toHaveBeenCalledWith(`${AI}/admin/users/u1/resolve/`, {});
  });
  it.each([
    ['getUsers', {}, 'get', 'Unable to load users'],
    ['getUserSessions', 'u', 'get', 'Unable to load sessions'],
    ['getSessionChats', 's', 'get', 'Unable to load conversation'],
    ['solveInquiry', { userId: 'u' }, 'post', 'Unable to solve inquiry'],
  ] as const)('%s maps errors to FETCH_ERROR', async (ep, arg, verb, fallback) => {
    ax[verb].mockRejectedValueOnce(new Error('boom'));
    expect((await run(chatboxApis, ep, arg)).error).toEqual({ status: 'FETCH_ERROR', error: 'boom' });
    ax[verb].mockRejectedValueOnce('x');
    expect((await run(chatboxApis, ep, arg)).error).toEqual({ status: 'FETCH_ERROR', error: fallback });
  });
  it('solveInquiry invalidates Chatbox queries', async () => {
    ax.get.mockResolvedValue({ data: {} });
    ax.post.mockResolvedValue({ data: {} });
    expect(await refetchedAfter(chatboxApis, ['getUsers', {}], ['solveInquiry', { userId: 'u' }], () => ax.get.mock.calls.length)).toBe(true);
  });
});

describe('aiCampaignApi', () => {
  it('getCampaigns / getCampaignDetail unwrap response.data.data', async () => {
    ax.get.mockResolvedValueOnce({ data: { data: [{ id: 1 }] } });
    expect((await run(aiCampaignApi, 'getCampaigns')).data).toEqual([{ id: 1 }]);
    expect(ax.get).toHaveBeenLastCalledWith(`${AI}/admin/campaigns/`);
    ax.get.mockResolvedValueOnce({ data: { data: { id: 4 } } });
    expect((await run(aiCampaignApi, 'getCampaignDetail', 4)).data).toEqual({ id: 4 });
    expect(ax.get).toHaveBeenLastCalledWith(`${AI}/admin/campaigns/4/`);
  });
  it('createCampaign posts a FormData with only provided optional fields', async () => {
    ax.post.mockResolvedValue({ data: { data: { id: 1 } } });
    const image = new File(['x'], 'i.png');
    const res = await run(aiCampaignApi, 'createCampaign', { title: 'T', description: 'D', image, is_active: false, start_date: '2026-01-01', end_date: '2026-02-01' });
    expect(res.data).toEqual({ id: 1 });
    // eslint-disable-next-line prefer-const -- the other binding is reassigned below
    let [url, fd] = ax.post.mock.calls[0] as [string, FormData];
    expect(url).toBe(`${AI}/admin/campaigns/`);
    expect([...fd.keys()]).toEqual(['title', 'description', 'image', 'is_active', 'start_date', 'end_date']);
    expect(fd.get('is_active')).toBe('false');
    await run(aiCampaignApi, 'createCampaign', { title: 'T', description: 'D' });
    [, fd] = ax.post.mock.calls[1] as [string, FormData];
    expect([...fd.keys()]).toEqual(['title', 'description']);
  });
  it('updateCampaign patches only provided fields to /:id/', async () => {
    ax.patch.mockResolvedValue({ data: { data: { id: 2 } } });
    const image = new File(['x'], 'i.png');
    await run(aiCampaignApi, 'updateCampaign', { id: 2, title: 'T', description: 'D', image, is_active: true, start_date: 's', end_date: 'e' });
    // eslint-disable-next-line prefer-const -- the other binding is reassigned below
    let [url, fd] = ax.patch.mock.calls[0] as [string, FormData];
    expect(url).toBe(`${AI}/admin/campaigns/2/`);
    expect([...fd.keys()]).toEqual(['title', 'description', 'image', 'is_active', 'start_date', 'end_date']);
    await run(aiCampaignApi, 'updateCampaign', { id: 2 });
    [, fd] = ax.patch.mock.calls[1] as [string, FormData];
    expect([...fd.keys()]).toEqual([]);
  });
  it('deleteCampaign returns success/message only', async () => {
    ax.delete.mockResolvedValue({ data: { success: true, message: 'gone', extra: 1 } });
    expect((await run(aiCampaignApi, 'deleteCampaign', 8)).data).toEqual({ success: true, message: 'gone' });
    expect(ax.delete).toHaveBeenCalledWith(`${AI}/admin/campaigns/8/`);
  });
  it.each([
    ['getCampaigns', undefined, 'get', 'Unable to load campaigns'],
    ['getCampaignDetail', 1, 'get', 'Unable to load campaign details'],
    ['createCampaign', { title: 't', description: 'd' }, 'post', 'Unable to create campaign'],
    ['updateCampaign', { id: 1 }, 'patch', 'Unable to update campaign'],
    ['deleteCampaign', 1, 'delete', 'Unable to delete campaign'],
  ] as const)('%s maps errors', async (ep, arg, verb, fallback) => {
    ax[verb].mockRejectedValueOnce(new Error('boom'));
    expect((await run(aiCampaignApi, ep, arg)).error).toEqual({ status: 'FETCH_ERROR', error: 'boom' });
    ax[verb].mockRejectedValueOnce('x');
    expect((await run(aiCampaignApi, ep, arg)).error).toEqual({ status: 'FETCH_ERROR', error: fallback });
  });
  it('mutations invalidate AiCampaign', async () => {
    ax.get.mockResolvedValue({ data: { data: [] } });
    ax.post.mockResolvedValue({ data: { data: {} } });
    ax.patch.mockResolvedValue({ data: { data: {} } });
    ax.delete.mockResolvedValue({ data: {} });
    for (const m of [['createCampaign', { title: 't', description: 'd' }], ['updateCampaign', { id: 1 }], ['deleteCampaign', 1]] as const) {
      expect(await refetchedAfter(aiCampaignApi, ['getCampaigns', undefined], [m[0], m[1]], () => ax.get.mock.calls.length)).toBe(true);
    }
  });
});

describe('knowledgeApi', () => {
  it('list / detail / upload / delete', async () => {
    ax.get.mockResolvedValueOnce({ data: { data: [{ id: 1 }] } });
    expect((await run(knowledgeApi, 'getKnowledgeFiles')).data).toEqual([{ id: 1 }]);
    expect(ax.get).toHaveBeenLastCalledWith(`${AI}/admin/kb/`);
    ax.get.mockResolvedValueOnce({ data: { data: { id: 3 } } });
    expect((await run(knowledgeApi, 'getKnowledgeFileDetail', 3)).data).toEqual({ id: 3 });
    expect(ax.get).toHaveBeenLastCalledWith(`${AI}/admin/kb/3/`);
    ax.post.mockResolvedValue({ data: { data: { id: 9 } } });
    const file = new File(['x'], 'k.pdf');
    expect((await run(knowledgeApi, 'uploadKnowledgeFile', { title: 'Doc', file })).data).toEqual({ id: 9 });
    const [url, fd] = ax.post.mock.calls[0] as [string, FormData];
    expect(url).toBe(`${AI}/admin/kb/upload/`);
    expect(fd.get('title')).toBe('Doc');
    expect(fd.get('file')).toBeInstanceOf(File);
    ax.delete.mockResolvedValue({ data: { success: true, message: 'ok', x: 1 } });
    expect((await run(knowledgeApi, 'deleteKnowledgeFile', 3)).data).toEqual({ success: true, message: 'ok' });
    expect(ax.delete).toHaveBeenCalledWith(`${AI}/admin/kb/3/`);
  });
  it.each([
    ['getKnowledgeFiles', undefined, 'get', 'Unable to load knowledge files'],
    ['getKnowledgeFileDetail', 1, 'get', 'Unable to load file details'],
    ['deleteKnowledgeFile', 1, 'delete', 'Unable to delete file'],
  ] as const)('%s maps errors', async (ep, arg, verb, fallback) => {
    ax[verb].mockRejectedValueOnce(new Error('boom'));
    expect((await run(knowledgeApi, ep, arg)).error).toEqual({ status: 'FETCH_ERROR', error: 'boom' });
    ax[verb].mockRejectedValueOnce('x');
    expect((await run(knowledgeApi, ep, arg)).error).toEqual({ status: 'FETCH_ERROR', error: fallback });
  });
  // Since #168 a failed upload is a CUSTOM_ERROR that also reports whether an orphaned row was removed
  // (main covers the details in src/services/knowledge.api.test.ts).
  it('uploadKnowledgeFile maps errors to a CUSTOM_ERROR', async () => {
    ax.post.mockRejectedValueOnce(new Error('boom'));
    const { error } = await run(knowledgeApi, 'uploadKnowledgeFile', { title: 't', file: new File(['x'], 'a') });
    expect(error).toMatchObject({ status: 'CUSTOM_ERROR', error: 'Unable to upload file' });
  });
  it('upload/delete invalidate Knowledge list', async () => {
    ax.get.mockResolvedValue({ data: { data: [] } });
    ax.post.mockResolvedValue({ data: { data: {} } });
    ax.delete.mockResolvedValue({ data: {} });
    for (const m of [['uploadKnowledgeFile', { title: 't', file: new File(['x'], 'a') }], ['deleteKnowledgeFile', 1]] as const) {
      expect(await refetchedAfter(knowledgeApi, ['getKnowledgeFiles', undefined], [m[0], m[1]], () => ax.get.mock.calls.length)).toBe(true);
    }
  });
});

describe('notificationApi', () => {
  it('getNotification sends page/limit (defaults when arg undefined)', async () => {
    ax.get.mockResolvedValue({ data: { items: [] } });
    expect((await run(notificationApi, 'getNotification', { page: 2, limit: 5 })).data).toEqual({ items: [] });
    expect(ax.get).toHaveBeenLastCalledWith('/admin/notifications/offset-feed', { params: { page: 2, limit: 5 } });
    await run(notificationApi, 'getNotification', undefined);
    expect(ax.get).toHaveBeenLastCalledWith('/admin/notifications/offset-feed', { params: { page: 1, limit: 10 } });
  });
  it('readAllNotification PATCHes read/all and invalidates the feed', async () => {
    ax.patch.mockResolvedValue({ data: { ok: 1 } });
    expect((await run(notificationApi, 'readAllNotification')).data).toEqual({ ok: 1 });
    expect(ax.patch).toHaveBeenCalledWith('/admin/notifications/read/all');
    ax.get.mockResolvedValue({ data: {} });
    expect(await refetchedAfter(notificationApi, ['getNotification', { page: 1, limit: 1 }], ['readAllNotification', undefined], () => ax.get.mock.calls.length)).toBe(true);
  });
  it('getNotificationMetrics', async () => {
    ax.get.mockResolvedValue({ data: { unread: 3 } });
    expect((await run(notificationApi, 'getNotificationMetrics')).data).toEqual({ unread: 3 });
    expect(ax.get).toHaveBeenCalledWith('/admin/notifications/metrics');
  });
  it.each([
    ['getNotification', {}, 'get', 'Failed to fetch notifications'],
    ['readAllNotification', undefined, 'patch', 'Failed to read all notifications'],
    ['getNotificationMetrics', undefined, 'get', 'Failed to fetch metrics'],
  ] as const)('%s maps http status/message and fallbacks', async (ep, arg, verb, fallback) => {
    ax[verb].mockRejectedValueOnce(axiosErr(401, 'Unauthorized'));
    expect((await run(notificationApi, ep, arg)).error).toEqual({ status: 401, data: 'Unauthorized' });
    ax[verb].mockRejectedValueOnce(new Error('net'));
    expect((await run(notificationApi, ep, arg)).error).toEqual({ status: 500, data: fallback });
  });
});

describe('dashboardApi.getDashboardMetrics', () => {
  it('fetches metrics from the API outside mock mode', async () => {
    ax.get.mockResolvedValue({ data: { total: 1 } });
    expect((await run(dashboardApi, 'getDashboardMetrics')).data).toEqual({ total: 1 });
    expect(ax.get).toHaveBeenCalledWith('/admin/lead/metrics');
  });
  it('returns mock data in MOCK_MODE and in DASHBOARD_MOCK, without calling the API', async () => {
    flags.mock = true;
    expect((await run(dashboardApi, 'getDashboardMetrics')).data).toEqual(mockDashboardData);
    flags.mock = false;
    flags.dash = true;
    expect((await run(dashboardApi, 'getDashboardMetrics')).data).toEqual(mockDashboardData);
    expect(ax.get).not.toHaveBeenCalled();
  });
  it('ignores mock flags in production', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    flags.mock = true;
    ax.get.mockResolvedValue({ data: { real: true } });
    expect((await run(dashboardApi, 'getDashboardMetrics')).data).toEqual({ real: true });
  });
  it('maps errors', async () => {
    ax.get.mockRejectedValueOnce(new Error('boom'));
    expect((await run(dashboardApi, 'getDashboardMetrics')).error).toEqual({ status: 500, data: 'boom' });
    ax.get.mockRejectedValueOnce('x');
    expect((await run(dashboardApi, 'getDashboardMetrics')).error).toEqual({ status: 500, data: 'Failed to fetch dashboard' });
  });
});

describe('paymentApi', () => {
  const apiTx = { id: 'i', transaction_id: 't', customer_name: 'Ann', service: 'Wash', amount: '12.50', currency: 'USD', status: 'PAID', created_at: '2026-01-01', lead_id: 'l' };
  it('getPaymentStats unwraps data.data', async () => {
    ax.get.mockResolvedValue({ data: { data: { x: 1 } } });
    expect((await run(paymentApi, 'getPaymentStats')).data).toEqual({ x: 1 });
    expect(ax.get).toHaveBeenCalledWith('/payment-transaction/stats');
  });
  it('getPaymentStats returns a copy of mockStats in mock mode', async () => {
    flags.mock = true;
    const res = await run(paymentApi, 'getPaymentStats');
    expect(res.data).toEqual(mockStats);
    expect(ax.get).not.toHaveBeenCalled();
    flags.mock = false;
    flags.dash = true;
    expect((await run(paymentApi, 'getPaymentStats')).data).toEqual(mockStats);
  });
  it('getPaymentTransactions builds query and transforms rows (non-numeric amount -> 0)', async () => {
    ax.get.mockResolvedValue({ data: { data: { transactions: [apiTx, { ...apiTx, amount: 'abc' }], meta: { totalItems: 2 } } } });
    const res = await run(paymentApi, 'getPaymentTransactions', { page: 2, limit: 5, search: 'ann', status: 'PAID' });
    expect(ax.get).toHaveBeenCalledWith('/payment-transaction?page=2&limit=5&search=ann&status=PAID');
    expect(res.data.meta).toEqual({ totalItems: 2 });
    expect(res.data.transactions[0]).toEqual({ id: 'i', transactionId: 't', customerName: 'Ann', service: 'Wash', amount: 12.5, currency: 'USD', status: 'PAID', date: '2026-01-01', leadId: 'l' });
    expect(res.data.transactions[1].amount).toBe(0);
    await run(paymentApi, 'getPaymentTransactions', {});
    expect(ax.get).toHaveBeenLastCalledWith('/payment-transaction?');
  });
  describe('mock mode', () => {
    beforeEach(() => {
      flags.mock = true;
    });
    it('paginates with defaults page 1 / limit 10', async () => {
      const res = await run(paymentApi, 'getPaymentTransactions', {});
      const exp = mockTransactions.slice(0, 10);
      expect(res.data.transactions).toEqual(exp);
      expect(res.data.meta).toEqual({
        totalItems: mockTransactions.length,
        itemCount: exp.length,
        itemsPerPage: 10,
        totalPages: Math.ceil(mockTransactions.length / 10),
        currentPage: 1,
        hasNextPage: 10 < mockTransactions.length,
        hasPreviousPage: false,
      });
      expect(ax.get).not.toHaveBeenCalled();
    });
    it('filters by search (customer, service, transaction id; case-insensitive) and status, then pages', async () => {
      const byId = await run(paymentApi, 'getPaymentTransactions', { search: mockTransactions[0].transactionId.toLowerCase() });
      expect(byId.data.transactions.map((t: any) => t.id)).toEqual([mockTransactions[0].id]);
      const byName = await run(paymentApi, 'getPaymentTransactions', { search: mockTransactions[0].customerName.toUpperCase(), limit: 100 });
      expect(byName.data.transactions.length).toBe(mockTransactions.filter((t) => t.customerName.toLowerCase().includes(mockTransactions[0].customerName.toLowerCase())).length);
      const bySvc = await run(paymentApi, 'getPaymentTransactions', { search: 'express detail', limit: 100 });
      expect(bySvc.data.transactions.length).toBe(mockTransactions.filter((t) => t.service.toLowerCase().includes('express detail')).length);
      const none = await run(paymentApi, 'getPaymentTransactions', { search: 'zzz-no-match' });
      expect(none.data.transactions).toEqual([]);
      expect(none.data.meta.totalItems).toBe(0);
      const failed = await run(paymentApi, 'getPaymentTransactions', { status: 'FAILED', limit: 1, page: 2 });
      const allFailed = mockTransactions.filter((t) => t.status === 'FAILED');
      expect(failed.data.transactions).toEqual(allFailed.slice(1, 2));
      expect(failed.data.meta).toMatchObject({ totalItems: allFailed.length, currentPage: 2, hasPreviousPage: true, hasNextPage: 2 < allFailed.length });
    });
    it('is ignored in production', async () => {
      vi.stubEnv('NODE_ENV', 'production');
      ax.get.mockResolvedValue({ data: { data: { transactions: [], meta: {} } } });
      await run(paymentApi, 'getPaymentTransactions', {});
      expect(ax.get).toHaveBeenCalledTimes(1);
    });
  });
  it('maps errors', async () => {
    ax.get.mockRejectedValue(new Error('boom'));
    expect((await run(paymentApi, 'getPaymentStats')).error).toEqual({ status: 500, data: 'boom' });
    expect((await run(paymentApi, 'getPaymentTransactions', {})).error).toEqual({ status: 500, data: 'boom' });
    ax.get.mockRejectedValue('x');
    expect((await run(paymentApi, 'getPaymentStats')).error.data).toBe('Failed to fetch payment stats');
    expect((await run(paymentApi, 'getPaymentTransactions', {})).error.data).toBe('Failed to fetch payment transactions');
  });
});

describe('reportsApi', () => {
  const params = { startDate: '2026-01-01', endDate: '2026-01-31' };
  it('GET endpoints pass params and unwrap data.data', async () => {
    const cases: [string, unknown, string, unknown, unknown][] = [
      ['getStageSummary', { stageName: 'New', ...params }, '/admin/reports/leads/stage-summary', { data: { a: 1 } }, { a: 1 }],
      ['getCampaignHighlights', params, '/admin/reports/campaigns/highlights', { data: [1] }, [1]],
      ['getCampaignTable', { page: 1, limit: 5, ...params }, '/admin/reports/campaigns/table', { data: { rows: [] } }, { rows: [] }],
      ['getMemberHighlights', params, '/admin/reports/member-activity/highlights', { data: { m: 1 } }, { m: 1 }],
      ['getMemberTable', { page: 1, limit: 5 }, '/admin/reports/member-activity/table', { data: { data: [], meta: {} } }, { data: [], meta: {} }],
    ];
    for (const [ep, arg, url, resp, out] of cases) {
      ax.get.mockResolvedValueOnce({ data: resp });
      expect((await run(reportsApi, ep, arg)).data).toEqual(out);
      expect(ax.get).toHaveBeenLastCalledWith(url, { params: arg });
    }
  });
  it('getLeadSources returns eachCount; getStageBreakdown POSTs body', async () => {
    ax.get.mockResolvedValueOnce({ data: { data: { eachCount: [{ source: 'x' }] } } });
    expect((await run(reportsApi, 'getLeadSources', params)).data).toEqual([{ source: 'x' }]);
    expect(ax.get).toHaveBeenLastCalledWith('/admin/reports/leads/sources', { params });
    ax.post.mockResolvedValueOnce({ data: { data: [{ stageName: 'New' }] } });
    expect((await run(reportsApi, 'getStageBreakdown', { stages: ['New'] })).data).toEqual([{ stageName: 'New' }]);
    expect(ax.post).toHaveBeenCalledWith('/admin/reports/leads/stage-breakdown', { stages: ['New'] });
  });
  it('getStageBreakdown forwards the selected date range in the POST body', async () => {
    ax.post.mockResolvedValueOnce({ data: { data: [] } });
    await run(reportsApi, 'getStageBreakdown', { stages: ['New'], startDate: '2026-10-01', endDate: '2026-10-31' });
    expect(ax.post).toHaveBeenLastCalledWith('/admin/reports/leads/stage-breakdown', { stages: ['New'], startDate: '2026-10-01', endDate: '2026-10-31' });
  });
  it('mock mode: breakdown filtered by requested stages, lead sources returned as-is, API untouched', async () => {
    flags.mock = true;
    const wanted = [mockStageBreakdown[0].stageName];
    expect((await run(reportsApi, 'getStageBreakdown', { stages: wanted })).data).toEqual(mockStageBreakdown.filter((s) => wanted.includes(s.stageName)));
    expect((await run(reportsApi, 'getStageBreakdown', { stages: [] })).data).toEqual([]);
    expect((await run(reportsApi, 'getLeadSources', params)).data).toEqual(mockLeadSources);
    expect(ax.get).not.toHaveBeenCalled();
    expect(ax.post).not.toHaveBeenCalled();
  });
  it('mock mode is ignored in production', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    flags.mock = true;
    ax.post.mockResolvedValue({ data: { data: [] } });
    ax.get.mockResolvedValue({ data: { data: { eachCount: [] } } });
    await run(reportsApi, 'getStageBreakdown', { stages: ['a'] });
    await run(reportsApi, 'getLeadSources', params);
    expect(ax.post).toHaveBeenCalledTimes(1);
    expect(ax.get).toHaveBeenCalledTimes(1);
  });
  it.each([
    ['getStageSummary', 'get'], ['getStageBreakdown', 'post'], ['getLeadSources', 'get'], ['getCampaignHighlights', 'get'],
    ['getCampaignTable', 'get'], ['getMemberHighlights', 'get'], ['getMemberTable', 'get'],
  ] as const)('%s returns a generic 500 error on failure', async (ep, verb) => {
    ax[verb].mockRejectedValueOnce(new Error('secret internal detail'));
    expect((await run(reportsApi, ep, { stages: [], ...params, page: 1, limit: 1 })).error).toEqual({ status: 500, data: 'Failed' });
  });
});

describe('settingsApi', () => {
  const file = new File(['x'], 'a.png');
  it('uploadAvatar returns url / path / fileUrl / empty string from first uploaded file', async () => {
    const mk = (json: unknown) => ({ ok: true, json: async () => json }) as never;
    apiFetchMock.mockResolvedValueOnce(mk({ data: [{ url: 'u' }] }));
    expect((await run(settingsApi, 'uploadAvatar', file)).data).toBe('u');
    const [url, init] = apiFetchMock.mock.calls[0] as [string, any];
    expect([url, init.method]).toEqual(['/admin/files/upload', 'POST']);
    expect((init.body as FormData).get('files')).toBeInstanceOf(File);
    apiFetchMock.mockResolvedValueOnce(mk({ data: { path: 'p' } }));
    expect((await run(settingsApi, 'uploadAvatar', file)).data).toBe('p');
    apiFetchMock.mockResolvedValueOnce(mk({ data: [{ fileUrl: 'f' }] }));
    expect((await run(settingsApi, 'uploadAvatar', file)).data).toBe('f');
    apiFetchMock.mockResolvedValueOnce(mk({ data: [{}] }));
    expect((await run(settingsApi, 'uploadAvatar', file)).data).toBe('');
  });
  it('uploadAvatar errors on !ok, malformed body, or network failure', async () => {
    apiFetchMock.mockResolvedValueOnce({ ok: false, json: async () => ({}) } as never);
    expect((await run(settingsApi, 'uploadAvatar', file)).error).toEqual({ status: 500, data: 'Upload failed' });
    apiFetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({}) } as never);
    expect((await run(settingsApi, 'uploadAvatar', file)).error).toEqual({ status: 500, data: 'Upload failed' });
    apiFetchMock.mockRejectedValueOnce(new Error('net'));
    expect((await run(settingsApi, 'uploadAvatar', file)).error).toEqual({ status: 500, data: 'Upload failed' });
  });
  it('getProfile maps snake/camel fields with defaults', async () => {
    ax.get.mockResolvedValueOnce({ data: { data: { first_name: 'A', last_name: 'B', email: 'a@example.com', phone_number: '1', avatar_url: 'u' } } });
    expect((await run(settingsApi, 'getProfile')).data).toEqual({ first_name: 'A', last_name: 'B', email: 'a@example.com', phone: '1', avatar: 'u' });
    expect(ax.get).toHaveBeenLastCalledWith('/auth/me');
    ax.get.mockResolvedValueOnce({ data: { data: { phoneNumber: '2', avatar: 'av' } } });
    expect((await run(settingsApi, 'getProfile')).data).toEqual({ first_name: '', last_name: '', email: '', phone: '2', avatar: 'av' });
    ax.get.mockResolvedValueOnce({ data: { data: {} } });
    expect((await run(settingsApi, 'getProfile')).data).toEqual({ first_name: '', last_name: '', email: '', phone: '', avatar: null });
    ax.get.mockRejectedValueOnce(new Error('x'));
    expect((await run(settingsApi, 'getProfile')).error).toEqual({ status: 500, data: 'Failed to fetch profile' });
  });
  it('updateProfile sends multipart PATCH with only provided fields and invalidates Profile', async () => {
    ax.patch.mockResolvedValue({});
    const res = await run(settingsApi, 'updateProfile', { firstName: 'A', lastName: 'B', phoneNumber: '1', address: 'ad', gender: 'f', dateOfBirth: '2000-01-01', image: file });
    expect(res.data).toBeNull();
    // eslint-disable-next-line prefer-const -- the other binding is reassigned below
    let [url, fd, cfg] = ax.patch.mock.calls[0] as [string, FormData, any];
    expect(url).toBe('/auth/update');
    expect(cfg).toEqual({ headers: { 'Content-Type': 'multipart/form-data' } });
    expect([...fd.keys()]).toEqual(['firstName', 'lastName', 'phoneNumber', 'address', 'gender', 'dateOfBirth', 'image']);
    await run(settingsApi, 'updateProfile', { firstName: 'A', lastName: 'B', image: null });
    [, fd] = ax.patch.mock.calls[1] as [string, FormData];
    expect([...fd.keys()]).toEqual(['firstName', 'lastName']);
    ax.patch.mockRejectedValueOnce(new Error('x'));
    expect((await run(settingsApi, 'updateProfile', { firstName: 'A', lastName: 'B' })).error).toEqual({ status: 500, data: 'Update failed' });
    ax.get.mockResolvedValue({ data: { data: {} } });
    ax.patch.mockResolvedValue({});
    expect(await refetchedAfter(settingsApi, ['getProfile', undefined], ['updateProfile', { firstName: 'A', lastName: 'B' }], () => ax.get.mock.calls.length)).toBe(true);
  });
  it('changePassword posts and surfaces server message/status', async () => {
    ax.post.mockResolvedValueOnce({});
    expect((await run(settingsApi, 'changePassword', { old_password: 'a', new_password: 'b' })).data).toBeNull();
    expect(ax.post).toHaveBeenLastCalledWith('/auth/change-password', { old_password: 'a', new_password: 'b' });
    ax.post.mockRejectedValueOnce(axiosErr(400, 'Wrong password'));
    expect((await run(settingsApi, 'changePassword', {})).error).toEqual({ status: 400, data: 'Wrong password' });
    ax.post.mockRejectedValueOnce(new Error('net'));
    expect((await run(settingsApi, 'changePassword', {})).error).toEqual({ status: 500, data: 'Password change failed' });
  });
  it('getBusinessProfile applies defaults and error fallbacks', async () => {
    ax.get.mockResolvedValueOnce({ data: { data: { content: { logo: 'l', business_name: 'B', tagline: 'T' } } } });
    expect((await run(settingsApi, 'getBusinessProfile')).data).toEqual({ logo: 'l', business_name: 'B', tagline: 'T' });
    expect(ax.get).toHaveBeenLastCalledWith('/admin/sections/business_profile');
    ax.get.mockResolvedValueOnce({ data: { data: { content: {} } } });
    expect((await run(settingsApi, 'getBusinessProfile')).data).toEqual({ logo: null, business_name: '', tagline: '' });
    ax.get.mockResolvedValueOnce({ data: {} });
    expect((await run(settingsApi, 'getBusinessProfile')).data).toEqual({ logo: null, business_name: '', tagline: '' });
    ax.get.mockRejectedValueOnce(axiosErr(404, 'Not found'));
    expect((await run(settingsApi, 'getBusinessProfile')).error).toEqual({ status: 404, data: 'Not found' });
    ax.get.mockRejectedValueOnce(axiosErr(undefined, undefined, 'Network Error'));
    expect((await run(settingsApi, 'getBusinessProfile')).error).toEqual({ status: 500, data: 'Network Error' });
    ax.get.mockRejectedValueOnce({});
    expect((await run(settingsApi, 'getBusinessProfile')).error).toEqual({ status: 500, data: 'Failed to load business profile' });
  });
  it('updateBusinessProfile PATCHes normalized content and invalidates BusinessProfile', async () => {
    ax.patch.mockResolvedValue({});
    expect((await run(settingsApi, 'updateBusinessProfile', { logo: 'l', business_name: 'B', tagline: 'T' })).data).toBeNull();
    expect(ax.patch).toHaveBeenLastCalledWith('/admin/sections/business_profile', { section_type: 'business_profile', content: { logo: 'l', business_name: 'B', tagline: 'T' } });
    await run(settingsApi, 'updateBusinessProfile', {});
    expect(ax.patch).toHaveBeenLastCalledWith('/admin/sections/business_profile', { section_type: 'business_profile', content: { logo: null, business_name: '', tagline: '' } });
    ax.patch.mockRejectedValueOnce(axiosErr(422, 'Invalid'));
    expect((await run(settingsApi, 'updateBusinessProfile', {})).error).toEqual({ status: 422, data: 'Invalid' });
    ax.patch.mockRejectedValueOnce(axiosErr(undefined, undefined, 'Network Error'));
    expect((await run(settingsApi, 'updateBusinessProfile', {})).error).toEqual({ status: 500, data: 'Network Error' });
    ax.patch.mockRejectedValueOnce({});
    expect((await run(settingsApi, 'updateBusinessProfile', {})).error).toEqual({ status: 500, data: 'Update failed' });
    ax.get.mockResolvedValue({ data: { data: {} } });
    ax.patch.mockResolvedValue({});
    expect(await refetchedAfter(settingsApi, ['getBusinessProfile', undefined], ['updateBusinessProfile', {}], () => ax.get.mock.calls.length)).toBe(true);
  });
});

describe('emailListApi remaining branches', () => {
  const jsonRes = (body: unknown, ok = true, status = 200) => ({ ok, status, json: async () => body }) as never;
  it('getEmailLogs builds the query string and returns the raw json', async () => {
    apiFetchMock.mockResolvedValueOnce(jsonRes({ data: [] }));
    expect((await run(emailListApi, 'getEmailLogs', { page: 2, limit: 5, search: 'x' })).data).toEqual({ data: [] });
    expect(apiFetchMock).toHaveBeenLastCalledWith('/admin/mail-management/logs?page=2&limit=5&search=x');
    apiFetchMock.mockResolvedValueOnce(jsonRes({}));
    await run(emailListApi, 'getEmailLogs', undefined);
    expect(apiFetchMock).toHaveBeenLastCalledWith('/admin/mail-management/logs');
  });
  it('getEmailLogs / getEmailLogById / deleteEmailLog report status on !ok and use fallbacks for non-Errors', async () => {
    apiFetchMock.mockResolvedValueOnce(jsonRes({}, false, 503));
    expect((await run(emailListApi, 'getEmailLogs', {})).error).toEqual({ status: 500, data: 'Request failed: 503' });
    apiFetchMock.mockRejectedValueOnce('x');
    expect((await run(emailListApi, 'getEmailLogs', {})).error.data).toBe('Failed to fetch email logs');
    apiFetchMock.mockResolvedValueOnce(jsonRes({ data: { id: '1' } }));
    expect((await run(emailListApi, 'getEmailLogById', '1')).data).toEqual({ id: '1' });
    expect(apiFetchMock).toHaveBeenLastCalledWith('/admin/mail-management/logs/1');
    apiFetchMock.mockResolvedValueOnce(jsonRes({}, false, 404));
    expect((await run(emailListApi, 'getEmailLogById', '1')).error.data).toBe('Request failed: 404');
    apiFetchMock.mockRejectedValueOnce('x');
    expect((await run(emailListApi, 'getEmailLogById', '1')).error.data).toBe('Failed to fetch email log');
    apiFetchMock.mockResolvedValueOnce(jsonRes({ success: true }));
    expect((await run(emailListApi, 'deleteEmailLog', '1')).data).toEqual({ success: true });
    expect(apiFetchMock).toHaveBeenLastCalledWith('/admin/mail-management/logs/1', { method: 'DELETE' });
    apiFetchMock.mockResolvedValueOnce(jsonRes({}, false, 500));
    expect((await run(emailListApi, 'deleteEmailLog', '1')).error.data).toBe('Request failed: 500');
    apiFetchMock.mockRejectedValueOnce('x');
    expect((await run(emailListApi, 'deleteEmailLog', '1')).error.data).toBe('Failed to delete email log');
  });
  it('sendEmail handles string cc/bcc, files, and error body variants', async () => {
    apiFetchMock.mockResolvedValueOnce(jsonRes({ success: true }));
    const f1 = new File(['x'], 'a.txt');
    const res = await run(emailListApi, 'sendEmail', { to: 't@example.com', cc: 'one@example.com', bcc: 'two@example.com', subject: 's', body: 'b', files: [f1] });
    expect(res.data).toEqual({ success: true });
    const fd = (apiFetchMock.mock.calls[0][1] as any).body as FormData;
    expect(fd.getAll('cc')).toEqual(['one@example.com']);
    expect(fd.getAll('bcc')).toEqual(['two@example.com']);
    expect(fd.getAll('files')).toHaveLength(1);
    apiFetchMock.mockResolvedValueOnce(jsonRes({ message: 'Mailbox full' }, false, 400));
    expect((await run(emailListApi, 'sendEmail', { to: 't', subject: 's', body: 'b' })).error.data).toBe('Mailbox full');
    apiFetchMock.mockResolvedValueOnce({ ok: false, json: async () => { throw new Error('bad'); } } as never);
    expect((await run(emailListApi, 'sendEmail', { to: 't', subject: 's', body: 'b' })).error.data).toBe('Failed to send email');
    apiFetchMock.mockRejectedValueOnce('x');
    expect((await run(emailListApi, 'sendEmail', { to: 't', subject: 's', body: 'b' })).error.data).toBe('Failed to send email');
  });
  it('delete/send invalidate EmailLogs', async () => {
    apiFetchMock.mockImplementation(async () => jsonRes({ data: [] }));
    const count = () => apiFetchMock.mock.calls.filter((c) => String(c[0]).includes('/logs') && !(c[1] as any)?.method).length;
    expect(await refetchedAfter(emailListApi, ['getEmailLogs', {}], ['deleteEmailLog', '1'], count)).toBe(true);
    expect(await refetchedAfter(emailListApi, ['getEmailLogs', {}], ['sendEmail', { to: 't', subject: 's', body: 'b' }], count)).toBe(true);
  });
});
