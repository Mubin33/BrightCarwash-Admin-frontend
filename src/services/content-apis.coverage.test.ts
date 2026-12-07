import { describe, it, expect, vi, beforeEach } from 'vitest';
import { configureStore } from '@reduxjs/toolkit';
import { fetchFromBackend, apiFetch } from '@/lib/api-fetch';
import { categoryApi } from './category.api';
import { heroApi, uploadHeroImage } from './hero.api';
import { businessHoursApi } from './businessHours.api';
import { faqApi } from './faq.api';
import { newsApi } from './news.api';
import { testimonialApi } from './testimonial.api';
import { galleryApi } from './gallery.api';
import { washWithPurposeApi } from './washWithPurpose.api';

vi.mock('@/lib/api-fetch', () => ({
  fetchFromBackend: vi.fn(),
  apiFetch: vi.fn(),
}));

const fetchMock = vi.mocked(fetchFromBackend);
const apiFetchMock = vi.mocked(apiFetch);

/* eslint-disable @typescript-eslint/no-explicit-any */
function makeStore(api: any) {
  return configureStore({
    reducer: { [api.reducerPath]: api.reducer },
    middleware: (g) => g({ serializableCheck: false, immutableCheck: false }).concat(api.middleware),
  });
}
async function run(api: any, ep: string, arg?: unknown) {
  const store = makeStore(api);
  const action = api.endpoints[ep].initiate(arg, { subscribe: false, forceRefetch: true });
  return (await store.dispatch(action as any)) as any;
}
/** Subscribes to a query, runs a mutation, and reports whether the query was refetched. */
async function refetchedAfter(api: any, q: [string, unknown], m: [string, unknown], isQueryCall: () => number) {
  const store = makeStore(api);
  const sub = store.dispatch(api.endpoints[q[0]].initiate(q[1]) as any) as any;
  await sub;
  const before = isQueryCall();
  await store.dispatch(api.endpoints[m[0]].initiate(m[1]) as any);
  await new Promise((r) => setTimeout(r, 20));
  const after = isQueryCall();
  sub.unsubscribe();
  return after > before;
}
const okRes = (data: unknown) => ({ ok: true, status: 200, json: async () => ({ data }) }) as unknown as Response;
const failRes = () => ({ ok: false, status: 500, json: async () => ({}) }) as unknown as Response;
const getCalls = (url: string) => fetchMock.mock.calls.filter((c) => c[0] === url && (!c[1] || (c[1] as any).method === undefined || (c[1] as any).method === 'GET')).length;
const ANY_LIST = { faqs: [], items: [], testimonials: [], galleries: [], meta: {} };

beforeEach(() => {
  vi.resetAllMocks();
  fetchMock.mockResolvedValue({ data: ANY_LIST } as never);
});

describe('categoryApi', () => {
  const base = '/admin/news-and-events/categories';
  it('getCategories returns list, falls back to [] when data missing', async () => {
    fetchMock.mockResolvedValueOnce({ data: [{ id: '1' }] } as never);
    expect((await run(categoryApi, 'getCategories')).data).toEqual([{ id: '1' }]);
    expect(fetchMock).toHaveBeenCalledWith(base);
    fetchMock.mockResolvedValueOnce({} as never);
    expect((await run(categoryApi, 'getCategories')).data).toEqual([]);
  });
  it('create/update/delete send the right method, url and body', async () => {
    fetchMock.mockResolvedValueOnce({ data: { id: 'n' } } as never);
    expect((await run(categoryApi, 'createCategory', { name: 'A' })).data).toEqual({ id: 'n' });
    expect(fetchMock).toHaveBeenLastCalledWith(base, { method: 'POST', body: JSON.stringify({ name: 'A' }) });
    fetchMock.mockResolvedValueOnce({ data: { id: '7' } } as never);
    expect((await run(categoryApi, 'updateCategory', { id: '7', data: { name: 'B' } })).data).toEqual({ id: '7' });
    expect(fetchMock).toHaveBeenLastCalledWith(`${base}/7`, { method: 'PATCH', body: JSON.stringify({ name: 'B' }) });
    expect((await run(categoryApi, 'deleteCategory', '7')).data).toEqual({ success: true });
    expect(fetchMock).toHaveBeenLastCalledWith(`${base}/7`, { method: 'DELETE' });
  });
  it.each([
    ['getCategories', undefined, 'Failed to fetch categories'],
    ['createCategory', { name: 'A' }, 'Failed to create category'],
    ['updateCategory', { id: '1', data: {} }, 'Failed to update category'],
    ['deleteCategory', '1', 'Failed to delete category'],
  ])('%s maps errors (Error message / fallback)', async (ep, arg, fallback) => {
    fetchMock.mockRejectedValueOnce(new Error('boom'));
    expect((await run(categoryApi, ep, arg)).error).toEqual({ status: 500, data: 'boom' });
    fetchMock.mockRejectedValueOnce('not-an-error');
    expect((await run(categoryApi, ep, arg)).error).toEqual({ status: 500, data: fallback });
  });
  it('mutations invalidate the Categories list', async () => {
    for (const m of [['createCategory', { name: 'x' }], ['updateCategory', { id: '1', data: {} }], ['deleteCategory', '1']] as const) {
      expect(await refetchedAfter(categoryApi, ['getCategories', undefined], [m[0], m[1]], () => getCalls(`/admin/news-and-events/categories`))).toBe(true);
    }
  });
});

