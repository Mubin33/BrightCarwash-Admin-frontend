import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as apiFetchModule from '@/lib/api-fetch';
import { addLeadNote, deleteLeadNote, getSessionAuthor, mapNoteEntries } from './lead-detail.service';
import { store } from '@/lib/store';
import { setUser, clearAuth } from '@/store/slices/authSlice';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

describe('AU9 (P1) / A-11 & N-18: lead notes against the backend #36 contract', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    store.dispatch(clearAuth());
  });

  it('adds a note with POST { body } as JSON, never PATCH', async () => {
    const calls: { url: string; init?: RequestInit }[] = [];
    vi.spyOn(apiFetchModule, 'apiFetch').mockImplementation(async (url, init) => {
      calls.push({ url: url.toString(), init });
      return json({ success: true, data: { id: 'ln_1', body: 'Wants Saturday' } }, 201);
    });

    await addLeadNote('lead-123', '  Wants Saturday  ');

    expect(calls).toHaveLength(1);
    expect(calls[0].url).toContain('/admin/lead/lead-123/notes');
    expect(calls[0].init?.method).toBe('POST');
    expect((calls[0].init?.headers as Record<string, string>)['Content-Type']).toBe('application/json');
    expect(JSON.parse(calls[0].init?.body as string)).toEqual({ body: 'Wants Saturday' });
  });

  it('two staff adding notes at once send two independent appends', async () => {
    const bodies: unknown[] = [];
    vi.spyOn(apiFetchModule, 'apiFetch').mockImplementation(async (_url, init) => {
      bodies.push(JSON.parse(init?.body as string));
      return json({ success: true }, 201);
    });

    await Promise.all([addLeadNote('lead-1', 'From A'), addLeadNote('lead-1', 'From B')]);

    expect(bodies).toEqual(expect.arrayContaining([{ body: 'From A' }, { body: 'From B' }]));
  });

  it('does not send anything for an empty note', async () => {
    const spy = vi.spyOn(apiFetchModule, 'apiFetch');
    await addLeadNote('lead-1', '   ');
    expect(spy).not.toHaveBeenCalled();
  });

  it('surfaces the server error and does not fall back to PATCH', async () => {
    const spy = vi
      .spyOn(apiFetchModule, 'apiFetch')
      .mockResolvedValue(json({ success: false, message: 'A note cannot be empty' }, 400));

    await expect(addLeadNote('lead-1', 'x')).rejects.toThrow('A note cannot be empty');
    expect(spy).toHaveBeenCalledTimes(1);

    spy.mockResolvedValue(json({ message: 'Not Found' }, 404));
    await expect(addLeadNote('lead-1', 'x')).rejects.toThrow();
    expect(spy.mock.calls.every(([, init]) => init?.method === 'POST')).toBe(true);
  });

  it('deletes one note by its id with DELETE, never PATCH', async () => {
    const calls: { url: string; init?: RequestInit }[] = [];
    vi.spyOn(apiFetchModule, 'apiFetch').mockImplementation(async (url, init) => {
      calls.push({ url: url.toString(), init });
      return json({ success: true, data: { id: 'ln_b2' } });
    });

    await deleteLeadNote('lead-123', 'ln_b2');

    expect(calls).toHaveLength(1);
    expect(calls[0].url).toContain('/admin/lead/lead-123/notes/ln_b2');
    expect(calls[0].init?.method).toBe('DELETE');
  });

  it('treats 404 on delete as already gone (double click)', async () => {
    vi.spyOn(apiFetchModule, 'apiFetch').mockResolvedValue(json({ message: 'Not Found' }, 404));
    await expect(deleteLeadNote('lead-1', 'ln_x')).resolves.toBeUndefined();
  });

  it('throws on other delete errors', async () => {
    vi.spyOn(apiFetchModule, 'apiFetch').mockResolvedValue(json({ message: 'Forbidden' }, 403));
    await expect(deleteLeadNote('lead-1', 'ln_x')).rejects.toThrow('Forbidden');
  });

  it('maps noteEntries to notes with real ids, author and time', () => {
    const notes = mapNoteEntries([
      {
        id: 'ln_a1',
        body: 'called, no answer',
        created_at: '2026-10-25T09:00:00.000Z',
        author: { id: 'usr_1', first_name: 'Ann', last_name: 'Staff' },
      },
      { id: 'ln_sys', body: 'Payment successful', created_at: '2026-10-25T09:05:00.000Z', author: null },
    ]);

    expect(notes).toEqual([
      { id: 'ln_a1', content: 'called, no answer', author: 'Ann Staff', date: '2026-10-25T09:00:00.000Z' },
      { id: 'ln_sys', content: 'Payment successful', author: 'System', date: '2026-10-25T09:05:00.000Z' },
    ]);
  });

  it('getSessionAuthor uses the signed-in user', () => {
    store.dispatch(
      setUser({ id: 'usr_789', firstName: 'Alex', lastName: 'Morgan', email: 'alex@example.com' } as never),
    );
    expect(getSessionAuthor()).toBe('Alex Morgan');
  });
});
