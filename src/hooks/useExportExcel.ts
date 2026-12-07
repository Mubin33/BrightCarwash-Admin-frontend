'use client';

import { apiFetch } from '@/lib/api-fetch';

import { useCallback } from 'react';
import { exportToExcel } from '@/lib/excel-export';
import { toast } from 'react-toastify';
import { formatRowsForExport } from '@/lib/payment-utils';
import { APP_CONFIG } from '@/configs/app.config';

interface UseExportExcelProps<T> {
	data: T[];
	columns: { key: string; header: string }[];
	filename: string;
	format?: 'xlsx' | 'csv';
	endpoint?: string;
	params?: Record<string, string | undefined>;
}

export function useExportExcel<T>({
	data,
	columns,
	filename,
	format = 'xlsx',
	endpoint,
	params,
}: UseExportExcelProps<T>) {
	const handleExport = useCallback(
		async (selectedIds?: Set<string>) => {
			const hasSelection = !!selectedIds && selectedIds.size > 0;

			// The server export filters by the page's params and takes no row IDs, so a selection
			// is exported below from the selected rows themselves (A-28).
			if (endpoint && !hasSelection) {
				const query = new URLSearchParams();
				Object.entries(params ?? {}).forEach(([key, value]) => {
					if (value) query.set(key, value);
				});
				const url = `${APP_CONFIG.API_BASE_URL}${endpoint}?${query.toString()}`;

				// A failed server export throws for the caller to show. It never falls back to the
				// rows on screen, which are only the current page (A-28).
				let response: Response;
				try {
					response = await apiFetch(url);
				} catch {
					throw new Error('Excel export failed: the server could not be reached. No file was created.');
				}
				if (!response.ok) {
					throw new Error(`Excel export failed (server status ${response.status}). No file was created.`);
				}

				const blob = await response.blob();
				const contentDisposition = response.headers.get('Content-Disposition');
				const match = contentDisposition?.match(/filename="?([^";]+)"?/i);
				const downloadUrl = window.URL.createObjectURL(blob);
				const link = document.createElement('a');
				link.href = downloadUrl;
				link.download = match?.[1] || `${filename}.xlsx`;
				document.body.appendChild(link);
				link.click();
				link.remove();
				window.URL.revokeObjectURL(downloadUrl);
				return;
			}

			const dataToExport =
				hasSelection
					? data.filter((item) =>
						selectedIds.has((item as Record<string, unknown>).id as string),
					)
					: data;

			if (dataToExport.length === 0) {
				toast.warning('No data to export');
				return;
			}

			const formattedData = formatRowsForExport(dataToExport as Record<string, unknown>[]);

			exportToExcel(
				formattedData,
				columns,
				filename,
				format,
			);
			toast.success(`Exported ${dataToExport.length} ${filename}`);
		},
		[data, columns, filename, format, endpoint, params],
	);

	return { handleExport };
}