describe('heroApi', () => {
  it('getHeroSection fetches home_hero and returns data', async () => {
    fetchMock.mockResolvedValueOnce({ data: { id: 'h' } } as never);
    expect((await run(heroApi, 'getHeroSection')).data).toEqual({ id: 'h' });
    expect(fetchMock).toHaveBeenCalledWith('/admin/sections/home_hero');
  });
  // A-24 (#215): only a 404 means "not created yet"; any other failure stays an error.
  it('getHeroSection returns null when the section does not exist yet (404)', async () => {
    fetchMock.mockRejectedValueOnce(Object.assign(new Error('Section home_hero not found'), { status: 404 }));
    const res = await run(heroApi, 'getHeroSection');
    expect(res.data).toBeNull();
    expect(res.error).toBeUndefined();
  });
  it('getHeroSection keeps the real status of any other failure', async () => {
    fetchMock.mockRejectedValueOnce(Object.assign(new Error('Request failed: 503'), { status: 503 }));
    expect((await run(heroApi, 'getHeroSection')).error).toEqual({ status: 503, data: 'Request failed: 503' });
  });
  it('updateHeroSection prepends section_type hero and PATCHes', async () => {
    fetchMock.mockResolvedValueOnce({ data: { id: 'h' } } as never);
    const res = await run(heroApi, 'updateHeroSection', { key: 'home_hero', data: { title: 'T' } });
    expect(res.data).toEqual({ id: 'h' });
    expect(fetchMock).toHaveBeenCalledWith('/admin/sections/home_hero', {
      method: 'PATCH',
      body: JSON.stringify({ section_type: 'hero', title: 'T' }),
    });
  });
  it.each([
    ['getHeroSection', undefined, 'Failed to fetch hero section'],
    ['updateHeroSection', { key: 'k', data: {} }, 'Failed to update hero section'],
  ])('%s maps errors', async (ep, arg, fallback) => {
    fetchMock.mockRejectedValueOnce(new Error('boom'));
    expect((await run(heroApi, ep, arg)).error).toEqual({ status: 500, data: 'boom' });
    fetchMock.mockRejectedValueOnce(42);
    expect((await run(heroApi, ep, arg)).error).toEqual({ status: 500, data: fallback });
  });
  it('updateHeroSection invalidates Hero', async () => {
    expect(await refetchedAfter(heroApi, ['getHeroSection', undefined], ['updateHeroSection', { key: 'k', data: {} }], () => getCalls('/admin/sections/home_hero'))).toBe(true);
  });
  describe('uploadHeroImage', () => {
    const file = new File(['x'], 'a.png', { type: 'image/png' });
    it('posts the file under "files" and returns each supported url field', async () => {
      apiFetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ data: [{ path: '/p.png' }] }) } as never);
      expect(await uploadHeroImage(file)).toBe('/p.png');
      const [url, init] = apiFetchMock.mock.calls[0] as [string, any];
      expect(url).toBe('/admin/files/upload');
      expect(init.method).toBe('POST');
      expect((init.body as FormData).get('files')).toBeInstanceOf(File);
      apiFetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ data: { fileUrl: 'f' } }) } as never);
      expect(await uploadHeroImage(file)).toBe('f');
      apiFetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ data: { url: 'u' } }) } as never);
      expect(await uploadHeroImage(file)).toBe('u');
      apiFetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ location: 'l' }) } as never);
      expect(await uploadHeroImage(file)).toBe('l');
    });
    it('throws when no url is returned', async () => {
      apiFetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ data: [{}] }) } as never);
      await expect(uploadHeroImage(file)).rejects.toThrow('No image URL returned from upload');
    });
    it('throws server message, or default when body is unparsable / has no message', async () => {
      apiFetchMock.mockResolvedValueOnce({ ok: false, json: async () => ({ message: 'Too big' }) } as never);
      await expect(uploadHeroImage(file)).rejects.toThrow('Too big');
      apiFetchMock.mockResolvedValueOnce({ ok: false, json: async () => { throw new Error('bad json'); } } as never);
      await expect(uploadHeroImage(file)).rejects.toThrow('Failed to upload image');
      apiFetchMock.mockResolvedValueOnce({ ok: false, json: async () => ({}) } as never);
      await expect(uploadHeroImage(file)).rejects.toThrow('Failed to upload image');
    });
  });
});

