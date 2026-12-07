import { createApi } from '@reduxjs/toolkit/query/react';
import axiosInstance from '@/lib/axios-instance';
import type {
    KnowledgeFile,
    KnowledgeFileDetail,
    KnowledgeListResponse,
    KnowledgeDetailResponse,
    KnowledgeUploadResponse,
    KnowledgeDeleteResponse,
    UploadKnowledgeRequest,
} from '@/types/knowledge';

const API_BASE = (process.env.NEXT_PUBLIC_AI_BASE_URL || '').replace(/\/$/, '');

/**
 * A file the backend kept after its processing failed: is_processed is false and
 * processing_error holds the reason. Django stores "" when there is no error.
 */
export function isFailedKnowledgeFile(file: Pick<KnowledgeFile, 'is_processed' | 'processing_error'>): boolean {
    return !file.is_processed && !!file.processing_error;
}

/** The message from the Django error envelope ({ success: false, message }), else the fallback. */
export function getKnowledgeErrorMessage(error: unknown, fallback: string): string {
    const response = (error as { response?: { data?: { message?: unknown } } } | null)?.response;
    const message = response?.data?.message;
    if (typeof message === 'string' && message.trim()) return message;
    return fallback;
}

/**
 * Finds the failed row a rejected upload left behind (newest first, same title, not
 * in the list before the upload) and deletes it. Returns its id, or null when there
 * was none or it could not be removed.
 */
export async function removeOrphanedFailedUpload(title: string, knownIds: number[]): Promise<number | null> {
    try {
        const known = new Set(knownIds);
        const { data } = await axiosInstance.get<KnowledgeListResponse>(`${API_BASE}/admin/kb/`);
        const orphan = (data?.data ?? [])
            .filter((f) => !known.has(f.id) && f.title === title && isFailedKnowledgeFile(f))
            .sort((a, b) => b.id - a.id)[0];
        if (!orphan) return null;
        await axiosInstance.delete(`${API_BASE}/admin/kb/${orphan.id}/`);
        return orphan.id;
    } catch {
        // The row stays and is shown as Failed, with Retry upload and Remove.
        return null;
    }
}

export const knowledgeApi = createApi({
    reducerPath: 'knowledgeApi',
    baseQuery: async () => ({ data: null }),
    tagTypes: ['Knowledge'],
    endpoints: (builder) => ({
        getKnowledgeFiles: builder.query<KnowledgeFile[], void>({
            queryFn: async () => {
                try {
                    const response = await axiosInstance.get<KnowledgeListResponse>(
                        `${API_BASE}/admin/kb/`,
                    );
                    return { data: response.data.data };
                } catch (error) {
                    return {
                        error: {
                            status: 'FETCH_ERROR',
                            error: error instanceof Error ? error.message : 'Unable to load knowledge files',
                        },
                    };
                }
            },
            providesTags: ['Knowledge'],
        }),
        getKnowledgeFileDetail: builder.query<KnowledgeFileDetail, number>({
            queryFn: async (id) => {
                try {
                    const response = await axiosInstance.get<KnowledgeDetailResponse>(
                        `${API_BASE}/admin/kb/${id}/`,
                    );
                    return { data: response.data.data };
                } catch (error) {
                    return {
                        error: {
                            status: 'FETCH_ERROR',
                            error: error instanceof Error ? error.message : 'Unable to load file details',
                        },
                    };
                }
            },
        }),
        uploadKnowledgeFile: builder.mutation<KnowledgeFile, UploadKnowledgeRequest>({
            queryFn: async ({ title, file, knownIds = [] }) => {
                try {
                    const formData = new FormData();
                    formData.append('title', title);
                    formData.append('file', file);

                    const response = await axiosInstance.post<KnowledgeUploadResponse>(
                        `${API_BASE}/admin/kb/upload/`,
                        formData,
                    );
                    return { data: response.data.data };
                } catch (error) {
                    const message = getKnowledgeErrorMessage(error, 'Unable to upload file');
                    // The upload reached the server but processing failed (#80): Django keeps the row
                    // with is_processed=false and does not return its id. Remove it so a failed
                    // upload is never listed as an added document.
                    const removedId = await removeOrphanedFailedUpload(title || file.name, knownIds);
                    return {
                        error: {
                            status: 'CUSTOM_ERROR',
                            error: message,
                            data: { message, removedId },
                        },
                    };
                }
            },
            invalidatesTags: ['Knowledge'],
        }),
        deleteKnowledgeFile: builder.mutation<{ success: boolean; message: string }, number>({
            queryFn: async (id) => {
                try {
                    const response = await axiosInstance.delete<KnowledgeDeleteResponse>(
                        `${API_BASE}/admin/kb/${id}/`,
                    );
                    return {
                        data: {
                            success: response.data.success,
                            message: response.data.message
                        }
                    };
                } catch (error) {
                    return {
                        error: {
                            status: 'FETCH_ERROR',
                            error: error instanceof Error ? error.message : 'Unable to delete file',
                        },
                    };
                }
            },
            invalidatesTags: ['Knowledge'],
        }),
    }),
});

export const {
    useGetKnowledgeFilesQuery,
    useGetKnowledgeFileDetailQuery,
    useUploadKnowledgeFileMutation,
    useDeleteKnowledgeFileMutation,
} = knowledgeApi;
