// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { configureStore } from '@reduxjs/toolkit';

vi.mock('@/lib/api-fetch', () => ({ fetchFromBackend: vi.fn(), apiFetch: vi.fn() }));

import { fetchFromBackend, apiFetch } from '@/lib/api-fetch';
import { leadsApi, useGetLeadGroupsFilterQuery, useGetLeadGroupsQuery } from './leads.api';

/* eslint-disable @typescript-eslint/no-explicit-any */
const fetchMock = vi.mocked(fetchFromBackend);
const apiFetchMock = vi.mocked(apiFetch);

function makeStore() {
  return configureStore({
    reducer: { [leadsApi.reducerPath]: leadsApi.reducer },
    middleware: (g) => g({ serializableCheck: false, immutableCheck: false }).concat(leadsApi.middleware),
  });
}
type Store = ReturnType<typeof makeStore>;
const ep = (n: string) => (leadsApi.endpoints as any)[n];
async function run(name: string, arg?: unknown, store: Store = makeStore()) {
  return (await store.dispatch(ep(name).initiate(arg, { subscribe: false, forceRefetch: true }))) as any;
}
const cache = (store: Store) => ep('getLeads').select({ page: 1, limit: 10 })(store.getState() as any).data;

const api = (over: any = {}) => ({
  id: 'l1', name: 'Ann', email: 'ann@example.com', phone: '555', service: 'Wash', vehicle: 'Car', source: 'web',
  priority: 'HIGH', deposit_status: 'PAID', stage_id: 's1', stage: { name: 'Follow Up', icon: 'i.png' },
  assigned_to_id: 'u1', notes: ['n'], created_at: '2026-01-05', rank: 'abc', ...over,
});
const list = (rows: any[], meta: any = { page: 2, limit: 5, total_count: 11, total_pages: 3 }) => ({ data: rows, meta });
// Seed with a live subscription: an entry fetched with subscribe:false is not kept in the cache, so
// the optimistic-update tests had nothing to update.
const seed = async (store: Store, rows: any[]) => {
  fetchMock.mockResolvedValueOnce(list(rows) as never);
  await store.dispatch(ep('getLeads').initiate({ page: 1, limit: 10 }, { forceRefetch: true }));
};
const deferred = () => {
  let resolve!: (v: any) => void;
  let reject!: (e: any) => void;
  const promise = new Promise<any>((res, rej) => ((resolve = res), (reject = rej)));
  return { promise, resolve, reject };
};

beforeEach(() => vi.resetAllMocks());
afterEach(() => vi.restoreAllMocks());

describe('mapApiToLead (via getLeads)', () => {
  it('maps every field, slugifying unknown stage names', async () => {
    fetchMock.mockResolvedValue(list([api()]) as never);
    const [lead] = (await run('getLeads', {})).data.data;
    expect(lead).toEqual({
      id: 'l1', name: 'Ann', email: 'ann@example.com', phone: '555', avatar: '/images/avatar-placeholder.png', service: 'Wash',
      vehicle: 'Car', source: 'web', priority: 'HIGH', deposit: 0, depositStatus: 'PAID', stage: 'follow_up', stageId: 's1',
      stageIcon: 'i.png', assignedToId: 'u1', notes: ['n'], date: '2026-01-05', rank: 'abc',
    });
  });
  it.each([
    ['New Lead', 'new'], ['Contracted', 'contracted'], ['CONVERTED', 'converted'], ['Lost', 'lost'], ['In Progress Now', 'in_progress_now'],
  ])('stage "%s" -> "%s"', async (name, slug) => {
    fetchMock.mockResolvedValue(list([api({ stage: { name } })]) as never);
    expect((await run('getLeads', {})).data.data[0].stage).toBe(slug);
  });
  it('applies defaults for missing stage, priority, deposit status, assignee, notes, rank, icon', async () => {
    fetchMock.mockResolvedValue(list([api({ stage: undefined, priority: undefined, deposit_status: undefined, assigned_to_id: null, notes: undefined, rank: '', created_at: undefined })]) as never);
    const [lead] = (await run('getLeads', {})).data.data;
    expect(lead).toMatchObject({ stage: '', priority: 'MEDIUM', depositStatus: 'NONE', assignedToId: null, notes: [], rank: undefined, stageIcon: null, date: '' });
    fetchMock.mockResolvedValue(list([api({ stage: { name: undefined } })]) as never);
    expect((await run('getLeads', {})).data.data[0]).toMatchObject({ stage: '', stageIcon: null });
    fetchMock.mockResolvedValue(list([api({ stage: { name: 'New Lead' } })]) as never);
    expect((await run('getLeads', {})).data.data[0].stageIcon).toBeNull();
  });
});

