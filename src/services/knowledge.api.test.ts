import { describe, it, expect, vi, beforeEach } from 'vitest';
import { configureStore } from '@reduxjs/toolkit';
import axiosInstance from '@/lib/axios-instance';
import { knowledgeApi, isFailedKnowledgeFile, getKnowledgeErrorMessage } from './knowledge.api';
import type { KnowledgeFile } from '@/types/knowledge';

vi.mock('@/lib/axios-instance', () => ({
    default: { get: vi.fn(), post: vi.fn(), delete: vi.fn() },
}));

const PROCESSING_ERROR =
    'An error occurred while processing the document. Please verify the file format and try again.';

function kbFile(id: number, title: string, overrides: Partial<KnowledgeFile> = {}): KnowledgeFile {
    return {
        id,
        title,
        file: `https://ai.example.com/api/v1/admin/kb/${id}/download/`,
        uploaded_at: '2026-10-27T10:00:00Z',
        updated_at: '2026-10-27T10:00:00Z',
        processed_at: '2026-10-27T10:00:01Z',
        is_processed: true,
        processing_error: '',
        chunk_count: 4,
        ...overrides,
    };
}

const failed = (id: number, title: string) =>
    kbFile(id, title, { is_processed: false, processing_error: PROCESSING_ERROR, chunk_count: 0 });

function createStore() {
    return configureStore({
        reducer: { [knowledgeApi.reducerPath]: knowledgeApi.reducer },
        middleware: (gdm) => gdm().concat(knowledgeApi.middleware),
    });
}

function rejectUpload(message = PROCESSING_ERROR) {
    vi.mocked(axiosInstance.post).mockRejectedValue({
        isAxiosError: true,
        message: 'Request failed with status code 400',
        response: { status: 400, data: { success: false, message, errors: {} } },
    });
}

function listReturns(files: KnowledgeFile[]) {
    vi.mocked(axiosInstance.get).mockResolvedValue({ data: { success: true, message: 'Success', data: files } });
}

const pdf = () => new File(['%PDF-1.4'], 'prices.pdf', { type: 'application/pdf' });

describe('#80: a failed knowledge upload is not left in the list', () => {
    beforeEach(() => {
        vi.mocked(axiosInstance.get).mockReset();
        vi.mocked(axiosInstance.post).mockReset();
        vi.mocked(axiosInstance.delete).mockReset().mockResolvedValue({ data: { success: true } });
    });

    it('removes the failed row the upload left and reports the server reason', async () => {
        rejectUpload();
        // Django keeps the failed row (id 9). Rows 3 and 5 were there before the upload.
        listReturns([failed(9, 'Price list'), failed(5, 'Price list'), kbFile(3, 'Price list')]);

        const result = await createStore().dispatch(
            knowledgeApi.endpoints.uploadKnowledgeFile.initiate({ title: 'Price list', file: pdf(), knownIds: [3, 5] }),
        );

        expect(axiosInstance.delete).toHaveBeenCalledTimes(1);
        expect(axiosInstance.delete).toHaveBeenCalledWith('/admin/kb/9/');
        expect(result.error).toMatchObject({
            status: 'CUSTOM_ERROR',
            error: PROCESSING_ERROR,
            data: { message: PROCESSING_ERROR, removedId: 9 },
        });
    });

    it('matches the row by file name when no title was given, as the backend does', async () => {
        rejectUpload();
        listReturns([failed(11, 'prices.pdf')]);
        await createStore().dispatch(
            knowledgeApi.endpoints.uploadKnowledgeFile.initiate({ title: '', file: pdf(), knownIds: [] }),
        );
        expect(axiosInstance.delete).toHaveBeenCalledWith('/admin/kb/11/');
    });

    it('deletes nothing when the upload was rejected before a row was created', async () => {
        rejectUpload('Unsupported file type.');
        listReturns([kbFile(3, 'Price list'), failed(5, 'Price list')]);
        const result = await createStore().dispatch(
            knowledgeApi.endpoints.uploadKnowledgeFile.initiate({ title: 'Price list', file: pdf(), knownIds: [3, 5] }),
        );
        expect(axiosInstance.delete).not.toHaveBeenCalled();
        expect(result.error).toMatchObject({ error: 'Unsupported file type.', data: { removedId: null } });
    });

    it('still reports the failure when the clean-up itself fails', async () => {
        rejectUpload();
        vi.mocked(axiosInstance.get).mockRejectedValue(new Error('offline'));
        const result = await createStore().dispatch(
            knowledgeApi.endpoints.uploadKnowledgeFile.initiate({ title: 'Price list', file: pdf(), knownIds: [] }),
        );
        expect(result.error).toMatchObject({ error: PROCESSING_ERROR, data: { removedId: null } });
    });

    it('does not touch the list after a successful upload', async () => {
        vi.mocked(axiosInstance.post).mockResolvedValue({
            data: { success: true, message: 'Knowledge file uploaded and processed.', data: kbFile(12, 'Price list') },
        });
        const result = await createStore().dispatch(
            knowledgeApi.endpoints.uploadKnowledgeFile.initiate({ title: 'Price list', file: pdf(), knownIds: [] }),
        );
        expect(result.data?.id).toBe(12);
        expect(axiosInstance.get).not.toHaveBeenCalled();
        expect(axiosInstance.delete).not.toHaveBeenCalled();
    });
});

describe('#80: knowledge status helpers', () => {
    it('treats only an unprocessed file with an error as failed (Django stores "" for no error)', () => {
        expect(isFailedKnowledgeFile({ is_processed: false, processing_error: PROCESSING_ERROR })).toBe(true);
        expect(isFailedKnowledgeFile({ is_processed: false, processing_error: '' })).toBe(false);
        expect(isFailedKnowledgeFile({ is_processed: true, processing_error: '' })).toBe(false);
        expect(isFailedKnowledgeFile({ is_processed: false, processing_error: null })).toBe(false);
    });

    it('reads the message from the Django error envelope', () => {
        expect(getKnowledgeErrorMessage({ response: { data: { message: 'Too big' } } }, 'fallback')).toBe('Too big');
        expect(getKnowledgeErrorMessage(new Error('Network Error'), 'fallback')).toBe('fallback');
    });
});
