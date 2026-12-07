// @vitest-environment jsdom
// A-26 (#217): the edit-lead form must send only the fields the user changed. Sending every field let a
// form opened before a stage or deposit change made elsewhere silently revert that change on save.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import type { LeadDetail } from '@/types/lead-detail';

vi.mock('@/hooks/usePermission', () => ({ usePermission: () => true }));
vi.mock('@/components/ui/FilterDropdown', () => ({
  FilterDropdown: ({ label, options, value, onChange }: {
    label: string;
    options: { value: string; label: string }[];
    value: string;
    onChange: (v: string) => void;
  }) => (
    <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
      {options.map((o) => (
        <option key={o.value} value={o.value}>{o.label}</option>
      ))}
    </select>
  ),
}));

import { EditLeadModal } from './EditLeadModal';

const lead = {
  id: 'L1',
  name: 'Ana',
  email: 'ana@example.com',
  phone: '+1 555 0100',
  service: 'Full wash',
  vehicle: 'Sedan',
  source: 'Website',
  priority: 'HIGH',
  depositStatus: 'PENDING',
  stage: 'New',
} as LeadDetail;

const stages = [
  { value: 's1', label: 'New' },
  { value: 's2', label: 'Contacted' },
] as never[];

const onSave = vi.fn();
const onClose = vi.fn();

function open(l: LeadDetail = lead) {
  return render(<EditLeadModal isOpen onClose={onClose} lead={l} stages={stages} onSave={onSave} />);
}

const input = (label: string) =>
  screen.getByText(label, { selector: 'label' }).parentElement!.querySelector('input') as HTMLInputElement;

beforeEach(() => {
  vi.clearAllMocks();
  onSave.mockResolvedValue(undefined);
});
afterEach(() => cleanup());

describe('A-26: edit lead sends only changed fields', () => {
  it('sends only the edited name, not the stage, deposit or other fields it was opened with', async () => {
    open();
    fireEvent.change(input('Name'), { target: { value: 'Ana Smith' } });
    fireEvent.click(screen.getByText('Save Changes'));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave).toHaveBeenCalledWith({ name: 'Ana Smith' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('sends the stage and deposit status only when they are changed in the form', async () => {
    open();
    fireEvent.change(screen.getByLabelText('Stage'), { target: { value: 'Contacted' } });
    fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'PAID' } });
    fireEvent.click(screen.getByText('Save Changes'));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave).toHaveBeenCalledWith({ stage_name: 'Contacted', deposit_status: 'PAID' });
  });

  it('sends nothing and just closes when nothing changed', async () => {
    open();
    fireEvent.click(screen.getByText('Save Changes'));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(onSave).not.toHaveBeenCalled();
  });

  it('does not send the default priority or deposit for a lead that has none', async () => {
    open({ ...lead, priority: '', depositStatus: '' } as LeadDetail);
    fireEvent.change(input('Vehicle'), { target: { value: 'SUV' } });
    fireEvent.click(screen.getByText('Save Changes'));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave).toHaveBeenCalledWith({ vehicle: 'SUV' });
  });

  it('compares with the values the form was opened with when a field is changed and changed back', async () => {
    open();
    fireEvent.change(input('Email'), { target: { value: 'x@example.com' } });
    fireEvent.change(input('Email'), { target: { value: 'ana@example.com' } });
    fireEvent.change(input('Phone'), { target: { value: '+1 555 0199' } });
    fireEvent.change(input('Service'), { target: { value: 'Interior' } });
    fireEvent.change(input('Source'), { target: { value: 'Referral' } });
    fireEvent.change(screen.getByLabelText('Priority'), { target: { value: 'LOW' } });
    fireEvent.click(screen.getByText('Save Changes'));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave).toHaveBeenCalledWith({ phone: '+1 555 0199', service: 'Interior', source: 'Referral', priority: 'LOW' });
  });

  it('keeps the modal open when the save fails', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    onSave.mockRejectedValue(new Error('nope'));
    open();
    fireEvent.change(input('Name'), { target: { value: 'Ana Smith' } });
    fireEvent.click(screen.getByText('Save Changes'));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(err).toHaveBeenCalled());
    expect(onClose).not.toHaveBeenCalled();
    err.mockRestore();
  });

  it('sends the updated_at it was loaded with as expectedUpdatedAt', async () => {
    open({ ...lead, updatedAt: '2026-11-16T10:00:00.000Z' });
    fireEvent.change(input('Name'), { target: { value: 'Ana Smith' } });
    fireEvent.click(screen.getByText('Save Changes'));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave).toHaveBeenCalledWith({ name: 'Ana Smith', expectedUpdatedAt: '2026-11-16T10:00:00.000Z' });
  });

  it('on 409 LEAD_STALE shows a clear message, keeps the modal open and offers a reload', async () => {
    const onReload = vi.fn();
    onSave.mockRejectedValue(Object.assign(new Error('changed'), { code: 'LEAD_STALE', status: 409 }));
    render(<EditLeadModal isOpen onClose={onClose} lead={lead} stages={stages} onSave={onSave} onReload={onReload} />);
    fireEvent.change(input('Name'), { target: { value: 'Ana Smith' } });
    fireEvent.click(screen.getByText('Save Changes'));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('changed by someone else');
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('Reload lead'));
    expect(onReload).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('does not crash on a stale refusal when no reload handler is given', async () => {
    onSave.mockRejectedValue(Object.assign(new Error('changed'), { code: 'LEAD_STALE' }));
    open();
    fireEvent.change(input('Name'), { target: { value: 'Ana Smith' } });
    fireEvent.click(screen.getByText('Save Changes'));
    fireEvent.click(await screen.findByText('Reload lead'));
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