describe('getLeads', () => {
  it('sends default pagination and sort params', async () => {
    fetchMock.mockResolvedValue(list([]) as never);
    await run('getLeads', undefined);
    expect(fetchMock).toHaveBeenCalledWith('/admin/lead?pagination_type=offset&page=1&limit=10&sort_by=created_at&sort_order=desc');
  });
  it('sends all filters; assignedToId only when not assigned-to-me', async () => {
    fetchMock.mockResolvedValue(list([]) as never);
    const p = { page: 3, limit: 25, sortBy: 'name', sortOrder: 'asc', search: 's', source: 'web', depositStatus: 'PAID', stageId: 'st', stageName: 'New', priority: 'HIGH', dateFrom: '2026-01-01', dateTo: '2026-01-31', cursor: 'c', take: 5, assignedToId: 'u1' };
    await run('getLeads', p);
    const u = new URL('http://x' + String(fetchMock.mock.calls[0][0]));
    expect(u.pathname).toBe('/admin/lead');
    expect(Object.fromEntries(u.searchParams)).toEqual({
      pagination_type: 'offset', page: '3', limit: '25', sort_by: 'name', sort_order: 'asc', search: 's', source: 'web', deposit_status: 'PAID',
      stage_id: 'st', stage_name: 'New', priority: 'HIGH', date_from: '2026-01-01', date_to: '2026-01-31', cursor: 'c', take: '5', assigned_to_id: 'u1',
    });
    await run('getLeads', { isAssignedToMe: true, assignedToId: 'u1' });
    const u2 = new URL('http://x' + String(fetchMock.mock.calls[1][0]));
    expect(u2.pathname).toBe('/admin/lead/assigned-to-me');
    expect(u2.searchParams.has('assigned_to_id')).toBe(false);
  });
  it('maps meta to the paginated result, with fallbacks to params then defaults', async () => {
    fetchMock.mockResolvedValue(list([api()]) as never);
    expect((await run('getLeads', {})).data).toMatchObject({ total: 11, page: 2, limit: 5, totalPages: 3 });
    fetchMock.mockResolvedValue({ data: [] } as never);
    expect((await run('getLeads', { page: 4, limit: 20 })).data).toEqual({ data: [], total: 0, page: 4, limit: 20, totalPages: 1 });
    fetchMock.mockResolvedValue({} as never);
    expect((await run('getLeads', {})).data).toEqual({ data: [], total: 0, page: 1, limit: 10, totalPages: 1 });
  });
  it('maps errors', async () => {
    fetchMock.mockRejectedValueOnce(new Error('boom'));
    expect((await run('getLeads', {})).error).toEqual({ status: 500, data: 'boom' });
    fetchMock.mockRejectedValueOnce('x');
    expect((await run('getLeads', {})).error).toEqual({ status: 500, data: 'Failed to fetch leads' });
  });
});