describe('businessHoursApi', () => {
  it('getBusinessHours does a GET for the named section and unwraps data', async () => {
    fetchMock.mockResolvedValueOnce({ data: { section_key: 'bh' } } as never);
    const res = await run(businessHoursApi, 'getBusinessHours', { section_name: 'bh' });
    expect(res.data).toEqual({ section_key: 'bh' });
    expect(fetchMock).toHaveBeenCalledWith('/admin/sections/bh', { method: 'GET' });
  });
  it('getBusinessHours returns null when the section does not exist yet (404)', async () => {
    fetchMock.mockRejectedValueOnce(Object.assign(new Error('Section bh not found'), { status: 404 }));
    const res = await run(businessHoursApi, 'getBusinessHours', { section_name: 'bh' });
    expect(res.data).toBeNull();
    expect(res.error).toBeUndefined();
  });
  it('getBusinessHours keeps the real status of any other failure', async () => {
    fetchMock.mockRejectedValueOnce(Object.assign(new Error('Request failed: 500'), { status: 500 }));
    expect((await run(businessHoursApi, 'getBusinessHours', { section_name: 'bh' })).error).toEqual({ status: 500, data: 'Request failed: 500' });
  });
  it('editBusinessHours PATCHes body and wraps the response in {data}', async () => {
    const body = { section_key: 'bh', section_type: 't', content: {}, is_active: true, sort_order: 1 };
    fetchMock.mockResolvedValueOnce({ section_key: 'bh' } as never);
    const res = await run(businessHoursApi, 'editBusinessHours', { section_name: 'bh', body });
    expect(res.data).toEqual({ data: { section_key: 'bh' } });
    expect(fetchMock).toHaveBeenCalledWith('/admin/sections/bh', { method: 'PATCH', body: JSON.stringify(body) });
  });
  it.each([
    ['getBusinessHours', { section_name: 'x' }, 'Failed to get Business Hours'],
    ['editBusinessHours', { section_name: 'x', body: {} }, 'Failed to update Business Hours'],
  ])('%s maps errors', async (ep, arg, fallback) => {
    fetchMock.mockRejectedValueOnce(new Error('boom'));
    expect((await run(businessHoursApi, ep, arg)).error).toEqual({ status: 500, data: 'boom' });
    fetchMock.mockRejectedValueOnce(null);
    expect((await run(businessHoursApi, ep, arg)).error).toEqual({ status: 500, data: fallback });
  });
  it('edit invalidates Business_Hours', async () => {
    const n = () => fetchMock.mock.calls.filter((c) => (c[1] as any)?.method === 'GET').length;
    expect(await refetchedAfter(businessHoursApi, ['getBusinessHours', { section_name: 'x' }], ['editBusinessHours', { section_name: 'x', body: {} }], n)).toBe(true);
  });
});

