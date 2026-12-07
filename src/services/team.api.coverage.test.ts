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
vi.mock('@/lib/axios-instance', () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));
vi.mock('@/lib/api-fetch', () => ({ apiFetch: vi.fn() }));

import axiosInstance from '@/lib/axios-instance';
import { apiFetch } from '@/lib/api-fetch';
import { reset2faErrorMessage, teamApi } from './team.api';
import { mockTeamMembers, mockTeamRoles, mockPermissions } from '@/mocks/team.mock';

/* eslint-disable @typescript-eslint/no-explicit-any */
const ax = axiosInstance as unknown as Record<'get' | 'post' | 'put' | 'delete', ReturnType<typeof vi.fn>>;
const apiFetchMock = vi.mocked(apiFetch);
let snapshot: string;

function makeStore() {
  return configureStore({
    reducer: { [teamApi.reducerPath]: teamApi.reducer },
    middleware: (g) => g({ serializableCheck: false, immutableCheck: false }).concat(teamApi.middleware),
  });
}
async function run(ep: string, arg?: unknown) {
  return (await makeStore().dispatch((teamApi.endpoints as any)[ep].initiate(arg, { subscribe: false, forceRefetch: true }))) as any;
}
async function refetchedAfter(q: [string, unknown], m: [string, unknown]) {
  const store = makeStore();
  const sub: any = store.dispatch((teamApi.endpoints as any)[q[0]].initiate(q[1]));
  await sub;
  const before = ax.get.mock.calls.length;
  await store.dispatch((teamApi.endpoints as any)[m[0]].initiate(m[1]));
  await new Promise((r) => setTimeout(r, 20));
  const after = ax.get.mock.calls.length;
  sub.unsubscribe();
  return after > before;
}
const res = (body: unknown, ok = true, status = 200) => ({ ok, status, json: async () => body }) as never;

beforeEach(() => {
  vi.resetAllMocks();
  flags.mock = false;
  snapshot = JSON.stringify(mockTeamMembers);
});
afterEach(() => {
  // Restore the module-level mock members after each test (mock-mode mutations edit them in place).
  mockTeamMembers.splice(0, mockTeamMembers.length, ...JSON.parse(snapshot));
  vi.unstubAllEnvs();
});

const baseApi = { id: 'm1', first_name: 'Ann', last_name: 'Lee', email: 'ann@example.com', avatar: null, created_at: '2026-05-04T10:00:00Z' };
const listOf = (...rows: any[]) => ({ data: { data: rows, meta: { totalItems: rows.length } } });

describe('getTeamMembers + mapMember', () => {
  it('builds the query string from search/page/limit', async () => {
    ax.get.mockResolvedValue(listOf());
    await run('getTeamMembers', { search: 'ann', page: 2, limit: 100 });
    expect(ax.get).toHaveBeenCalledWith('/admin/members?search=ann&page=2&limit=100');
    await run('getTeamMembers', undefined);
    expect(ax.get).toHaveBeenLastCalledWith('/admin/members');
  });
  it('maps a full member (isActive boolean wins; role from first roleUser; date part only)', async () => {
    ax.get.mockResolvedValue(listOf({ ...baseApi, isActive: false, status: 1, roleUsers: [{ role: { id: 'r1', name: 'Admin' } }] }));
    const r = await run('getTeamMembers', {});
    expect(r.data.meta).toEqual({ totalItems: 1 });
    expect(r.data.members[0]).toEqual({
      id: 'm1', name: 'Ann Lee', username: null, email: 'ann@example.com', avatar: null, status: 1, isActive: false, is_active: false,
      first_name: 'Ann', last_name: 'Lee', role: 'Admin', roleId: 'r1', createdAt: '2026-05-04',
    });
  });
  it('derives active flag from is_active, then status, then defaults to active', async () => {
    ax.get.mockResolvedValue(listOf(
      { ...baseApi, id: 'a', is_active: false },
      { ...baseApi, id: 'b', status: 1 },
      { ...baseApi, id: 'c', status: 0 },
      { ...baseApi, id: 'd' },
    ));
    const m = (await run('getTeamMembers', {})).data.members;
    expect(m.map((x: any) => [x.id, x.isActive, x.status])).toEqual([['a', false, 0], ['b', true, 1], ['c', false, 0], ['d', true, 1]]);
  });
  it('falls back to null name, "Staff" role, empty roleId and empty date', async () => {
    ax.get.mockResolvedValue(listOf({ id: 'z', email: 'z@example.com', avatar: null }));
    const [m] = (await run('getTeamMembers', {})).data.members;
    expect(m).toMatchObject({ name: null, role: 'Staff', roleId: '', createdAt: '' });
    ax.get.mockResolvedValue(listOf({ ...baseApi, first_name: 'Only', last_name: undefined, roleUsers: [{}] }));
    expect((await run('getTeamMembers', {})).data.members[0]).toMatchObject({ name: 'Only', role: 'Staff', roleId: '' });
  });
  it('maps errors', async () => {
    ax.get.mockRejectedValueOnce(new Error('boom'));
    expect((await run('getTeamMembers', {})).error).toEqual({ status: 500, data: 'boom' });
    ax.get.mockRejectedValueOnce('x');
    expect((await run('getTeamMembers', {})).error).toEqual({ status: 500, data: 'Failed to fetch members' });
  });
  it('mock mode returns mock members with fixed meta, production ignores the flag', async () => {
    flags.mock = true;
    const r = await run('getTeamMembers', {});
    expect(r.data.members).toEqual(mockTeamMembers);
    expect(r.data.meta).toMatchObject({ totalItems: 0, itemsPerPage: 10, totalPages: 1, currentPage: 1, hasNextPage: false });
    expect(ax.get).not.toHaveBeenCalled();
    vi.stubEnv('NODE_ENV', 'production');
    ax.get.mockResolvedValue(listOf());
    await run('getTeamMembers', {});
    expect(ax.get).toHaveBeenCalledTimes(1);
  });
});

