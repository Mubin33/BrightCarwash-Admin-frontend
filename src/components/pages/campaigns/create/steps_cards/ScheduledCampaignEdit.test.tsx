// @vitest-environment jsdom
// A-23 (#214): editing a SCHEDULED campaign must not send an empty schedule. The backend clears its own
// send time on scheduledAt: null but leaves Brevo's schedule in place, so the campaign would still go out
// at the original time while the dashboard showed none.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import type { Campaign } from '@/types/campaign';

const h = vi.hoisted(() => ({
  update: vi.fn(),
  launch: vi.fn(),
  push: vi.fn(),
  statusAction: vi.fn(),
  toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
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
}));
vi.mock('@/hooks/useCampaignActions', () => ({
  useCampaignActions: () => ({ handleStatusAction: h.statusAction }),
}));
vi.mock('@/components/pages/campaigns/create/modals/ScheduleModal', () => ({
  ScheduleModal: ({ isOpen, onSchedule }: { isOpen: boolean; onSchedule: (at: string) => void }) =>
    isOpen ? <button onClick={() => onSchedule('2031-01-02T15:00:00.000Z')}>pick time</button> : null,
}));
vi.mock('@/components/pages/campaigns/create/modals/SubjectModal', () => ({ SubjectModal: () => null }));
vi.mock('@/components/pages/campaigns/create/modals/RecipientsModal', () => ({ RecipientsModal: () => null }));

import { StepTwoActions } from './StepTwoActions';
import { ScheduledCampaignNotice } from './ScheduledCampaignNotice';
import { StepTwoTemplate } from '@/components/pages/campaigns/create/steps/StepTwoTemplate';

const data = { name: 'Fall promo', tags: ['a'], subject: 'S', templateId: 't1', leadGroupId: 'g1' };
const scheduledCampaign = {
  id: 'cmp_1',
  name: 'Fall promo',
  status: 'SCHEDULED',
  scheduledAt: '2030-12-01T15:00:00.000Z',
} as Campaign;

const button = (label: string) => screen.getByText(label).closest('button') as HTMLButtonElement;

beforeEach(() => {
  vi.clearAllMocks();
  h.update.mockReturnValue({ unwrap: () => Promise.resolve({}) });
  h.launch.mockReturnValue({ unwrap: () => Promise.resolve({}) });
});
afterEach(() => cleanup());

