"use client";

import { useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { toast } from "react-toastify";
import {
    useDeleteCampaignMutation,
    useLaunchCampaignMutation,
    useCampaignStatusActionMutation,
} from "@/services/campaign.api";
import { useConfirm } from "@/components/ui/ConfirmProvider";
import type { Campaign } from "@/types/campaign";

export function useCampaignActions() {
    const router = useRouter();
    const confirm = useConfirm();
    const [deletingId, setDeletingId] = useState<string | null>(null);
    const [deleteCampaign] = useDeleteCampaignMutation();
    const [launchCampaign] = useLaunchCampaignMutation();
    const [statusAction] = useCampaignStatusActionMutation();

    const handleEdit = useCallback(
        (campaign: Campaign) => {
            // console.log("Edit campaign:", campaign.id);
            router.push(`/campaigns/edit/${campaign.id}`);
        },
        [router]
    );

    const handleDelete = useCallback(
        async (campaign: Campaign) => {
            const confirmed = await confirm({
                title: "Delete campaign",
                message: `Are you sure you want to delete "${campaign.name}"? This cannot be undone.`,
                confirmLabel: "Delete",
            });
            if (!confirmed) return;
            setDeletingId(campaign.id);
            try {
                await deleteCampaign(campaign.id).unwrap();
                toast.success("Campaign deleted successfully");
            } catch (error) {
                console.error("Delete error:", error);
                // A 409 means Brevo refused the delete and the campaign is now DELETE_BLOCKED (N-66).
                const data = (error as { data?: unknown })?.data;
                const message = Array.isArray(data) ? data.join(", ") : data;
                toast.error(typeof message === "string" && message ? message : "Failed to delete campaign");
            } finally {
                setDeletingId(null);
            }
        },
        [deleteCampaign, confirm]
    );

    const handleLaunch = useCallback(
        async (campaign: Campaign) => {
            const confirmed = await confirm({
                title: "Launch campaign",
                message: `Launch "${campaign.name}" now? It will be sent to its recipients.`,
                confirmLabel: "Launch",
                tone: "default",
            });
            if (!confirmed) return;
            try {
                await launchCampaign(campaign.id).unwrap();
                toast.success("Campaign launched successfully");
            } catch (err) {
                const error = err as { data?: string };
                console.error("Launch error:", error);
                toast.error(error?.data || "Failed to launch campaign");
            }
        },
        [launchCampaign, confirm]
    );

    const handleStatusAction = useCallback(
        async (
            campaign: Campaign,
            action: "SUSPEND" | "RESTART",
            newScheduledAt?: string
        ): Promise<boolean> => {
            const label = action === "SUSPEND" ? "Suspend" : "Restart";
            // Restart is confirmed by picking the new date; Suspend asks first.
            if (action === "SUSPEND") {
                const confirmed = await confirm({
                    title: "Suspend campaign",
                    message: `Are you sure you want to suspend "${campaign.name}"? It will not be sent until it is restarted.`,
                    confirmLabel: "Suspend",
                });
                if (!confirmed) return false;
            }
            try {
                await statusAction({ id: campaign.id, action, newScheduledAt }).unwrap();
                toast.success(
                    action === "SUSPEND"
                        ? "Campaign suspended successfully"
                        : "Campaign rescheduled successfully"
                );
                return true;
            } catch (err) {
                const error = err as { data?: unknown };
                console.error("Status action error:", error);
                const message = Array.isArray(error?.data) ? error.data.join(", ") : error?.data;
                toast.error(typeof message === "string" && message ? message : `Failed to ${label.toLowerCase()} campaign`);
                return false;
            }
        },
        [statusAction, confirm]
    );

    return {
        handleEdit,
        handleDelete,
        handleLaunch,
        handleStatusAction,
        deletingId,
    };
}