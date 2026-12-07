'use client';

import { useState } from 'react';
import { useDispatch } from 'react-redux';
import { resetCampaignCreation } from '@/store/slices/campaignCreationSlice';
import { useRouter, useSearchParams } from 'next/navigation';
import { Button } from '@/components/ui/Button';
import { Calendar, Send, Save } from 'lucide-react';
import { getAccessToken } from '@/lib/auth-client';
import { toast } from 'react-toastify';
import { useCreateCampaignMutation, useLaunchCampaignMutation, useUpdateCampaignMutation } from '@/services/campaign.api';
import { ScheduleModal } from '@/components/pages/campaigns/create/modals/ScheduleModal';
import type { CreateCampaignRequest } from '@/types/campaign';
import { PERMISSIONS } from '@/lib/permissions';
import { useCampaignActions } from '@/hooks/useCampaignActions';
import type { Campaign } from '@/types/campaign';

interface StepTwoActionsProps {
	allFilled: boolean;
	campaignData?: {
		name: string;
		tags: string[];
		subject: string;
		templateId: string;
		leadGroupId: string | null | undefined;
	};
	/** Running campaign: the backend accepts only name and tags, so send nothing else. */
	nameAndTagsOnly?: boolean;
	/**
	 * Scheduled campaign: Save must not touch the schedule. An empty schedule clears the dashboard's send
	 * time but Brevo still sends at the old one, so the schedule is sent only when a new time is picked.
	 */
	isScheduled?: boolean;
	/** Subject, template and group are refused by the server (N-46): scheduled, or a launch is being set up. */
	audienceLocked?: boolean;
}

const getErrorMessage = (error: unknown, defaultMessage: string): string => {
	const err = error as { data?: unknown; message?: unknown };
	const data = err?.data as Record<string, unknown> | string | string[] | undefined;
	if (Array.isArray(data)) {
		return data.join('\n');
	}
	if (typeof data === 'string' && data.trim()) {
		return data;
	}
	if (typeof (data as Record<string, unknown>)?.message === 'string' && ((data as Record<string, unknown>).message as string).trim()) {
		return (data as Record<string, unknown>).message as string;
	}
	if (typeof err?.message === 'string' && err.message.trim()) {
		return err.message;
	}
	return defaultMessage;
};

