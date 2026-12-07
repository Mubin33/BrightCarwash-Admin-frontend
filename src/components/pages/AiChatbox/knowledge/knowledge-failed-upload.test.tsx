// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { getKnowledgeColumns } from './KnowledgeColumns';
import { KnowledgeUploadModal } from './KnowledgeUploadModal';
import type { KnowledgeFile } from '@/types/knowledge';

vi.mock('@/components/ui/Icon', () => ({
    Icon: ({ name }: { name: string }) => <span data-icon={name} />,
}));

vi.mock('@/hooks/usePermission', () => ({
    usePermission: () => true,
}));

vi.mock('react-toastify', () => ({
    toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}));

const ERROR = 'An error occurred while processing the document. Please verify the file format and try again.';

function kbFile(overrides: Partial<KnowledgeFile> = {}): KnowledgeFile {
    return {
        id: 1,
        title: 'Price list',
        file: 'https://ai.example.com/api/v1/admin/kb/1/download/',
        uploaded_at: '2026-10-27T10:00:00Z',
        updated_at: '2026-10-27T10:00:00Z',
        processed_at: '2026-10-27T10:00:01Z',
        is_processed: true,
        processing_error: '',
        chunk_count: 4,
        ...overrides,
    };
}

function renderRow(row: KnowledgeFile, onRetry = vi.fn(), onDelete = vi.fn()) {
    const columns = getKnowledgeColumns(vi.fn(), onDelete, vi.fn(), false, onRetry);
    render(
        <table>
            <tbody>
                <tr>
                    {columns.map((c) => (
                        <td key={c.key}>{c.render(row)}</td>
                    ))}
                </tr>
            </tbody>
        </table>,
    );
    return { onRetry, onDelete };
}

describe('#80: a failed document is shown as failed, with Retry upload and Remove', () => {
    afterEach(() => cleanup());

    it('marks a failed row as not added and offers Retry upload and Remove', () => {
        const row = kbFile({ is_processed: false, processing_error: ERROR, chunk_count: 0 });
        const { onRetry, onDelete } = renderRow(row);

        expect(screen.getByText(/Upload failed/)).toBeTruthy();
        expect(screen.getByText('Not added')).toBeTruthy();
        expect(screen.queryByText(/Processed/)).toBeNull();

        fireEvent.click(screen.getByRole('button'));
        fireEvent.click(screen.getByText('Retry upload'));
        expect(onRetry).toHaveBeenCalledWith(row);

        fireEvent.click(screen.getAllByRole('button')[0]);
        fireEvent.click(screen.getByText('Remove'));
        expect(onDelete).toHaveBeenCalledWith(row);
    });

    it('offers no retry for a processed document', () => {
        renderRow(kbFile());
        expect(screen.getByText(/Processed/)).toBeTruthy();
        expect(screen.getByText('4 chunks')).toBeTruthy();
        fireEvent.click(screen.getByRole('button'));
        expect(screen.queryByText('Retry upload')).toBeNull();
        expect(screen.getByText('Delete')).toBeTruthy();
    });
});

describe('#80: the upload panel keeps a failed upload for a retry', () => {
    afterEach(() => cleanup());

    function setup(onUpload: (title: string, file: File) => Promise<boolean>) {
        const props = { isOpen: true, onClose: vi.fn(), onUpload: vi.fn(onUpload), isUploading: false };
        const view = render(<KnowledgeUploadModal {...props} />);
        fireEvent.change(screen.getByPlaceholderText('Enter document title'), { target: { value: 'Price list' } });
        const input = document.querySelector('input[type="file"]') as HTMLInputElement;
        const file = new File(['%PDF-1.4'], 'prices.pdf', { type: 'application/pdf' });
        fireEvent.change(input, { target: { files: [file] } });
        return { ...view, props, file };
    }

    it('keeps the title and file, shows the reason and retries the same file', async () => {
        const { props, file, rerender } = setup(async () => false);
        fireEvent.click(screen.getByText('Save'));
        await waitFor(() => expect(props.onUpload).toHaveBeenCalledTimes(1));

        rerender(<KnowledgeUploadModal {...props} uploadError={ERROR} />);
        expect(screen.getByRole('alert').textContent).toContain('The document was not added.');
        expect(screen.getByRole('alert').textContent).toContain(ERROR);
        expect(screen.getByText('prices.pdf')).toBeTruthy();
        expect((screen.getByPlaceholderText('Enter document title') as HTMLInputElement).value).toBe('Price list');

        fireEvent.click(screen.getByText('Retry upload'));
        await waitFor(() => expect(props.onUpload).toHaveBeenCalledTimes(2));
        expect(props.onUpload).toHaveBeenLastCalledWith('Price list', file);
    });

    it('clears the form after a successful upload', async () => {
        const { props } = setup(async () => true);
        fireEvent.click(screen.getByText('Save'));
        await waitFor(() => expect(props.onUpload).toHaveBeenCalledTimes(1));
        await waitFor(() => expect(screen.queryByText('prices.pdf')).toBeNull());
    });

    it('starts from the failed document title when retrying from the list', () => {
        const props = { isOpen: false, onClose: vi.fn(), onUpload: vi.fn(), isUploading: false };
        const { rerender } = render(<KnowledgeUploadModal {...props} />);
        rerender(<KnowledgeUploadModal {...props} isOpen initialTitle="Old price list" />);
        expect((screen.getByPlaceholderText('Enter document title') as HTMLInputElement).value).toBe('Old price list');
    });
});
