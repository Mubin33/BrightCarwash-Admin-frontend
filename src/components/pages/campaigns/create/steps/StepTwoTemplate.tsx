'use client';

import { StepTwoHeader } from "@/components/pages/campaigns/create/steps_cards/StepTwoHeader";
import { StepTwoCards } from "@/components/pages/campaigns/create/steps_cards/StepTwoCards";
import { StepTwoActions } from "@/components/pages/campaigns/create/steps_cards/StepTwoActions";
import { ScheduledCampaignNotice } from "@/components/pages/campaigns/create/steps_cards/ScheduledCampaignNotice";
import type { Campaign } from "@/types/campaign";
import { useStepTwoState } from "@/hooks/useStepTwoState";

interface StepTwoTemplateProps {
	campaignName: string;
	setCampaignName: (v: string) => void;
	onBack: () => void;
	onNextStep: () => void;
	designFilled?: boolean;
	selectedTemplateName?: string;
	templateId?: string | null;
	onDesignClick?: () => void;
	selectedGroupId?: string | null;
	selectedGroupName?: string | null;
	onRecipientsSave?: (groupId: string, groupName: string) => void;
	subject?: string;
	previewText?: string;
	filled?: { recipients: boolean; subject: boolean; design: boolean };
	onSubjectSave?: (subject: string, preview: string) => void;
	tags?: string[];
	nameAndTagsOnly?: boolean;
	/** The campaign being edited, when it is SCHEDULED: Save keeps its send time and Suspend is offered. */
	scheduledCampaign?: Campaign | null;
	/** Subject, template and group cannot be changed (scheduled, or a launch is being set up; backend N-46). */
	audienceLocked?: boolean;
}

export function StepTwoTemplate({
	campaignName,
	setCampaignName,
	onBack,
	selectedTemplateName = '',
	templateId,
	onDesignClick,
	selectedGroupId,
	selectedGroupName,
	onRecipientsSave,
	subject = "",
	previewText = "",
	filled: initialFilled,
	onSubjectSave,
	tags = [],
	nameAndTagsOnly = false,
	scheduledCampaign = null,
	audienceLocked = false,
}: StepTwoTemplateProps) {
	const { filled, toggleFilled, allFilled } = useStepTwoState({
		designFilled: initialFilled?.design || false,
		initialFilled,
	});

	const handleRecipientsSave = (groupId: string, groupName: string) => {
		if (onRecipientsSave) {
			onRecipientsSave(groupId, groupName);
		}
		if (!filled.recipients) {
			toggleFilled("recipients");
		}
	};

	const handleSubjectSave = (subj: string, preview: string) => {
		if (onSubjectSave) {
			onSubjectSave(subj, preview);
		}
		if (!filled.subject) {
			toggleFilled("subject");
		}
	};

	const campaignData = {
		name: campaignName,
		tags: tags,
		subject: subject,
		templateId: templateId || "",
		leadGroupId: selectedGroupId,
	};

	return (
		<div className="flex flex-col justify-end items-start gap-6 self-stretch">
			<div className="flex flex-wrap justify-between items-center gap-3 self-stretch">
				<StepTwoHeader
					campaignName={campaignName}
					setCampaignName={setCampaignName}
					onBack={onBack}
				/>
				<StepTwoActions
					allFilled={allFilled}
					campaignData={campaignData}
					nameAndTagsOnly={nameAndTagsOnly}
					isScheduled={Boolean(scheduledCampaign)}
					audienceLocked={audienceLocked}
				/>
			</div>
			{nameAndTagsOnly && (
				<p role="note" className="text-sm text-muted">
					This campaign is running, so only its name and tags can be changed. Recipients, subject and design are locked.
				</p>
			)}
			{(scheduledCampaign || audienceLocked) && !nameAndTagsOnly && (
				<p role="note" className="text-sm text-muted">
					{scheduledCampaign
						? "Recipients, subject and design cannot be changed while the campaign is scheduled. Suspend it first to change them. Name, tags and the send time stay editable."
						: "A launch of this campaign is still being set up, so recipients, subject and design cannot be changed now. Try again once it has finished."}
				</p>
			)}
			{scheduledCampaign && !nameAndTagsOnly && <ScheduledCampaignNotice campaign={scheduledCampaign} />}
			<StepTwoCards
				locked={nameAndTagsOnly || audienceLocked || Boolean(scheduledCampaign)}
				filled={filled}
				onToggle={toggleFilled}
				campaignName={campaignName}
				selectedTemplateName={selectedTemplateName}
				onDesignClick={onDesignClick}
				selectedGroupId={selectedGroupId}
				selectedGroupName={selectedGroupName}
				onRecipientsSave={handleRecipientsSave}
				subject={subject}
				previewText={previewText}
				onSubjectSave={handleSubjectSave}
			/>
		</div>
	);
}