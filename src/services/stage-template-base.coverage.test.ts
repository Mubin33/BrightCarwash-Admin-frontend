// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const flags = vi.hoisted(() => ({ mock: false, dash: false }));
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
vi.mock('@/lib/axios-instance', () => ({ default: { get: vi.fn(), request: vi.fn() } }));
vi.mock('@/lib/api-fetch', () => ({ fetchFromBackend: vi.fn(), apiFetch: vi.fn() }));

import axiosInstance from '@/lib/axios-instance';
import { fetchFromBackend, apiFetch } from '@/lib/api-fetch';
import { axiosBaseQuery, mockOrReal, delay } from './base-query';
import { getStages, deleteStage, createStage, updateStage } from './stage.service';
import { getSavedTemplates, getCampaignTemplates } from './template.service';
import { mockStages } from '@/mocks/stage.mock';
import { mockCampaignTemplates, mockSavedTemplates } from '@/mocks/template.mock';

/* eslint-disable @typescript-eslint/no-explicit-any */
const ax = axiosInstance as unknown as Record<'get' | 'request', ReturnType<typeof vi.fn>>;
const fetchMock = vi.mocked(fetchFromBackend);
const apiFetchMock = vi.mocked(apiFetch);
const res = (body: unknown, ok = true, status = 200) => ({ ok, status, json: async () => body }) as never;
let stageSnapshot: string;

