import { describe, it, expect, vi, beforeEach } from 'vitest';
import { configureStore } from '@reduxjs/toolkit';

vi.mock('@/lib/axios-instance', () => ({
  default: { get: vi.fn(), patch: vi.fn(), delete: vi.fn(), post: vi.fn() },
}));

import axiosInstance from '@/lib/axios-instance';
import { queriesApi } from './queries.api';

/* eslint-disable @typescript-eslint/no-explicit-any */
const ax = axiosInstance as unknown as Record<'get' | 'patch' | 'delete', ReturnType<typeof vi.fn>>;

function makeStore() {
  return configureStore({
    reducer: { [queriesApi.reducerPath]: queriesApi.reducer },
    middleware: (g) => g({ serializableCheck: false, immutableCheck: false }).concat(queriesApi.middleware),
  });
}
const httpErr = (status: number, message?: string) => ({ response: { status, data: message ? { message } : {} } });
const detail = (id: string) => (s: any) => (queriesApi.endpoints.queriesDetail as any).select({ id })(s).data;

beforeEach(() => vi.resetAllMocks());

describe('queriesApi.getQuotes', () => {
  it('uses default page/limit when called with no params and omits empty status/search', async () => {
    ax.get.mockResolvedValue({ data: { ok: 1 } });
    const r: any = await makeStore().dispatch((queriesApi.endpoints.getQuotes as any).initiate(undefined));
    expect(r.data).toEqual({ ok: 1 });
    expect(ax.get).toHaveBeenCalledWith('/admin/quotes', { params: { page: 1, limit: 10 } });
  });
  it('falls back to page 1 / limit 10 / no search when only status is given; search of only "+" is dropped', async () => {
    ax.get.mockResolvedValue({ data: {} });
    await makeStore().dispatch((queriesApi.endpoints.getQuotes as any).initiate({ status: 'new', search: '+' }));
    expect(ax.get).toHaveBeenCalledWith('/admin/quotes', { params: { page: 1, limit: 10, status: 'new' } });
  });
  it('maps http error status/message and the generic fallback', async () => {
    ax.get.mockRejectedValueOnce(httpErr(401, 'Unauthorized'));
    let r: any = await makeStore().dispatch((queriesApi.endpoints.getQuotes as any).initiate({ page: 1 }));
    expect(r.error).toEqual({ status: 401, data: 'Unauthorized' });
    ax.get.mockRejectedValueOnce(new Error('net'));
    r = await makeStore().dispatch((queriesApi.endpoints.getQuotes as any).initiate({ page: 9 }));
    expect(r.error).toEqual({ status: 500, data: 'Failed to fetch quotes' });
  });
});

describe('queriesApi.queriesDetail / deleteQuote', () => {
  it('queriesDetail GETs /admin/quotes/:id', async () => {
    ax.get.mockResolvedValue({ data: { data: { id: '7' } } });
    const r: any = await makeStore().dispatch((queriesApi.endpoints.queriesDetail as any).initiate({ id: '7' }));
    expect(ax.get).toHaveBeenCalledWith('/admin/quotes/7');
    expect(r.data).toEqual({ data: { id: '7' } });
  });
  it('queriesDetail error mapping', async () => {
    ax.get.mockRejectedValueOnce(httpErr(404, 'Not found'));
    let r: any = await makeStore().dispatch((queriesApi.endpoints.queriesDetail as any).initiate({ id: '1' }));
    expect(r.error).toEqual({ status: 404, data: 'Not found' });
    ax.get.mockRejectedValueOnce({});
    r = await makeStore().dispatch((queriesApi.endpoints.queriesDetail as any).initiate({ id: '2' }));
    expect(r.error).toEqual({ status: 500, data: 'Failed to fetch quote detail' });
  });
  it('deleteQuote DELETEs and returns body; maps errors', async () => {
    ax.delete.mockResolvedValueOnce({ data: { success: true } });
    let r: any = await makeStore().dispatch((queriesApi.endpoints.deleteQuote as any).initiate({ id: '3' }));
    expect(ax.delete).toHaveBeenCalledWith('/admin/quotes/3');
    expect(r.data).toEqual({ success: true });
    ax.delete.mockRejectedValueOnce(httpErr(403, 'Forbidden'));
    r = await makeStore().dispatch((queriesApi.endpoints.deleteQuote as any).initiate({ id: '3' }));
    expect(r.error).toEqual({ status: 403, data: 'Forbidden' });
    ax.delete.mockRejectedValueOnce(null);
    r = await makeStore().dispatch((queriesApi.endpoints.deleteQuote as any).initiate({ id: '3' }));
    expect(r.error).toEqual({ status: 500, data: 'Failed to delete quote' });
  });
  it('delete invalidates Queries (list refetches)', async () => {
    ax.get.mockResolvedValue({ data: {} });
    ax.delete.mockResolvedValue({ data: { success: true } });
    const store = makeStore();
    const sub: any = store.dispatch((queriesApi.endpoints.getQuotes as any).initiate({}));
    await sub;
    const before = ax.get.mock.calls.length;
    await store.dispatch((queriesApi.endpoints.deleteQuote as any).initiate({ id: '1' }));
    await new Promise((r) => setTimeout(r, 20));
    expect(ax.get.mock.calls.length).toBeGreaterThan(before);
    sub.unsubscribe();
  });
});