describe('faqApi', () => {
  it('getFAQs builds a query string from all params (incl. is_active=false)', async () => {
    fetchMock.mockResolvedValueOnce({ data: { faqs: [{ id: '1' }] } } as never);
    const res = await run(faqApi, 'getFAQs', { search: 'a', is_active: false, sort_by: 'q', sort_order: 'asc', page: 2, limit: 5 });
    expect(res.data).toEqual([{ id: '1' }]);
    expect(fetchMock).toHaveBeenCalledWith('/admin/faq?search=a&is_active=false&sort_by=q&sort_order=asc&page=2&limit=5');
  });
  it('getFAQs with no params hits bare url and falls back to []', async () => {
    fetchMock.mockResolvedValueOnce({ data: {} } as never);
    expect((await run(faqApi, 'getFAQs')).data).toEqual([]);
    expect(fetchMock).toHaveBeenCalledWith('/admin/faq');
  });
  it('getFAQById / create / update / delete use correct requests', async () => {
    fetchMock.mockResolvedValueOnce({ data: { id: '3' } } as never);
    expect((await run(faqApi, 'getFAQById', '3')).data).toEqual({ id: '3' });
    expect(fetchMock).toHaveBeenLastCalledWith('/admin/faq/3');
    fetchMock.mockResolvedValueOnce({ data: { id: 'n' } } as never);
    expect((await run(faqApi, 'createFAQ', { question: 'q' })).data).toEqual({ id: 'n' });
    expect(fetchMock).toHaveBeenLastCalledWith('/admin/faq', { method: 'POST', body: JSON.stringify({ question: 'q' }) });
    fetchMock.mockResolvedValueOnce({ data: { id: '3' } } as never);
    await run(faqApi, 'updateFAQ', { id: '3', data: { answer: 'a' } });
    expect(fetchMock).toHaveBeenLastCalledWith('/admin/faq/3', { method: 'PATCH', body: JSON.stringify({ answer: 'a' }) });
    expect((await run(faqApi, 'deleteFAQ', '3')).data).toEqual({ success: true });
    expect(fetchMock).toHaveBeenLastCalledWith('/admin/faq/3', { method: 'DELETE' });
  });
  it('reorderFAQs sends one PATCH to /admin/faq/reorder with all items', async () => {
    const res = await run(faqApi, 'reorderFAQs', { faqs: [{ id: 'a', display_order: 1 }, { id: 'b', display_order: 2 }] });
    expect(res.data).toEqual({ success: true });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith('/admin/faq/reorder', {
      method: 'PATCH',
      body: JSON.stringify({ items: [{ id: 'a', display_order: 1 }, { id: 'b', display_order: 2 }] }),
    });
  });
  it.each([
    ['getFAQs', {}, 'Failed to fetch FAQs'],
    ['getFAQById', '1', 'Failed to fetch FAQ'],
    ['createFAQ', {}, 'Failed to create FAQ'],
    ['updateFAQ', { id: '1', data: {} }, 'Failed to update FAQ'],
    ['deleteFAQ', '1', 'Failed to delete FAQ'],
    ['reorderFAQs', { faqs: [{ id: '1', display_order: 1 }] }, 'Failed to reorder FAQs'],
  ])('%s maps errors', async (ep, arg, fallback) => {
    fetchMock.mockRejectedValueOnce(new Error('boom'));
    expect((await run(faqApi, ep, arg)).error).toEqual({ status: 500, data: 'boom' });
    fetchMock.mockRejectedValueOnce('x');
    expect((await run(faqApi, ep, arg)).error).toEqual({ status: 500, data: fallback });
  });
  it('mutations invalidate list and by-id queries', async () => {
    const list = () => getCalls('/admin/faq');
    for (const m of [['createFAQ', {}], ['updateFAQ', { id: '1', data: {} }], ['deleteFAQ', '1'], ['reorderFAQs', { faqs: [] }]] as const) {
      expect(await refetchedAfter(faqApi, ['getFAQs', undefined], [m[0], m[1]], list)).toBe(true);
    }
    expect(await refetchedAfter(faqApi, ['getFAQById', '1'], ['updateFAQ', { id: '1', data: {} }], () => getCalls('/admin/faq/1'))).toBe(true);
  });
});

describe('washWithPurposeApi', () => {
  const base = '/admin/wash-with-purpose-faqs';
  it('CRUD requests', async () => {
    const fd = new FormData();
    fd.append('ans', 'a');
    fetchMock.mockResolvedValueOnce({ data: { id: 'n' } } as never);
    expect((await run(washWithPurposeApi, 'createFaq', fd)).data).toEqual({ id: 'n' });
    expect(fetchMock).toHaveBeenLastCalledWith(base, { method: 'POST', body: fd });
    fetchMock.mockResolvedValueOnce({ data: [{ id: '1' }] } as never);
    expect((await run(washWithPurposeApi, 'getFaqs')).data).toEqual([{ id: '1' }]);
    expect(fetchMock).toHaveBeenLastCalledWith(base, { method: 'GET' });
    fetchMock.mockResolvedValueOnce({} as never);
    expect((await run(washWithPurposeApi, 'getFaqs')).data).toEqual([]);
    fetchMock.mockResolvedValueOnce({ data: { id: '2' } } as never);
    expect((await run(washWithPurposeApi, 'getFaqDetails', '2')).data).toEqual({ id: '2' });
    expect(fetchMock).toHaveBeenLastCalledWith(`${base}/2`, { method: 'GET' });
    fetchMock.mockResolvedValueOnce({ data: { id: '2' } } as never);
    await run(washWithPurposeApi, 'updateFaq', { id: '2', formData: fd });
    expect(fetchMock).toHaveBeenLastCalledWith(`${base}/2`, { method: 'PATCH', body: fd });
    expect((await run(washWithPurposeApi, 'deleteFaq', '2')).data).toEqual({ success: true });
    expect(fetchMock).toHaveBeenLastCalledWith(`${base}/2`, { method: 'DELETE' });
  });
  it('reorderFaq PATCHes each id with a display_order FormData', async () => {
    const res = await run(washWithPurposeApi, 'reorderFaq', [{ id: 'a', display_order: 3 }, { id: 'b', display_order: 4 }]);
    expect(res.data).toEqual({ success: true });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const [url, init] = fetchMock.mock.calls[1] as [string, any];
    expect(url).toBe(`${base}/b`);
    expect(init.method).toBe('PATCH');
    expect((init.body as FormData).get('display_order')).toBe('4');
  });
  it.each([
    ['createFaq', new FormData(), 'Failed to create FAQ'],
    ['getFaqs', undefined, 'Failed to get FAQs'],
    ['getFaqDetails', '1', 'Failed to get FAQ details'],
    ['updateFaq', { id: '1', formData: new FormData() }, 'Failed to update FAQ'],
    ['reorderFaq', [{ id: '1', display_order: 1 }], 'Failed to reorder FAQs'],
    ['deleteFaq', '1', 'Failed to delete FAQ'],
  ])('%s maps errors', async (ep, arg, fallback) => {
    fetchMock.mockRejectedValueOnce(new Error('boom'));
    expect((await run(washWithPurposeApi, ep, arg)).error).toEqual({ status: 500, data: 'boom' });
    fetchMock.mockRejectedValueOnce('x');
    expect((await run(washWithPurposeApi, ep, arg)).error).toEqual({ status: 500, data: fallback });
  });
  it('mutations invalidate list and detail', async () => {
    const list = () => getCalls(base);
    for (const m of [['createFaq', new FormData()], ['updateFaq', { id: '1', formData: new FormData() }], ['reorderFaq', []], ['deleteFaq', '1']] as const) {
      expect(await refetchedAfter(washWithPurposeApi, ['getFaqs', undefined], [m[0], m[1]], list)).toBe(true);
    }
    expect(await refetchedAfter(washWithPurposeApi, ['getFaqDetails', '1'], ['updateFaq', { id: '1', formData: new FormData() }], () => getCalls(`${base}/1`))).toBe(true);
  });
});

