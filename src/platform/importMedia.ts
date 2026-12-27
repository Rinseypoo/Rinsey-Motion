import * as ImagePicker from 'expo-image-picker';
import { File, Paths } from 'expo-file-system';
import { Asset, newId } from '../core/model';
import { library } from './services';

export interface ImportResult {
  assets: Asset[];
  failures: string[];
}

/**
 * Lets the user pick videos and images, then moves the picker's copy into app storage.
 * Moving instead of copying avoids holding two copies of a large video.
 */
export async function importMedia(): Promise<ImportResult> {
  const picked = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['videos', 'images'],
    allowsMultipleSelection: true,
    orderedSelection: true,
    quality: 1,
  });
  const result: ImportResult = { assets: [], failures: [] };
  if (picked.canceled) return result;

  for (const item of picked.assets) {
    const name = item.fileName ?? item.uri.split('/').pop() ?? 'media';
    try {
      const kind = item.type === 'video' ? 'video' : 'image';
      if (kind === 'video' && !item.duration) throw new Error('could not read its length');
      const id = newId('med');
      const ext = /\.([a-z0-9]{2,5})$/i.exec(item.uri)?.[1]?.toLowerCase() ?? (kind === 'video' ? 'mp4' : 'jpg');
      const file = `media/${id}.${ext}`;
      await new File(item.uri).move(new File(Paths.document, 'media', `${id}.${ext}`));
      const asset: Asset = {
        id,
        kind,
        name,
        file,
        width: item.width,
        height: item.height,
        durationSec: kind === 'video' ? item.duration! / 1000 : 0,
        addedAt: Date.now(),
      };
      // Indexed one at a time so a later failure cannot orphan earlier files.
      library.add([asset]);
      result.assets.push(asset);
    } catch (e) {
      result.failures.push(`${name}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  return result;
}
