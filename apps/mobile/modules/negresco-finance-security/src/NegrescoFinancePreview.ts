import {requireOptionalNativeModule} from 'expo';
import {Platform} from 'react-native';

/** Navigation only. Native Debug code opens a fixed synthetic screen;
 * no input, financial result, permission, or credential crosses the bridge. */
export async function openNativeFinancialPreview(): Promise<boolean> {
  if (!__DEV__ || Platform.OS !== 'android') return false;
  try {
    const host = requireOptionalNativeModule('NegrescoFinancePreview') as
      {openPreview?: () => Promise<unknown>} | null;
    if (typeof host?.openPreview !== 'function') return false;
    return await host.openPreview() === true;
  } catch {
    return false;
  }
}
