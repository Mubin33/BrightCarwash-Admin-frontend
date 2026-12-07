"use client";

import { useState, useEffect } from "react";
import type { CampaignType, CampaignStatus, CampaignListQuery } from "@/types/campaign";
import { CAMPAIGN_PAGE_SIZE } from "@/services/campaign.api";

export const CAMPAIGN_SEARCH_DEBOUNCE_MS = 350;

/**
 * State of the campaign list: page, search and status. The server applies all three
 * (A-4); filtering only the rows already loaded hid every campaign after the first page.
 */
export function useCampaignFilters() {
	const [searchQuery, setSearchQuery] = useState("");
	const [debouncedSearch, setDebouncedSearch] = useState("");
	const [typeFilter, setTypeFilter] = useState<CampaignType>("All Campaign");
	const [statusFilter, setStatusFilter] = useState<CampaignStatus | "All">("All");
	const [page, setPage] = useState(1);

	useEffect(() => {
		const timer = setTimeout(() => setDebouncedSearch(searchQuery), CAMPAIGN_SEARCH_DEBOUNCE_MS);
		return () => clearTimeout(timer);
	}, [searchQuery]);

	const search = debouncedSearch.trim();

	// A new search or status starts again from the first page (state adjustment during render).
	const filterKey = `${search}|${statusFilter}`;
	const [prevFilterKey, setPrevFilterKey] = useState(filterKey);
	if (filterKey !== prevFilterKey) {
		setPrevFilterKey(filterKey);
		setPage(1);
	}

	const query: CampaignListQuery = {
		page,
		limit: CAMPAIGN_PAGE_SIZE,
		search: search || undefined,
		status: statusFilter === "All" ? undefined : statusFilter,
	};

	return {
		searchQuery,
		setSearchQuery,
		typeFilter,
		setTypeFilter,
		statusFilter,
		setStatusFilter,
		page,
		setPage,
		query,
	};
}
