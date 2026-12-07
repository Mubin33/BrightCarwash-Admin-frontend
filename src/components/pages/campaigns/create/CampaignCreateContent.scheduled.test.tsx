// @vitest-environment jsdom
// A-23 (#214): the edit wizard hands a SCHEDULED campaign to step two, so Save keeps its send time.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, cleanup } from '@testing-library/react';

const h = vi.hoisted(() => ({
  campaign: null as Record<string, unknown> | null,
  stepTwoProps: vi.fn(),
}));

vi.mock('react-redux', () => ({ useDispatch: () => vi.fn() }));
vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams('edit=true&id=cmp_1&step=2'),
}));
vi.mock('@/lib/api-fetch', () => ({ apiFetch: vi.fn() }));
vi.mock('@/hooks/useCampaignCreation', () => ({
  useCampaignCreation: () => ({ campaignName: 'x', tags: [], tagInput: '', filled: {}, selectedTemplateName: 'T' }),
}));
vi.mock('@/services/campaign.api', () => ({
  useGetCampaignByIdQuery: () => ({ data: h.campaign, isLoading: false }),
}));
vi.mock('@/services/template.api', () => ({
  useGetTemplateByIdQuery: () => ({ data: undefined, isLoading: false }),
}));
vi.mock('./components/CampaignBreadcrumb', () => ({ CampaignBreadcrumb: () => null }));
vi.mock('./steps/StepOneDetails', () => ({ StepOneDetails: () => null }));
vi.mock('./steps/StepThreeDesign', () => ({ StepThreeDesign: () => null }));
vi.mock('./steps/StepTwoTemplate', () => ({
  StepTwoTemplate: (props: Record<string, unknown>) => {
    h.stepTwoProps(props);
    return null;
  },
}));

import { CampaignCreateContent } from './CampaignCreateContent';

const lastProps = () => h.stepTwoProps.mock.calls.at(-1)?.[0] as Record<string, unknown>;

beforeEach(() => vi.clearAllMocks());
afterEach(() => cleanup());

describe('A-23: edit wizard and scheduled campaigns', () => {
  it('passes a SCHEDULED campaign to step two', () => {
    h.campaign = { id: 'cmp_1', name: 'Fall', status: 'SCHEDULED', scheduledAt: '2030-12-01T15:00:00.000Z' };
    render(<CampaignCreateContent />);
    expect(lastProps().scheduledCampaign).toBe(h.campaign);
    expect(lastProps().nameAndTagsOnly).toBe(false);
  });

  it('passes no scheduled campaign for a draft or a running campaign', () => {
    h.campaign = { id: 'cmp_1', name: 'Fall', status: 'DRAFT', scheduledAt: null };
    const { unmount } = render(<CampaignCreateContent />);
    expect(lastProps().scheduledCampaign).toBeNull();
    unmount();
    h.campaign = { id: 'cmp_1', name: 'Fall', status: 'RUNNING', scheduledAt: null };
    render(<CampaignCreateContent />);
    expect(lastProps().scheduledCampaign).toBeNull();
    expect(lastProps().nameAndTagsOnly).toBe(true);
  });
});

describe('N-46: edit wizard locks audience and content', () => {
  it.each(['CREATING', 'LAUNCHING'])('locks them while provisioning is %s', (state) => {
    h.campaign = { id: 'cmp_1', name: 'Fall', status: 'DRAFT', scheduledAt: null, emailConfig: { provisioningState: state } };
    render(<CampaignCreateContent />);
    expect(lastProps().audienceLocked).toBe(true);
  });

  it('locks them for a scheduled campaign and not for a draft or a new campaign', () => {
    h.campaign = { id: 'cmp_1', name: 'Fall', status: 'SCHEDULED', scheduledAt: null };
    const { unmount } = render(<CampaignCreateContent />);
    expect(lastProps().audienceLocked).toBe(true);
    unmount();
    h.campaign = { id: 'cmp_1', name: 'Fall', status: 'DRAFT', scheduledAt: null, emailConfig: { provisioningState: 'IDLE' } };
    render(<CampaignCreateContent />);
    expect(lastProps().audienceLocked).toBe(false);
  });
});
