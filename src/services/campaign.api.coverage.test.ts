import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { configureStore } from '@reduxjs/toolkit';

const flags = vi.hoisted(() => ({ mock: false }));
vi.mock('@/configs/app.config', () => ({
  APP_CONFIG: {
    get MOCK_MODE() {
      return flags.mock;
    },
    DASHBOARD_MOCK: false,
    MOCK_DELAY_MS: 0,
  },
}));
vi.mock('@/lib/axios-instance', () => ({ default: { get: vi.fn() } }));
vi.mock('@/lib/api-fetch', () => ({ apiFetch: vi.fn() }));

import axiosInstance from '@/lib/axios-instance';
import { apiFetch } from '@/lib/api-fetch';
import { campaignApi } from './campaign.api';
import { mockCampaigns } from '@/mocks/campaign.mock';

/* eslint-disable @typescript-eslint/no-explicit-any */
const axGet = vi.mocked(axiosInstance.get);
const apiFetchMock = vi.mocked(apiFetch);

function makeStore() {
  return configureStore({
    reducer: { [campaignApi.reducerPath]: campaignApi.reducer },
    middleware: (g) => g({ serializableCheck: false, immutableCheck: false }).concat(campaignApi.middleware),
  });
}
async function run(ep: string, arg?: unknown) {
  return (await makeStore().dispatch((campaignApi.endpoints as any)[ep].initiate(arg, { subscribe: false, forceRefetch: true }))) as any;
}
const res = (body: unknown, ok = true, status = 200) => ({ ok, status, json: async () => body }) as never;

beforeEach(() => {
  vi.resetAllMocks();
  flags.mock = false;
});
afterEach(() => vi.unstubAllEnvs());

const FULL = {
  id: 'c1',
  name: 'N',
  tags: ['t'],
  status: 'ACTIVE',
  channelType: 'SMS',
  scheduledAt: '2026-01-01T00:00:00Z',
  emailConfig: { subject: 's', senderName: 'sn', senderEmail: 'a@example.com', leadGroup: { name: 'G' }, leadGroupId: 'g1', templateId: 't1', htmlContent: '<p/>' },
  analytics: { PENDING: 1, SENT: 2, DELIVERED: 3, OPENED: 4, CLICKED: 5, BOUNCED: 6, FAILED: 7 },
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-02T00:00:00Z',
};

// Since #124 getCampaigns takes a list query and returns one server page: { campaigns, meta }.
describe('campaignApi transformCampaign (via getCampaigns)', () => {
  it('keeps provided values untouched', async () => {
    axGet.mockResolvedValue({ data: { data: { campaigns: [FULL], meta: { totalItems: 1 } } } });
    const r = await run('getCampaigns', {});
    expect(axGet).toHaveBeenCalledWith('/admin/campaigns/campaigns', { params: expect.any(Object) });
    expect(r.data).toEqual({ campaigns: [FULL], meta: { totalItems: 1 } });
  });
  it('fills defaults for a sparse campaign (DRAFT, EMAIL, empty config, zero analytics, ISO dates)', async () => {
    axGet.mockResolvedValue({ data: { data: { campaigns: [{ id: 'x', name: 'Sparse' }] } } });
    const [c] = (await run('getCampaigns', {})).data.campaigns;
    expect(c).toMatchObject({
      id: 'x', name: 'Sparse', tags: [], status: 'DRAFT', channelType: 'EMAIL', scheduledAt: null,
      emailConfig: { subject: '', senderName: '', senderEmail: '', leadGroup: { name: '' }, leadGroupId: null, templateId: null, htmlContent: '' },
      analytics: { PENDING: 0, SENT: 0, DELIVERED: 0, OPENED: 0, CLICKED: 0, BOUNCED: 0, FAILED: 0 },
    });
    expect(new Date(c.createdAt).toISOString()).toBe(c.createdAt);
    expect(new Date(c.updatedAt).toISOString()).toBe(c.updatedAt);
  });
  it('maps errors with Error message or fallback', async () => {
    axGet.mockRejectedValueOnce(new Error('boom'));
    expect((await run('getCampaigns', {})).error).toEqual({ status: 500, data: 'boom' });
    axGet.mockRejectedValueOnce('x');
    expect((await run('getCampaigns', {})).error).toEqual({ status: 500, data: 'Failed to fetch campaigns' });
  });
  it('mock mode returns transformed mock campaigns without calling the API', async () => {
    flags.mock = true;
    const r = await run('getCampaigns', {});
    expect(r.data.campaigns.map((c: any) => c.id)).toEqual(mockCampaigns.map((c) => c.id));
    expect(axGet).not.toHaveBeenCalled();
  });
  it('mock mode is ignored in production', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    flags.mock = true;
    axGet.mockResolvedValue({ data: { data: { campaigns: [] } } });
    await run('getCampaigns', {});
    expect(axGet).toHaveBeenCalledTimes(1);
  });
});