describe('getAssignedToMeLeads', () => {
  it('uses defaults and the assigned-to-me path', async () => {
    fetchMock.mockResolvedValue(list([api()]) as never);
    const r = await run('getAssignedToMeLeads', undefined);
    expect(fetchMock).toHaveBeenCalledWith('/admin/lead/assigned-to-me?pagination_type=offset&page=1&limit=10&sort_by=created_at&sort_order=desc');
    expect(r.data).toMatchObject({ total: 11, page: 2, limit: 5, totalPages: 3 });
  });
  it('sends all filters', async () => {
    fetchMock.mockResolvedValue({} as never);
    const r = await run('getAssignedToMeLeads', { page: 2, limit: 7, sortBy: 'n', sortOrder: 'asc', search: 's', source: 'w', depositStatus: 'PAID', stageId: 'st', stageName: 'New', priority: 'LOW', dateFrom: 'a', dateTo: 'b', cursor: 'c', take: 9 });
    const u = new URL('http://x' + String(fetchMock.mock.calls[0][0]));
    expect(Object.fromEntries(u.searchParams)).toEqual({
      pagination_type: 'offset', page: '2', limit: '7', sort_by: 'n', sort_order: 'asc', search: 's', source: 'w', deposit_status: 'PAID',
      stage_id: 'st', stage_name: 'New', priority: 'LOW', date_from: 'a', date_to: 'b', cursor: 'c', take: '9',
    });
    expect(r.data).toEqual({ data: [], total: 0, page: 2, limit: 7, totalPages: 1 });
    fetchMock.mockResolvedValue({} as never);
    expect((await run('getAssignedToMeLeads', {})).data).toMatchObject({ page: 1, limit: 10 });
  });
  it('maps errors', async () => {
    fetchMock.mockRejectedValueOnce(new Error('boom'));
    expect((await run('getAssignedToMeLeads', {})).error.data).toBe('boom');
    fetchMock.mockRejectedValueOnce('x');
    expect((await run('getAssignedToMeLeads', {})).error.data).toBe('Failed to fetch assigned leads');
  });
});

describe('updateLeadStage', () => {
  it('PATCHes multipart stage_name and returns the mapped lead', async () => {
    fetchMock.mockResolvedValue({ data: api({ stage: { name: 'Lost' } }) } as never);
    const r = await run('updateLeadStage', { id: 'l1', stageName: 'Lost' });
    const [url, init] = fetchMock.mock.calls[0] as [string, any];
    expect([url, init.method]).toEqual(['/admin/lead/l1', 'PATCH']);
    expect((init.body as FormData).get('stage_name')).toBe('Lost');
    expect(r.data.stage).toBe('lost');
  });
  it('optimistically changes the stage slug in the cached list while pending', async () => {
    const store = makeStore();
    await seed(store, [api({ id: 'l1' }), api({ id: 'l2' })]);
    const d = deferred();
    fetchMock.mockReturnValueOnce(d.promise);
    const p = store.dispatch(ep('updateLeadStage').initiate({ id: 'l1', stageName: 'In Review' }));
    await vi.waitFor(() => expect(cache(store).data[0].stage).toBe('in_review'));
    expect(cache(store).data[1].stage).toBe('follow_up');
    d.resolve({ data: api({ stage: { name: 'In Review' } }) });
    await p;
  });
  it('rolls back and logs when the request fails; unknown lead id leaves cache alone', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const store = makeStore();
    await seed(store, [api({ id: 'l1' })]);
    fetchMock.mockRejectedValueOnce(new Error('boom'));
    const r: any = await store.dispatch(ep('updateLeadStage').initiate({ id: 'l1', stageName: 'Lost' }));
    expect(r.error).toEqual({ status: 500, data: 'boom' });
    expect(cache(store).data[0].stage).toBe('follow_up');
    expect(spy).toHaveBeenCalledWith('Mutation failed, rolled back optimistic update:', expect.anything());
    fetchMock.mockRejectedValueOnce('x');
    expect((await run('updateLeadStage', { id: 'zzz', stageName: 'Lost' }, store)).error.data).toBe('Failed to update stage');
    expect(cache(store).data[0].stage).toBe('follow_up');
  });
  it('unknown lead id in cache is ignored on success', async () => {
    const store = makeStore();
    await seed(store, [api({ id: 'l1' })]);
    fetchMock.mockResolvedValueOnce({ data: api({ id: 'other' }) } as never);
    await run('updateLeadStage', { id: 'other', stageName: 'Lost' }, store);
    expect(cache(store).data[0].stage).toBe('follow_up');
  });
});

