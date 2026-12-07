"use client";

import { useMemo, memo } from "react";
import { DataTable } from "@/components/ui/DataTable";
import { Pagination } from "@/components/ui/Pagination";
import { createCampaignColumns } from "./CampaignColumns";
import type { Campaign, CampaignListMeta } from "@/types/campaign";

interface CampaignsTableProps {
    /** One page of campaigns, as returned by the server. */
    campaigns: Campaign[];
    meta?: CampaignListMeta;
    currentPage: number;
    onPageChange: (page: number) => void;
    isLoading?: boolean;
    onEdit: (c: Campaign) => void;
    onDelete: (c: Campaign) => void;
    onLaunch?: (c: Campaign) => void;
    onStatusAction?: (c: Campaign, action: "SUSPEND" | "RESTART") => void;
    deletingId?: string | null;
}

export const CampaignsTable = memo(function CampaignsTable({
    campaigns,
    meta,
    currentPage,
    onPageChange,
    isLoading = false,
    onEdit,
    onDelete,
    onLaunch,
    onStatusAction,
    deletingId: _deletingId,
}: CampaignsTableProps) {
    void _deletingId;

    const totalPages = Math.max(1, meta?.totalPages ?? 1);

    const columns = useMemo(
        () =>
            createCampaignColumns({
                onEdit,
                onDelete,
                onLaunch,
                onStatusAction,
            }),
        [onEdit, onDelete, onLaunch, onStatusAction]
    );

    return (
        <div className="flex flex-col gap-4 w-full ">
            <DataTable
                columns={columns}
                data={campaigns || []}
                rowKey={(row) => row.id}
                className="w-full border border-[#E8E8E9] rounded-lg"
            />
            <Pagination
                currentPage={currentPage}
                totalPages={totalPages}
                onPageChange={onPageChange}
                totalItems={meta?.totalItems ?? campaigns.length}
                itemsPerPage={meta?.itemsPerPage}
                isLoading={isLoading}
            />
        </div>
    );
});
