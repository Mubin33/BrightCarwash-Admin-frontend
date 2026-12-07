"use client";

import { useState } from "react";
import { ActionsDropdown } from "@/components/ui/ActionsDropdown";
import type { Column } from "@/components/ui/DataTable";
import { ScheduleModal } from "@/components/pages/campaigns/create/modals/ScheduleModal";
import { PERMISSIONS } from "@/lib/permissions";
import type { Campaign, CampaignStatus } from "@/types/campaign";

const STATUS_STYLES: Record<CampaignStatus, string> = {
	COMPLETED: "bg-[#EBF5FF] text-[#0098E8]",
	DRAFT: "bg-[#F8FAFB] text-muted",
	FAILED: "bg-[#FFE6E6] text-[#B3261E]",
	RUNNING: "bg-[#E8F5E9] text-[#2E7D32]",
	SCHEDULED: "bg-[#FFF7E6] text-[#8A5A00]",
	SUSPENDED: "bg-[#FFE6E6] text-[#FF4345]",
	DELETE_BLOCKED: "bg-[#FFF0E6] text-[#B25000] border border-[#FF6B00]",
	DELETED: "bg-[#F1F1F1] text-muted",
};

/** Shown on the DELETE_BLOCKED badge (N-66). */
export const DELETE_BLOCKED_MESSAGE =
	"Brevo did not confirm the delete. The campaign is kept and the delete is retried automatically; check it in Brevo, or use Delete to retry now.";

export type CampaignStatusAction = "SUSPEND" | "RESTART";

/** Suspend takes no date. Restart needs the new send time (POST .../status-action, newScheduledAt). */
export type CampaignStatusActionHandler = (
	c: Campaign,
	action: CampaignStatusAction,
	newScheduledAt?: string
) => void | Promise<boolean | void>;

interface CampaignColumnsParams {
	onEdit: (c: Campaign) => void;
	onDelete: (c: Campaign) => void;
	onLaunch?: (c: Campaign) => void;
	onStatusAction?: CampaignStatusActionHandler;
}

export interface CampaignActionItem {
	label: string;
	onClick: () => void;
	variant?: "danger";
	disabled?: boolean;
	permission?: string;
}

export function createCampaignColumns({
	onEdit,
	onDelete,
	onLaunch,
	onStatusAction,
}: CampaignColumnsParams): Column<Campaign>[] {
	return [
		{
			key: "name",
			header: "Campaign Name",
			render: (row) => (
				<span className="text-[#1B1B1B] font-inter text-sm font-medium">
					{row.name}
				</span>
			),
		},
		{
			key: "subject",
			header: "Subject",
			render: (row) => (
				<span className="text-[#1B1B1B] font-inter text-sm truncate max-w-50 block">
					{row.emailConfig.subject}
				</span>
			),
		},
		{
			key: "delivered",
			header: "Delivered",
			render: (row) => (
				<span className="text-[#1B1B1B] font-inter text-sm">
					{(row.analytics?.DELIVERED ?? 0).toLocaleString()}
				</span>
			),
		},
		{
			key: "opened",
			header: "Opened",
			render: (row) => (
				<span className="text-[#1B1B1B] font-inter text-sm">
					{(row.analytics?.OPENED ?? 0).toLocaleString()}
				</span>
			),
		},
		{
			key: "status",
			header: "Status",
			render: (row) => (
				<span
					title={row.status === "DELETE_BLOCKED" ? DELETE_BLOCKED_MESSAGE : undefined}
					className={`inline-flex py-1.5 px-3 justify-center items-center gap-1 rounded-md text-sm font-medium capitalize ${STATUS_STYLES[row.status] || STATUS_STYLES.DRAFT
						}`}
				>
					{row.status === "DELETE_BLOCKED" ? "Delete blocked" : row.status}
				</span>
			),
		},
		{
			key: "actions",
			header: "",
			className: "w-12",
			render: (row) => (
				<CampaignRowActions
					row={row}
					onEdit={onEdit}
					onDelete={onDelete}
					onLaunch={onLaunch}
					onStatusAction={onStatusAction}
				/>
			),
		},
	];
}

/** The row menu, plus the date picker that Restart opens. */
export function CampaignRowActions({
	row,
	...handlers
}: CampaignColumnsParams & { row: Campaign }) {
	const [restartOpen, setRestartOpen] = useState(false);
	const [isRestarting, setIsRestarting] = useState(false);

	const items = buildActions(row, handlers, () => setRestartOpen(true));

	const handleRestart = async (newScheduledAt: string) => {
		if (!handlers.onStatusAction) return;
		setIsRestarting(true);
		try {
			const ok = await handlers.onStatusAction(row, "RESTART", newScheduledAt);
			if (ok !== false) setRestartOpen(false);
		} finally {
			setIsRestarting(false);
		}
	};

	return (
		<>
			<ActionsDropdown items={items} />
			{restartOpen && (
				<ScheduleModal
					isOpen={restartOpen}
					onClose={() => setRestartOpen(false)}
					onSchedule={handleRestart}
					isScheduling={isRestarting}
				/>
			)}
		</>
	);
}

/**
 * Actions offered for each backend status (Prisma CampaignStatus):
 * DRAFT can launch; SCHEDULED can be edited, deleted or suspended; SUSPENDED can be
 * restarted with a new date; RUNNING can edit only name and tags, or be deleted;
 * COMPLETED is read only (the backend rejects edits to it); FAILED can be edited or deleted.
 */
export function buildActions(
	row: Campaign,
	{ onEdit, onDelete, onLaunch, onStatusAction }: CampaignColumnsParams,
	openRestart?: () => void
): CampaignActionItem[] {
	// DELETE_BLOCKED is not editable (the delete is pending) but Delete retries it.
	const isLocked = row.status === "COMPLETED";
	const isEditLocked = isLocked || row.status === "DELETE_BLOCKED";

	const items: CampaignActionItem[] = [];
	items.push({
		label: "Edit",
		onClick: () => onEdit(row),
		disabled: isEditLocked,
		permission: PERMISSIONS.campaign.update,
	});

	// Delete - locked for COMPLETED only
	items.push({
		label: "Delete",
		onClick: () => onDelete(row),
		variant: "danger" as const,
		disabled: isLocked,
		permission: PERMISSIONS.campaign.delete,
	});

	if (row.status === "DRAFT" && onLaunch) {
		items.splice(1, 0, {
			label: "Launch",
			onClick: () => onLaunch(row),
			disabled: false,
			// POST /campaigns/:id/launch requires campaign:launch (A-27).
			permission: PERMISSIONS.campaign.launch,
		});
	}

	// The backend suspends only SCHEDULED campaigns (campaign-orchestrator changeCampaignStatus).
	if (row.status === "SCHEDULED" && onStatusAction) {
		items.splice(1, 0, {
			label: "Suspend",
			onClick: () => onStatusAction(row, "SUSPEND"),
			variant: "danger" as const,
			disabled: false,
			permission: PERMISSIONS.campaign.change_status,
		});
	}

	// Restart needs a future send time, so it opens the date picker first.
	if (row.status === "SUSPENDED" && onStatusAction) {
		items.splice(1, 0, {
			label: "Restart",
			onClick: () => (openRestart ? openRestart() : onStatusAction(row, "RESTART")),
			disabled: false,
			permission: PERMISSIONS.campaign.change_status,
		});
	}

	return items;
}