describe('galleryApi', () => {
  const file = new File(['x'], 'g.png');
  it('getGallery maps list + meta, with defaults when meta absent', async () => {
    fetchMock.mockResolvedValueOnce({ data: { galleries: [{ id: '1' }], meta: { total_items: 9, total_pages: 3, current_page: 2 } } } as never);
    const res = await run(galleryApi, 'getGallery', { search: 's', is_published: true, sort_by: 'n', sort_order: 'desc', page: 2, limit: 3 });
    expect(res.data).toEqual({ items: [{ id: '1' }], totalItems: 9, totalPages: 3, currentPage: 2 });
    expect(fetchMock).toHaveBeenLastCalledWith('/admin/gallery?search=s&is_published=true&sort_by=n&sort_order=desc&page=2&limit=3');
    fetchMock.mockResolvedValueOnce({ data: {} } as never);
    expect((await run(galleryApi, 'getGallery')).data).toEqual({ items: [], totalItems: 0, totalPages: 1, currentPage: 1 });
    expect(fetchMock).toHaveBeenLastCalledWith('/admin/gallery');
    fetchMock.mockResolvedValueOnce({ data: { meta: {} } } as never);
    expect((await run(galleryApi, 'getGallery', {})).data.totalPages).toBe(1);
  });
  it('getGalleryById and deleteGallery', async () => {
    fetchMock.mockResolvedValueOnce({ data: { id: '5' } } as never);
    expect((await run(galleryApi, 'getGalleryById', '5')).data).toEqual({ id: '5' });
    expect(fetchMock).toHaveBeenLastCalledWith('/admin/gallery/5');
    expect((await run(galleryApi, 'deleteGallery', '5')).data).toEqual({ success: true });
    expect(fetchMock).toHaveBeenLastCalledWith('/admin/gallery/5', { method: 'DELETE' });
  });
  it('createGallery posts multipart form with optional is_published', async () => {
    apiFetchMock.mockResolvedValue(okRes({ id: 'c' }));
    expect((await run(galleryApi, 'createGallery', { name: 'N', file, is_published: false })).data).toEqual({ id: 'c' });
    // eslint-disable-next-line prefer-const -- the other binding is reassigned below
    let [url, init] = apiFetchMock.mock.calls[0] as [string, any];
    expect(url).toBe('/admin/gallery');
    expect(init.method).toBe('POST');
    expect((init.body as FormData).get('name')).toBe('N');
    expect((init.body as FormData).get('is_published')).toBe('false');
    await run(galleryApi, 'createGallery', { name: 'N', file });
    [, init] = apiFetchMock.mock.calls[1] as [string, any];
    expect((init.body as FormData).has('is_published')).toBe(false);
  });
  it('updateGallery PATCHes only provided fields', async () => {
    apiFetchMock.mockResolvedValue(okRes({ id: 'u' }));
    await run(galleryApi, 'updateGallery', { id: '9', data: { name: 'N', file, is_published: true } });
    // eslint-disable-next-line prefer-const -- the other binding is reassigned below
    let [url, init] = apiFetchMock.mock.calls[0] as [string, any];
    expect(url).toBe('/admin/gallery/9');
    expect(init.method).toBe('PATCH');
    const fd = init.body as FormData;
    expect([fd.get('name'), fd.get('is_published'), fd.has('file')]).toEqual(['N', 'true', true]);
    await run(galleryApi, 'updateGallery', { id: '9', data: {} });
    [, init] = apiFetchMock.mock.calls[1] as [string, any];
    expect([...(init.body as FormData).keys()]).toEqual([]);
  });
  it('create/update surface !ok as an error and map non-Error rejections', async () => {
    apiFetchMock.mockResolvedValueOnce(failRes());
    expect((await run(galleryApi, 'createGallery', { name: 'N', file })).error).toEqual({ status: 500, data: 'Failed to create gallery item' });
    apiFetchMock.mockResolvedValueOnce(failRes());
    expect((await run(galleryApi, 'updateGallery', { id: '1', data: {} })).error).toEqual({ status: 500, data: 'Failed to update gallery item' });
    apiFetchMock.mockRejectedValueOnce('x');
    expect((await run(galleryApi, 'createGallery', { name: 'N', file })).error.data).toBe('Failed to create gallery item');
    apiFetchMock.mockRejectedValueOnce('x');
    expect((await run(galleryApi, 'updateGallery', { id: '1', data: {} })).error.data).toBe('Failed to update gallery item');
  });
  it.each([
    ['getGallery', undefined, 'Failed to fetch gallery'],
    ['getGalleryById', '1', 'Failed to fetch gallery item'],
    ['deleteGallery', '1', 'Failed to delete gallery item'],
  ])('%s maps errors', async (ep, arg, fallback) => {
    fetchMock.mockRejectedValueOnce(new Error('boom'));
    expect((await run(galleryApi, ep, arg)).error).toEqual({ status: 500, data: 'boom' });
    fetchMock.mockRejectedValueOnce('x');
    expect((await run(galleryApi, ep, arg)).error).toEqual({ status: 500, data: fallback });
  });
  it('mutations invalidate Gallery list and by-id', async () => {
    apiFetchMock.mockResolvedValue(okRes({}));
    const list = () => getCalls('/admin/gallery');
    for (const m of [['createGallery', { name: 'n', file }], ['updateGallery', { id: '1', data: {} }], ['deleteGallery', '1']] as const) {
      expect(await refetchedAfter(galleryApi, ['getGallery', undefined], [m[0], m[1]], list)).toBe(true);
    }
    expect(await refetchedAfter(galleryApi, ['getGalleryById', '1'], ['updateGallery', { id: '1', data: {} }], () => getCalls('/admin/gallery/1'))).toBe(true);
  });
});