describe('createLead', () => {
  it('posts multipart with required and optional fields (multi-notes)', async () => {
    fetchMock.mockResolvedValue({ data: api({ id: 'new' }) } as never);
    const r = await run('createLead', { name: 'Ann', email: 'a@example.com', phone: '1', service: 'S', vehicle: 'V', source: 'web', priority: 'LOW', deposit_status: 'NONE', stage_name: 'New Lead', notes: ['a', 'b'] });
    const [url, init] = fetchMock.mock.calls[0] as [string, any];
    expect([url, init.method]).toEqual(['/admin/lead', 'POST']);
    const fd = init.body as FormData;
    expect([...fd.keys()]).toEqual(['name', 'email', 'phone', 'service', 'vehicle', 'source', 'priority', 'deposit_status', 'stage_name', 'notes', 'notes']);
    expect(fd.getAll('notes')).toEqual(['a', 'b']);
    expect(r.data.id).toBe('new');
    await run('createLead', { name: 'Ann', email: 'a@example.com', service: 'S', vehicle: 'V' });
    const fd2 = (fetchMock.mock.calls[1][1] as any).body as FormData;
    expect([...fd2.keys()]).toEqual(['name', 'email', 'service', 'vehicle']);
  });
  it('prepends the new lead to cached page-1 list and bumps total', async () => {
    const store = makeStore();
    await seed(store, [api({ id: 'old' })]);
    const before = cache(store).total;
    fetchMock.mockResolvedValueOnce({ data: api({ id: 'new' }) } as never);
    await run('createLead', { name: 'N', email: 'e', service: 's', vehicle: 'v' }, store);
    await vi.waitFor(() => expect(cache(store).data.map((l: any) => l.id)).toEqual(['new', 'old']));
    expect(cache(store).total).toBe(before + 1);
  });
  it('on failure returns the error, logs, and does not touch the cache', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const store = makeStore();
    await seed(store, [api({ id: 'old' })]);
    fetchMock.mockRejectedValueOnce(new Error('boom'));
    expect((await run('createLead', { name: 'N', email: 'e', service: 's', vehicle: 'v' }, store)).error).toEqual({ status: 500, data: 'boom' });
    expect(spy).toHaveBeenCalledWith('Failed to update leads cache after create:', expect.anything());
    expect(cache(store).data).toHaveLength(1);
    fetchMock.mockRejectedValueOnce('x');
    expect((await run('createLead', { name: 'N', email: 'e', service: 's', vehicle: 'v' }, store)).error.data).toBe('Failed to create lead');
  });
});

describe('getLeadGroups', () => {
  it('builds query string; bare url without params', async () => {
    fetchMock.mockResolvedValue({ data: [{ id: 'g' }] } as never);
    expect((await run('getLeadGroups', { search: 'vip', page: 2, limit: 5 })).data).toEqual([{ id: 'g' }]);
    expect(fetchMock).toHaveBeenLastCalledWith('/admin/lead-groups?search=vip&page=2&limit=5');
    await run('getLeadGroups', undefined);
    expect(fetchMock).toHaveBeenLastCalledWith('/admin/lead-groups');
  });
  it('maps errors and exposes the filter alias hook', async () => {
    fetchMock.mockRejectedValueOnce(new Error('boom'));
    expect((await run('getLeadGroups', {})).error.data).toBe('boom');
    fetchMock.mockRejectedValueOnce('x');
    expect((await run('getLeadGroups', {})).error.data).toBe('Failed to fetch lead groups');
    expect(useGetLeadGroupsFilterQuery).toBe(useGetLeadGroupsQuery);
  });
});