describe('queriesApi.updateStatus', () => {
  it('PATCHes the status and returns the body', async () => {
    ax.patch.mockResolvedValue({ data: { success: true, message: 'ok' } });
    const r: any = await makeStore().dispatch((queriesApi.endpoints.updateStatus as any).initiate({ id: '5', status: 'won' }));
    expect(ax.patch).toHaveBeenCalledWith('/admin/quotes/5', { status: 'won' });
    expect(r.data).toEqual({ success: true, message: 'ok' });
  });
  it('optimistically updates cached detail status and keeps it after success', async () => {
    const store = makeStore();
    ax.get.mockResolvedValue({ data: { data: { id: '5', status: 'new' } } });
    await store.dispatch((queriesApi.endpoints.queriesDetail as any).initiate({ id: '5' }));
    let release!: (v: unknown) => void;
    ax.patch.mockReturnValue(new Promise((r) => (release = r)));
    ax.get.mockResolvedValue({ data: { data: { id: '5', status: 'won' } } });
    const p = store.dispatch((queriesApi.endpoints.updateStatus as any).initiate({ id: '5', status: 'won' }));
    await vi.waitFor(() => expect(detail('5')(store.getState()).data.status).toBe('won'));
    release({ data: { success: true } });
    await p;
    expect(detail('5')(store.getState()).data.status).toBe('won');
  });
  it('rolls the optimistic change back when the PATCH fails', async () => {
    const store = makeStore();
    ax.get.mockResolvedValue({ data: { data: { id: '6', status: 'new' } } });
    await store.dispatch((queriesApi.endpoints.queriesDetail as any).initiate({ id: '6' }));
    ax.patch.mockRejectedValue(httpErr(500, 'Server down'));
    const r: any = await store.dispatch((queriesApi.endpoints.updateStatus as any).initiate({ id: '6', status: 'lost' }));
    expect(r.error).toEqual({ status: 500, data: 'Server down' });
    expect(detail('6')(store.getState()).data.status).toBe('new');
  });
  it('error without message uses the default text; cached detail lacking data is left alone', async () => {
    const store = makeStore();
    ax.get.mockResolvedValue({ data: { success: true } });
    await store.dispatch((queriesApi.endpoints.queriesDetail as any).initiate({ id: '8' }));
    ax.patch.mockRejectedValue({});
    const r: any = await store.dispatch((queriesApi.endpoints.updateStatus as any).initiate({ id: '8', status: 'x' }));
    expect(r.error).toEqual({ status: 500, data: 'Failed to update status' });
    expect(detail('8')(store.getState())).toEqual({ success: true });
  });
  it('succeeds without any cached detail (no optimistic patch to apply)', async () => {
    ax.patch.mockResolvedValue({ data: { success: true } });
    const r: any = await makeStore().dispatch((queriesApi.endpoints.updateStatus as any).initiate({ id: '9', status: 'x' }));
    expect(r.data).toEqual({ success: true });
  });
  it('updateStatus invalidates Queries (cached list refetches)', async () => {
    ax.get.mockResolvedValue({ data: {} });
    ax.patch.mockResolvedValue({ data: { success: true } });
    const store = makeStore();
    const sub: any = store.dispatch((queriesApi.endpoints.getQuotes as any).initiate({}));
    await sub;
    const before = ax.get.mock.calls.length;
    await store.dispatch((queriesApi.endpoints.updateStatus as any).initiate({ id: '1', status: 's' }));
    await new Promise((r) => setTimeout(r, 20));
    expect(ax.get.mock.calls.length).toBeGreaterThan(before);
    sub.unsubscribe();
  });
});
