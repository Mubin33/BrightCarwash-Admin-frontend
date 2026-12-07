// @vitest-environment jsdom
// TD-A1 (#230) / A-5: these tests drive the real StepTwoActions component. A failed launch after the
// campaign was created must be retried on the SAME campaign id, and a second click while an action is in
// flight must be ignored.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';

const h = vi.hoisted(() => ({
  create: vi.fn(),
  update: vi.fn(),
  launch: vi.fn(),
  push: vi.fn(),
  dispatch: vi.fn(),
  token: { value: 'tok' as string | null },
  permissions: { value: true },
  toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}));

vi.mock('@/hooks/usePermission', () => ({ usePermission: () => h.permissions.value }));
vi.mock('react-redux', () => ({ useDispatch: () => h.dispatch }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: h.push }),
  useSearchParams: () => new URLSearchParams(''),
}));
vi.mock('react-toastify', () => ({ toast: h.toast }));
vi.mock('@/hooks/useCampaignActions', () => ({ useCampaignActions: () => ({ handleStatusAction: vi.fn() }) }));
vi.mock('@/lib/auth-client', () => ({ getAccessToken: () => h.token.value }));
vi.mock('@/services/campaign.api', () => ({
  useCreateCampaignMutation: () => [h.create],
  useLaunchCampaignMutation: () => [h.launch],
  useUpdateCampaignMutation: () => [h.update],
}));
vi.mock('@/components/pages/campaigns/create/modals/ScheduleModal', () => ({
  ScheduleModal: ({ isOpen, onSchedule }: { isOpen: boolean; onSchedule: (at: string) => void }) =>
    isOpen ? <button onClick={() => onSchedule('2031-01-02T15:00:00.000Z')}>pick time</button> : null,
}));

import { StepTwoActions } from './StepTwoActions';

const data = { name: 'Fall promo', tags: ['a'], subject: 'S', templateId: 't1', leadGroupId: 'g1' };
const button = (label: string) => screen.getByText(label).closest('button') as HTMLButtonElement;
const ok = (value: unknown = {}) => ({ unwrap: () => Promise.resolve(value) });
const fail = (message: string) => ({ unwrap: () => Promise.reject(new Error(message)) });

beforeEach(() => {
  vi.clearAllMocks();
  h.token.value = 'tok';
  h.permissions.value = true;
  vi.spyOn(console, 'error').mockImplementation(() => {});
  h.create.mockReturnValue(ok({ id: 'campaign_created_999' }));
  h.update.mockReturnValue(ok());
  h.launch.mockReturnValue(ok());
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('StepTwoActions: retry after a failed launch (A-5)', () => {
  it('Send now: a retry updates and relaunches the same campaign and does not create a second one', async () => {
    h.launch.mockReturnValueOnce(fail('Launch failed: Brevo unavailable')).mockReturnValue(ok());
    render(<StepTwoActions allFilled campaignData={data} />);

    fireEvent.click(button('Send now'));
    await waitFor(() => expect(h.toast.error).toHaveBeenCalledWith('Launch failed: Brevo unavailable'));
    expect(h.create).toHaveBeenCalledTimes(1);
    expect(h.launch).toHaveBeenCalledWith('campaign_created_999');
    expect(h.push).not.toHaveBeenCalled();

    await waitFor(() => expect(button('Send now').disabled).toBe(false));
    fireEvent.click(button('Send now'));
    await waitFor(() => expect(h.push).toHaveBeenCalledWith('/campaigns'));

    expect(h.create).toHaveBeenCalledTimes(1);
    expect(h.update).toHaveBeenCalledTimes(1);
    expect(h.update).toHaveBeenCalledWith({
      id: 'campaign_created_999',
      data: { ...data, scheduledAt: null },
    });
    expect(h.launch).toHaveBeenCalledTimes(2);
    expect(h.launch).toHaveBeenLastCalledWith('campaign_created_999');
    expect(h.toast.success).toHaveBeenCalledWith('Campaign sent successfully!');
  });

  it('Schedule for later: a retry reuses the created campaign id with the chosen time', async () => {
    h.create.mockReturnValue(ok({ id: 'campaign_sched_111' }));
    h.launch.mockReturnValueOnce(fail('Scheduler connection error')).mockReturnValue(ok());
    render(<StepTwoActions allFilled campaignData={data} />);

    fireEvent.click(button('Schedule for later'));
    fireEvent.click(screen.getByText('pick time'));
    await waitFor(() => expect(h.toast.error).toHaveBeenCalledWith('Scheduler connection error'));
    expect(h.create).toHaveBeenCalledTimes(1);
    expect(h.create).toHaveBeenCalledWith({ ...data, scheduledAt: '2031-01-02T15:00:00.000Z' });

    await waitFor(() => expect(button('Schedule for later').disabled).toBe(false));
    fireEvent.click(button('Schedule for later'));
    fireEvent.click(screen.getByText('pick time'));
    await waitFor(() => expect(h.push).toHaveBeenCalledWith('/campaigns'));

    expect(h.create).toHaveBeenCalledTimes(1);
    expect(h.update).toHaveBeenCalledWith({
      id: 'campaign_sched_111',
      data: { ...data, scheduledAt: '2031-01-02T15:00:00.000Z' },
    });
    expect(h.launch).toHaveBeenLastCalledWith('campaign_sched_111');
  });
});

describe('StepTwoActions: in-flight blocking (A-5)', () => {
  it('disables every action and ignores a second click while Send now is running', async () => {
    let finishCreate: (value: unknown) => void = () => {};
    h.create.mockReturnValue({ unwrap: () => new Promise((resolve) => { finishCreate = resolve; }) });
    render(<StepTwoActions allFilled campaignData={data} />);

    fireEvent.click(button('Send now'));
    await waitFor(() => expect(screen.getByText('Sending...')).toBeTruthy());
    expect(button('Sending...').disabled).toBe(true);
    expect(button('Schedule for later').disabled).toBe(true);
    expect(button('Save as Draft').disabled).toBe(true);

    fireEvent.click(button('Sending...'));
    fireEvent.click(button('Save as Draft'));
    expect(h.create).toHaveBeenCalledTimes(1);

    finishCreate({ id: 'slow_campaign_1' });
    await waitFor(() => expect(h.push).toHaveBeenCalledWith('/campaigns'));
    expect(h.create).toHaveBeenCalledTimes(1);
    expect(h.launch).toHaveBeenCalledTimes(1);
    expect(h.launch).toHaveBeenCalledWith('slow_campaign_1');
  });
});

describe('StepTwoActions: guards and permissions', () => {
  it('hides Send now and Schedule for later without campaign:launch', () => {
    h.permissions.value = false;
    render(<StepTwoActions allFilled campaignData={data} />);
    expect(screen.queryByText('Send now')).toBeNull();
    expect(screen.queryByText('Schedule for later')).toBeNull();
  });

  it('redirects to login and creates nothing when there is no access token', async () => {
    h.token.value = null;
    render(<StepTwoActions allFilled campaignData={data} />);
    fireEvent.click(button('Send now'));
    await waitFor(() => expect(h.push).toHaveBeenCalledWith('/login'));
    expect(h.create).not.toHaveBeenCalled();
  });
});