describe('getCampaignById', () => {
  it('GETs the campaign and transforms it', async () => {
    axGet.mockResolvedValue({ data: { data: FULL } });
    expect((await run('getCampaignById', 'c1')).data).toEqual(FULL);
    expect(axGet).toHaveBeenCalledWith('/admin/campaigns/campaigns/c1');
  });
  it('mock mode finds by id, errors when missing', async () => {
    flags.mock = true;
    expect((await run('getCampaignById', mockCampaigns[0].id)).data.name).toBe(mockCampaigns[0].name);
    expect((await run('getCampaignById', 'nope')).error).toEqual({ status: 500, data: 'Campaign not found' });
  });
  it('maps errors', async () => {
    axGet.mockRejectedValueOnce(new Error('boom'));
    expect((await run('getCampaignById', '1')).error.data).toBe('boom');
    axGet.mockRejectedValueOnce('x');
    expect((await run('getCampaignById', '1')).error.data).toBe('Failed to fetch campaign');
  });
  it('is tagged per id and invalidated by update/launch/status-action of that id', async () => {
    axGet.mockResolvedValue({ data: { data: FULL } });
    apiFetchMock.mockResolvedValue(res({ data: FULL }));
    for (const [ep, arg] of [['updateCampaign', { id: 'c1', data: {} }], ['launchCampaign', 'c1'], ['campaignStatusAction', { id: 'c1', action: 'SUSPEND' }]] as const) {
      const store = makeStore();
      const sub: any = store.dispatch((campaignApi.endpoints.getCampaignById as any).initiate('c1'));
      await sub;
      const before = axGet.mock.calls.length;
      await store.dispatch((campaignApi.endpoints as any)[ep].initiate(arg));
      await new Promise((r) => setTimeout(r, 20));
      expect(axGet.mock.calls.length).toBeGreaterThan(before);
      sub.unsubscribe();
    }
  });
});

describe('createCampaign', () => {
  const req = { name: 'N', subject: 'S', senderName: 'SN', senderEmail: 'a@example.com', tags: ['t'], scheduledAt: '2026-02-02T00:00:00Z' };
  it('POSTs JSON body and transforms the returned campaign', async () => {
    apiFetchMock.mockResolvedValue(res({ data: FULL }));
    const r = await run('createCampaign', req);
    expect(r.data).toEqual(FULL);
    expect(apiFetchMock).toHaveBeenCalledWith('/admin/campaigns/campaigns', { method: 'POST', body: JSON.stringify(req) });
  });
  it('returns the HTTP status and message on !ok, with default text', async () => {
    apiFetchMock.mockResolvedValueOnce(res({ message: 'Name taken' }, false, 409));
    expect((await run('createCampaign', req)).error).toEqual({ status: 409, data: 'Name taken' });
    apiFetchMock.mockResolvedValueOnce(res({}, false, 400));
    expect((await run('createCampaign', req)).error).toEqual({ status: 400, data: 'Failed to create campaign' });
  });
  it('maps thrown errors', async () => {
    apiFetchMock.mockRejectedValueOnce(new Error('net'));
    expect((await run('createCampaign', req)).error).toEqual({ status: 500, data: 'net' });
    apiFetchMock.mockRejectedValueOnce('x');
    expect((await run('createCampaign', req)).error).toEqual({ status: 500, data: 'Failed to create campaign' });
  });
  it('mock mode builds a DRAFT EMAIL campaign from the request', async () => {
    flags.mock = true;
    const r = await run('createCampaign', req);
    expect(r.data).toMatchObject({ name: 'N', tags: ['t'], status: 'DRAFT', channelType: 'EMAIL', scheduledAt: req.scheduledAt, emailConfig: { subject: 'S', senderName: 'SN', senderEmail: 'a@example.com', leadGroup: { name: 'Mock Group' } } });
    expect(r.data.id).toMatch(/^cmp_\d+$/);
    const r2 = await run('createCampaign', { name: 'N', subject: 'S', senderName: 'SN' });
    expect(r2.data).toMatchObject({ tags: [], scheduledAt: null, emailConfig: { senderEmail: '' } });
    expect(apiFetchMock).not.toHaveBeenCalled();
  });
  it('invalidates the Campaigns list', async () => {
    axGet.mockResolvedValue({ data: { data: { campaigns: [] } } });
    apiFetchMock.mockResolvedValue(res({ data: FULL }));
    const store = makeStore();
    const sub: any = store.dispatch((campaignApi.endpoints.getCampaigns as any).initiate({}));
    await sub;
    const before = axGet.mock.calls.length;
    await store.dispatch((campaignApi.endpoints.createCampaign as any).initiate(req));
    await new Promise((r) => setTimeout(r, 20));
    expect(axGet.mock.calls.length).toBeGreaterThan(before);
    sub.unsubscribe();
  });
});

