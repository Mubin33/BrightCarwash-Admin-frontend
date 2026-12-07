// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';

const h = vi.hoisted(() => ({
  hook: {} as Record<string, unknown>,
  updateField: vi.fn(), addFiles: vi.fn(), removeFile: vi.fn(), toggleCcBcc: vi.fn(), handleSend: vi.fn(),
}));

vi.mock('@/hooks/usePermission', () => ({ usePermission: () => true }));
vi.mock('@/hooks/useComposeEmail', () => ({ useComposeEmail: () => h.hook }));
vi.mock('./ComposeEmailHeader', () => ({ ComposeEmailHeader: () => <div data-testid="header" /> }));
vi.mock('./ComposeEmailForm', () => ({
  ComposeEmailForm: (p: { form: { subject: string }; updateField: (k: string, v: string) => void; addFiles: () => void; removeFile: (i: number) => void; toggleCcBcc: () => void }) => (
    <div data-testid="form" data-subject={p.form.subject}>
      <button onClick={() => p.updateField('subject', 'S')}>upd</button>
      <button onClick={() => p.addFiles()}>add</button>
      <button onClick={() => p.removeFile(2)}>rm</button>
      <button onClick={() => p.toggleCcBcc()}>cc</button>
    </div>
  ),
}));
vi.mock('./ComposeEmailEditor', () => ({
  ComposeEmailEditor: (p: { value: string; onChange: (h: string) => void }) => (
    <button data-testid="editor" data-value={p.value} onClick={() => p.onChange('<p>x</p>')} />
  ),
}));

import { ComposeEmailContent } from './ComposeEmailContent';

beforeEach(() => {
  vi.clearAllMocks();
  h.hook = {
    form: { subject: 'Subj', body: '<p>body</p>' }, isSending: false,
    updateField: h.updateField, addFiles: h.addFiles, removeFile: h.removeFile, toggleCcBcc: h.toggleCcBcc, handleSend: h.handleSend,
  };
});
afterEach(cleanup);

describe('ComposeEmailContent', () => {
  it('renders header, form, editor and a send button', () => {
    render(<ComposeEmailContent />);
    expect(screen.getByTestId('header')).toBeTruthy();
    expect(screen.getByTestId('form').dataset.subject).toBe('Subj');
    expect(screen.getByTestId('editor').dataset.value).toBe('<p>body</p>');
    expect(screen.getByText('Send Email')).toBeTruthy();
  });

  it('forwards form callbacks to the hook', () => {
    render(<ComposeEmailContent />);
    fireEvent.click(screen.getByText('upd'));
    fireEvent.click(screen.getByText('add'));
    fireEvent.click(screen.getByText('rm'));
    fireEvent.click(screen.getByText('cc'));
    expect(h.updateField).toHaveBeenCalledWith('subject', 'S');
    expect(h.addFiles).toHaveBeenCalled();
    expect(h.removeFile).toHaveBeenCalledWith(2);
    expect(h.toggleCcBcc).toHaveBeenCalled();
  });

  it('writes editor html into the body field', () => {
    render(<ComposeEmailContent />);
    fireEvent.click(screen.getByTestId('editor'));
    expect(h.updateField).toHaveBeenCalledWith('body', '<p>x</p>');
  });

  it('sends the email on click', () => {
    render(<ComposeEmailContent />);
    fireEvent.click(screen.getByText('Send Email'));
    expect(h.handleSend).toHaveBeenCalledTimes(1);
  });

  it('disables the button and shows a sending label while sending', () => {
    h.hook.isSending = true;
    render(<ComposeEmailContent />);
    const btn = screen.getByText('Sending...').closest('button')!;
    expect(btn.disabled).toBe(true);
    fireEvent.click(btn);
    expect(h.handleSend).not.toHaveBeenCalled();
  });
});
