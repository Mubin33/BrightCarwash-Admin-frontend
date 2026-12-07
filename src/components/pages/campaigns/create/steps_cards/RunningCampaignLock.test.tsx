// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';

const h = vi.hoisted(() => ({
  update: vi.fn(),
  push: vi.fn(),
}));

vi.mock('@/hooks/usePermission', () => ({ usePermission: () => true }));
vi.mock('react-redux', () => ({ useDispatch: () => vi.fn() }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: h.push }),
  useSearchParams: () => new URLSearchParams('edit=true&id=cmp_1'),
}));
vi.mock('react-toastify', () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }));
vi.mock('@/hooks/useCampaignActions', () => ({ useCampaignActions: () => ({ handleStatusAction: vi.fn() }) }));
vi.mock('@/lib/auth-client', () => ({ getAccessToken: () => 'tok' }));
vi.mock('@/services/campaign.api', () => ({
  useCreateCampaignMutation: () => [vi.fn()],
  useLaunchCampaignMutation: () => [vi.fn()],
  useUpdateCampaignMutation: () => [h.update],
}));
vi.mock('@/components/pages/campaigns/create/modals/ScheduleModal', () => ({ ScheduleModal: () => null }));
vi.mock('@/components/pages/campaigns/create/modals/SubjectModal', () => ({ SubjectModal: () => null }));
vi.mock('@/components/pages/campaigns/create/modals/RecipientsModal', () => ({ RecipientsModal: () => null }));

import { StepTwoActions } from './StepTwoActions';
import { StepTwoCards } from './StepTwoCards';
import { StepTwoTemplate } from '@/components/pages/campaigns/create/steps/StepTwoTemplate';

const data = { name: 'Renamed', tags: ['a', 'b'], subject: 'S', templateId: 't1', leadGroupId: 'g1' };

beforeEach(() => {
  vi.clearAllMocks();
  h.update.mockReturnValue({ unwrap: () => Promise.resolve({}) });
});
afterEach(() => cleanup());

describe('running campaign edit: name and tags only', () => {
  it('sends only name and tags and disables Send now and Schedule', async () => {
    render(<StepTwoActions allFilled campaignData={data} nameAndTagsOnly />);
    expect((screen.getByText('Send now').closest('button') as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByText('Schedule for later').closest('button') as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByText('Save changes'));
    await waitFor(() => expect(h.update).toHaveBeenCalledTimes(1));
    expect(h.update).toHaveBeenCalledWith({ id: 'cmp_1', data: { name: 'Renamed', tags: ['a', 'b'] } });
  });

  it('can save with only a name when recipients, subject and design are empty', () => {
    render(<StepTwoActions allFilled={false} campaignData={{ ...data, subject: '', templateId: '', leadGroupId: null }} nameAndTagsOnly />);
    expect((screen.getByText('Save changes').closest('button') as HTMLButtonElement).disabled).toBe(false);
  });

  it('keeps the full payload for a non running edit', async () => {
    render(<StepTwoActions allFilled campaignData={data} />);
    fireEvent.click(screen.getByText('Update Draft'));
    await waitFor(() => expect(h.update).toHaveBeenCalledTimes(1));
    expect(h.update.mock.calls[0][0].data).toMatchObject({ subject: 'S', templateId: 't1', leadGroupId: 'g1', scheduledAt: null });
  });

  it('disables the recipients, subject and design cards when locked', () => {
    render(<StepTwoCards filled={{ recipients: true, subject: true, design: true }} onToggle={vi.fn()} campaignName="x" locked />);
    const buttons = screen.getAllByRole('button') as HTMLButtonElement[];
    expect(buttons).toHaveLength(3);
    expect(buttons.every((b) => b.disabled)).toBe(true);
  });

  it('leaves the cards enabled when not locked', () => {
    render(<StepTwoCards filled={{ recipients: false, subject: false, design: false }} onToggle={vi.fn()} campaignName="x" />);
    expect((screen.getAllByRole('button') as HTMLButtonElement[]).every((b) => !b.disabled)).toBe(true);
  });

  it('shows the hint only for a running campaign', () => {
    const props = { campaignName: 'x', setCampaignName: vi.fn(), onBack: vi.fn(), onNextStep: vi.fn() };
    const { rerender } = render(<StepTwoTemplate {...props} nameAndTagsOnly />);
    expect(screen.getByRole('note').textContent).toMatch(/only its name and tags/);
    rerender(<StepTwoTemplate {...props} />);
    expect(screen.queryByRole('note')).toBeNull();
  });
});
