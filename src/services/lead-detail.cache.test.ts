// @vitest-environment jsdom
// A-32 (#224): edits on the lead-detail page (assign, details, stage) go through direct fetch helpers, not
// leadsApi mutations, so the cross-feature cache middleware never ran. The Leads list and dashboard
// metrics stayed stale until their cache expired.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';

vi.mock('@/lib/axios-instance', () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));
vi.mock('@/lib/api-fetch', () => ({ apiFetch: vi.fn(), fetchFromBackend: vi.fn() }));
vi.mock('react-toastify', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import axiosInstance from '@/lib/axios-instance';
import { apiFetch, fetchFromBackend } from '@/lib/api-fetch';
import { store } from '@/lib/store';
import { leadsApi } from '@/services/leads.api';
import { dashboardApi } from '@/services/dashboard.api';
import { reportsApi } from '@/services/reports.api';
import { activityLogApi } from '@/services/activity-log.api';
import { assignLeadToMember, updateLeadDetails } from './lead-detail.service';
import { useLeadAssignment } from '@/hooks/useLeadAssignment';

const axiosGet = vi.mocked(axiosInstance.get);
const fetchMock = vi.mocked(fetchFromBackend);
const apiFetchMock = vi.mocked(apiFetch);

const leadListCalls = () => fetchMock.mock.calls.filter(([url]) => String(url).startsWith('/admin/lead?')).length;
const metricsCalls = () => axiosGet.mock.calls.filter(([url]) => url === '/admin/lead/metrics').length;
const settle = () => new Promise((r) => setTimeout(r, 30));

let subs: { unsubscribe: () => void }[] = [];

beforeEach(async () => {
  vi.clearAllMocks();
  store.dispatch(leadsApi.util.resetApiState());
  store.dispatch(dashboardApi.util.resetApiState());
  fetchMock.mockImplementation(async (url: string) => {
    if (url.startsWith('/admin/lead?')) return { success: true, data: [], meta: {} };
    return { success: true, data: { id: 'L1', name: 'Ana', notes: [], attachments: [], activities: [] } };
  });
  axiosGet.mockResolvedValue({ data: {} });
  apiFetchMock.mockImplementation(async () => new Response(JSON.stringify({ success: true }), { status: 200 }));
  // The Leads list and the dashboard metrics are open in the app while the lead is edited.
  subs = [
    store.dispatch(leadsApi.endpoints.getLeads.initiate({ page: 1, limit: 10 })),
    store.dispatch(dashboardApi.endpoints.getDashboardMetrics.initiate()),
  ];
  await settle();
  expect(leadListCalls()).toBe(1);
  expect(metricsCalls()).toBe(1);
});
afterEach(() => {
  subs.forEach((s) => s.unsubscribe());
});

describe('A-32: lead-detail edits refresh the lists and metrics', () => {
  it('assigning a lead on the detail page makes the Leads list and dashboard metrics refetch', async () => {
    const refresh = vi.fn();
    const { result } = renderHook(() => useLeadAssignment('L1', null, refresh));
    await act(async () => {
      await result.current.handleAssign('M1');
    });
    await settle();
    expect(apiFetchMock).toHaveBeenCalledWith('/admin/lead/L1/assign', expect.objectContaining({ method: 'PATCH' }));
    expect(leadListCalls()).toBe(2);
    expect(metricsCalls()).toBe(2);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('unassigning refreshes them too', async () => {
    await assignLeadToMember('L1', null);
    await settle();
    expect(leadListCalls()).toBe(2);
    expect(metricsCalls()).toBe(2);
  });

  it('a stage, deposit or details save refreshes them, and reports and the activity log are invalidated', async () => {
    const reports = vi.spyOn(reportsApi.util, 'invalidateTags');
    const activity = vi.spyOn(activityLogApi.util, 'invalidateTags');
    await updateLeadDetails('L1', { stage_name: 'Contacted' });
    await settle();
    expect(leadListCalls()).toBe(2);
    expect(metricsCalls()).toBe(2);
    expect(reports).toHaveBeenCalledWith(['Reports']);
    expect(activity).toHaveBeenCalledWith(['ActivityLogs']);
    reports.mockRestore();
    activity.mockRestore();
  });

  it('a failed edit does not invalidate anything', async () => {
    apiFetchMock.mockImplementation(async () => new Response(JSON.stringify({ message: 'Forbidden' }), { status: 403 }));
    await expect(assignLeadToMember('L1', 'M1')).rejects.toThrow('Forbidden');
    await expect(updateLeadDetails('L1', { deposit_status: 'PAID' })).rejects.toThrow('Forbidden');
    await settle();
    expect(leadListCalls()).toBe(1);
    expect(metricsCalls()).toBe(1);
  });
});
