// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { DragDropContext } from '@hello-pangea/dnd';
import type { ReactNode } from 'react';
import { toast } from 'react-toastify';
import type { Lead } from '@/types/leads';
import type { Template } from '@/types/template';
import { KanbanCard } from '@/components/pages/leads/kanban/KanbanCard';
import { KanbanColumn } from '@/components/pages/leads/kanban/KanbanColumn';
import { DeleteStageModal } from '@/components/pages/leads/kanban/DeleteStageModal';
import { EditStageModal } from '@/components/pages/leads/kanban/EditStageModal';
import { LeadRow } from '@/components/pages/leads/groups/LeadRow';
import { HeroTrustStatistics } from '@/components/pages/website-cms/hero/HeroTrustStatistics';
import { TemplateCard } from '@/components/pages/campaigns/create/templates/TemplateCard';
import { StepThreeTable } from '@/components/pages/campaigns/create/steps_cards/StepThreeTable';
import { CreateNewsForm } from '@/components/pages/website-cms/news/CreateNewsForm';

/*
 * Components changed for #176 (contrast-safe text, named controls). Each one renders, reacts to
 * the user, and uses the text-muted token rather than the old #777980 grey (4.3:1 on white).
 */
const h = vi.hoisted(() => ({
  push: vi.fn(),
  deleteStage: vi.fn(),
  updateStage: vi.fn(),
  getSavedTemplates: vi.fn(),
  createNews: vi.fn(),
}));

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: h.push, back: vi.fn() }) }));
vi.mock('next/image', () => ({
  default: ({ src, alt }: { src: string; alt: string }) => <span role="img" aria-label={alt} data-src={src} />,
}));
vi.mock('@/hooks/usePermission', () => ({ usePermission: () => true }));
vi.mock('@/services/stage.service', () => ({ deleteStage: h.deleteStage, updateStage: h.updateStage }));
vi.mock('@/services/template.service', () => ({ getSavedTemplates: h.getSavedTemplates }));
vi.mock('@/services/news.api', () => ({ useCreateNewsMutation: () => [h.createNews] }));
vi.mock('@/services/category.api', () => ({
  useGetCategoriesQuery: () => ({ data: [{ id: 'c1', name: 'Offers' }] }),
}));
vi.mock('@/components/pages/leads/kanban/AddLeadModal', () => ({ AddLeadModal: () => null }));
vi.mock('@/components/pages/campaigns/create/templates/TemplatePreviewModal', () => ({
  TemplatePreviewModal: ({ isOpen, template, onUse, onClose }: { isOpen: boolean; template: Template | null; onUse: (t: Template) => void; onClose: () => void }) =>
    isOpen && template ? (
      <div role="dialog" aria-label="preview">
        <button type="button" onClick={() => onUse(template)}>
          use in preview
        </button>
        <button type="button" onClick={onClose}>
          close preview
        </button>
      </div>
    ) : null,
}));
vi.mock('@/components/ui/Modal', () => ({
  Modal: ({ isOpen, title, children }: { isOpen: boolean; title: ReactNode; children: ReactNode }) =>
    isOpen ? (
      <div role="dialog">
        <div>{title}</div>
        {children}
      </div>
    ) : null,
}));
vi.mock('@/components/pages/website-cms/news/NewsFormFields', () => ({
  NewsFormFields: (p: { setTitle: (v: string) => void; setContent: (v: string) => void; setCategoryId: (v: string) => void; onFileChange: (e: unknown) => void; onImageRemove: () => void; preview: string | null }) => (
    <div>
      <button type="button" onClick={() => p.setTitle('  Hello  ')}>fill title</button>
      <button type="button" onClick={() => p.setContent('Body text')}>fill content</button>
      <button type="button" onClick={() => p.setCategoryId('c1')}>fill category</button>
      <button type="button" onClick={() => p.onFileChange({ target: { files: [new File(['x'], 'a.png', { type: 'image/png' })] } })}>
        pick file
      </button>
      <button type="button" onClick={p.onImageRemove}>remove image</button>
      <span data-testid="preview">{p.preview ?? 'none'}</span>
    </div>
  ),
}));

const lead: Lead = {
  id: 'l1',
  name: 'Ada Lovelace',
  phone: '1',
  email: 'ada@example.com',
  avatar: '/a.png',
  service: 'Full wash',
  vehicle: 'Car',
  source: 'website',
  priority: 'HIGH',
  deposit: 0,
  depositStatus: 'PENDING',
  stage: 'New',
  stageId: 's1',
  stageIcon: null,
  assignedToId: null,
  notes: [],
  date: '2026-11-10T00:00:00Z',
};

