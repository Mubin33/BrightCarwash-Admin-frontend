// A-26 (#217): the lead's updated_at rides along as expectedUpdatedAt, and a 409 LEAD_STALE keeps its code.
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@/lib/api-fetch', () => ({ apiFetch: vi.fn(), fetchFromBackend: vi.fn() }));

import { apiFetch, fetchFromBackend } from '@/lib/api-fetch';
import { updateLeadDetails, getLeadDetail } from './lead-detail.service';

const apiFetchMock = vi.mocked(apiFetch);
const fetchMock = vi.mocked(fetchFromBackend);

beforeEach(() => {
  vi.clearAllMocks();
  fetchMock.mockResolvedValue({
    success: true,
    data: { id: 'L1', name: 'Ana', updated_at: '2026-11-16T10:00:00.000Z', notes: [], attachments: [], activities: [] },
  });
});

describe('A-26: stale-edit protection', () => {
  it('keeps the loaded updated_at on the lead as updatedAt', async () => {
    const lead = await getLeadDetail('L1');
    expect(lead.updatedAt).toBe('2026-11-16T10:00:00.000Z');
  });

  it('sends expectedUpdatedAt in the PATCH body', async () => {
    apiFetchMock.mockResolvedValue(new Response(JSON.stringify({ success: true }), { status: 200 }));
    await updateLeadDetails('L1', { stage_name: 'Won', expectedUpdatedAt: '2026-11-16T10:00:00.000Z' });
    const body = apiFetchMock.mock.calls[0][1]!.body as FormData;
    expect(body.get('expectedUpdatedAt')).toBe('2026-11-16T10:00:00.000Z');
    expect(body.get('stage_name')).toBe('Won');
  });

  it('does not send expectedUpdatedAt when none was loaded', async () => {
    apiFetchMock.mockResolvedValue(new Response(JSON.stringify({ success: true }), { status: 200 }));
    await updateLeadDetails('L1', { stage_name: 'Won' });
    expect((apiFetchMock.mock.calls[0][1]!.body as FormData).has('expectedUpdatedAt')).toBe(false);
  });

  it('surfaces a 409 LEAD_STALE with its code and status', async () => {
    apiFetchMock.mockResolvedValue(
      new Response(JSON.stringify({ code: 'LEAD_STALE', message: 'changed' }), { status: 409 }),
    );
    await expect(updateLeadDetails('L1', { stage_name: 'Won' })).rejects.toMatchObject({
      code: 'LEAD_STALE',
      status: 409,
      message: 'changed',
    });
  });

  it('leaves code undefined for other failures', async () => {
    apiFetchMock.mockResolvedValue(new Response('not json', { status: 500 }));
    await expect(updateLeadDetails('L1', { stage_name: 'Won' })).rejects.toMatchObject({ status: 500, code: undefined });
  });
});
