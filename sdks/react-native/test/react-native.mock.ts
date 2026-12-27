export const opened: string[] = [];
export const Platform = { OS: 'ios', Version: '26.1', constants: {} };
export const Linking = {
  canOpenURL: async (url: string) => url.startsWith('mailto:'),
  openURL: async (url: string) => void opened.push(url),
};
export const Text = 'Text';
export const View = 'View';
export const NativeModules: Record<string, unknown> = {};
export const TurboModuleRegistry = { get: (_name: string): unknown => null };
export const appStateListeners = new Set<(state: string) => void>();
export const AppState = {
  addEventListener: (_type: 'change', listener: (state: string) => void) => {
    appStateListeners.add(listener);
    return { remove: () => void appStateListeners.delete(listener) };
  },
};