describe('getTeamRoles / getPermissions / getRoleById', () => {
  it('getTeamRoles', async () => {
    ax.get.mockResolvedValue({ data: { data: [{ id: 'r', name: 'Admin' }] } });
    expect((await run('getTeamRoles')).data).toEqual([{ id: 'r', name: 'Admin' }]);
    expect(ax.get).toHaveBeenCalledWith('/admin/role');
    flags.mock = true;
    expect((await run('getTeamRoles')).data).toEqual(mockTeamRoles);
    flags.mock = false;
    ax.get.mockRejectedValueOnce(new Error('boom'));
    expect((await run('getTeamRoles')).error.data).toBe('boom');
    ax.get.mockRejectedValueOnce('x');
    expect((await run('getTeamRoles')).error.data).toBe('Failed to fetch roles');
  });
  it('getPermissions flattens module map, using provided id or module:action', async () => {
    ax.get.mockResolvedValue({ data: { data: { USER: [{ id: 'p1', action: 'read' }, { action: 'create' }], ROLE: [{ action: 'update' }] } } });
    const r = await run('getPermissions');
    expect(ax.get).toHaveBeenCalledWith('/admin/role/permissions');
    expect(r.data).toEqual([
      { id: 'p1', name: 'USER:read', module: 'USER' },
      { id: 'USER:create', name: 'USER:create', module: 'USER' },
      { id: 'ROLE:update', name: 'ROLE:update', module: 'ROLE' },
    ]);
    flags.mock = true;
    expect((await run('getPermissions')).data).toEqual(mockPermissions);
    flags.mock = false;
    ax.get.mockRejectedValueOnce(new Error('boom'));
    expect((await run('getPermissions')).error.data).toBe('boom');
    ax.get.mockRejectedValueOnce('x');
    expect((await run('getPermissions')).error.data).toBe('Failed to fetch permissions');
  });
  it('getRoleById returns permission ids; mock returns first five mock ids', async () => {
    ax.get.mockResolvedValue({ data: { data: { permissions: [{ permission: { id: 'a' } }, { permission: { id: 'b' } }] } } });
    expect((await run('getRoleById', 'Admin')).data).toEqual(['a', 'b']);
    expect(ax.get).toHaveBeenCalledWith('/admin/role/Admin');
    flags.mock = true;
    expect((await run('getRoleById', 'Admin')).data).toEqual(mockPermissions.slice(0, 5).map((p) => p.id));
    flags.mock = false;
    ax.get.mockRejectedValueOnce(new Error('boom'));
    expect((await run('getRoleById', 'x')).error.data).toBe('boom');
    ax.get.mockRejectedValueOnce('x');
    expect((await run('getRoleById', 'x')).error.data).toBe('Failed to fetch role');
  });
  it('getRoleById is invalidated by a role-permission update (by id, roleName and shared tag)', async () => {
    ax.get.mockResolvedValue({ data: { data: { permissions: [] } } });
    apiFetchMock.mockResolvedValue(res({ success: true }));
    expect(await refetchedAfter(['getRoleById', 'Admin'], ['updateRolePermissions', { id: 'r1', permissions: [], roleName: 'Admin' }])).toBe(true);
    // without roleName the shared ROLE_PERMISSIONS tag still invalidates
    expect(await refetchedAfter(['getRoleById', 'Admin'], ['updateRolePermissions', { id: 'r1', permissions: [] }])).toBe(true);
  });
});

