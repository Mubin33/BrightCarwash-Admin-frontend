// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render } from "@testing-library/react";

const setPage = vi.fn();
let mockPage = 3;
let mockTotalPages = 2;

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/hooks/useCampaignFilters", () => ({
  useCampaignFilters: () => ({
    page: mockPage,
    setPage,
    query: { page: mockPage, limit: 10 },
    searchQuery: "",
    setSearchQuery: vi.fn(),
    typeFilter: "All Campaign",
    setTypeFilter: vi.fn(),
    statusFilter: "All",
    setStatusFilter: vi.fn(),
  }),
}));
vi.mock("@/hooks/useCampaignActions", () => ({
  useCampaignActions: () => ({
    handleDelete: vi.fn(),
    handleLaunch: vi.fn(),
    handleStatusAction: vi.fn(),
    deletingId: null,
  }),
}));
vi.mock("@/services/campaign.api", () => ({
  useGetCampaignsQuery: () => ({
    data: { campaigns: [], meta: { totalPages: mockTotalPages } },
    isLoading: false,
    isFetching: false,
    error: undefined,
  }),
}));
vi.mock("./CampaignsHeader", () => ({ CampaignsHeader: () => null }));
vi.mock("./CampaignsFilters", () => ({ CampaignsFilters: () => null }));
vi.mock("./CampaignsTable", () => ({ CampaignsTable: () => null }));
vi.mock("./CampaignSkeleton", () => ({ default: () => null }));

import { CampaignsContent } from "./CampaignsContent";

describe("CampaignsContent page clamp", () => {
  beforeEach(() => setPage.mockClear());

  it("moves to the last page when the current page is past it", () => {
    mockPage = 3;
    mockTotalPages = 2;
    render(<CampaignsContent />);
    expect(setPage).toHaveBeenCalledWith(2);
  });

  it("leaves a valid page alone", () => {
    mockPage = 2;
    mockTotalPages = 2;
    render(<CampaignsContent />);
    expect(setPage).not.toHaveBeenCalled();
  });

  it("does nothing when the list is empty", () => {
    mockPage = 1;
    mockTotalPages = 0;
    render(<CampaignsContent />);
    expect(setPage).not.toHaveBeenCalled();
  });
});
