// @vitest-environment jsdom
// N-46 (backend #150): a SCHEDULED campaign, or one whose launch is being set up (provisioning CREATING or
// LAUNCHING), refuses subject, template and group edits with 400. Name, tags and schedule stay editable.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import type { Campaign } from '@/types/campaign';

const h = vi.hoisted(() => ({
  update: vi.fn(),
  launch: vi.fn(),
  push: vi.fn(),
  toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
  campaign: null as Record<string, unknown> | null,
  stepTwoProps: vi.fn(),
  statusAction: vi.fn(),
}));

vi.mock('@/hooks/usePermission', () => ({ usePermission: () => true }));
vi.mock('react-redux', () => ({ useDispatch: () => vi.fn() }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: h.push }),
  useSearchParams: () => new URLSearchParams('edit=true&id=cmp_1'),
}));
vi.mock('react-toastify', () => ({ toast: h.toast }));
vi.mock('@/lib/auth-client', () => ({ getAccessToken: () => 'tok' }));
vi.mock('@/services/campaign.api', () => ({
  useCreateCampaignMutation: () => [vi.fn()],
  useLaunchCampaignMutation: () => [h.launch],
  useUpdateCampaignMutation: () => [h.update],
  useGetCampaignByIdQuery: () => ({ data: h.campaign, isLoading: false }),
}));
vi.mock('@/hooks/useCampaignActions', () => ({ useCampaignActions: () => ({ handleStatusAction: h.statusAction }) }));
vi.mock('@/components/pages/campaigns/create/modals/ScheduleModal', () => ({
  ScheduleModal: ({ isOpen, onSchedule }: { isOpen: boolean; onSchedule: (at: string) => void }) =>
    isOpen ? <button onClick={() => onSchedule('2031-01-02T15:00:00.000Z')}>pick time</button> : null,
}));
vi.mock('@/components/pages/campaigns/create/modals/SubjectModal', () => ({ SubjectModal: () => null }));
vi.mock('@/components/pages/campaigns/create/modals/RecipientsModal', () => ({ RecipientsModal: () => null }));
vi.mock('@/hooks/useCampaignCreation', () => ({
  useCampaignCreation: () => ({ campaignName: 'x', tags: [], tagInput: '', filled: {}, selectedTemplateName: 'T' }),
}));
vi.mock('@/lib/api-fetch', () => ({ apiFetch: vi.fn() }));
vi.mock('@/services/template.api', () => ({ useGetTemplateByIdQuery: () => ({ data: undefined, isLoading: false }) }));
vi.mock('./../components/CampaignBreadcrumb', () => ({ CampaignBreadcrumb: () => null }));
vi.mock('./../steps/StepOneDetails', () => ({ StepOneDetails: () => null }));
vi.mock('./../steps/StepThreeDesign', () => ({ StepThreeDesign: () => null }));

import { StepTwoActions } from './StepTwoActions';
import { StepTwoTemplate } from '@/components/pages/campaigns/create/steps/StepTwoTemplate';

const data = { name: 'Fall promo', tags: ['a'], subject: 'S', templateId: 't1', leadGroupId: 'g1' };
const button = (label: string) => screen.getByText(label).closest('button') as HTMLButtonElement;

beforeEach(() => {
  vi.clearAllMocks();
  h.update.mockReturnValue({ unwrap: () => Promise.resolve({}) });
  h.launch.mockReturnValue({ unwrap: () => Promise.resolve({}) });
});
afterEach(() => cleanup());

describe('N-46: save on a scheduled campaign sends only the editable fields', () => {
  it('Save sends name and tags, no subject, template, group or schedule (A-23 still holds)', async () => {
    render(<StepTwoActions allFilled campaignData={data} isScheduled />);
    fireEvent.click(button('Save changes'));
    await waitFor(() => expect(h.update).toHaveBeenCalledTimes(1));
    const sent = h.update.mock.calls[0][0].data;
    expect(sent).toEqual({ name: 'Fall promo', tags: ['a'] });
    expect('scheduledAt' in sent).toBe(false);
  });

  it('Schedule for later on a scheduled campaign restarts it with the new time and sends no field edits', async () => {
    h.statusAction.mockResolvedValue(true);
    render(<StepTwoActions allFilled campaignData={data} isScheduled />);
    fireEvent.click(button('Schedule for later'));
    fireEvent.click(screen.getByText('pick time'));
    await waitFor(() => expect(h.statusAction).toHaveBeenCalledTimes(1));
    expect(h.statusAction.mock.calls[0][1]).toBe('RESTART');
    expect(h.statusAction.mock.calls[0][2]).toBe('2031-01-02T15:00:00.000Z');
    expect(h.update).not.toHaveBeenCalled();
  });

  it('a launch being set up locks the same fields and Send now', async () => {
    render(<StepTwoActions allFilled campaignData={data} audienceLocked />);
    expect(button('Send now').disabled).toBe(true);
    fireEvent.click(button('Save changes'));
    await waitFor(() => expect(h.update).toHaveBeenCalledTimes(1));
    expect(h.update.mock.calls[0][0].data).toEqual({ name: 'Fall promo', tags: ['a'] });
  });

  it('shows the server message when the backend still refuses with 400', async () => {
    h.update.mockReturnValue({
      unwrap: () => Promise.reject({ status: 400, data: 'Campaign is scheduled in Brevo. Audience and content cannot be changed.' }),
    });
    render(<StepTwoActions allFilled campaignData={data} isScheduled />);
    fireEvent.click(button('Save changes'));
    await waitFor(() => expect(h.toast.error).toHaveBeenCalledWith(expect.stringContaining('scheduled in Brevo')));
  });
});

describe('N-46: the wizard explains and disables the locked fields', () => {
  const props = { campaignName: 'x', setCampaignName: vi.fn(), onBack: vi.fn(), onNextStep: vi.fn() };
  it('disables recipients, subject and design for a scheduled campaign and says why', () => {
    render(<StepTwoTemplate {...props} scheduledCampaign={{ id: 'cmp_1', status: 'SCHEDULED', scheduledAt: null } as Campaign} />);
    expect((button('Add Recipients')).disabled).toBe(true);
    expect((button('Add Subject')).disabled).toBe(true);
    expect((button('Start designing')).disabled).toBe(true);
    expect(screen.getByText(/Recipients, subject and design cannot be changed while the campaign is scheduled/)).toBeTruthy();
  });

  it('disables them while a launch is being set up', () => {
    render(<StepTwoTemplate {...props} audienceLocked />);
    expect(button('Add Subject').disabled).toBe(true);
    expect(screen.getByText(/launch of this campaign is still being set up/)).toBeTruthy();
  });

  it('leaves a draft editable', () => {
    render(<StepTwoTemplate {...props} />);
    expect(button('Add Subject').disabled).toBe(false);
  });
});
