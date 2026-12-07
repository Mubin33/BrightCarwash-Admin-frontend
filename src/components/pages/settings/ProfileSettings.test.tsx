// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';

const h = vi.hoisted(() => ({
  query: { data: undefined as unknown, isLoading: false },
  hook: {
    form: { first_name: 'Ann', last_name: 'Lee', email: 'ann@example.com', phone: '5551234567' } as Record<string, string>,
    avatar: null as string | null,
    isUploading: false,
    isSaving: false,
    updateNameField: vi.fn(),
    updatePhoneField: vi.fn(),
    handleAvatarUpload: vi.fn(),
    handleDeleteAvatar: vi.fn(),
    handleSave: vi.fn(),
  },
  hookArgs: [] as unknown[][],
}));

vi.mock('@/hooks/usePermission', () => ({ usePermission: () => true }));
vi.mock('next/image', () => ({
  // eslint-disable-next-line @next/next/no-img-element, @typescript-eslint/no-explicit-any
  default: (p: any) => <img src={p.src} alt={p.alt} />,
}));
vi.mock('@/services/settings.api', () => ({ useGetProfileQuery: () => h.query }));
vi.mock('@/hooks/useProfileSettings', () => ({
  useProfileSettings: (...a: unknown[]) => { h.hookArgs.push(a); return h.hook; },
}));

import { ProfileSettings } from './ProfileSettings';

beforeEach(() => {
  vi.clearAllMocks();
  h.hookArgs.length = 0;
  h.query = { data: { first_name: 'Ann' }, isLoading: false };
  h.hook = { ...h.hook, avatar: null, isUploading: false, isSaving: false,
    form: { first_name: 'Ann', last_name: 'Lee', email: 'ann@example.com', phone: '5551234567' } };
});
afterEach(cleanup);

describe('ProfileSettings', () => {
  it('shows a skeleton while loading and passes empty defaults', () => {
    h.query = { data: undefined, isLoading: true };
    const { container } = render(<ProfileSettings />);
    expect(container.querySelector('.animate-pulse')).not.toBeNull();
    expect(h.hookArgs[0][0]).toEqual({ first_name: '', last_name: '', email: '', phone: '', avatar: null });
  });

  it('passes fetched data to the hook', () => {
    render(<ProfileSettings />);
    expect(h.hookArgs[0][0]).toEqual({ first_name: 'Ann' });
  });

  it('renders values, with disabled email and initial placeholder', () => {
    render(<ProfileSettings />);
    const email = screen.getByDisplayValue('ann@example.com') as HTMLInputElement;
    expect(email.disabled).toBe(true);
    expect(screen.getByText('A')).toBeTruthy();
    expect(screen.getByDisplayValue('Ann')).toBeTruthy();
    expect(screen.getByDisplayValue('Lee')).toBeTruthy();
  });

  it('falls back to "A" when there is no first name', () => {
    h.hook = { ...h.hook, form: { ...h.hook.form, first_name: '' } };
    render(<ProfileSettings />);
    expect(screen.getByText('A')).toBeTruthy();
  });

  it('forwards name and phone edits', () => {
    render(<ProfileSettings />);
    fireEvent.change(screen.getByDisplayValue('Ann'), { target: { value: 'Bo' } });
    fireEvent.change(screen.getByDisplayValue('Lee'), { target: { value: 'Ng' } });
    fireEvent.change(screen.getByPlaceholderText('(555) 123-4567'), { target: { value: '999' } });
    expect(h.hook.updateNameField).toHaveBeenCalledWith('first_name', 'Bo');
    expect(h.hook.updateNameField).toHaveBeenCalledWith('last_name', 'Ng');
    expect(h.hook.updatePhoneField).toHaveBeenCalledWith('999');
  });

  it('uploads a selected avatar and ignores an empty selection', () => {
    const { container } = render(<ProfileSettings />);
    const input = container.querySelector('input[type=file]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [] } });
    expect(h.hook.handleAvatarUpload).not.toHaveBeenCalled();
    const file = new File(['x'], 'a.png', { type: 'image/png' });
    fireEvent.change(input, { target: { files: [file] } });
    expect(h.hook.handleAvatarUpload).toHaveBeenCalledWith(file);
  });

  it('renders avatar image and deletes it', () => {
    h.hook = { ...h.hook, avatar: 'https://img.example.com/a.png' };
    render(<ProfileSettings />);
    expect(screen.getByAltText('Avatar').getAttribute('src')).toBe('https://img.example.com/a.png');
    fireEvent.click(screen.getByText('Delete Photo'));
    expect(h.hook.handleDeleteAvatar).toHaveBeenCalled();
  });

  it('shows the initial instead of a broken image when the avatar fails to load (UAT bug 1)', () => {
    h.hook = { ...h.hook, avatar: 'https://blocked.example.com/a.png' };
    render(<ProfileSettings />);
    fireEvent.error(screen.getByAltText('Avatar'));
    expect(screen.queryByAltText('Avatar')).toBeNull();
    expect(screen.getByTestId('avatar-fallback')).toBeTruthy();
  });

  it('shows the initial when there is no avatar', () => {
    render(<ProfileSettings />);
    expect(screen.getByTestId('avatar-fallback')).toBeTruthy();
  });

  it('shows uploading and saving states and saves on click', () => {
    h.hook = { ...h.hook, isUploading: true };
    render(<ProfileSettings />);
    expect(screen.getByText('Uploading...')).toBeTruthy();
    fireEvent.click(screen.getByText('Save Changes'));
    expect(h.hook.handleSave).toHaveBeenCalledTimes(1);
    cleanup();
    h.hook = { ...h.hook, isUploading: false, isSaving: true };
    render(<ProfileSettings />);
    expect(screen.getByText('Saving...').closest('button')!.disabled).toBe(true);
  });
});