describe('updateRolePermissions', () => {
  it('PATCHes permissionIds and returns the body', async () => {
    apiFetchMock.mockResolvedValue(res({ success: true, message: 'ok' }));
    expect((await run('updateRolePermissions', { id: 'r1', permissions: ['a', 'b'] })).data).toEqual({ success: true, message: 'ok' });
    expect(apiFetchMock).toHaveBeenCalledWith('/admin/role/r1', { method: 'PATCH', body: JSON.stringify({ permissionIds: ['a', 'b'] }) });
  });
  it('!ok, thrown and mock paths', async () => {
    apiFetchMock.mockResolvedValueOnce(res({ message: 'Nope' }, false, 403));
    expect((await run('updateRolePermissions', { id: 'r', permissions: [] })).error).toEqual({ status: 403, data: 'Nope' });
    apiFetchMock.mockResolvedValueOnce(res({}, false, 400));
    expect((await run('updateRolePermissions', { id: 'r', permissions: [] })).error).toEqual({ status: 400, data: 'Failed to update permissions' });
    apiFetchMock.mockRejectedValueOnce(new Error('net'));
    expect((await run('updateRolePermissions', { id: 'r', permissions: [] })).error).toEqual({ status: 500, data: 'net' });
    apiFetchMock.mockRejectedValueOnce('x');
    expect((await run('updateRolePermissions', { id: 'r', permissions: [] })).error.data).toBe('Failed to update permissions');
    flags.mock = true;
    expect((await run('updateRolePermissions', { id: 'r9', permissions: ['p'] })).data).toEqual({ success: true, message: 'Role updated successfully (mock)', data: { id: 'r9', permissions: ['p'] } });
  });
});