describe('deleteLead', () => {
  it('DELETEs the lead and optimistically removes it from the cached list', async () => {
    const store = makeStore();
    await seed(store, [api({ id: 'l1' }), api({ id: 'l2' })]);
    const total = cache(store).total;
    const d = deferred();
    fetchMock.mockReturnValueOnce(d.promise);
    const p = store.dispatch(ep('deleteLead').initiate('l1'));
    await vi.waitFor(() => expect(cache(store).data.map((l: any) => l.id)).toEqual(['l2']));
    expect(cache(store).total).toBe(total - 1);
    d.resolve({});
    const r: any = await p;
    expect(r.data).toEqual({ success: true });
    // Not necessarily the last call: the live list subscription refetches after the delete.
    expect(fetchMock).toHaveBeenCalledWith('/admin/lead/l1', { method: 'DELETE' });
  });
  it('rolls back on failure; unknown id leaves list untouched', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const store = makeStore();
    await seed(store, [api({ id: 'l1' })]);
    fetchMock.mockRejectedValueOnce(new Error('boom'));
    expect((await run('deleteLead', 'l1', store)).error).toEqual({ status: 500, data: 'boom' });
    expect(cache(store).data).toHaveLength(1);
    expect(spy).toHaveBeenCalled();
    fetchMock.mockRejectedValueOnce('x');
    expect((await run('deleteLead', 'ghost', store)).error.data).toBe('Failed to delete lead');
    expect(cache(store).data).toHaveLength(1);
  });
  it('success with an id not in the cache leaves the cache unchanged', async () => {
    const store = makeStore();
    await seed(store, [api({ id: 'l1' })]);
    fetchMock.mockResolvedValueOnce({} as never);
    await run('deleteLead', 'ghost', store);
    expect(cache(store).data).toHaveLength(1);
  });
});

describe('lead-group connections', () => {
  it.each([
    ['connectLeadsToGroup', '/admin/lead-groups/connect-leads', 'Failed to connect leads to group'],
    ['disconnectLeadsFromGroup', '/admin/lead-groups/disconnect-leads', 'Failed to disconnect leads from group'],
  ])('%s POSTs groupId + leadIds and maps errors', async (name, url, fallback) => {
    fetchMock.mockResolvedValueOnce({} as never);
    expect((await run(name, { groupId: 'g', leadIds: ['a', 'b'] })).data).toEqual({ success: true });
    expect(fetchMock).toHaveBeenCalledWith(url, { method: 'POST', body: JSON.stringify({ groupId: 'g', leadIds: ['a', 'b'] }) });
    fetchMock.mockRejectedValueOnce(new Error('boom'));
    expect((await run(name, { groupId: 'g', leadIds: [] })).error.data).toBe('boom');
    fetchMock.mockRejectedValueOnce('x');
    expect((await run(name, { groupId: 'g', leadIds: [] })).error.data).toBe(fallback);
  });
  it('connect invalidates LeadGroups and Leads queries', async () => {
    fetchMock.mockImplementation(async (u: any) => (String(u).includes('lead-groups') ? { data: [] } : list([])) as never);
    const store = makeStore();
    const s1: any = store.dispatch(ep('getLeadGroups').initiate({}));
    const s2: any = store.dispatch(ep('getLeads').initiate({}));
    await Promise.all([s1, s2]);
    const before = fetchMock.mock.calls.length;
    await store.dispatch(ep('connectLeadsToGroup').initiate({ groupId: 'g', leadIds: [] }));
    await vi.waitFor(() => expect(fetchMock.mock.calls.length).toBeGreaterThanOrEqual(before + 3));
    s1.unsubscribe();
    s2.unsubscribe();
  });
});

describe('getGroupLeads', () => {
  it('requests with defaults page 1/limit 50 and optional search', async () => {
    fetchMock.mockResolvedValue({ data: [api()] } as never);
    const r = await run('getGroupLeads', { groupId: 'g1' });
    expect(fetchMock).toHaveBeenCalledWith('/admin/lead-groups/g1/leads?page=1&limit=50');
    expect(r.data[0].id).toBe('l1');
    await run('getGroupLeads', { groupId: 'g1', search: 'x', page: 2, limit: 5 });
    expect(fetchMock).toHaveBeenLastCalledWith('/admin/lead-groups/g1/leads?search=x&page=2&limit=5');
    fetchMock.mockResolvedValue({} as never);
    expect((await run('getGroupLeads', { groupId: 'g1' })).data).toEqual([]);
  });
  it('maps errors', async () => {
    fetchMock.mockRejectedValueOnce(new Error('boom'));
    expect((await run('getGroupLeads', { groupId: 'g' })).error.data).toBe('boom');
    fetchMock.mockRejectedValueOnce('x');
    expect((await run('getGroupLeads', { groupId: 'g' })).error.data).toBe('Failed to fetch group leads');
  });
});

