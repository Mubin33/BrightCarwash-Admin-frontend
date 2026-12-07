// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import Notification from './Notification';
import { PermissionGuard } from './PermissionGuard';
import {
    useGetNotificationQuery,
    useGetNotificationMetricsQuery,
} from '@/services/notification.api';

let granted: string[] = [];
let currentUser: { permissions: string[]; roles: string[] } | null = null;
const readAll = vi.fn();

vi.mock('@/hooks/usePermission', () => ({
    usePermission: (perm: string) => granted.includes(perm),
}));

vi.mock('@/services/notification.api', () => ({
    useGetNotificationQuery: vi.fn(() => ({ data: { data: { items: [] } }, refetch: vi.fn() })),
    useGetNotificationMetricsQuery: vi.fn(() => ({ data: undefined })),
    useReadAllNotificationMutation: () => [readAll],
}));

vi.mock('@/context/SocketContext', () => ({
    useNotificationSocket: () => ({ socket: null }),
}));

vi.mock('next/navigation', () => ({
    usePathname: () => '/notifications',
    useRouter: () => ({ back: vi.fn(), push: vi.fn() }),
}));

vi.mock('@/lib/store', () => ({
    useAppSelector: (selector: (s: unknown) => unknown) =>
        selector({ auth: { user: currentUser, isLoading: false } }),
}));

describe('#53: the notification bell needs notification:read', () => {
    beforeEach(() => {
        vi.mocked(useGetNotificationQuery).mockClear();
        vi.mocked(useGetNotificationMetricsQuery).mockClear();
        readAll.mockClear();
    });
    afterEach(() => cleanup());

    it('is not rendered, and asks for no notifications, without notification:read', () => {
        granted = ['dashboard:view', 'notification:metrics', 'notification:update'];
        const { container } = render(<Notification />);
        expect(container.innerHTML).toBe('');
        expect(useGetNotificationQuery).not.toHaveBeenCalled();
        expect(useGetNotificationMetricsQuery).not.toHaveBeenCalled();
    });

    it('is shown with notification:read, without the count or mark-read it is not allowed', () => {
        granted = ['notification:read'];
        render(<Notification />);
        const bell = screen.getByRole('button');
        expect(useGetNotificationQuery).toHaveBeenCalled();
        expect(useGetNotificationMetricsQuery).toHaveBeenCalledWith(undefined, { skip: true });
        fireEvent.click(bell);
        expect(screen.getByText('No notifications')).toBeTruthy();
        expect(readAll).not.toHaveBeenCalled();
    });

    it('loads the unread count and marks all read when those are granted', () => {
        granted = ['notification:read', 'notification:metrics', 'notification:update'];
        render(<Notification />);
        expect(useGetNotificationMetricsQuery).toHaveBeenCalledWith(undefined, { skip: false });
        fireEvent.click(screen.getByRole('button'));
        expect(readAll).toHaveBeenCalledTimes(1);
    });
});

describe('#53: the notifications page needs notification:read', () => {
    afterEach(() => cleanup());

    it('is denied to a user with dashboard access but no notification:read', () => {
        currentUser = { permissions: ['dashboard:view'], roles: ['Manager'] };
        render(<PermissionGuard><p>feed</p></PermissionGuard>);
        expect(screen.getByText('Access Restricted')).toBeTruthy();
        expect(screen.queryByText('feed')).toBeNull();
    });

    it('is shown to a user with notification:read', () => {
        currentUser = { permissions: ['notification:read'], roles: ['Manager'] };
        render(<PermissionGuard><p>feed</p></PermissionGuard>);
        expect(screen.getByText('feed')).toBeTruthy();
    });
});