describe('newsApi', () => {
  const image = new File(['x'], 'n.png');
  it('getNews builds query string and returns items', async () => {
    fetchMock.mockResolvedValueOnce({ data: { items: [{ id: '1' }] } } as never);
    const res = await run(newsApi, 'getNews', { search: 's', category_id: 'c', is_published: false, sort_by: 'd', sort_order: 'asc', page: 2, limit: 4 });
    expect(res.data).toEqual([{ id: '1' }]);
    expect(fetchMock).toHaveBeenLastCalledWith('/admin/news-and-events?search=s&category_id=c&is_published=false&sort_by=d&sort_order=asc&page=2&limit=4');
    fetchMock.mockResolvedValueOnce({ data: {} } as never);
    expect((await run(newsApi, 'getNews')).data).toEqual([]);
    expect(fetchMock).toHaveBeenLastCalledWith('/admin/news-and-events');
  });
  it('getNewsById / deleteNews', async () => {
    fetchMock.mockResolvedValueOnce({ data: { id: '5' } } as never);
    expect((await run(newsApi, 'getNewsById', '5')).data).toEqual({ id: '5' });
    expect(fetchMock).toHaveBeenLastCalledWith('/admin/news-and-events/5');
    expect((await run(newsApi, 'deleteNews', '5')).data).toEqual({ success: true });
    expect(fetchMock).toHaveBeenLastCalledWith('/admin/news-and-events/5', { method: 'DELETE' });
  });
  it('createNews builds the multipart body', async () => {
    apiFetchMock.mockResolvedValue(okRes({ id: 'c' }));
    const body = { title: 'T', content: 'C', summary: 'S', image, category_id: 'cat', is_published: true };
    expect((await run(newsApi, 'createNews', body)).data).toEqual({ id: 'c' });
    // eslint-disable-next-line prefer-const -- the other binding is reassigned below
    let [url, init] = apiFetchMock.mock.calls[0] as [string, any];
    expect([url, init.method]).toEqual(['/admin/news-and-events', 'POST']);
    const fd = init.body as FormData;
    expect([fd.get('title'), fd.get('content'), fd.get('summary'), fd.get('category_id'), fd.get('is_published'), fd.has('image')]).toEqual(['T', 'C', 'S', 'cat', 'true', true]);
    await run(newsApi, 'createNews', { title: 'T', content: 'C', image, category_id: 'cat' });
    [, init] = apiFetchMock.mock.calls[1] as [string, any];
    expect((init.body as FormData).has('summary')).toBe(false);
    expect((init.body as FormData).has('is_published')).toBe(false);
  });
  it('updateNews appends only provided fields', async () => {
    apiFetchMock.mockResolvedValue(okRes({ id: 'u' }));
    await run(newsApi, 'updateNews', { id: '3', data: { title: 'T', content: 'C', summary: 'S', image, category_id: 'c', is_published: false } });
    // eslint-disable-next-line prefer-const -- the other binding is reassigned below
    let [url, init] = apiFetchMock.mock.calls[0] as [string, any];
    expect([url, init.method]).toEqual(['/admin/news-and-events/3', 'PATCH']);
    const fd = init.body as FormData;
    expect([...fd.keys()].sort()).toEqual(['category_id', 'content', 'image', 'is_published', 'summary', 'title']);
    expect(fd.get('is_published')).toBe('false');
    await run(newsApi, 'updateNews', { id: '3', data: {} });
    [, init] = apiFetchMock.mock.calls[1] as [string, any];
    expect([...(init.body as FormData).keys()]).toEqual([]);
  });
  it('create/update surface !ok and non-Error rejections', async () => {
    apiFetchMock.mockResolvedValueOnce(failRes());
    expect((await run(newsApi, 'createNews', { title: 'T', content: 'C', image, category_id: 'c' })).error.data).toBe('Failed to create news');
    apiFetchMock.mockResolvedValueOnce(failRes());
    expect((await run(newsApi, 'updateNews', { id: '1', data: {} })).error.data).toBe('Failed to update news');
    apiFetchMock.mockRejectedValueOnce('x');
    expect((await run(newsApi, 'createNews', { title: 'T', content: 'C', image, category_id: 'c' })).error.data).toBe('Failed to create news');
    apiFetchMock.mockRejectedValueOnce('x');
    expect((await run(newsApi, 'updateNews', { id: '1', data: {} })).error.data).toBe('Failed to update news');
  });
  it.each([
    ['getNews', undefined, 'Failed to fetch news'],
    ['getNewsById', '1', 'Failed to fetch news item'],
    ['deleteNews', '1', 'Failed to delete news'],
  ])('%s maps errors', async (ep, arg, fallback) => {
    fetchMock.mockRejectedValueOnce(new Error('boom'));
    expect((await run(newsApi, ep, arg)).error).toEqual({ status: 500, data: 'boom' });
    fetchMock.mockRejectedValueOnce('x');
    expect((await run(newsApi, ep, arg)).error).toEqual({ status: 500, data: fallback });
  });
  it('mutations invalidate News list and by-id', async () => {
    apiFetchMock.mockResolvedValue(okRes({}));
    const list = () => getCalls('/admin/news-and-events');
    for (const m of [['createNews', { title: 't', content: 'c', image, category_id: 'x' }], ['updateNews', { id: '1', data: {} }], ['deleteNews', '1']] as const) {
      expect(await refetchedAfter(newsApi, ['getNews', undefined], [m[0], m[1]], list)).toBe(true);
    }
    expect(await refetchedAfter(newsApi, ['getNewsById', '1'], ['updateNews', { id: '1', data: {} }], () => getCalls('/admin/news-and-events/1'))).toBe(true);
  });
});