describe('file exports', () => {
  let createUrl: ReturnType<typeof vi.fn>;
  let revokeUrl: ReturnType<typeof vi.fn>;
  let clicked: HTMLAnchorElement[];
  beforeEach(() => {
    clicked = [];
    createUrl = vi.fn(() => 'blob:fake');
    revokeUrl = vi.fn();
    (window.URL as any).createObjectURL = createUrl;
    (window.URL as any).revokeObjectURL = revokeUrl;
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      clicked.push(this);
    });
  });
  const fileRes = (disposition?: string | null) =>
    ({ ok: true, headers: { get: (k: string) => (k === 'Content-Disposition' ? disposition ?? null : null) }, blob: async () => new Blob(['x']) }) as never;
  const failRes = (body: any, throws = false) =>
    ({ ok: false, json: throws ? async () => { throw new Error('bad'); } : async () => body }) as never;

  describe('exportLeads', () => {
    it('POSTs defaults and downloads using the Content-Disposition filename', async () => {
      apiFetchMock.mockResolvedValue(fileRes('attachment; filename="leads-2026.xlsx"'));
      const r = await run('exportLeads', {});
      expect(r.data).toEqual({ success: true, message: 'Export successful' });
      const [url, init] = apiFetchMock.mock.calls[0] as [string, any];
      expect([url, init.method]).toEqual(['/admin/lead/export', 'POST']);
      expect(JSON.parse(init.body)).toEqual({ format: 'xlsx', sort_by: 'created_at', sort_order: 'desc' });
      expect(clicked[0].download).toBe('leads-2026.xlsx');
      expect(clicked[0].href).toBe('blob:fake');
      expect(revokeUrl).toHaveBeenCalledWith('blob:fake');
      expect(document.body.querySelector('a')).toBeNull();
    });
    it('sends every filter and falls back to leads-export.<format> without header or match', async () => {
      apiFetchMock.mockResolvedValue(fileRes(null));
      await run('exportLeads', { format: 'csv', sortBy: 'name', sortOrder: 'asc', leadIds: ['a'], search: 's', source: 'w', depositStatus: 'PAID', stageId: 'st', assignedToId: 'u', priority: 'HIGH', stageName: 'New', dateFrom: 'a', dateTo: 'b' });
      expect(JSON.parse((apiFetchMock.mock.calls[0][1] as any).body)).toEqual({
        format: 'csv', sort_by: 'name', sort_order: 'asc', leadIds: ['a'], search: 's', source: 'w', deposit_status: 'PAID', stage_id: 'st',
        assigned_to_id: 'u', priority: 'HIGH', stage_name: 'New', date_from: 'a', date_to: 'b',
      });
      expect(clicked[0].download).toBe('leads-export.csv');
      apiFetchMock.mockResolvedValue(fileRes('inline'));
      await run('exportLeads', { leadIds: [] });
      expect(JSON.parse((apiFetchMock.mock.calls[1][1] as any).body)).not.toHaveProperty('leadIds');
      expect(clicked[1].download).toBe('leads-export.xlsx');
    });
    it('reports server message, default text, and non-Error failures', async () => {
      apiFetchMock.mockResolvedValueOnce(failRes({ message: 'No access' }));
      expect((await run('exportLeads', {})).error).toEqual({ status: 500, data: 'No access' });
      apiFetchMock.mockResolvedValueOnce(failRes(null, true));
      expect((await run('exportLeads', {})).error.data).toBe('Export failed');
      apiFetchMock.mockRejectedValueOnce('x');
      expect((await run('exportLeads', {})).error.data).toBe('Failed to export leads');
      expect(createUrl).not.toHaveBeenCalled();
    });
  });

  describe('exportGroupLeads', () => {
    it('GETs the encoded group export url and downloads with header filename', async () => {
      apiFetchMock.mockResolvedValue(fileRes('attachment; filename=group.csv'));
      const r = await run('exportGroupLeads', { groupId: 'a b/c', format: 'csv' });
      expect(r.data).toEqual({ success: true, message: 'Group export successful' });
      expect(apiFetchMock).toHaveBeenCalledWith('/admin/lead-groups/a%20b%2Fc/export-leads?format=csv', { method: 'GET', headers: { Accept: '*/*' } });
      expect(clicked[0].download).toBe('group.csv');
    });
    it('falls back to the default filename when header is absent or has no filename', async () => {
      apiFetchMock.mockResolvedValue(fileRes(null));
      await run('exportGroupLeads', { groupId: 'g', format: 'xlsx' });
      expect(clicked[0].download).toBe('group-leads-export.xlsx');
      apiFetchMock.mockResolvedValue(fileRes('inline'));
      await run('exportGroupLeads', { groupId: 'g', format: 'csv' });
      expect(clicked[1].download).toBe('group-leads-export.csv');
    });
    it('reports failures', async () => {
      apiFetchMock.mockResolvedValueOnce(failRes({ message: 'Nope' }));
      expect((await run('exportGroupLeads', { groupId: 'g', format: 'csv' })).error.data).toBe('Nope');
      apiFetchMock.mockResolvedValueOnce(failRes(null, true));
      expect((await run('exportGroupLeads', { groupId: 'g', format: 'csv' })).error.data).toBe('Group export failed');
      apiFetchMock.mockRejectedValueOnce('x');
      expect((await run('exportGroupLeads', { groupId: 'g', format: 'csv' })).error.data).toBe('Failed to export group leads');
    });
  });
});

