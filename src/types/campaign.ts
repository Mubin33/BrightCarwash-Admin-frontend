export type CampaignType = "All Campaign" | "E-mail Template";
/** Mirrors the backend Prisma enum CampaignStatus (no ACTIVE). DELETE_BLOCKED: Brevo refused the delete, the campaign is kept and retried. DELETED: hidden by the server (N-66), never shown. */
export type CampaignStatus = "DRAFT" | "SCHEDULED" | "RUNNING" | "COMPLETED" | "FAILED" | "SUSPENDED" | "DELETE_BLOCKED" | "DELETED";
export type CampaignChannelType = "EMAIL" | "SMS" | "PUSH";


export const TYPE_FILTERS: CampaignType[] = ["All Campaign", "E-mail Template"];
export const STATUS_FILTERS: CampaignStatus[] = ["COMPLETED", "DRAFT", "FAILED", "RUNNING", "SCHEDULED", "SUSPENDED", "DELETE_BLOCKED"];


export const CHANNEL_TO_TYPE: Record<CampaignChannelType, "E-mail Template"> = {
	EMAIL: "E-mail Template",
	SMS: "E-mail Template",
	PUSH: "E-mail Template",
};

export interface CampaignAnalytics {
	PENDING: number;
	SENT: number;
	DELIVERED: number;
	OPENED: number;
	CLICKED: number;
	BOUNCED: number;
	FAILED: number;
}

export interface CampaignEmailConfig {
	subject: string;
	senderName?: string;
	senderEmail: string;
	leadGroup: {
		id?: string;
		name: string;
	};
	leadGroupId?: string | null;
	templateId?: string | null;
	htmlContent?: string;
	/** Launch progress on the server; CREATING and LAUNCHING lock subject, template and group (N-46). */
	provisioningState?: string;
}


export interface Campaign {
	id: string;
	name: string;
	tags: string[];
	status: CampaignStatus;
	channelType: CampaignChannelType;
	scheduledAt: string | null;
	emailConfig: CampaignEmailConfig;
	templateId?: string | null;
	analytics: CampaignAnalytics;
	createdAt: string;
	updatedAt: string;
}

export interface CreateCampaignRequest {
	name: string;
	tags: string[];
	subject: string;
	templateId?: string;
	senderName?: string;
	senderEmail?: string;
	leadGroupId: string;
	scheduledAt?: string | null;
}

export type UpdateCampaignRequest = Partial<CreateCampaignRequest>;

export interface CampaignListResponse {
	success: boolean;
	message: string;
	data: {
		campaigns: Campaign[];
		meta: {
			totalItems: number;
			itemCount: number;
			itemsPerPage: number;
			totalPages: number;
			currentPage: number;
			hasNextPage: boolean;
			hasPreviousPage: boolean;
		};
	};
}

export type CampaignListMeta = CampaignListResponse["data"]["meta"];

/** What the campaign list asks for. Paging, search and status are applied by the server. */
export interface CampaignListQuery {
	page: number;
	limit?: number;
	search?: string;
	status?: string;
}

/** Query parameters sent to GET /admin/campaigns/campaigns (CampaignPaginationQueryDto). */
export interface CampaignListParams {
	page: number;
	limit: number;
	search?: string;
	status?: string;
}

export interface CampaignListResult {
	campaigns: Campaign[];
	meta: CampaignListMeta;
}

export interface CampaignResponse {
	success: boolean;
	message: string;
	data: Campaign;
}

export interface LeadGroup {
	id: string;
	name: string;
	description: string | null;
	brevoListId: number | null;
	createdAt: string;
	updatedAt: string;
	_count?: {
		leads: number;
	};
}

export interface LeadGroupsListResponse {
	success: boolean;
	message: string;
	data: {
		groups: LeadGroup[];
		meta: {
			totalItems: number;
			itemCount: number;
			itemsPerPage: number;
			totalPages: number;
			currentPage: number;
			hasNextPage: boolean;
			hasPreviousPage: boolean;
		};
	};
}