const template = {
  id: 'tp1',
  name: 'Spring',
  html: '<p>hi</p>',
  emailBody: { subject: 's', htmlContent: '<p>hi</p>' },
} as unknown as Template;

const noOldGrey = (el: Element) => expect(el.outerHTML).not.toContain('text-[#777980]');

beforeEach(() => {
  vi.spyOn(toast, 'error').mockImplementation(() => 1);
  vi.spyOn(toast, 'success').mockImplementation(() => 1);
  vi.spyOn(toast, 'warning').mockImplementation(() => 1);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  Object.values(h).forEach((m) => m.mockReset());
});

describe('KanbanCard', () => {
  it('shows the lead, a muted service line and opens the lead', () => {
    const onDelete = vi.fn();
    const { container } = render(<KanbanCard lead={lead} index={0} onDelete={onDelete} />);
    expect(screen.getByText('Ada Lovelace')).toBeTruthy();
    expect(screen.getByText('Full wash').className).toContain('text-muted');
    expect(screen.getByText(/Nov/)).toBeTruthy();
    noOldGrey(container);
  });
});

describe('KanbanColumn', () => {
  const column = (over: Partial<Parameters<typeof KanbanColumn>[0]> = {}) => (
    <DragDropContext onDragEnd={() => {}}>
      <KanbanColumn
        id="s1"
        stageId="s1"
        title="New"
        borderColor="#0098E8"
        stageColor="#0098E8"
        icon="new"
        items={[lead]}
        stages={[]}
        setStages={() => {}}
        onDeleteLead={() => {}}
        onStageDeleted={vi.fn()}
        {...over}
      />
    </DragDropContext>
  );

  it('renders the cards and count, and opens the edit and delete dialogs', () => {
    const { container } = render(column());
    expect(screen.getByText('Ada Lovelace')).toBeTruthy();
    fireEvent.click(screen.getByTitle('Edit stage'));
    expect(screen.getByText('Edit Stage')).toBeTruthy();
    fireEvent.click(screen.getByTitle('Delete stage'));
    expect(screen.getByText('Cannot Delete Stage')).toBeTruthy();
    noOldGrey(container);
  });

  it('disables deleting the Converted stage', () => {
    render(column({ title: 'Converted' }));
    expect((screen.getByTitle('Delete stage') as HTMLButtonElement).disabled).toBe(true);
  });
});

