// @vitest-environment jsdom
// A-34 (#226): pickers and duplicate checks must search on the server instead of the first 100 leads.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, act } from '@testing-library/react';

const h = vi.hoisted(() => ({
  getLeads: vi.fn(),
  findLeads: vi.fn(),
  createLead: vi.fn(),
  connect: vi.fn(),
  post: vi.fn(),
}));

vi.mock('@/hooks/usePermission', () => ({ usePermission: () => true }));
vi.mock('next/image', () => ({ default: () => null }));
vi.mock('react-toastify', () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() } }));
vi.mock('@/lib/axios-instance', () => ({ default: { post: (...a: unknown[]) => h.post(...a) } }));
vi.mock('@/services/stage.service', () => ({ getStages: vi.fn() }));
vi.mock('@/services/leads.api', () => ({
  useGetLeadsQuery: (args: unknown) => h.getLeads(args),
  useLazyGetLeadsQuery: () => [(args: unknown) => h.findLeads(args)],
  useCreateLeadMutation: () => [h.createLead, { isLoading: false }],
  useConnectLeadsToGroupMutation: () => [h.connect],
}));
vi.mock('../leads/CreateStageModal', () => ({ CreateStageModal: () => null }));
vi.mock('@/hooks/useLeadsData', () => ({ useLeadsData: () => ({}) }));

import { CreateGroupModal } from './groups/CreateGroupModal';
import { AddLeadModal } from './kanban/AddLeadModal';
import { toast } from 'react-toastify';

const lead = (id: string, name: string) =>
  ({ id, name, email: `${id}@example.com`, phone: '', service: '', stage: 'new', avatar: '' }) as never;

beforeEach(() => {
  vi.clearAllMocks();
  h.getLeads.mockReturnValue({ data: { data: [lead('l1', 'First')] }, isLoading: false });
});
afterEach(() => cleanup());

describe('A-34: create group picker searches on the server', () => {
  it('asks the server for the typed search, so lead number 150 can be found and added', async () => {
    vi.useFakeTimers();
    h.getLeads.mockImplementation((args: { search?: string }) => ({
      data: { data: [args.search === 'Lead150' ? lead('l150', 'Lead150') : lead('l1', 'First')] },
      isLoading: false,
    }));
    render(<CreateGroupModal isOpen onClose={vi.fn()} />);
    expect(h.getLeads).toHaveBeenLastCalledWith({ page: 1, limit: 100, search: undefined });
    fireEvent.change(screen.getByPlaceholderText(/Search leads/), { target: { value: 'Lead150' } });
    await act(async () => {
      vi.advanceTimersByTime(400);
    });
    vi.useRealTimers();
    expect(h.getLeads).toHaveBeenLastCalledWith({ page: 1, limit: 100, search: 'Lead150' });
    expect(screen.getByText('Lead150')).toBeTruthy();
    expect(screen.queryByText('First')).toBeNull();
  });

  it('shows the no-match message for a search with no result', async () => {
    vi.useFakeTimers();
    h.getLeads.mockImplementation((args: { search?: string }) => ({
      data: { data: args.search ? [] : [lead('l1', 'First')] },
      isLoading: false,
    }));
    render(<CreateGroupModal isOpen onClose={vi.fn()} />);
    fireEvent.change(screen.getByPlaceholderText(/Search leads/), { target: { value: 'zzz' } });
    await act(async () => {
      vi.advanceTimersByTime(400);
    });
    vi.useRealTimers();
    expect(screen.getByText('No leads found matching your search.')).toBeTruthy();
  });
});

describe('A-34: duplicate check looks the email up on the server', () => {
  const stages = [{ value: 'new', label: 'New', color: '#0098E8', stageId: 'stage-new' }] as never[];

  async function submit(email: string) {
    const onLeadCreated = vi.fn();
    render(<AddLeadModal isOpen onClose={vi.fn()} onLeadCreated={onLeadCreated} stages={stages} setStages={vi.fn()} />);
    const form = document.querySelector('form')!;
    const inputs = Array.from(form.querySelectorAll('input'));
    const byType = (t: string) => inputs.filter((i) => i.type === t);
    const [name, service, vehicle, source] = byType('text');
    const type = (el: Element, value: string) => fireEvent.change(el, { target: { value } });
    type(name, 'Late Lead');
    type(service, 'Wash');
    type(vehicle, 'Car');
    type(source, 'Web');
    type(byType('email')[0], email);
    type(byType('tel')[0], '3125550100');
    await act(async () => {
      fireEvent.submit(form);
    });
    return onLeadCreated;
  }

  it('finds an existing lead that is not among the first 100 and does not create a second one', async () => {
    h.findLeads.mockReturnValue({
      unwrap: () => Promise.resolve({ data: [{ id: 'l150', name: 'Late Lead', email: 'LATE@example.com' }] }),
    });
    const onLeadCreated = await submit(' late@example.com ');
    expect(h.findLeads).toHaveBeenCalledWith({ page: 1, limit: 100, search: 'late@example.com' });
    expect(onLeadCreated).toHaveBeenCalledWith('l150');
    expect(h.createLead).not.toHaveBeenCalled();
    expect(toast.info).toHaveBeenCalled();
  });

  it('creates the lead when the search finds no exact email match', async () => {
    h.findLeads.mockReturnValue({ unwrap: () => Promise.resolve({ data: [{ id: 'x', name: 'Other', email: 'late@example.com.au' }] }) });
    h.createLead.mockReturnValue({ unwrap: () => Promise.resolve({ id: 'new-1' }) });
    await submit('late@example.com');
    expect(h.createLead).toHaveBeenCalledTimes(1);
  });

  it('does not create when the lookup fails', async () => {
    h.findLeads.mockReturnValue({ unwrap: () => Promise.reject(new Error('down')) });
    await submit('late@example.com');
    expect(h.createLead).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledWith('Could not check for an existing lead. Please try again.');
  });
});