describe('member mutations', () => {
  it('updateMemberRole PUTs roleNames', async () => {
    ax.put.mockResolvedValue({});
    expect((await run('updateMemberRole', { id: 'm1', roleNames: ['Admin'] })).data).toEqual({ success: true });
    expect(ax.put).toHaveBeenCalledWith('/admin/members/m1/roles', { roleNames: ['Admin'] });
    ax.put.mockRejectedValueOnce(new Error('boom'));
    expect((await run('updateMemberRole', { id: 'm1', roleNames: [] })).error.data).toBe('boom');
    ax.put.mockRejectedValueOnce('x');
    expect((await run('updateMemberRole', { id: 'm1', roleNames: [] })).error.data).toBe('Failed to update role');
  });
  // getTeamMembers returns copies of the mock members (RTK Query freezes returned data), so mock-mode
  // mutations can still edit the module-level array. The list is loaded first, as the Team page does.
  it('updateMemberRole mock mode changes the mock member role (keeps old role when none given; unknown id is a no-op)', async () => {
    flags.mock = true;
    await run('getTeamMembers', {});
    const id = mockTeamMembers[0].id;
    const oldRole = mockTeamMembers[0].role;
    await run('updateMemberRole', { id, roleNames: ['Special'] });
    expect(mockTeamMembers[0].role).toBe('Special');
    await run('updateMemberRole', { id, roleNames: [] });
    expect(mockTeamMembers[0].role).toBe('Special');
    expect((await run('updateMemberRole', { id: 'unknown', roleNames: ['X'] })).data).toEqual({ success: true });
    expect(oldRole).not.toBe('Special');
  });
  it('block / unblock call the right endpoints and map errors', async () => {
    ax.put.mockResolvedValue({});
    expect((await run('blockMember', 'm1')).data).toEqual({ success: true });
    expect(ax.put).toHaveBeenLastCalledWith('/admin/members/m1/block');
    expect((await run('unblockMember', 'm1')).data).toEqual({ success: true });
    expect(ax.put).toHaveBeenLastCalledWith('/admin/members/m1/unblock');
    ax.put.mockRejectedValueOnce(new Error('boom'));
    expect((await run('blockMember', 'm1')).error.data).toBe('boom');
    ax.put.mockRejectedValueOnce('x');
    expect((await run('blockMember', 'm1')).error.data).toBe('Failed to block member');
    ax.put.mockRejectedValueOnce(new Error('boom'));
    expect((await run('unblockMember', 'm1')).error.data).toBe('boom');
    ax.put.mockRejectedValueOnce('x');
    expect((await run('unblockMember', 'm1')).error.data).toBe('Failed to unblock member');
  });
  // Same as above: block/unblock in mock mode edit the module-level mock member.
  it('block / unblock in mock mode toggle the flags on the mock member', async () => {
    flags.mock = true;
    await run('getTeamMembers', {});
    const id = mockTeamMembers[0].id;
    await run('blockMember', id);
    expect(mockTeamMembers[0]).toMatchObject({ status: 0, isActive: false, is_active: false });
    await run('unblockMember', id);
    expect(mockTeamMembers[0]).toMatchObject({ status: 1, isActive: true, is_active: true });
    expect((await run('blockMember', 'unknown')).data).toEqual({ success: true });
    expect((await run('unblockMember', 'unknown')).data).toEqual({ success: true });
    expect(ax.put).not.toHaveBeenCalled();
  });
  it('deleteRole / revokedInvite call the right endpoints and map errors', async () => {
    ax.delete.mockResolvedValue({});
    expect((await run('deleteRole', 'r1')).data).toEqual({ success: true });
    expect(ax.delete).toHaveBeenLastCalledWith('/admin/role/r1');
    expect((await run('revokedInvite', 'u1')).data).toEqual({ success: true });
    expect(ax.delete).toHaveBeenLastCalledWith('/auth/u1/remove-invitation');
    ax.delete.mockRejectedValueOnce(new Error('boom'));
    expect((await run('deleteRole', 'r1')).error.data).toBe('boom');
    ax.delete.mockRejectedValueOnce('x');
    expect((await run('deleteRole', 'r1')).error.data).toBe('Failed to delete role');
    ax.delete.mockRejectedValueOnce(new Error('boom'));
    expect((await run('revokedInvite', 'u1')).error.data).toBe('boom');
    ax.delete.mockRejectedValueOnce('x');
    expect((await run('revokedInvite', 'u1')).error.data).toBe('Failed to revoke invitation');
  });
  it('resendInvite posts the email and surfaces server status', async () => {
    apiFetchMock.mockResolvedValueOnce(res({}));
    expect((await run('resendInvite', 'a@example.com')).data).toEqual({ success: true });
    expect(apiFetchMock).toHaveBeenCalledWith('/auth/resend-invite', { method: 'POST', body: JSON.stringify({ email: 'a@example.com' }) });
    apiFetchMock.mockResolvedValueOnce(res({ message: 'Rate limited' }, false, 429));
    expect((await run('resendInvite', 'a@example.com')).error).toEqual({ status: 429, data: 'Rate limited' });
    apiFetchMock.mockResolvedValueOnce(res({}, false, 500));
    expect((await run('resendInvite', 'a@example.com')).error).toEqual({ status: 500, data: 'Failed to resend invite' });
    apiFetchMock.mockRejectedValueOnce(new Error('net'));
    expect((await run('resendInvite', 'a@example.com')).error.data).toBe('net');
    apiFetchMock.mockRejectedValueOnce('x');
    expect((await run('resendInvite', 'a@example.com')).error.data).toBe('Failed to resend invite');
  });
  it('resetMember2fa: posts the trimmed admin code to an encoded member path; success, mock, errors and fallbacks', async () => {
    const arg = { id: 'm1', mfaCode: ' 123456 ' };
    ax.post.mockResolvedValueOnce({ data: { success: true, message: 'reset' } });
    expect((await run('resetMember2fa', arg)).data).toEqual({ success: true, message: 'reset' });
    expect(ax.post).toHaveBeenCalledWith('/admin/members/m1/2fa/reset', { mfa_code: '123456' });

    ax.post.mockResolvedValueOnce({ data: { success: true, message: 'reset' } });
    await run('resetMember2fa', { id: 'a/b?c', mfaCode: 'abcde-12345' });
    expect(ax.post).toHaveBeenLastCalledWith('/admin/members/a%2Fb%3Fc/2fa/reset', { mfa_code: 'abcde-12345' });

    ax.post.mockRejectedValueOnce({ response: { status: 403, data: { message: 'Forbidden' } } });
    expect((await run('resetMember2fa', arg)).error).toEqual({ status: 403, data: 'Forbidden', code: undefined });
    // The backend code survives so the dialog can react without signing the admin out
    ax.post.mockRejectedValueOnce({
      response: { status: 401, data: { message: 'Invalid authenticator code', code: 'MFA_CODE_INVALID' } },
    });
    expect((await run('resetMember2fa', arg)).error).toEqual({
      status: 401,
      data: 'Invalid authenticator code',
      code: 'MFA_CODE_INVALID',
    });
    ax.post.mockRejectedValueOnce({
      response: { status: 400, data: { message: ['mfa_code must be a string', 'mfa_code is too long'], code: 'MFA_CODE_REQUIRED' } },
    });
    expect((await run('resetMember2fa', arg)).error).toEqual({
      status: 400,
      data: 'mfa_code must be a string, mfa_code is too long',
      code: 'MFA_CODE_REQUIRED',
    });
    ax.post.mockRejectedValueOnce(new Error('net'));
    expect((await run('resetMember2fa', arg)).error).toEqual({ status: 500, data: 'net', code: undefined });
    ax.post.mockRejectedValueOnce({ response: { status: 502, data: {} } });
    expect((await run('resetMember2fa', arg)).error).toEqual({ status: 502, data: 'Failed to reset 2FA', code: undefined });
    ax.post.mockRejectedValueOnce({ response: { status: 400, data: { message: [] } } });
    expect((await run('resetMember2fa', arg)).error.data).toBe('Failed to reset 2FA');
    flags.mock = true;
    expect((await run('resetMember2fa', arg)).data).toEqual({ success: true, message: 'Two-factor state has been reset.' });
  });
  it('member mutations invalidate the members list', async () => {
    ax.get.mockResolvedValue(listOf());
    ax.put.mockResolvedValue({});
    ax.delete.mockResolvedValue({});
    ax.post.mockResolvedValue({ data: {} });
    apiFetchMock.mockResolvedValue(res({}));
    for (const m of [['updateMemberRole', { id: '1', roleNames: [] }], ['blockMember', '1'], ['unblockMember', '1'], ['revokedInvite', '1'], ['resetMember2fa', { id: '1', mfaCode: '123456' }], ['resendInvite', 'a@example.com']] as const) {
      expect(await refetchedAfter(['getTeamMembers', {}], [m[0], m[1]])).toBe(true);
    }
  });
  it('deleteRole invalidates the roles list', async () => {
    ax.get.mockResolvedValue({ data: { data: [] } });
    ax.delete.mockResolvedValue({});
    expect(await refetchedAfter(['getTeamRoles', undefined], ['deleteRole', 'r1'])).toBe(true);
  });
});

