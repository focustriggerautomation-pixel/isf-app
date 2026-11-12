import { FUNCTION_NAMES, IMPORT_MAX_RECORDS, importCsvInput, type ImportResponse } from '@isf/shared';
import { callable } from '../core/callable';
import { invalidArgument, permissionDenied } from '../core/errors';
import { idempotencyKey, readReplay, storeReplay } from '../core/idempotency';
import { csvToRecords, parseCsv } from './csv';
import { runImport } from './importer';

/**
 * Admin CSV import (§7, user requirement 8). The existing ISF website is never
 * contacted: organisers export a CSV and upload it here. Re-uploading the same
 * file updates records instead of duplicating them.
 */
export const importRegistrationsCsv = callable(
  FUNCTION_NAMES.importRegistrationsCsv,
  importCsvInput,
  async ({ actor, data }) => {
    if (actor.role !== 'super_admin') throw permissionDenied('Only Super Admin can import registrations.');
    const key = await idempotencyKey(actor.uid, FUNCTION_NAMES.importRegistrationsCsv, data.operationId);
    const replay = await readReplay<ImportResponse>(key);
    if (replay) return replay;

    const { headerError, records } = csvToRecords(parseCsv(data.csv));
    if (headerError) throw invalidArgument(headerError, 'csv');
    if (records.length === 0) throw invalidArgument('The CSV has no data rows.', 'csv');
    if (records.length > IMPORT_MAX_RECORDS) {
      throw invalidArgument(`Import at most ${IMPORT_MAX_RECORDS} rows at a time; split the file.`, 'csv');
    }
    const result = await runImport({
      channel: 'csv',
      sourceSystem: data.sourceSystem,
      records,
      actor: { uid: actor.uid, role: 'super_admin' },
      firstRowNumber: 2, // row 1 is the header
    });
    await storeReplay(key, FUNCTION_NAMES.importRegistrationsCsv, actor.uid, result);
    return result;
  },
);