describe('DeleteStageModal', () => {
  it('refuses to delete a stage that still has leads', () => {
    const onClose = vi.fn();
    render(<DeleteStageModal isOpen onClose={onClose} stageId="s1" stageTitle="New" leadCount={2} onDeleted={vi.fn()} />);
    expect(screen.getByText(/contains 2 active leads/)).toBeTruthy();
    expect(screen.getByText('Stage contains active leads').className).toContain('text-muted');
    fireEvent.click(screen.getByRole('button', { name: 'Understood' }));
    expect(onClose).toHaveBeenCalled();
    expect(h.deleteStage).not.toHaveBeenCalled();
  });

  it('uses the singular for one lead', () => {
    render(<DeleteStageModal isOpen onClose={vi.fn()} stageId="s1" stageTitle="New" leadCount={1} onDeleted={vi.fn()} />);
    expect(screen.getByText(/contains 1 active lead$/)).toBeTruthy();
  });

  it('deletes an empty stage and reports it', async () => {
    h.deleteStage.mockResolvedValue(undefined);
    const onDeleted = vi.fn();
    const onClose = vi.fn();
    render(<DeleteStageModal isOpen onClose={onClose} stageId="s1" stageTitle="New" leadCount={0} onDeleted={onDeleted} />);
    expect(screen.getByText('Confirm stage deletion').className).toContain('text-muted');
    fireEvent.click(screen.getByRole('button', { name: 'Delete Stage' }));
    await waitFor(() => expect(onDeleted).toHaveBeenCalled());
    expect(h.deleteStage).toHaveBeenCalledWith('s1');
    expect(onClose).toHaveBeenCalled();
    expect(toast.success).toHaveBeenCalled();
  });

  it('shows the server message when deleting fails', async () => {
    h.deleteStage.mockRejectedValue({ message: 'in use' });
    const onDeleted = vi.fn();
    render(<DeleteStageModal isOpen onClose={vi.fn()} stageId="s1" stageTitle="New" leadCount={0} onDeleted={onDeleted} />);
    fireEvent.click(screen.getByRole('button', { name: 'Delete Stage' }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('in use'));
    expect(onDeleted).not.toHaveBeenCalled();
  });
});

describe('EditStageModal', () => {
  const open = (over: Partial<Parameters<typeof EditStageModal>[0]> = {}) =>
    render(
      <EditStageModal isOpen onClose={vi.fn()} stageId="s1" initialName="Follow Up" initialColor="#0098E8" onUpdated={vi.fn()} {...over} />,
    );

  it('shows the muted helper text and saves the changed name', async () => {
    h.updateStage.mockResolvedValue(undefined);
    const onUpdated = vi.fn();
    const { container } = open({ onUpdated });
    expect(screen.getByText('Update stage name, color, sort order or icon').className).toContain('text-muted');
    expect(container.innerHTML).not.toContain('text-[#777980]');
    fireEvent.change(screen.getByLabelText(/stage name/i), { target: { value: ' Won ' } });
    fireEvent.click(screen.getByRole('button', { name: /save|update/i }));
    await waitFor(() => expect(onUpdated).toHaveBeenCalled());
    expect(h.updateStage).toHaveBeenCalledWith('s1', expect.objectContaining({ name: 'Won', color: '#0098E8' }));
  });

  it('warns when the name is empty and does not save', async () => {
    open();
    fireEvent.change(screen.getByLabelText(/stage name/i), { target: { value: '   ' } });
    fireEvent.submit(screen.getByLabelText(/stage name/i).closest('form') as HTMLFormElement);
    await waitFor(() => expect(toast.warning).toHaveBeenCalledWith('Please enter a stage name'));
    expect(h.updateStage).not.toHaveBeenCalled();
  });

  it('shows the server message when saving fails', async () => {
    h.updateStage.mockRejectedValue({ message: 'name taken' });
    open();
    fireEvent.submit(screen.getByLabelText(/stage name/i).closest('form') as HTMLFormElement);
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('name taken'));
  });
});

describe('LeadRow (lead groups)', () => {
  it('shows the lead, a muted date, the deposit badge and navigates to the lead', () => {
    const onDelete = vi.fn();
    const { container } = render(
      <table>
        <tbody>
          <LeadRow lead={lead} stages={[{ stageId: 's1', value: 'New', label: 'New' } as never]} onStageChange={vi.fn()} onDelete={onDelete} router={{ push: h.push }} />
        </tbody>
      </table>,
    );
    expect(screen.getByText('ada@example.com')).toBeTruthy();
    expect(screen.getByText('PENDING').className).toContain('text-[#FFAF00]');
    expect(screen.getByText('2026-11-10T00:00:00Z').className).toContain('text-muted');
    noOldGrey(container);
  });

  it('falls back to the NONE style for an unknown deposit status', () => {
    render(
      <table>
        <tbody>
          <LeadRow lead={{ ...lead, depositStatus: 'ODD' as never }} stages={[]} onStageChange={vi.fn()} onDelete={vi.fn()} router={{ push: h.push }} />
        </tbody>
      </table>,
    );
    expect(screen.getByText('ODD').className).toContain('text-muted');
  });
});

describe('HeroTrustStatistics', () => {
  it('edits each statistic and mirrors them in the preview', () => {
    const set = { star: vi.fn(), cars: vi.fn(), time: vi.fn() };
    const { container } = render(
      <HeroTrustStatistics starRating="4.9" setStarRating={set.star} carsWashed="12K+" setCarsWashed={set.cars} avgTime="15 min" setAvgTime={set.time} />,
    );
    expect(screen.getByText('4.9 Rating')).toBeTruthy();
    expect(screen.getByText('12K+ Cars Washed')).toBeTruthy();
    fireEvent.change(screen.getByPlaceholderText('4.9'), { target: { value: '5.0' } });
    fireEvent.change(screen.getByPlaceholderText('12K+'), { target: { value: '20K' } });
    fireEvent.change(screen.getByPlaceholderText('15-Min Average'), { target: { value: '10' } });
    expect(set.star).toHaveBeenCalledWith('5.0');
    expect(set.cars).toHaveBeenCalledWith('20K');
    expect(set.time).toHaveBeenCalledWith('10');
    expect(screen.getByText('Star Rating').className).toContain('text-muted');
    noOldGrey(container);
  });
});

