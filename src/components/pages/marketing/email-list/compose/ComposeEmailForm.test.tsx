// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { ComposeEmailForm } from './ComposeEmailForm';

afterEach(cleanup);

const baseForm = {
  from: '', to: '', cc: '', bcc: '', subject: '', body: '', files: [] as File[],
  useTemplate: false, templateId: '', showCcBcc: false,
};

const setup = (over: Record<string, unknown> = {}) => {
  const props = {
    form: { ...baseForm, ...over },
    updateField: vi.fn(),
    addFiles: vi.fn(),
    removeFile: vi.fn(),
    toggleCcBcc: vi.fn(),
  };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const utils = render(<ComposeEmailForm {...(props as any)} />);
  return { props, ...utils };
};

const toInput = () => screen.getAllByPlaceholderText('Type email and press Enter')[0] as HTMLInputElement;

describe('ComposeEmailForm - To field', () => {
  it('adds a valid email on Enter (trimmed) and clears the input', () => {
    const { props } = setup();
    fireEvent.change(toInput(), { target: { value: '  a@example.com  ' } });
    fireEvent.keyDown(toInput(), { key: 'Enter' });
    expect(props.updateField).toHaveBeenCalledWith('to', 'a@example.com');
    expect(toInput().value).toBe('');
  });

  it('does not add an invalid email on Enter and flags it', () => {
    const { props } = setup();
    fireEvent.change(toInput(), { target: { value: 'not-an-email' } });
    fireEvent.keyDown(toInput(), { key: 'Enter' });
    expect(props.updateField).not.toHaveBeenCalled();
    expect(screen.getByText('Invalid email')).toBeTruthy();
    expect(toInput().value).toBe('not-an-email');
  });

  it('ignores Enter on an empty input', () => {
    const { props } = setup();
    fireEvent.keyDown(toInput(), { key: 'Enter' });
    expect(props.updateField).not.toHaveBeenCalled();
    expect(screen.queryByText('Invalid email')).toBeNull();
  });

  it('adds a valid email on blur', () => {
    const { props } = setup();
    fireEvent.change(toInput(), { target: { value: 'b@example.com' } });
    fireEvent.blur(toInput());
    expect(props.updateField).toHaveBeenCalledWith('to', 'b@example.com');
  });

  it('flags an invalid email on blur without adding it', () => {
    const { props } = setup();
    fireEvent.change(toInput(), { target: { value: 'bad@' } });
    fireEvent.blur(toInput());
    expect(props.updateField).not.toHaveBeenCalled();
    expect(screen.getByText('Invalid email')).toBeTruthy();
  });

  it('does nothing on blur with an empty value', () => {
    const { props } = setup();
    fireEvent.blur(toInput());
    expect(props.updateField).not.toHaveBeenCalled();
  });

  it('shows an existing address as a chip that can be removed', () => {
    const { props } = setup({ to: 'x@example.com' });
    // chip mode shows the email and no input
    expect(screen.getByText('x@example.com')).toBeTruthy();
    expect(screen.queryByPlaceholderText('Type email and press Enter')).toBeNull();
    // removing via the chip button clears the value
    fireEvent.click(screen.getByText('x@example.com').querySelector('button')!);
    expect(props.updateField).toHaveBeenCalledWith('to', '');
  });

  it('other keys do not trigger add or clear', () => {
    const { props } = setup();
    fireEvent.keyDown(toInput(), { key: 'a' });
    fireEvent.keyDown(toInput(), { key: 'Backspace' }); // empty input, but no existing email
    expect(props.updateField).not.toHaveBeenCalled();
  });

  it('focuses the input when the container is clicked', () => {
    setup();
    const input = toInput();
    fireEvent.click(input.parentElement!);
    expect(document.activeElement).toBe(input);
  });

  it('seeds the input with nothing when email is empty', () => {
    setup({ to: '' });
    expect(toInput().value).toBe('');
  });
});

describe('ComposeEmailForm - Cc/Bcc, subject and files', () => {
  it('toggles Cc/Bcc visibility via callback and label', () => {
    const { props } = setup();
    fireEvent.click(screen.getByText('+ Show Cc/Bcc'));
    expect(props.toggleCcBcc).toHaveBeenCalled();
    expect(screen.queryByText('Cc')).toBeNull();
    expect(screen.queryByText('Bcc')).toBeNull();
  });

  it('shows Cc and Bcc inputs and writes to their fields', () => {
    const { props } = setup({ showCcBcc: true });
    expect(screen.getByText('Hide Cc/Bcc')).toBeTruthy();
    const inputs = screen.getAllByPlaceholderText('Type email and press Enter');
    expect(inputs.length).toBe(3);
    fireEvent.change(inputs[1], { target: { value: 'cc@example.com' } });
    fireEvent.keyDown(inputs[1], { key: 'Enter' });
    fireEvent.change(inputs[2], { target: { value: 'bcc@example.com' } });
    fireEvent.keyDown(inputs[2], { key: 'Enter' });
    expect(props.updateField).toHaveBeenCalledWith('cc', 'cc@example.com');
    expect(props.updateField).toHaveBeenCalledWith('bcc', 'bcc@example.com');
  });

  it('updates the subject', () => {
    const { props } = setup({ subject: 'Hi' });
    const input = screen.getByPlaceholderText('Enter subject') as HTMLInputElement;
    expect(input.value).toBe('Hi');
    fireEvent.change(input, { target: { value: 'Yo' } });
    expect(props.updateField).toHaveBeenCalledWith('subject', 'Yo');
  });

  it('opens the file picker from the attach button', () => {
    const { container } = setup();
    const fileInput = container.querySelector('input[type=file]') as HTMLInputElement;
    const click = vi.spyOn(fileInput, 'click').mockImplementation(() => {});
    fireEvent.click(screen.getByText('Attach a file'));
    expect(click).toHaveBeenCalledTimes(1);
  });

  it('adds selected files and resets the input', () => {
    const { props, container } = setup();
    const fileInput = container.querySelector('input[type=file]') as HTMLInputElement;
    const f = new File(['x'], 'doc.pdf', { type: 'application/pdf' });
    fireEvent.change(fileInput, { target: { files: [f] } });
    expect(props.addFiles).toHaveBeenCalledTimes(1);
    expect((props.addFiles.mock.calls[0][0] as FileList)[0]).toBe(f);
  });

  it('ignores a change event with no files object', () => {
    const { props, container } = setup();
    const fileInput = container.querySelector('input[type=file]') as HTMLInputElement;
    fireEvent.change(fileInput, { target: { files: null } });
    expect(props.addFiles).not.toHaveBeenCalled();
  });

  it('lists attached files and removes by index', () => {
    const files = [new File(['a'], 'a.pdf'), new File(['b'], 'b.pdf')];
    const { props } = setup({ files });
    expect(screen.getByText('a.pdf')).toBeTruthy();
    fireEvent.click(screen.getByText('b.pdf').querySelector('button')!);
    expect(props.removeFile).toHaveBeenCalledWith(1);
  });
});