describe('A-23: editing a scheduled campaign keeps its schedule', () => {
  it('Save sends no schedule field, so neither the dashboard nor Brevo loses the send time', async () => {
    render(<StepTwoActions allFilled campaignData={data} isScheduled />);
    fireEvent.click(button('Save changes'));
    await waitFor(() => expect(h.update).toHaveBeenCalledTimes(1));
    const sent = h.update.mock.calls[0][0];
    expect(sent.id).toBe('cmp_1');
    expect(sent.data).toEqual({ name: 'Fall promo', tags: ['a'] }); // N-46: the server refuses subject, template and group
    expect('scheduledAt' in sent.data).toBe(false);
    expect(h.launch).not.toHaveBeenCalled();
    expect(h.toast.success).toHaveBeenCalledWith('Campaign updated. Its send time is unchanged.');
    expect(h.push).toHaveBeenCalledWith('/campaigns');
  });

  it('disables Send now, which would clear the schedule while Brevo still sends at the old time', () => {
    render(<StepTwoActions allFilled campaignData={data} isScheduled />);
    expect(button('Send now').disabled).toBe(true);
    expect(button('Schedule for later').disabled).toBe(false);
  });

  it('a new time reschedules through the restart action, not update plus launch (the server only launches drafts)', async () => {
    h.statusAction.mockResolvedValue(true);
    render(<StepTwoActions allFilled campaignData={data} isScheduled />);
    fireEvent.click(button('Schedule for later'));
    fireEvent.click(screen.getByText('pick time'));
    await waitFor(() => expect(h.statusAction).toHaveBeenCalledTimes(1));
    expect(h.statusAction).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'cmp_1', name: 'Fall promo' }),
      'RESTART',
      '2031-01-02T15:00:00.000Z'
    );
    expect(h.update).not.toHaveBeenCalled();
    expect(h.launch).not.toHaveBeenCalled();
    await waitFor(() => expect(h.push).toHaveBeenCalledWith('/campaigns'));
  });

  it('stays on the page when the reschedule is refused', async () => {
    h.statusAction.mockResolvedValue(false);
    render(<StepTwoActions allFilled campaignData={data} isScheduled />);
    fireEvent.click(button('Schedule for later'));
    fireEvent.click(screen.getByText('pick time'));
    await waitFor(() => expect(h.statusAction).toHaveBeenCalledTimes(1));
    expect(h.push).not.toHaveBeenCalled();
    expect(button('Schedule for later').disabled).toBe(false);
  });

  it('a draft still schedules with update plus launch', async () => {
    render(<StepTwoActions allFilled campaignData={data} />);
    fireEvent.click(button('Schedule for later'));
    fireEvent.click(screen.getByText('pick time'));
    await waitFor(() => expect(h.launch).toHaveBeenCalledWith('cmp_1'));
    expect(h.update.mock.calls[0][0].data.scheduledAt).toBe('2031-01-02T15:00:00.000Z');
    expect(h.statusAction).not.toHaveBeenCalled();
  });

  it('still clears the schedule when saving a draft that is not scheduled', async () => {
    render(<StepTwoActions allFilled campaignData={data} />);
    fireEvent.click(button('Update Draft'));
    await waitFor(() => expect(h.update).toHaveBeenCalledTimes(1));
    expect(h.update.mock.calls[0][0].data.scheduledAt).toBeNull();
    expect(button('Send now').disabled).toBe(false);
  });

  it('a running campaign keeps the name and tags only save', async () => {
    render(<StepTwoActions allFilled campaignData={data} nameAndTagsOnly isScheduled />);
    fireEvent.click(button('Save changes'));
    await waitFor(() => expect(h.update).toHaveBeenCalledTimes(1));
    expect(h.update.mock.calls[0][0].data).toEqual({ name: 'Fall promo', tags: ['a'] });
    expect(h.toast.success).toHaveBeenCalledWith('Campaign updated!');
  });
});

describe('A-23: the scheduled campaign notice offers Suspend', () => {
  it('shows the send time and suspends through the existing confirmed status action', async () => {
    h.statusAction.mockResolvedValue(true);
    render(<ScheduledCampaignNotice campaign={scheduledCampaign} />);
    expect(screen.getByRole('note').textContent).toMatch(/scheduled to send on/);
    expect(screen.getByRole('note').textContent).toMatch(/2030/);
    fireEvent.click(button('Suspend'));
    await waitFor(() => expect(h.statusAction).toHaveBeenCalledWith(scheduledCampaign, 'SUSPEND'));
    await waitFor(() => expect(h.push).toHaveBeenCalledWith('/campaigns'));
  });

  it('stays on the page when Suspend is cancelled or fails', async () => {
    h.statusAction.mockResolvedValue(false);
    render(<ScheduledCampaignNotice campaign={scheduledCampaign} />);
    fireEvent.click(button('Suspend'));
    await waitFor(() => expect(h.statusAction).toHaveBeenCalledTimes(1));
    expect(h.push).not.toHaveBeenCalled();
    expect(button('Suspend').disabled).toBe(false);
  });

  it('says the send time is unknown when the campaign has none', () => {
    render(<ScheduledCampaignNotice campaign={{ ...scheduledCampaign, scheduledAt: null }} />);
    expect(screen.getByRole('note').textContent).toMatch(/is scheduled\./);
  });

  it('the wizard shows the notice and the keep-schedule save only for a scheduled campaign', () => {
    const props = { campaignName: 'x', setCampaignName: vi.fn(), onBack: vi.fn(), onNextStep: vi.fn() };
    const { rerender } = render(<StepTwoTemplate {...props} scheduledCampaign={scheduledCampaign} />);
    expect(screen.getAllByRole('note').map((n) => n.textContent).join(' ')).toMatch(/scheduled to send on/);
    expect(screen.getByText('Save changes')).toBeTruthy();
    rerender(<StepTwoTemplate {...props} />);
    expect(screen.queryByRole('note')).toBeNull();
    expect(screen.getByText('Update Draft')).toBeTruthy();
  });
});
