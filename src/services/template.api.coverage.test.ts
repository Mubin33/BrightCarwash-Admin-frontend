import { describe, it, expect, vi, beforeEach } from 'vitest';
import { configureStore } from '@reduxjs/toolkit';

vi.mock('@/lib/axios-instance', () => ({ default: { get: vi.fn() } }));
vi.mock('@/lib/api-fetch', () => ({ apiFetch: vi.fn() }));

import axiosInstance from '@/lib/axios-instance';
import { apiFetch } from '@/lib/api-fetch';
import { templateApi } from './template.api';

/* eslint-disable @typescript-eslint/no-explicit-any */
const axGet = vi.mocked(axiosInstance.get);
const apiFetchMock = vi.mocked(apiFetch);
const NO_CONTENT = '<div style="padding:20px;color:#666;font-family:sans-serif;">No content available</div>';

function makeStore() {
  return configureStore({
    reducer: { [templateApi.reducerPath]: templateApi.reducer },
    middleware: (g) => g({ serializableCheck: false, immutableCheck: false }).concat(templateApi.middleware),
  });
}
async function run(ep: string, arg?: unknown) {
  return (await makeStore().dispatch((templateApi.endpoints as any)[ep].initiate(arg, { subscribe: false, forceRefetch: true }))) as any;
}
const res = (body: unknown, ok = true, status = 200) => ({ ok, status, json: async () => body }) as never;
const tpl = (over: any = {}) => ({ id: 't1', name: 'T', emailBody: { subject: 'Hi', htmlContent: '<p>x</p>' }, ...over });

beforeEach(() => vi.resetAllMocks());

describe('transformTemplate (via getTemplates / getTemplateById)', () => {
  it('copies htmlContent to html and subject from emailBody', async () => {
    axGet.mockResolvedValue({ data: { data: [tpl()], meta: { total: 4, totalPages: 2 } } });
    const r = await run('getTemplates', {});
    expect(r.data.templates[0]).toMatchObject({ id: 't1', html: '<p>x</p>', subject: 'Hi', emailBody: { subject: 'Hi', htmlContent: '<p>x</p>' } });
    expect(r.data).toMatchObject({ total: 4, totalPages: 2 });
  });
  it('uses placeholder html and "No subject" when emailBody is missing, empty or blank', async () => {
    axGet.mockResolvedValue({ data: { data: [{ id: 'a' }, tpl({ id: 'b', emailBody: { htmlContent: '   ' } }), tpl({ id: 'c', emailBody: { subject: '', htmlContent: '' } })] } });
    const t = (await run('getTemplates')).data.templates;
    for (const x of t) {
      expect(x.html).toBe(NO_CONTENT);
      expect(x.subject).toBe('No subject');
      expect(x.emailBody.htmlContent).toBe(NO_CONTENT);
    }
  });
});

describe('getTemplates', () => {
  it('builds the query string from every filter (isArchived=false kept)', async () => {
    axGet.mockResolvedValue({ data: { data: [], meta: {} } });
    await run('getTemplates', { search: 's', type: 'EMAIL', editorType: 'HTML', userId: 'u', isArchived: false, page: 2, limit: 10 });
    expect(axGet).toHaveBeenCalledWith('/admin/templates?search=s&type=EMAIL&editorType=HTML&userId=u&isArchived=false&page=2&limit=10');
  });
  it('hits the bare url and defaults total/totalPages when meta/data are missing', async () => {
    axGet.mockResolvedValue({ data: {} });
    const r = await run('getTemplates', undefined);
    expect(axGet).toHaveBeenCalledWith('/admin/templates');
    expect(r.data).toEqual({ templates: [], total: 0, totalPages: 1 });
  });
  it('maps errors', async () => {
    axGet.mockRejectedValueOnce(new Error('boom'));
    expect((await run('getTemplates', {})).error).toEqual({ status: 500, data: 'boom' });
    axGet.mockRejectedValueOnce('x');
    expect((await run('getTemplates', {})).error).toEqual({ status: 500, data: 'Failed to fetch templates' });
  });
});

describe('getTemplateById', () => {
  it('fetches and transforms', async () => {
    axGet.mockResolvedValue({ data: { data: tpl() } });
    const r = await run('getTemplateById', 't1');
    expect(axGet).toHaveBeenCalledWith('/admin/templates/t1');
    expect(r.data.html).toBe('<p>x</p>');
  });
  it('maps errors', async () => {
    axGet.mockRejectedValueOnce(new Error('boom'));
    expect((await run('getTemplateById', 't1')).error.data).toBe('boom');
    axGet.mockRejectedValueOnce('x');
    expect((await run('getTemplateById', 't1')).error.data).toBe('Failed to fetch template');
  });
});