describe('testimonialApi', () => {
  const avatar = new File(['x'], 'a.png');
  it('getTestimonials builds the query string', async () => {
    fetchMock.mockResolvedValueOnce({ data: { testimonials: [{ id: '1' }] } } as never);
    const res = await run(testimonialApi, 'getTestimonials', { search: 's', is_active: true, sort_by: 'n', sort_order: 'asc', page: 3, limit: 7 });
    expect(res.data).toEqual([{ id: '1' }]);
    expect(fetchMock).toHaveBeenLastCalledWith('/admin/testimonials?search=s&is_active=true&sort_by=n&sort_order=asc&page=3&limit=7');
    fetchMock.mockResolvedValueOnce({ data: {} } as never);
    expect((await run(testimonialApi, 'getTestimonials')).data).toEqual([]);
    expect(fetchMock).toHaveBeenLastCalledWith('/admin/testimonials');
  });
  it('getTestimonialById / deleteTestimonial', async () => {
    fetchMock.mockResolvedValueOnce({ data: { id: '5' } } as never);
    expect((await run(testimonialApi, 'getTestimonialById', '5')).data).toEqual({ id: '5' });
    expect(fetchMock).toHaveBeenLastCalledWith('/admin/testimonials/5');
    expect((await run(testimonialApi, 'deleteTestimonial', '5')).data).toEqual({ success: true });
    expect(fetchMock).toHaveBeenLastCalledWith('/admin/testimonials/5', { method: 'DELETE' });
  });
  it('createTestimonial builds the multipart body', async () => {
    apiFetchMock.mockResolvedValue(okRes({ id: 'c' }));
    const body = { name: 'N', designation: 'D', ratings: 5, review_text: 'R', avatar_image: avatar, is_active: false };
    expect((await run(testimonialApi, 'createTestimonial', body)).data).toEqual({ id: 'c' });
    // eslint-disable-next-line prefer-const -- the other binding is reassigned below
    let [url, init] = apiFetchMock.mock.calls[0] as [string, any];
    expect([url, init.method]).toEqual(['/admin/testimonials', 'POST']);
    const fd = init.body as FormData;
    expect([fd.get('name'), fd.get('designation'), fd.get('ratings'), fd.get('review_text'), fd.get('is_active'), fd.has('avatar_image')]).toEqual(['N', 'D', '5', 'R', 'false', true]);
    await run(testimonialApi, 'createTestimonial', { name: 'N', designation: 'D', ratings: 4, review_text: 'R' });
    [, init] = apiFetchMock.mock.calls[1] as [string, any];
    expect((init.body as FormData).has('avatar_image')).toBe(false);
    expect((init.body as FormData).has('is_active')).toBe(false);
  });
  it('updateTestimonial appends only provided fields (ratings 0 and is_avatar_deleted included)', async () => {
    apiFetchMock.mockResolvedValue(okRes({ id: 'u' }));
    await run(testimonialApi, 'updateTestimonial', { id: '3', data: { name: 'N', designation: 'D', ratings: 0, review_text: 'R', avatar_image: avatar, is_active: true, is_avatar_deleted: false } });
    // eslint-disable-next-line prefer-const -- the other binding is reassigned below
    let [url, init] = apiFetchMock.mock.calls[0] as [string, any];
    expect([url, init.method]).toEqual(['/admin/testimonials/3', 'PATCH']);
    const fd = init.body as FormData;
    expect([...fd.keys()].sort()).toEqual(['avatar_image', 'designation', 'is_active', 'is_avatar_deleted', 'name', 'ratings', 'review_text']);
    expect(fd.get('ratings')).toBe('0');
    expect(fd.get('is_avatar_deleted')).toBe('false');
    await run(testimonialApi, 'updateTestimonial', { id: '3', data: {} });
    [, init] = apiFetchMock.mock.calls[1] as [string, any];
    expect([...(init.body as FormData).keys()]).toEqual([]);
  });
  it('create/update surface !ok and non-Error rejections', async () => {
    const c = { name: 'N', designation: 'D', ratings: 1, review_text: 'R' };
    apiFetchMock.mockResolvedValueOnce(failRes());
    expect((await run(testimonialApi, 'createTestimonial', c)).error.data).toBe('Failed to create testimonial');
    apiFetchMock.mockResolvedValueOnce(failRes());
    expect((await run(testimonialApi, 'updateTestimonial', { id: '1', data: {} })).error.data).toBe('Failed to update testimonial');
    apiFetchMock.mockRejectedValueOnce('x');
    expect((await run(testimonialApi, 'createTestimonial', c)).error.data).toBe('Failed to create testimonial');
    apiFetchMock.mockRejectedValueOnce('x');
    expect((await run(testimonialApi, 'updateTestimonial', { id: '1', data: {} })).error.data).toBe('Failed to update testimonial');
  });
  it.each([
    ['getTestimonials', undefined, 'Failed to fetch testimonials'],
    ['getTestimonialById', '1', 'Failed to fetch testimonial'],
    ['deleteTestimonial', '1', 'Failed to delete testimonial'],
  ])('%s maps errors', async (ep, arg, fallback) => {
    fetchMock.mockRejectedValueOnce(new Error('boom'));
    expect((await run(testimonialApi, ep, arg)).error).toEqual({ status: 500, data: 'boom' });
    fetchMock.mockRejectedValueOnce('x');
    expect((await run(testimonialApi, ep, arg)).error).toEqual({ status: 500, data: fallback });
  });
  it('mutations invalidate Testimonials list and by-id', async () => {
    apiFetchMock.mockResolvedValue(okRes({}));
    const list = () => getCalls('/admin/testimonials');
    const c = { name: 'N', designation: 'D', ratings: 1, review_text: 'R' };
    for (const m of [['createTestimonial', c], ['updateTestimonial', { id: '1', data: {} }], ['deleteTestimonial', '1']] as const) {
      expect(await refetchedAfter(testimonialApi, ['getTestimonials', undefined], [m[0], m[1]], list)).toBe(true);
    }
    expect(await refetchedAfter(testimonialApi, ['getTestimonialById', '1'], ['updateTestimonial', { id: '1', data: {} }], () => getCalls('/admin/testimonials/1'))).toBe(true);
  });
});
