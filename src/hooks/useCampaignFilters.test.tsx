// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useCampaignFilters, CAMPAIGN_SEARCH_DEBOUNCE_MS } from './useCampaignFilters';

describe('AU3 / A-4: campaign list filters build the server query', () => {
	afterEach(() => vi.useRealTimers());

	it('starts on page 1 with no search or status', () => {
		const { result } = renderHook(() => useCampaignFilters());
		expect(result.current.query).toEqual({ page: 1, limit: 10, search: undefined, status: undefined });
	});

	it('moves to another page', () => {
		const { result } = renderHook(() => useCampaignFilters());
		act(() => result.current.setPage(3));
		expect(result.current.query.page).toBe(3);
	});

	it('sends the search after the debounce and goes back to page 1', () => {
		vi.useFakeTimers();
		const { result } = renderHook(() => useCampaignFilters());
		act(() => result.current.setPage(3));
		act(() => result.current.setSearchQuery('  oldest '));
		expect(result.current.query.search).toBeUndefined();
		act(() => {
			vi.advanceTimersByTime(CAMPAIGN_SEARCH_DEBOUNCE_MS);
		});
		expect(result.current.query).toMatchObject({ page: 1, search: 'oldest' });
	});

	it('sends the status and goes back to page 1', () => {
		const { result } = renderHook(() => useCampaignFilters());
		act(() => result.current.setPage(2));
		act(() => result.current.setStatusFilter('SCHEDULED'));
		expect(result.current.query).toMatchObject({ page: 1, status: 'SCHEDULED' });
		act(() => result.current.setStatusFilter('All'));
		expect(result.current.query.status).toBeUndefined();
	});
});