export function StepTwoActions({
	allFilled,
	campaignData,
	nameAndTagsOnly = false,
	isScheduled = false,
	audienceLocked = false,
}: StepTwoActionsProps) {
	const router = useRouter();
	const dispatch = useDispatch();
	const searchParams = useSearchParams();
	const isEdit = searchParams.get("edit") === "true";
	const campaignId = searchParams.get("id");

	const [createCampaign] = useCreateCampaignMutation();
	const [updateCampaign] = useUpdateCampaignMutation();
	const [launchCampaign] = useLaunchCampaignMutation();
	const { handleStatusAction } = useCampaignActions();
	const [isSending, setIsSending] = useState(false);
	const [isScheduling, setIsScheduling] = useState(false);
	const [isSavingDraft, setIsSavingDraft] = useState(false);
	const [scheduleModalOpen, setScheduleModalOpen] = useState(false);
	const [createdCampaignId, setCreatedCampaignId] = useState<string | null>(null);

	const isActionInProgress = isSending || isScheduling || isSavingDraft;
	const activeCampaignId = campaignId || createdCampaignId;
	const keepSchedule = isScheduled && !nameAndTagsOnly;
	const lockAudience = (isScheduled || audienceLocked) && !nameAndTagsOnly;

	// The server answers 400 to any subject, template or group on a locked campaign, even an unchanged one (N-46).
	const buildPayload = (overrides: Partial<CreateCampaignRequest> = {}): CreateCampaignRequest =>
		lockAudience
			? ({ name: campaignData?.name || '', tags: campaignData?.tags || [], ...overrides } as CreateCampaignRequest)
			: buildFullPayload(overrides);

	const buildFullPayload = (overrides: Partial<CreateCampaignRequest> = {}): CreateCampaignRequest => ({
		name: campaignData?.name || '',
		tags: campaignData?.tags || [],
		subject: campaignData?.subject || '',
		templateId: campaignData?.templateId || '',
		leadGroupId: campaignData?.leadGroupId || '',
		...overrides,
	});

	const handleSendNow = async () => {
		if (isActionInProgress) return;

		const token = getAccessToken();
		if (!token) {
			toast.error('Please login to continue');
			router.push('/login');
			return;
		}

		if (!allFilled) {
			toast.warning('Please complete all steps before sending');
			return;
		}

		if (!campaignData?.templateId) {
			toast.error('Please select a template first');
			return;
		}

		setIsSending(true);
		try {
			let targetId = activeCampaignId;
			if (targetId) {
				await updateCampaign({
					id: targetId,
					data: buildPayload({ scheduledAt: null })
				}).unwrap();
			} else {
				const created = await createCampaign(buildPayload({ scheduledAt: null })).unwrap();
				targetId = created.id;
				setCreatedCampaignId(created.id);
			}
			await launchCampaign(targetId).unwrap();
			toast.success('Campaign sent successfully!');
			sessionStorage.removeItem('campaign_creation_draft');
			dispatch(resetCampaignCreation());
			router.push('/campaigns');
		} catch (error) {
			console.error('Send error:', error);
			toast.error(getErrorMessage(error, 'Failed to send campaign'));
		} finally {
			setIsSending(false);
		}
	};

	const handleScheduleLater = (scheduledAt: string) => {
		setScheduleModalOpen(false);
		handleScheduleCampaign(scheduledAt);
	};

	const handleScheduleCampaign = async (scheduledAt: string) => {
		if (isActionInProgress) return;

		const token = getAccessToken();
		if (!token) {
			toast.error("Please login to continue");
			router.push("/login");
			return;
		}

		if (!allFilled) {
			toast.warning("Please complete all steps before scheduling");
			return;
		}

		if (!campaignData?.templateId) {
			toast.error("Please select a template first");
			return;
		}

		setIsScheduling(true);
		try {
			// A scheduled campaign is no longer a draft, so the server refuses to launch it again. Moving its
			// send time is the restart action, which updates Brevo's schedule and ours together.
			if (keepSchedule && activeCampaignId) {
				const rescheduled = await handleStatusAction(
					{ id: activeCampaignId, name: campaignData?.name || '' } as Campaign,
					'RESTART',
					scheduledAt
				);
				if (rescheduled) {
					sessionStorage.removeItem('campaign_creation_draft');
					dispatch(resetCampaignCreation());
					router.push("/campaigns");
				}
				return;
			}
			let targetId = activeCampaignId;
			if (targetId) {
				await updateCampaign({
					id: targetId,
					data: buildPayload({ scheduledAt })
				}).unwrap();
			} else {
				const created = await createCampaign(buildPayload({ scheduledAt })).unwrap();
				targetId = created.id;
				setCreatedCampaignId(created.id);
			}
			await launchCampaign(targetId).unwrap();
			toast.success(`Campaign scheduled for ${new Date(scheduledAt).toLocaleString()}`);
			sessionStorage.removeItem('campaign_creation_draft');
			dispatch(resetCampaignCreation());
			router.push("/campaigns");
		} catch (error) {
			console.error("Schedule error:", error);
			toast.error(getErrorMessage(error, "Failed to schedule campaign"));
		} finally {
			setIsScheduling(false);
		}
	};

	const handleSaveDraft = async () => {
		if (isActionInProgress) return;

		const token = getAccessToken();
		if (!token) {
			toast.error('Please login to continue');
			router.push('/login');
			return;
		}

		if (!campaignData?.name.trim()) {
			toast.warning('Please enter a campaign name');
			return;
		}

		setIsSavingDraft(true);
		try {
			const targetId = activeCampaignId;
			if (targetId) {
				await updateCampaign({
					id: targetId,
					data: nameAndTagsOnly
						? { name: campaignData?.name || '', tags: campaignData?.tags || [] }
						: lockAudience
							? buildPayload()
							: buildPayload({ scheduledAt: null })
				}).unwrap();
				toast.success(
					nameAndTagsOnly
						? 'Campaign updated!'
						: keepSchedule
							? 'Campaign updated. Its send time is unchanged.'
							: lockAudience
								? 'Campaign updated.'
							: 'Campaign updated as draft!'
				);
			} else {
				const created = await createCampaign(buildPayload({ scheduledAt: null })).unwrap();
				setCreatedCampaignId(created.id);
				toast.success('Campaign saved as draft!');
			}
			sessionStorage.removeItem('campaign_creation_draft');
			dispatch(resetCampaignCreation());
			router.push('/campaigns');
		} catch (error) {
			console.error('Save draft error:', error);
			toast.error(getErrorMessage(error, 'Failed to save draft'));
		} finally {
			setIsSavingDraft(false);
		}
	};

	
	const disableSaveDraft = nameAndTagsOnly || lockAudience
		? !campaignData?.name?.trim()
		: !campaignData?.leadGroupId ||
			!campaignData?.subject?.trim() ||
			!campaignData?.templateId;

	return (
		<div className='flex flex-wrap items-center gap-3'>
			<Button
				onClick={handleSendNow}
				isLoading={isSending}
				loadingText='Sending...'
				permission={PERMISSIONS.campaign.launch}
				className='flex py-2.5 px-4 items-center gap-2 rounded bg-[#0098E8] text-white font-inter text-sm hover:bg-[#0088D8] transition-colors w-auto!'
				disabled={!allFilled || isActionInProgress || nameAndTagsOnly || keepSchedule || lockAudience}
			>
				<Send size={16} />
				Send now
			</Button>
			<Button
				onClick={() => setScheduleModalOpen(true)}
				isLoading={isScheduling}
				loadingText='Scheduling...'
				variant='outline'
				permission={PERMISSIONS.campaign.launch}
				className='flex py-2.5 px-4 items-center gap-2 rounded border border-[#DFE1E7] text-[#1B1B1B] font-inter text-sm hover:bg-[#F8FAFB] transition-colors w-auto!'
				disabled={!allFilled || isActionInProgress || nameAndTagsOnly}
			>
				<Calendar size={16} />
				Schedule for later
			</Button>
			<Button
				onClick={handleSaveDraft}
				isLoading={isSavingDraft}
				loadingText='Saving...'
				variant='outline'
				permission={PERMISSIONS.campaign.create}
				className='flex py-2.5 px-4 items-center gap-2 rounded border border-[#DFE1E7] text-[#1B1B1B] font-inter text-sm hover:bg-[#F8FAFB] transition-colors w-auto!'
				disabled={disableSaveDraft || isActionInProgress}
			>
				<Save size={16} />
				{nameAndTagsOnly || lockAudience ? 'Save changes' : isEdit || createdCampaignId ? 'Update Draft' : 'Save as Draft'}
			</Button>

			<ScheduleModal
				isOpen={scheduleModalOpen}
				onClose={() => setScheduleModalOpen(false)}
				onSchedule={handleScheduleLater}
				isScheduling={isScheduling}
			/>
		</div>
	);
}