describe('updateLeadPriority', () => {
  it('PATCHes multipart priority and returns the mapped lead', async () => {
    apiFetchMock.mockResolvedValue({ ok: true, json: async () => ({ data: api({ priority: 'URGENT' }) }) } as never);
    const r = await run('updateLeadPriority', { id: 'l1', priority: 'URGENT' });
    const [url, init] = apiFetchMock.mock.calls[0] as [string, any];
    expect([url, init.method]).toEqual(['/admin/lead/l1', 'PATCH']);
    expect((init.body as FormData).get('priority')).toBe('URGENT');
    expect(r.data.priority).toBe('URGENT');
  });
  it('optimistically updates cached priority while pending', async () => {
    const store = makeStore();
    await seed(store, [api({ id: 'l1', priority: 'LOW' }), api({ id: 'l2', priority: 'LOW' })]);
    const d = deferred();
    apiFetchMock.mockReturnValueOnce(d.promise);
    const p = store.dispatch(ep('updateLeadPriority').initiate({ id: 'l1', priority: 'HIGH' }));
    await vi.waitFor(() => expect(cache(store).data[0].priority).toBe('HIGH'));
    expect(cache(store).data[1].priority).toBe('LOW');
    d.resolve({ ok: true, json: async () => ({ data: api({ priority: 'HIGH' }) }) });
    await p;
  });
  it('rolls back on !ok and on rejection; ignores unknown ids', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const store = makeStore();
    await seed(store, [api({ id: 'l1', priority: 'LOW' })]);
    apiFetchMock.mockResolvedValueOnce({ ok: false } as never);
    expect((await run('updateLeadPriority', { id: 'l1', priority: 'HIGH' }, store)).error).toEqual({ status: 500, data: 'Failed to update priority' });
    expect(cache(store).data[0].priority).toBe('LOW');
    expect(spy).toHaveBeenCalled();
    apiFetchMock.mockRejectedValueOnce('x');
    expect((await run('updateLeadPriority', { id: 'ghost', priority: 'HIGH' }, store)).error.data).toBe('Failed to update priority');
    expect(cache(store).data[0].priority).toBe('LOW');
    apiFetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ data: api({ id: 'ghost' }) }) } as never);
    await run('updateLeadPriority', { id: 'ghost', priority: 'HIGH' }, store);
    expect(cache(store).data[0].priority).toBe('LOW');
  });
});

describe('getLeadFilterOptions', () => {
  it('returns data', async () => {
    fetchMock.mockResolvedValue({ data: { sources: ['web'] } } as never);
    expect((await run('getLeadFilterOptions')).data).toEqual({ sources: ['web'] });
    expect(fetchMock).toHaveBeenCalledWith('/admin/lead/filter-options');
  });
  it('maps errors', async () => {
    fetchMock.mockRejectedValueOnce(new Error('boom'));
    expect((await run('getLeadFilterOptions')).error.data).toBe('boom');
    fetchMock.mockRejectedValueOnce('x');
    expect((await run('getLeadFilterOptions')).error.data).toBe('Failed to fetch lead filter options');
  });
});

