export const opened: string[] = [];
export const Platform = { OS: 'ios', Version: '26.1', constants: {} };
export const Linking = {
  canOpenURL: async (url: string) => url.startsWith('mailto:'),
  openURL: async (url: string) => void opened.push(url),
};
export const Text = 'Text';
export const View = 'View';
export const Modal = 'Modal';
export const Pressable = 'Pressable';
export const ScrollView = 'ScrollView';
export const StyleSheet = { create: <T,>(styles: T): T => styles };
export const prefetched: string[] = [];
export const Image = Object.assign(() => null, {
  prefetch: async (uri: string) => void prefetched.push(uri),
  getSize: () => {},
  resolveAssetSource: () => ({ width: 200, height: 100 }),
});
export const appearance = { scheme: 'light' as 'light' | 'dark' | null };
export const useColorScheme = () => appearance.scheme;
export const NativeModules: Record<string, unknown> = {};
export const TurboModuleRegistry = { get: (_name: string): unknown => null };
export const appStateListeners = new Set<(state: string) => void>();
export const AppState = {
  addEventListener: (_type: 'change', listener: (state: string) => void) => {
    appStateListeners.add(listener);
    return { remove: () => void appStateListeners.delete(listener) };
  },
};
