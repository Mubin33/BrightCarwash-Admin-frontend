import { describe, expect, it, vi } from 'vitest';

vi.mock('xlsx', () => ({
  utils: { aoa_to_sheet: vi.fn((rows: unknown[][]) => ({ rows })), book_new: vi.fn(() => ({})), book_append_sheet: vi.fn() },
  writeFile: vi.fn(),
}));

import * as XLSX from 'xlsx';
import { exportToExcel, sanitizeCellValue } from './excel-export';
import { validateFile } from './file-validation';
import { getDefaultStageIcon, getStageIconUrl, mapStagesToOptions, resolveDefaultStage } from './stage-utils';
import type { Stage } from '@/types/stage';

describe('CWE-1236: spreadsheet cells', () => {
  it('an empty string stays empty', () => {
    expect(sanitizeCellValue('')).toBe('');
  });

  it('a quote or pipe followed by a formula prefix is escaped; plain quoted text is not', () => {
    expect(sanitizeCellValue('"=HYPERLINK("x")')).toBe(`'"=HYPERLINK("x")`);
    expect(sanitizeCellValue('|+cmd')).toBe(`'|+cmd`);
    expect(sanitizeCellValue('"quoted"')).toBe('"quoted"');
  });

  it('missing row values export as empty cells', () => {
    exportToExcel([{ name: '=SUM(A1)', note: null }], [{ key: 'name', header: 'Name' }, { key: 'note', header: 'Note' }], 'leads', 'csv');
    const sheet = vi.mocked(XLSX.utils.aoa_to_sheet).mock.calls[0][0];
    expect(sheet).toEqual([['Name', 'Note'], ["'=SUM(A1)", '']]);
  });
});

describe('file validation edge cases', () => {
  it('a nameless file is judged by its MIME type alone', () => {
    const typed = { name: '', type: 'image/png', size: 10 } as File;
    expect(validateFile(typed)).toEqual({ isValid: true });
    const untyped = { name: '', type: '', size: 10 } as File;
    expect(validateFile(untyped).isValid).toBe(false);
  });

  it('a file name without an extension needs an allowed MIME type', () => {
    expect(validateFile({ name: 'photo', type: 'application/x-msdownload', size: 10 } as File)).toEqual({
      isValid: false,
      error: 'Unsupported file format. Please upload PNG, JPG, JPEG, WEBP.',
    });
  });
});

describe('lead stages', () => {
  const stage = (name: string, icon = ''): Stage => ({ id: `st-${name}`, name, color: '#123456', icon }) as Stage;

  it('custom stage names map to their own slug', () => {
    expect(mapStagesToOptions([stage('New Lead'), stage('Follow Up Call')]).map((o) => o.value)).toEqual(['new', 'follow_up_call']);
  });

  it('unknown stages get the default icon; icon URLs resolve', () => {
    expect(getDefaultStageIcon('Follow Up')).toBe('kanban-new');
    expect(getDefaultStageIcon('Lost')).toBe('kanban-lost');
    expect(getStageIconUrl('')).toBe('');
    expect(getStageIconUrl('https://cdn.example.com/i.svg')).toBe('https://cdn.example.com/i.svg');
    expect(getStageIconUrl('kanban-new')).toBe('/icons/svgs/kanban-new.svg');
  });

  it('a preferred stage id that is not in the list is kept, with a sensible label', () => {
    const opts = mapStagesToOptions([stage('New Lead')]);
    expect(resolveDefaultStage(opts, 'st-gone', 'Archived')).toEqual({ stageId: 'st-gone', stageLabel: 'Archived' });
    expect(resolveDefaultStage(opts, 'st-gone', 'Select Stage')).toEqual({ stageId: 'st-gone', stageLabel: 'Select Stage' });
    expect(resolveDefaultStage(opts, 'st-gone')).toEqual({ stageId: 'st-gone', stageLabel: 'Select Stage' });
  });

  it('with no stages and no preference the label comes from the name, if any', () => {
    expect(resolveDefaultStage([], undefined, 'Contracted')).toEqual({ stageId: '', stageLabel: 'Contracted' });
    expect(resolveDefaultStage(undefined, undefined, 'Select Stage')).toEqual({ stageId: '', stageLabel: 'Select Stage' });
    expect(resolveDefaultStage()).toEqual({ stageId: '', stageLabel: 'Select Stage' });
  });
});