describe.each([
  ['createTemplate', { name: 'N' }, '/admin/templates', { method: 'POST', body: JSON.stringify({ name: 'N' }) }, 'Failed to create template', true],
  ['updateTemplate', { id: 't1', data: { name: 'N2' } }, '/admin/templates/t1', { method: 'PATCH', body: JSON.stringify({ name: 'N2' }) }, 'Failed to update template', true],
  ['deleteTemplate', 't1', '/admin/templates/t1', { method: 'DELETE' }, 'Failed to delete template', false],
  ['archiveTemplate', 't1', '/admin/templates/t1/archive', { method: 'PATCH' }, 'Failed to archive template', false],
] as const)('%s', (ep, arg, url, init, fallback, returnsTemplate) => {
  it('sends the right request and returns the result', async () => {
    apiFetchMock.mockResolvedValue(res({ data: tpl() }));
    const r = await run(ep, arg);
    expect(apiFetchMock).toHaveBeenCalledWith(url, init);
    if (returnsTemplate) expect(r.data).toMatchObject({ id: 't1', html: '<p>x</p>', subject: 'Hi' });
    else expect(r.data).toEqual({ success: true });
  });
  it('returns HTTP status + server message on !ok, or default text', async () => {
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
  it('invalidates the Templates list', async () => {
    axGet.mockResolvedValue({ data: { data: [] } });
    apiFetchMock.mockResolvedValue(res({ data: tpl() }));
    const store = makeStore();
    const sub: any = store.dispatch((templateApi.endpoints.getTemplates as any).initiate({}));
    await sub;
    const before = axGet.mock.calls.length;
    await store.dispatch((templateApi.endpoints as any)[ep].initiate(arg));
    await new Promise((r) => setTimeout(r, 20));
    expect(axGet.mock.calls.length).toBeGreaterThan(before);
    sub.unsubscribe();
  });
});

describe('Template by-id tag invalidation', () => {
  it.each([
    ['updateTemplate', { id: 't1', data: {} }],
    ['archiveTemplate', 't1'],
  ] as const)('%s refetches the cached template with the same id', async (ep, arg) => {
    axGet.mockResolvedValue({ data: { data: tpl() } });
    apiFetchMock.mockResolvedValue(res({ data: tpl() }));
    const store = makeStore();
    const sub: any = store.dispatch((templateApi.endpoints.getTemplateById as any).initiate('t1'));
    await sub;
    const before = axGet.mock.calls.length;
    await store.dispatch((templateApi.endpoints as any)[ep].initiate(arg));
    await new Promise((r) => setTimeout(r, 20));
    expect(axGet.mock.calls.length).toBeGreaterThan(before);
    sub.unsubscribe();
  });
});

describe('uploadTemplateImage extraction', () => {
  const file = new File(['x'], 'a.png');
  it('reads data.fileUrl, data.path, and falls back to top-level url or empty string', async () => {
    apiFetchMock.mockResolvedValueOnce(res({ data: { fileUrl: 'f' } }));
    expect((await run('uploadTemplateImage', file)).data).toEqual({ url: 'f' });
    apiFetchMock.mockResolvedValueOnce(res({ data: { path: 'p' } }));
    expect((await run('uploadTemplateImage', file)).data).toEqual({ url: 'p' });
    apiFetchMock.mockResolvedValueOnce(res({ data: { url: 'u' } }));
    expect((await run('uploadTemplateImage', file)).data).toEqual({ url: 'u' });
    apiFetchMock.mockResolvedValueOnce(res({ data: 'raw-string' }));
    expect((await run('uploadTemplateImage', file)).data).toEqual({ url: 'raw-string' });
    apiFetchMock.mockResolvedValueOnce(res({ url: 'top' }));
    expect((await run('uploadTemplateImage', file)).data).toEqual({ url: 'top' });
    apiFetchMock.mockResolvedValueOnce(res({ data: {} }));
    expect((await run('uploadTemplateImage', file)).data).toEqual({ url: '' });
  });
  it('error branches: !ok with/without message, thrown Error, thrown non-Error', async () => {
    apiFetchMock.mockResolvedValueOnce(res({ message: 'Too big' }, false, 413));
    expect((await run('uploadTemplateImage', file)).error).toEqual({ status: 413, data: 'Too big' });
    apiFetchMock.mockResolvedValueOnce(res({}, false, 500));
    expect((await run('uploadTemplateImage', file)).error).toEqual({ status: 500, data: 'Failed to upload image' });
    apiFetchMock.mockRejectedValueOnce(new Error('net'));
    expect((await run('uploadTemplateImage', file)).error.data).toBe('net');
    apiFetchMock.mockRejectedValueOnce('x');
    expect((await run('uploadTemplateImage', file)).error.data).toBe('Failed to upload image');
  });
});
