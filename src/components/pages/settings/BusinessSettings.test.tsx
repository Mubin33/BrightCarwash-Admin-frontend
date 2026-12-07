// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';

const h = vi.hoisted(() => ({
  query: { data: undefined as unknown, isLoading: false, isError: false, error: undefined as unknown, refetch: vi.fn() },
  hook: {
    form: { business_name: 'Bright', tagline: 'Shiny' },
    logo: null as string | null,
    isUploading: false,
    isSaving: false,
    updateField: vi.fn(),
    handleLogoUpload: vi.fn(),
    handleDeleteLogo: vi.fn(),
    handleSave: vi.fn(),
  },
  hookArgs: [] as unknown[][],
}));

vi.mock('@/hooks/usePermission', () => ({ usePermission: () => true }));
vi.mock('next/image', () => ({
  // eslint-disable-next-line @next/next/no-img-element, @typescript-eslint/no-explicit-any
  default: (p: any) => <img src={p.src} alt={p.alt} />,
}));
vi.mock('@/services/settings.api', () => ({ useGetBusinessProfileQuery: () => h.query }));
vi.mock('@/hooks/useBusinessSettings', () => ({
  useBusinessSettings: (...a: unknown[]) => { h.hookArgs.push(a); return h.hook; },
}));

import { BusinessSettings } from './BusinessSettings';

beforeEach(() => {
  vi.clearAllMocks();
  h.hookArgs.length = 0;
  h.query = { data: { logo: null, business_name: 'Bright', tagline: 'Shiny' }, isLoading: false, isError: false, error: undefined, refetch: vi.fn() };
  h.hook = { ...h.hook, logo: null, isUploading: false, isSaving: false };
});
afterEach(cleanup);

describe('BusinessSettings', () => {
  it('renders a skeleton while loading', () => {
    h.query = { ...h.query, data: undefined, isLoading: true };
    const { container } = render(<BusinessSettings />);
    expect(container.querySelector('.animate-pulse')).not.toBeNull();
    expect(screen.queryByText('Business Profile Update')).toBeNull();
    // default form values are supplied and isLoaded=false
    expect(h.hookArgs[0][0]).toEqual({ logo: null, business_name: '', tagline: '' });
    expect(h.hookArgs[0][1]).toBe(false);
  });

  it('shows error with server data and retries on click', () => {
    h.query = { ...h.query, data: undefined, isError: true, error: { data: 'Server exploded' } };
    render(<BusinessSettings />);
    expect(screen.getByRole('alert').textContent).toContain('Failed to load business profile');
    expect(screen.getByText('Server exploded')).toBeTruthy();
    fireEvent.click(screen.getByText('Retry'));
    expect(h.query.refetch).toHaveBeenCalledTimes(1);
    expect(h.hookArgs[0][1]).toBe(false);
  });

  it('shows generic error text when error has no data', () => {
    h.query = { ...h.query, data: undefined, isError: true, error: undefined };
    render(<BusinessSettings />);
    expect(screen.getByText(/An unexpected error occurred/)).toBeTruthy();
  });

  it('shows generic error text when error is an object without data', () => {
    h.query = { ...h.query, data: undefined, isError: true, error: { status: 500 } };
    render(<BusinessSettings />);
    expect(screen.getByText(/An unexpected error occurred/)).toBeTruthy();
  });

  it('renders the form and updates fields', () => {
    render(<BusinessSettings />);
    expect(h.hookArgs[0][1]).toBe(true);
    fireEvent.change(screen.getByPlaceholderText('Brightside Car Wash'), { target: { value: 'New' } });
    expect(h.hook.updateField).toHaveBeenCalledWith('business_name', 'New');
    fireEvent.change(screen.getByPlaceholderText('Spotless. Every time.'), { target: { value: 'Tag' } });
    expect(h.hook.updateField).toHaveBeenCalledWith('tagline', 'Tag');
  });

  it('is not considered loaded when data is missing without error', () => {
    h.query = { ...h.query, data: undefined };
    render(<BusinessSettings />);
    expect(h.hookArgs[0][1]).toBe(false);
    expect((screen.getByText('Save Changes') as HTMLButtonElement).disabled).toBe(true);
  });

  it('uploads a chosen logo file and clears the input', () => {
    const { container } = render(<BusinessSettings />);
    const input = container.querySelector('input[type=file]') as HTMLInputElement;
    const file = new File(['x'], 'logo.png', { type: 'image/png' });
    fireEvent.change(input, { target: { files: [file] } });
    expect(h.hook.handleLogoUpload).toHaveBeenCalledWith(file);
  });

  it('does nothing when the file dialog is cancelled', () => {
    const { container } = render(<BusinessSettings />);
    const input = container.querySelector('input[type=file]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [] } });
    expect(h.hook.handleLogoUpload).not.toHaveBeenCalled();
  });

  it('shows the logo image when present and deletes it', () => {
    h.hook = { ...h.hook, logo: '/logo.png' };
    render(<BusinessSettings />);
    expect(screen.getByAltText('Business logo').getAttribute('src')).toContain('/logo.png');
    fireEvent.click(screen.getByText('Delete logo'));
    expect(h.hook.handleDeleteLogo).toHaveBeenCalled();
  });

  it('shows uploading label', () => {
    h.hook = { ...h.hook, isUploading: true };
    render(<BusinessSettings />);
    expect(screen.getByText('Uploading...')).toBeTruthy();
  });

  it('saves and disables the button while saving', () => {
    render(<BusinessSettings />);
    fireEvent.click(screen.getByText('Save Changes'));
    expect(h.hook.handleSave).toHaveBeenCalledTimes(1);
    cleanup();
    h.hook = { ...h.hook, isSaving: true };
    render(<BusinessSettings />);
    expect((screen.getByText('Saving...') as HTMLButtonElement).closest('button')!.disabled).toBe(true);
  });
});

describe('BusinessSettings contrast (#176)', () => {
  it('labels use the muted token', () => {
    const { container } = render(<BusinessSettings />);
    const label = container.querySelector('label') as HTMLElement;
    expect(label.className).toContain('text-muted');
    expect(container.innerHTML).not.toContain('text-[#777980]');
  });
});