describe('getNonGroupLeads', () => {
  it('requests defaults and maps the nested meta', async () => {
    fetchMock.mockResolvedValue({ data: { leads: [api()], meta: { totalItems: 9, currentPage: 2, itemsPerPage: 3, totalPages: 3 } } } as never);
    const r = await run('getNonGroupLeads', { id: 'g1' });
    expect(fetchMock).toHaveBeenCalledWith('/admin/lead-groups/g1/non-group-leads?page=1&limit=10');
    expect(r.data).toMatchObject({ total: 9, page: 2, limit: 3, totalPages: 3 });
    expect(r.data.data[0].id).toBe('l1');
  });
  it('sends search/page/limit and falls back when meta is missing', async () => {
    fetchMock.mockResolvedValue({ data: {} } as never);
    const r = await run('getNonGroupLeads', { id: 'g1', page: 4, limit: 20, search: 'q' });
    expect(fetchMock).toHaveBeenCalledWith('/admin/lead-groups/g1/non-group-leads?page=4&limit=20&search=q');
    expect(r.data).toEqual({ data: [], total: 0, page: 4, limit: 20, totalPages: 1 });
    fetchMock.mockResolvedValue({} as never);
    expect((await run('getNonGroupLeads', { id: 'g1' })).data).toEqual({ data: [], total: 0, page: 1, limit: 10, totalPages: 1 });
  });
  it('maps errors', async () => {
    fetchMock.mockRejectedValueOnce(new Error('boom'));
    expect((await run('getNonGroupLeads', { id: 'g' })).error.data).toBe('boom');
    fetchMock.mockRejectedValueOnce('x');
    expect((await run('getNonGroupLeads', { id: 'g' })).error.data).toBe('Failed to fetch non-group leads');
  });
});

describe('reorderLead', () => {
  it('PATCHes the move and returns server data', async () => {
    fetchMock.mockResolvedValue({ data: { id: 'l1', stage_id: 's2', rank: 'r2', stage: 'lost' } } as never);
    const r = await run('reorderLead', { leadId: 'l1', target_stage_id: 's2', prev_rank: 'a', next_rank: 'c' });
    expect(fetchMock).toHaveBeenCalledWith('/admin/lead/l1/move', { method: 'PATCH', body: JSON.stringify({ target_stage_id: 's2', prev_rank: 'a', next_rank: 'c' }) });
    expect(r.data).toEqual({ id: 'l1', stage_id: 's2', stage: 'lost', rank: 'r2' });
  });
  it('falls back to request values when response lacks data (rank: prev, then next, then "")', async () => {
    fetchMock.mockResolvedValue({} as never);
    expect((await run('reorderLead', { leadId: 'l1', target_stage_id: 's2', prev_rank: 'a', next_rank: 'c' })).data).toEqual({ id: 'l1', stage_id: 's2', stage: undefined, rank: 'a' });
    expect((await run('reorderLead', { leadId: 'l1', target_stage_id: 's2', next_rank: 'c' })).data.rank).toBe('c');
    expect((await run('reorderLead', { leadId: 'l1', target_stage_id: 's2' })).data.rank).toBe('');
    fetchMock.mockResolvedValue(null as never);
    expect((await run('reorderLead', { leadId: 'l1', target_stage_id: 's2' })).data).toMatchObject({ id: 'l1', stage_id: 's2' });
    fetchMock.mockResolvedValue({ data: { id: 'l1', rank: 'r', stage_id: 's', stage: { nested: true } } } as never);
    expect((await run('reorderLead', { leadId: 'l1', target_stage_id: 's2' })).data.stage).toBeUndefined();
  });
  it('maps errors', async () => {
    fetchMock.mockRejectedValueOnce(new Error('boom'));
    expect((await run('reorderLead', { leadId: 'l', target_stage_id: 's' })).error.data).toBe('boom');
    fetchMock.mockRejectedValueOnce('x');
    expect((await run('reorderLead', { leadId: 'l', target_stage_id: 's' })).error.data).toBe('Failed to move lead');
  });
});