beforeEach(() => {
  vi.resetAllMocks();
  flags.mock = false;
  flags.dash = false;
  stageSnapshot = JSON.stringify(mockStages);
});
afterEach(() => {
  mockStages.splice(0, mockStages.length, ...JSON.parse(stageSnapshot));
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe('base-query', () => {
  it('delay resolves only after the given time', async () => {
    vi.useFakeTimers();
    let done = false;
    const p = delay(500).then(() => (done = true));
    await vi.advanceTimersByTimeAsync(499);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await p;
    expect(done).toBe(true);
  });
  it('axiosBaseQuery maps config to an axios request and returns only data', async () => {
    ax.request.mockResolvedValue({ data: { v: 1 }, status: 200 });
    const out = await axiosBaseQuery<{ v: number }>({ url: '/x', method: 'POST', body: { a: 1 } });
    expect(ax.request).toHaveBeenCalledWith({ url: '/x', method: 'POST', data: { a: 1 } });
    expect(out).toEqual({ data: { v: 1 } });
  });
  it('axiosBaseQuery propagates axios errors', async () => {
    ax.request.mockRejectedValue(new Error('net'));
    await expect(axiosBaseQuery({ url: '/x', method: 'GET' })).rejects.toThrow('net');
  });
  it('mockOrReal calls the mock function (sync or async) in mock mode and skips axios', async () => {
    flags.mock = true;
    const syncFn = vi.fn(() => 'sync');
    expect(await mockOrReal(syncFn, { url: '/x', method: 'GET' })).toEqual({ data: 'sync' });
    expect(await mockOrReal(async () => 'async', { url: '/x', method: 'GET' })).toEqual({ data: 'async' });
    expect(ax.request).not.toHaveBeenCalled();
  });
  it('mockOrReal goes to axios when not in mock mode and does not run the mock', async () => {
    ax.request.mockResolvedValue({ data: 'real' });
    const mockFn = vi.fn(() => 'mock');
    expect(await mockOrReal(mockFn, { url: '/y', method: 'PUT', body: 1 })).toEqual({ data: 'real' });
    expect(mockFn).not.toHaveBeenCalled();
    expect(ax.request).toHaveBeenCalledWith({ url: '/y', method: 'PUT', data: 1 });
  });
});

describe('stage.service', () => {
  it('getStages: backend path returns json.data', async () => {
    fetchMock.mockResolvedValue({ data: [{ id: 's' }] } as never);
    expect(await getStages()).toEqual([{ id: 's' }]);
    expect(fetchMock).toHaveBeenCalledWith('/admin/lead/stages');
  });
  it('getStages: mock modes (MOCK_MODE or DASHBOARD_MOCK) return a copy of mock stages', async () => {
    flags.mock = true;
    const a = await getStages();
    expect(a).toEqual(mockStages);
    expect(a).not.toBe(mockStages);
    flags.mock = false;
    flags.dash = true;
    expect(await getStages()).toEqual(mockStages);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('getStages: production ignores mock flags', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    flags.mock = true;
    fetchMock.mockResolvedValue({ data: [] } as never);
    await getStages();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it('deleteStage DELETEs and throws on !ok', async () => {
    apiFetchMock.mockResolvedValueOnce(res({}));
    await expect(deleteStage('s1')).resolves.toBeUndefined();
    expect(apiFetchMock).toHaveBeenCalledWith('/admin/stage/s1', { method: 'DELETE' });
    apiFetchMock.mockResolvedValueOnce(res({}, false, 404));
    await expect(deleteStage('s1')).rejects.toThrow('Request failed: 404');
  });
  it('createStage (backend) sends multipart with optional sort_order/file and returns data', async () => {
    apiFetchMock.mockResolvedValue(res({ data: { id: 'new' } }));
    const file = new File(['x'], 'i.png');
    expect(await createStage({ name: 'N', color: '#fff', sort_order: 3, file })).toEqual({ id: 'new' });
    // eslint-disable-next-line prefer-const -- the other binding is reassigned below
    let [url, init] = apiFetchMock.mock.calls[0] as [string, any];
    expect([url, init.method]).toEqual(['/admin/stage', 'POST']);
    expect([...(init.body as FormData).keys()]).toEqual(['name', 'color', 'sort_order', 'file']);
    expect((init.body as FormData).get('sort_order')).toBe('3');
    await createStage({ name: 'N', color: '#fff' } as any);
    [, init] = apiFetchMock.mock.calls[1] as [string, any];
    expect([...(init.body as FormData).keys()]).toEqual(['name', 'color']);
  });
  it('createStage (backend) throws server message or status text on !ok', async () => {
    apiFetchMock.mockResolvedValueOnce(res({ message: 'Dup' }, false, 409));
    await expect(createStage({ name: 'N', color: 'c' } as any)).rejects.toThrow('Dup');
    apiFetchMock.mockResolvedValueOnce(res({}, false, 500));
    await expect(createStage({ name: 'N', color: 'c' } as any)).rejects.toThrow('Request failed: 500');
  });
  it('createStage (mock) appends to mock list with given or next sort_order, icon null', async () => {
    flags.mock = true;
    const len = mockStages.length;
    const a = await createStage({ name: 'A', color: 'red', sort_order: 9 } as any);
    expect(a).toMatchObject({ name: 'A', color: 'red', sort_order: 9, icon: null });
    expect(a.id).toMatch(/^stage_\d+$/);
    const b = await createStage({ name: 'B', color: 'blue' } as any);
    expect(b.sort_order).toBe(len + 2);
    expect(mockStages).toHaveLength(len + 2);
    expect(apiFetchMock).not.toHaveBeenCalled();
  });
  it('updateStage (backend) sends only provided fields (sort_order 0 included) via PATCH', async () => {
    apiFetchMock.mockResolvedValue(res({ data: { id: 's1' } }));
    const file = new File(['x'], 'i.png');
    expect(await updateStage('s1', { name: 'N', color: 'c', sort_order: 0, file } as any)).toEqual({ id: 's1' });
    // eslint-disable-next-line prefer-const -- the other binding is reassigned below
    let [url, init] = apiFetchMock.mock.calls[0] as [string, any];
    expect([url, init.method]).toEqual(['/admin/stage/s1', 'PATCH']);
    expect([...(init.body as FormData).keys()]).toEqual(['name', 'color', 'sort_order', 'file']);
    expect((init.body as FormData).get('sort_order')).toBe('0');
    await updateStage('s1', {} as any);
    [, init] = apiFetchMock.mock.calls[1] as [string, any];
    expect([...(init.body as FormData).keys()]).toEqual([]);
  });
  it('updateStage (backend) throws on !ok', async () => {
    apiFetchMock.mockResolvedValueOnce(res({ message: 'Bad' }, false, 400));
    await expect(updateStage('s1', {} as any)).rejects.toThrow('Bad');
    apiFetchMock.mockResolvedValueOnce(res({}, false, 500));
    await expect(updateStage('s1', {} as any)).rejects.toThrow('Request failed: 500');
  });
  it('updateStage (mock) updates provided fields on the found stage and returns a copy', async () => {
    flags.mock = true;
    const id = mockStages[0].id;
    const r = await updateStage(id, { name: 'Renamed', color: '#123', sort_order: 42 } as any);
    expect(r).toMatchObject({ id, name: 'Renamed', color: '#123', sort_order: 42 });
    expect(r).not.toBe(mockStages[0]);
    expect(mockStages[0].name).toBe('Renamed');
    const r2 = await updateStage(id, {} as any);
    expect(r2).toMatchObject({ name: 'Renamed', color: '#123', sort_order: 42 });
    expect(apiFetchMock).not.toHaveBeenCalled();
  });
  it('updateStage (mock) with unknown id falls through to the backend request', async () => {
    flags.mock = true;
    apiFetchMock.mockResolvedValue(res({ data: { id: 'ghost' } }));
    expect(await updateStage('ghost', { name: 'x' } as any)).toEqual({ id: 'ghost' });
    expect(apiFetchMock).toHaveBeenCalledWith('/admin/stage/ghost', expect.objectContaining({ method: 'PATCH' }));
  });
});

describe('template.service', () => {
  const t = (over: any = {}) => ({ id: 't', emailBody: { subject: 'S', htmlContent: '<p>h</p>' }, ...over });
  const NO_CONTENT = '<div style="padding:20px;color:#666;font-family:sans-serif;">No content available</div>';

  it.each([
    ['getSavedTemplates', getSavedTemplates, '/admin/templates?isArchived=false&limit=100'],
    ['getCampaignTemplates', getCampaignTemplates, '/admin/templates?type=EMAIL&isArchived=false&limit=100'],
  ] as const)('%s: requests the right url and transforms templates', async (_n, fn, url) => {
    ax.get.mockResolvedValue({ data: { data: [t(), { id: 'blank' }] } });
    const out = await fn();
    expect(ax.get).toHaveBeenCalledWith(url);
    expect(out[0]).toMatchObject({ html: '<p>h</p>', subject: 'S' });
    expect(out[1]).toMatchObject({ html: NO_CONTENT, subject: 'No subject', emailBody: { htmlContent: NO_CONTENT } });
  });
  it.each([
    ['getSavedTemplates', getSavedTemplates, 'Failed to fetch templates:'],
    ['getCampaignTemplates', getCampaignTemplates, 'Failed to fetch campaign templates:'],
  ] as const)('%s: logs and returns [] when the request fails', async (_n, fn, msg) => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const err = new Error('boom');
    ax.get.mockRejectedValue(err);
    expect(await fn()).toEqual([]);
    expect(spy).toHaveBeenCalledWith(msg, err);
    spy.mockRestore();
  });
  it('getSavedTemplates mock mode returns a copy of the mock templates and ignores localStorage (F-15)', async () => {
    flags.mock = true;
    localStorage.setItem('savedTemplates', JSON.stringify([{ id: 'local' }]));
    const out = await getSavedTemplates();
    expect(out).toEqual([...mockSavedTemplates]);
    expect(out).not.toBe(mockSavedTemplates);
    localStorage.removeItem('savedTemplates');
    flags.mock = false;
    flags.dash = true;
    expect(await getSavedTemplates()).toEqual([...mockSavedTemplates]);
    expect(ax.get).not.toHaveBeenCalled();
  });
  it('getCampaignTemplates mock mode returns a copy of mock campaign templates', async () => {
    flags.mock = true;
    const out = await getCampaignTemplates();
    expect(out).toEqual(mockCampaignTemplates);
    expect(out).not.toBe(mockCampaignTemplates);
    flags.mock = false;
    flags.dash = true;
    expect(await getCampaignTemplates()).toEqual(mockCampaignTemplates);
    expect(ax.get).not.toHaveBeenCalled();
  });
  it('mock flags are ignored in production', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    flags.mock = true;
    ax.get.mockResolvedValue({ data: { data: [] } });
    expect(await getSavedTemplates()).toEqual([]);
    expect(await getCampaignTemplates()).toEqual([]);
    expect(ax.get).toHaveBeenCalledTimes(2);
  });
});