describe('updateCampaign', () => {
  it('PATCHes JSON body', async () => {
    apiFetchMock.mockResolvedValue(res({ data: FULL }));
    expect((await run('updateCampaign', { id: 'c1', data: { name: 'New' } })).data).toEqual(FULL);
    expect(apiFetchMock).toHaveBeenCalledWith('/admin/campaigns/campaigns/c1', { method: 'PATCH', body: JSON.stringify({ name: 'New' }) });
  });
  it('!ok and thrown errors', async () => {
    apiFetchMock.mockResolvedValueOnce(res({ message: 'Locked' }, false, 423));
    expect((await run('updateCampaign', { id: '1', data: {} })).error).toEqual({ status: 423, data: 'Locked' });
    apiFetchMock.mockResolvedValueOnce(res({}, false, 400));
    expect((await run('updateCampaign', { id: '1', data: {} })).error).toEqual({ status: 400, data: 'Failed to update campaign' });
    apiFetchMock.mockRejectedValueOnce(new Error('net'));
    expect((await run('updateCampaign', { id: '1', data: {} })).error.data).toBe('net');
    apiFetchMock.mockRejectedValueOnce('x');
    expect((await run('updateCampaign', { id: '1', data: {} })).error.data).toBe('Failed to update campaign');
  });
  it('mock mode merges the patch into the mock record; unknown id errors', async () => {
    flags.mock = true;
    const r = await run('updateCampaign', { id: mockCampaigns[0].id, data: { name: 'Renamed' } });
    expect(r.data).toMatchObject({ id: mockCampaigns[0].id, name: 'Renamed' });
    expect((await run('updateCampaign', { id: 'nope', data: {} })).error).toEqual({ status: 500, data: 'Campaign not found' });
  });
});

describe.each([
  ['deleteCampaign', 'c1', '/admin/campaigns/campaigns/c1', { method: 'DELETE' }, 'Failed to delete campaign'],
  ['launchCampaign', 'c1', '/admin/campaigns/campaigns/c1/launch', { method: 'POST' }, 'Failed to launch campaign'],
  ['campaignStatusAction', { id: 'c1', action: 'RESTART', newScheduledAt: '2026-03-03T00:00:00Z' }, '/admin/campaigns/campaigns/c1/status-action', { method: 'POST', body: JSON.stringify({ action: 'RESTART', newScheduledAt: '2026-03-03T00:00:00Z' }) }, 'Failed to update campaign status'],
] as const)('%s', (ep, arg, url, init, fallback) => {
  it('sends the right request and returns {success:true}', async () => {
    apiFetchMock.mockResolvedValue(res({}));
    expect((await run(ep, arg)).data).toEqual({ success: true });
    expect(apiFetchMock).toHaveBeenCalledWith(url, init);
  });
  it('returns HTTP status/message on !ok (default text when none)', async () => {
    apiFetchMock.mockResolvedValueOnce(res({ message: 'Denied' }, false, 403));
    expect((await run(ep, arg)).error).toEqual({ status: 403, data: 'Denied' });
    apiFetchMock.mockResolvedValueOnce(res({}, false, 500));
    expect((await run(ep, arg)).error).toEqual({ status: 500, data: fallback });
  });
  it('maps thrown errors', async () => {
    apiFetchMock.mockRejectedValueOnce(new Error('net'));
    expect((await run(ep, arg)).error).toEqual({ status: 500, data: 'net' });
    apiFetchMock.mockRejectedValueOnce('x');
    expect((await run(ep, arg)).error).toEqual({ status: 500, data: fallback });
  });
  it('mock mode short-circuits to success without calling the API', async () => {
    flags.mock = true;
    expect((await run(ep, arg)).data).toEqual({ success: true });
    expect(apiFetchMock).not.toHaveBeenCalled();
  });
  it('invalidates the Campaigns list', async () => {
    axGet.mockResolvedValue({ data: { data: { campaigns: [] } } });
    apiFetchMock.mockResolvedValue(res({}));
    const store = makeStore();
    const sub: any = store.dispatch((campaignApi.endpoints.getCampaigns as any).initiate({}));
    await sub;
    const before = axGet.mock.calls.length;
    await store.dispatch((campaignApi.endpoints as any)[ep].initiate(arg));
    await new Promise((r) => setTimeout(r, 20));
    expect(axGet.mock.calls.length).toBeGreaterThan(before);
    sub.unsubscribe();
  });
});

describe('N-46: provisioningState is kept when the server sends it', () => {
  it('passes it through and leaves it out otherwise', async () => {
    const withState = { ...FULL, emailConfig: { ...FULL.emailConfig, provisioningState: 'LAUNCHING' } };
    axGet.mockResolvedValue({ data: { data: { campaigns: [withState, FULL], meta: { totalItems: 2 } } } });
    const r = await run('getCampaigns', {});
    expect(r.data.campaigns[0].emailConfig.provisioningState).toBe('LAUNCHING');
    expect('provisioningState' in r.data.campaigns[1].emailConfig).toBe(false);
  });
});
