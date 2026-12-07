"use client";

import { apiFetch } from "@/lib/api-fetch";

import { useCallback } from "react";
import { useRouter } from "next/navigation";
import { toast } from "react-toastify";
import { useUpdateLeadStageMutation, useDisconnectLeadsFromGroupMutation } from "@/services/leads.api";
import type { Lead } from "@/types/leads";

/** The server's own text for a refused request (for example the 403 of N-64), when it sent one. */
async function serverMessage(res: Response): Promise<string | undefined> {
    try {
        const body = (await res.json()) as { message?: unknown };
        if (typeof body?.message === "string" && body.message) return body.message;
        if (Array.isArray(body?.message) && typeof body.message[0] === "string") return body.message.join(", ");
    } catch {
        // not JSON
    }
    return undefined;
}

function errorText(error: unknown): string | undefined {
    const data = (error as { data?: unknown })?.data;
    return typeof data === "string" && data ? data : undefined;
}

export function useGroupActions({
    refetch,
    refetchLeads,
    fetchGroupLeads,
    addLeadToGroupOptimistic,
    updateLeadStageOptimistic,
    removeLeadOptimistic,
}: {
    refetch: () => Promise<unknown> | void;
    refetchLeads: () => Promise<unknown> | void;
    fetchGroupLeads: (groupId: string, pageOrForce?: number | boolean, limit?: number, force?: boolean) => Promise<unknown> | void;
    addLeadToGroupOptimistic?: (groupId: string, lead: Lead) => void;
    updateLeadStageOptimistic: (id: string, stageName: string) => void;
    removeLeadOptimistic?: (groupId: string, leadId: string) => void;
}) {
    void addLeadToGroupOptimistic;
    const router = useRouter();
    const [updateStage] = useUpdateLeadStageMutation();
    const [disconnectLeads] = useDisconnectLeadsFromGroupMutation();

    const handleStageChange = useCallback(async (id: string, stageName: string) => {
        updateLeadStageOptimistic(id, stageName);

        try {
            await updateStage({ id, stageName }).unwrap();
            toast.success("Stage updated");
            await refetchLeads();
        } catch {
            toast.error("Failed to update stage");
            await refetchLeads();
        }
    }, [updateStage, refetchLeads, updateLeadStageOptimistic]);

    const handleDeleteLead = useCallback(async (groupIdOrLead: string | Lead, leadId?: string, leadName?: string) => {
        const actualGroupId = typeof groupIdOrLead === 'string' ? groupIdOrLead : '';
        const actualLeadId = leadId || (typeof groupIdOrLead === 'object' ? (groupIdOrLead as Lead).id : '');
        const actualLeadName = leadName || (typeof groupIdOrLead === 'object' ? (groupIdOrLead as Lead).name : '');

        if (!actualGroupId || !actualLeadId) return;

        // Optimistically remove from group list in UI immediately
        removeLeadOptimistic?.(actualGroupId, actualLeadId);

        try {
            await disconnectLeads({ groupId: actualGroupId, leadIds: [actualLeadId] }).unwrap();
            toast.success(actualLeadName ? `${actualLeadName} removed from group` : "Lead removed from group");
            await Promise.all([
                refetch(),
                fetchGroupLeads(actualGroupId, true),
            ]);
        } catch (error) {
            toast.error(errorText(error) || "Failed to remove lead from group");
            await fetchGroupLeads(actualGroupId, true);
        }
    }, [disconnectLeads, removeLeadOptimistic, refetch, fetchGroupLeads]);

    const handleDeleteGroup = useCallback(async (groupId: string) => {
        try {
            const res = await apiFetch(`/admin/lead-groups/${groupId}`, {
                method: "DELETE",
            });
            if (!res.ok) throw new Error("Failed");
            toast.success("Group deleted");
            await refetch();
        } catch {
            toast.error("Failed to delete group");
        }
    }, [refetch]);

    const handleAddLeadToGroup = useCallback(async (groupId: string, leadId: string, _leadData?: Lead) => {
        void _leadData;
        try {
            const res = await apiFetch("/admin/lead-groups/connect-leads", {
                method: "POST",
                body: JSON.stringify({ groupId, leadIds: [leadId] }),
            });

            if (!res.ok) throw new Error((await serverMessage(res)) || "Failed");

            toast.success("Lead added to group");

            await Promise.all([
                fetchGroupLeads(groupId, true),
                refetch(),
                refetchLeads()
            ]);

            return true;
        } catch (error) {
            const message = error instanceof Error && error.message !== "Failed" ? error.message : undefined;
            toast.error(message || "Failed to add lead to group");
            await fetchGroupLeads(groupId, true);
            return false;
        }
    }, [refetch, refetchLeads, fetchGroupLeads]);

    return {
        router,
        handleStageChange,
        handleDeleteLead,
        handleRemoveLeadFromGroup: handleDeleteLead,
        handleDeleteGroup,
        handleAddLeadToGroup,
    };
}