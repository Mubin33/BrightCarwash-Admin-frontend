import { describe, it, expect, vi } from 'vitest';
import { configureStore } from '@reduxjs/toolkit';
import { activityLogApi } from './activity-log.api';
import { chatboxApis } from './ai-Chatbox.api';
import { aiCampaignApi } from './ai-campaign.api';
import { businessHoursApi } from './businessHours.api';
import { campaignApi } from './campaign.api';
import { categoryApi } from './category.api';
import { dashboardApi } from './dashboard.api';
import { emailListApi } from './email-list.api';
import { faqApi } from './faq.api';
import { galleryApi } from './gallery.api';
import { heroApi } from './hero.api';
import { knowledgeApi } from './knowledge.api';
import { leadsApi } from './leads.api';
import { newsApi } from './news.api';
import { notificationApi } from './notification.api';
import { paymentApi } from './payment.api';
import { queriesApi } from './queries.api';
import { reportsApi } from './reports.api';
import { settingsApi } from './settings.api';
import { teamApi } from './team.api';
import { templateApi } from './template.api';
import { testimonialApi } from './testimonial.api';
import { washWithPurposeApi } from './washWithPurpose.api';

vi.mock('@/lib/axios-instance', () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn(), request: vi.fn() },
}));
vi.mock('@/lib/api-fetch', () => ({ fetchFromBackend: vi.fn(), apiFetch: vi.fn() }));

/* eslint-disable @typescript-eslint/no-explicit-any */
const apis: [string, any][] = [
  ['activityLogApi', activityLogApi],
  ['chatboxApis', chatboxApis],
  ['aiCampaignApi', aiCampaignApi],
  ['businessHoursApi', businessHoursApi],
  ['campaignApi', campaignApi],
  ['categoryApi', categoryApi],
  ['dashboardApi', dashboardApi],
  ['emailListApi', emailListApi],
  ['faqApi', faqApi],
  ['galleryApi', galleryApi],
  ['heroApi', heroApi],
  ['knowledgeApi', knowledgeApi],
  ['leadsApi', leadsApi],
  ['newsApi', newsApi],
  ['notificationApi', notificationApi],
  ['paymentApi', paymentApi],
  ['queriesApi', queriesApi],
  ['reportsApi', reportsApi],
  ['settingsApi', settingsApi],
  ['teamApi', teamApi],
  ['templateApi', templateApi],
  ['testimonialApi', testimonialApi],
  ['washWithPurposeApi', washWithPurposeApi],
];

describe('RTK Query api slices: default baseQuery stub', () => {
  it.each(apis)('%s: a plain `query` endpoint goes through the stub baseQuery and resolves with null data (no network)', async (_name, api) => {
    const injected = api.injectEndpoints({
      overrideExisting: false,
      endpoints: (b: any) => ({
        __probe: b.query({ query: () => '/should-not-hit-network' }),
      }),
    });
    const store = configureStore({
      reducer: { [injected.reducerPath]: injected.reducer },
      middleware: (g) => g({ serializableCheck: false }).concat(injected.middleware),
    });
    const res: any = await store.dispatch(injected.endpoints.__probe.initiate(undefined) as any);
    expect(res.error).toBeUndefined();
    expect(res.data).toBeNull();
    expect(res.status).toBe('fulfilled');
  });
});
