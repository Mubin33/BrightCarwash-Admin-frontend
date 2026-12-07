import { configureStore, type Dispatch, type Middleware } from "@reduxjs/toolkit";
import { TypedUseSelectorHook, useDispatch, useSelector } from "react-redux";
import { dashboardApi } from "@/services/dashboard.api";
import { leadsApi } from "@/services/leads.api";
import authReducer from "@/store/slices/authSlice";
import { paymentApi } from "@/services/payment.api";
import { campaignApi } from "@/services/campaign.api";
import { teamApi } from "@/services/team.api";
import { templateApi } from "@/services/template.api";
import { activityLogApi } from "@/services/activity-log.api";
import campaignCreationReducer, {
  resetCampaignCreation,
} from "@/store/slices/campaignCreationSlice";
import { reportsApi } from "@/services/reports.api";
import { faqApi } from "@/services/faq.api";
import { galleryApi } from "@/services/gallery.api";
import { newsApi } from "@/services/news.api";
import { categoryApi } from "@/services/category.api";
import { testimonialApi } from "@/services/testimonial.api";
import { heroApi } from "@/services/hero.api";
import { washWithPurposeApi } from "@/services/washWithPurpose.api";
import { businessHoursApi } from "@/services/businessHours.api";
import { emailListApi } from "@/services/email-list.api";
import { settingsApi } from "@/services/settings.api";
import { notificationApi } from "@/services/notification.api";
import { queriesApi } from "@/services/queries.api";
import { chatboxApis } from "@/services/ai-Chatbox.api";
import { knowledgeApi } from "@/services/knowledge.api";
import { aiCampaignApi } from "@/services/ai-campaign.api";
import { setOnSessionExpired } from "@/lib/token-refresh";

export const allApis = [
  dashboardApi,
  leadsApi,
  paymentApi,
  campaignApi,
  teamApi,
  templateApi,
  activityLogApi,
  reportsApi,
  faqApi,
  galleryApi,
  newsApi,
  categoryApi,
  testimonialApi,
  heroApi,
  washWithPurposeApi,
  businessHoursApi,
  emailListApi,
  settingsApi,
  notificationApi,
  queriesApi,
  chatboxApis,
  knowledgeApi,
  aiCampaignApi,
] as const;


// AU11 / A-14: Cross-feature cache invalidation
/** Caches built from lead data: dashboard metrics, reports and the activity log. */
function invalidateLeadDerivedCaches(dispatch: Dispatch): void {
  dispatch(dashboardApi.util.invalidateTags(["DashboardMetrics"]));
  dispatch(reportsApi.util.invalidateTags(["Reports"]));
  dispatch(activityLogApi.util.invalidateTags(["ActivityLogs"]));
}

/**
 * For lead edits made outside leadsApi mutations (the lead-detail page's assign, details and stage
 * helpers, A-32): refetch the lead lists and everything the middleware below refreshes.
 */
export function invalidateLeadCaches(dispatch: Dispatch): void {
  dispatch(leadsApi.util.invalidateTags(["Leads"]));
  invalidateLeadDerivedCaches(dispatch);
}

// When any lead mutation succeeds, invalidate dashboard metrics, reports, and activity log caches
export const crossFeatureCacheMiddleware: Middleware = (storeApi) => (next) => (action: unknown) => {
  const result = next(action);
  const type = (action as { type?: unknown } | null | undefined)?.type;

  if (typeof type === "string" && type.startsWith("leadsApi/executeMutation/fulfilled")) {
    invalidateLeadDerivedCaches(storeApi.dispatch);
  }

  return result;
};

export const store = configureStore({
  reducer: {
    auth: authReducer,
    [dashboardApi.reducerPath]: dashboardApi.reducer,
    [leadsApi.reducerPath]: leadsApi.reducer,
    [paymentApi.reducerPath]: paymentApi.reducer,
    [campaignApi.reducerPath]: campaignApi.reducer,
    [teamApi.reducerPath]: teamApi.reducer,
    [templateApi.reducerPath]: templateApi.reducer,
    [activityLogApi.reducerPath]: activityLogApi.reducer,
    campaignCreation: campaignCreationReducer,
    [reportsApi.reducerPath]: reportsApi.reducer,
    [faqApi.reducerPath]: faqApi.reducer,
    [galleryApi.reducerPath]: galleryApi.reducer,
    [newsApi.reducerPath]: newsApi.reducer,
    [categoryApi.reducerPath]: categoryApi.reducer,
    [testimonialApi.reducerPath]: testimonialApi.reducer,
    [heroApi.reducerPath]: heroApi.reducer,
    [washWithPurposeApi.reducerPath]: washWithPurposeApi.reducer,
    [businessHoursApi.reducerPath]: businessHoursApi.reducer,
    [emailListApi.reducerPath]: emailListApi.reducer,
    [settingsApi.reducerPath]: settingsApi.reducer,
    [notificationApi.reducerPath]: notificationApi.reducer,
    [queriesApi.reducerPath]: queriesApi.reducer,
    [chatboxApis.reducerPath]: chatboxApis.reducer,
    [knowledgeApi.reducerPath]: knowledgeApi.reducer,
    [aiCampaignApi.reducerPath]: aiCampaignApi.reducer,
  },
  middleware: (getDefaultMiddleware) =>
    getDefaultMiddleware().concat(
      crossFeatureCacheMiddleware,
      dashboardApi.middleware,
      leadsApi.middleware,
      paymentApi.middleware,
      campaignApi.middleware,
      teamApi.middleware,
      templateApi.middleware,
      activityLogApi.middleware,
      reportsApi.middleware,
      faqApi.middleware,
      galleryApi.middleware,
      newsApi.middleware,
      categoryApi.middleware,
      testimonialApi.middleware,
      heroApi.middleware,
      washWithPurposeApi.middleware,
      businessHoursApi.middleware,
      emailListApi.middleware,
      settingsApi.middleware,
      notificationApi.middleware,
      queriesApi.middleware,
      chatboxApis.middleware,
      knowledgeApi.middleware,
      aiCampaignApi.middleware,
    ),
});

export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;

export const useAppDispatch: () => AppDispatch = useDispatch;
export const useAppSelector: TypedUseSelectorHook<RootState> = useSelector;

export function resetAllApiCaches(dispatch: AppDispatch): void {
  for (const api of allApis) {
    dispatch(api.util.resetApiState());
  }
  dispatch(resetCampaignCreation());
}

// Automatically register session expiration cache reset handler
setOnSessionExpired(() => {
  resetAllApiCaches(store.dispatch);
});
