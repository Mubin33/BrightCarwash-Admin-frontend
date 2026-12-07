'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/Button';
import { useCampaignActions } from '@/hooks/useCampaignActions';
import { formatStandardDateTime } from '@/lib/date-utils';
import { PERMISSIONS } from '@/lib/permissions';
import type { Campaign } from '@/types/campaign';

interface ScheduledCampaignNoticeProps {
	campaign: Campaign;
}

/**
 * Shown while editing a SCHEDULED campaign. Saving keeps the send time, a new time is set with
 * Schedule for later, and Suspend stops the send through the same confirmed action as the campaign list.
 */
export function ScheduledCampaignNotice({ campaign }: ScheduledCampaignNoticeProps) {
	const router = useRouter();
	const { handleStatusAction } = useCampaignActions();
	const [isSuspending, setIsSuspending] = useState(false);

	const handleSuspend = async () => {
		setIsSuspending(true);
		const suspended = await handleStatusAction(campaign, 'SUSPEND');
		setIsSuspending(false);
		if (suspended) router.push('/campaigns');
	};

	const when = campaign.scheduledAt
		? ` to send on ${formatStandardDateTime(campaign.scheduledAt)}`
		: '';

	return (
		<div className="flex flex-wrap items-center gap-3 self-stretch">
			<p role="note" className="text-sm text-muted">
				This campaign is scheduled{when}. Saving keeps that send time. To change it, use Schedule for later. To stop it, suspend the campaign.
			</p>
			<Button
				onClick={handleSuspend}
				isLoading={isSuspending}
				loadingText="Suspending..."
				variant="outline"
				permission={PERMISSIONS.campaign.change_status}
				className="flex py-2 px-4 items-center rounded border border-[#FF4345] text-[#FF4345] font-inter text-sm hover:bg-[#FFE6E6] transition-colors w-auto!"
			>
				Suspend
			</Button>
		</div>
	);
}
