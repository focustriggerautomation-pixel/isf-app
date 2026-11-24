import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';

/** Let the user pick a CSV file and return its text (null when they cancel). */
export async function pickCsv(): Promise<string | null> {
  const picked = await DocumentPicker.getDocumentAsync({
    type: ['text/csv', 'text/comma-separated-values', 'application/vnd.ms-excel', 'text/plain'],
    copyToCacheDirectory: true,
  });
  const asset = picked.assets?.[0];
  if (picked.canceled || !asset) return null;
  return asset.file ? asset.file.text() : new File(asset.uri).text();
}