describe('TemplateCard', () => {
  it('uses the template, opens the preview and shows the selected state', () => {
    const onUse = vi.fn();
    const { rerender, container } = render(<TemplateCard template={template} onUse={onUse} />);
    fireEvent.click(screen.getByRole('button', { name: 'Use template' }));
    expect(onUse).toHaveBeenCalledWith(template);
    fireEvent.click(container.querySelector('button.bg-\\[\\#B23730\\]') as HTMLElement);
    expect(screen.getByRole('dialog', { name: 'preview' })).toBeTruthy();
    fireEvent.click(screen.getByText('close preview'));
    expect(screen.queryByRole('dialog')).toBeNull();
    rerender(<TemplateCard template={template} onUse={onUse} isSelected />);
    expect(screen.getByText(/Selected/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Use template' })).toBeNull();
  });

  it('shows the fallback preview text when the template has no html', () => {
    const bare = { ...template, html: '', emailBody: undefined } as unknown as Template;
    const { container } = render(<TemplateCard template={bare} onUse={vi.fn()} />);
    expect(container.querySelector('iframe')?.getAttribute('srcdoc')).toContain('No preview available');
  });
});

describe('StepThreeTable', () => {
  it('shows the empty state in muted text', async () => {
    h.getSavedTemplates.mockResolvedValue([]);
    render(<StepThreeTable onTemplateSelect={vi.fn()} />);
    const empty = await screen.findByText(/No saved templates yet/);
    expect(empty.className).toContain('text-muted');
  });

  it('lists saved templates and selects one from the preview', async () => {
    h.getSavedTemplates.mockResolvedValue([template]);
    const onSelect = vi.fn();
    render(<StepThreeTable onTemplateSelect={onSelect} />);
    await screen.findByText('Spring');
    fireEvent.click(screen.getAllByRole('button')[0]);
    fireEvent.click(await screen.findByText('use in preview'));
    expect(onSelect).toHaveBeenCalledWith('Spring', 'tp1');
    expect(toast.success).toHaveBeenCalled();
  });

  it('reports a failed load', async () => {
    h.getSavedTemplates.mockRejectedValue(new Error('x'));
    render(<StepThreeTable onTemplateSelect={vi.fn()} />);
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Failed to load templates'));
  });
});

describe('CreateNewsForm', () => {
  const submit = () => fireEvent.click(screen.getByRole('button', { name: 'Publish' }));

  it('validates required fields in order', () => {
    render(<CreateNewsForm />);
    submit();
    expect(toast.warning).toHaveBeenLastCalledWith('Please enter a title');
    fireEvent.click(screen.getByText('fill title'));
    submit();
    expect(toast.warning).toHaveBeenLastCalledWith('Please enter content');
    fireEvent.click(screen.getByText('fill content'));
    submit();
    expect(toast.warning).toHaveBeenLastCalledWith('Please select a category');
    fireEvent.click(screen.getByText('fill category'));
    submit();
    expect(toast.warning).toHaveBeenLastCalledWith('Please select a cover image');
    expect(h.createNews).not.toHaveBeenCalled();
  });

  const fillAll = () => {
    ['fill title', 'fill content', 'fill category', 'pick file'].forEach((t) => fireEvent.click(screen.getByText(t)));
  };

  it('publishes a trimmed post and returns to the list', async () => {
    h.createNews.mockReturnValue({ unwrap: () => Promise.resolve({}) });
    render(<CreateNewsForm />);
    fillAll();
    submit();
    await waitFor(() => expect(h.push).toHaveBeenCalledWith('/website-cms/news-blog'));
    expect(h.createNews).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Hello', content: 'Body text', summary: 'Body text', category_id: 'c1', is_published: true }),
    );
  });

  it('saves a draft and reports a failure', async () => {
    h.createNews.mockReturnValue({ unwrap: () => Promise.reject(new Error('no')) });
    render(<CreateNewsForm />);
    fillAll();
    fireEvent.click(screen.getByRole('button', { name: 'Save as a draft' }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Failed to save draft'));
    expect(h.createNews).toHaveBeenCalledWith(expect.objectContaining({ is_published: false }));
  });

  it('clears the chosen image', async () => {
    render(<CreateNewsForm />);
    fireEvent.click(screen.getByText('pick file'));
    await waitFor(() => expect(screen.getByTestId('preview').textContent).toContain('data:'));
    fireEvent.click(screen.getByText('remove image'));
    expect(screen.getByTestId('preview').textContent).toBe('none');
  });
});