describe('reset2faErrorMessage', () => {
  const INVALID = 'Invalid code. Check your authenticator app and try again.';
  const REQUIRED = 'Enter your authenticator code or a recovery code.';
  const LOCKED = 'Your account is locked. Contact an administrator to reset your authenticator.';

  it.each<[string, unknown, string]>([
    ['MFA_CODE_REQUIRED', { status: 400, code: 'MFA_CODE_REQUIRED', data: 'server text' }, REQUIRED],
    ['MFA_CODE_INVALID', { status: 401, code: 'MFA_CODE_INVALID', data: 'server text' }, INVALID],
    ['status 423', { status: 423, data: 'server text' }, LOCKED],
    ['MFA_ACCOUNT_HARD_LOCKED without 423', { status: 403, code: 'MFA_ACCOUNT_HARD_LOCKED', data: 'x' }, LOCKED],
    ['403 with a server message', { status: 403, data: 'Cannot reset your own authenticator here' }, 'Cannot reset your own authenticator here'],
    ['403 without a server message', { status: 403 }, "You cannot reset this member's authenticator."],
    ['403 with non-string data', { status: 403, data: { message: 'x' } }, "You cannot reset this member's authenticator."],
    ['429', { status: 429, data: 'Too Many Requests' }, 'Too many attempts. Please wait and try again.'],
    ['other status with a server message', { status: 500, data: 'Internal error' }, 'Internal error'],
    ['an error message only', { message: 'Network Error' }, 'Network Error'],
    ['an empty object', {}, 'Failed to reset 2FA state'],
    ['null', null, 'Failed to reset 2FA state'],
    ['undefined', undefined, 'Failed to reset 2FA state'],
  ])('maps %s', (_label, err, expected) => {
    expect(reset2faErrorMessage(err)).toBe(expected);
  });

  it('prefers the server message over the error message for other statuses', () => {
    expect(reset2faErrorMessage({ status: 400, data: 'Bad mfa_code', message: 'Request failed' })).toBe('Bad mfa_code');
  });
});
