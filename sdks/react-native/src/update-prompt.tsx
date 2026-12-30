/**
 * The ready-made update UI (spec §6), the React Native counterpart of SwiftUI's
 * `.platformUpdatePrompt(ops)` and Compose's `PlatformUpdatePrompt(ops)`. Only react-native
 * primitives (Modal, View, Text, Pressable, ScrollView): no native module, works in Expo Go.
 *
 * - `recommended`: a dialog with Update and Later. Later (or Android's back button) calls
 *   `ops.updates.dismiss()`, so the same prompt does not come back.
 * - `required` and `block`: a full-screen modal that cannot be dismissed, with Update only.
 * - `none` (and update `notice`s): nothing.
 *
 * Update opens the rule's link, the manifest's `storeUrl`, or the app's own store page
 * (`ops.updates.openStore()`). After Update on a recommended prompt it stays hidden until its
 * prompt key changes or the app launches again, like the native SDKs.
 */
import { useState, type ReactElement } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  Text,
  useColorScheme,
  View,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import type { TextFormat, UpdateState, UpdatesApi } from '@iauti/platform';
import { usePlatform, useStore } from './react';
import { PlatformText } from './text';

/** The words the prompt uses when the manifest gives none. */
export interface UpdatePromptStrings {
  recommendedTitle: string;
  requiredTitle: string;
  blockedTitle: string;
  update: string;
  later: string;
}

/** The SDK's own text, the same as the Swift and Android SDKs ship (en, de, ro, ru). */
export const UPDATE_PROMPT_STRINGS: Readonly<Record<'en' | 'de' | 'ro' | 'ru', UpdatePromptStrings>> = {
  en: {
    recommendedTitle: 'Update available',
    requiredTitle: 'Update required',
    blockedTitle: 'This version no longer works',
    update: 'Update',
    later: 'Later',
  },
  de: {
    recommendedTitle: 'Update verfügbar',
    requiredTitle: 'Update erforderlich',
    blockedTitle: 'Diese Version funktioniert nicht mehr',
    update: 'Aktualisieren',
    later: 'Später',
  },
  ro: {
    recommendedTitle: 'Actualizare disponibilă',
    requiredTitle: 'Actualizare necesară',
    blockedTitle: 'Această versiune nu mai funcționează',
    update: 'Actualizați',
    later: 'Mai târziu',
  },
  ru: {
    recommendedTitle: 'Доступно обновление',
    requiredTitle: 'Требуется обновление',
    blockedTitle: 'Эта версия больше не работает',
    update: 'Обновить',
    later: 'Позже',
  },
};

/** The SDK's text in `locale` (`de-AT` → `de`; English when it has none), with `overrides` on top. */
export function updatePromptStrings(locale: string | undefined, overrides: Partial<UpdatePromptStrings> = {}): UpdatePromptStrings {
  const language = locale?.split(/[-_]/)[0]?.toLowerCase();
  const base = language && language in UPDATE_PROMPT_STRINGS ? UPDATE_PROMPT_STRINGS[language as keyof typeof UPDATE_PROMPT_STRINGS] : UPDATE_PROMPT_STRINGS.en;
  const set = Object.fromEntries(Object.entries(overrides).filter(([, v]) => typeof v === 'string' && v !== ''));
  return { ...base, ...set };
}

export interface UpdatePromptTheme {
  /** Dialog and full-screen background. */
  background: string;
  text: string;
  /** The Later button. */
  muted: string;
  /** The Update button. */
  accent: string;
  /** Text on the Update button. */
  onAccent: string;
  /** Behind the recommended dialog. */
  backdrop: string;
  /** Corner radius of the dialog and the buttons. */
  radius: number;
}

export const UPDATE_PROMPT_THEMES: Readonly<Record<'light' | 'dark', UpdatePromptTheme>> = {
  light: { background: '#ffffff', text: '#111111', muted: '#555555', accent: '#0a64d8', onAccent: '#ffffff', backdrop: 'rgba(0,0,0,0.45)', radius: 14 },
  dark: { background: '#1c1c1e', text: '#f2f2f2', muted: '#b0b0b0', accent: '#4c9bff', onAccent: '#0b0b0b', backdrop: 'rgba(0,0,0,0.6)', radius: 14 },
};

/** Style overrides, applied after the theme. */
export interface UpdatePromptStyles {
  /** The full-screen page (required, block) or the backdrop (recommended). */
  container: StyleProp<ViewStyle>;
  /** The dialog / the content column. */
  card: StyleProp<ViewStyle>;
  title: StyleProp<TextStyle>;
  body: StyleProp<TextStyle>;
  link: StyleProp<TextStyle>;
  button: StyleProp<ViewStyle>;
  buttonText: StyleProp<TextStyle>;
  later: StyleProp<ViewStyle>;
  laterText: StyleProp<TextStyle>;
}

export interface UpdatePromptProps {
  /** Your own words for any field; the manifest's title and action still win. */
  strings?: Partial<UpdatePromptStrings>;
  /** Colours; by default light or dark after the system appearance. */
  theme?: Partial<UpdatePromptTheme>;
  styles?: Partial<UpdatePromptStyles>;
  /** Opens a link tapped in a formatted message. Default `Linking.openURL`. */
  onLink?: (url: string) => void;
  /** Called after Update was tapped (the store is opening). */
  onUpdate?: (state: UpdateState) => void;
  /** Called after Later was tapped on a recommended update. */
  onLater?: (state: UpdateState) => void;
  /** Prefix for the testIDs: `<testID>`, `<testID>-title`, `<testID>-update`, `<testID>-later`. Default `update-prompt`. */
  testID?: string;
}

/** What one prompt shows. */
export interface UpdatePromptContent {
  kind: 'recommended' | 'required' | 'block';
  title: string;
  body?: string;
  format: TextFormat;
  action: string;
  /** Only for recommended. */
  later?: string;
}

/** What the prompt shows for `state`, or null for nothing. Pure, for your own layout or tests. */
export function updatePromptContent(
  state: UpdateState,
  text: { title?: string; body?: string; action?: string } | undefined,
  strings: UpdatePromptStrings,
): UpdatePromptContent | null {
  const kind = state.outcome;
  if (kind !== 'recommended' && kind !== 'required' && kind !== 'block') return null;
  if (!state.visible) return null;
  const title = text?.title ?? (kind === 'block' ? strings.blockedTitle : kind === 'required' ? strings.requiredTitle : strings.recommendedTitle);
  return {
    kind,
    title,
    ...(text?.body ? { body: text.body } : {}),
    format: state.format ?? 'plain',
    action: text?.action ?? strings.update,
    ...(kind === 'recommended' ? { later: strings.later } : {}),
  };
}

export interface UpdatePromptViewProps {
  content: UpdatePromptContent | null;
  onUpdate(): void;
  /** Recommended only. */
  onLater(): void;
  theme: UpdatePromptTheme;
  styles?: Partial<UpdatePromptStyles>;
  onLink?: (url: string) => void;
  testID?: string;
}

/** The prompt's layout, without state: the modal for `content`, or null. */
export function UpdatePromptView({ content, onUpdate, onLater, theme: t, styles: s = {}, onLink, testID = 'update-prompt' }: UpdatePromptViewProps): ReactElement | null {
  if (!content) return null;
  const mandatory = content.kind !== 'recommended';
  const column = (
    <View
      testID={testID}
      accessibilityViewIsModal
      style={[
        mandatory
          ? { flex: 1, width: '100%', maxWidth: 560, alignSelf: 'center', justifyContent: 'center', padding: 24, paddingVertical: 48, gap: 16 }
          : { width: '100%', maxWidth: 420, maxHeight: '85%', backgroundColor: t.background, borderRadius: t.radius, padding: 24, gap: 16 },
        s.card,
      ]}
    >
      <Text testID={`${testID}-title`} accessibilityRole="header" style={[{ color: t.text, fontSize: mandatory ? 26 : 20, fontWeight: '700' }, s.title]}>
        {content.title}
      </Text>
      {content.body ? (
        <ScrollView style={{ flexGrow: 0, flexShrink: 1 }} testID={`${testID}-body`}>
          <PlatformText
            source={content.body}
            format={content.format}
            style={[{ color: t.text, fontSize: 16, lineHeight: 22 }, s.body]}
            linkStyle={[{ color: t.accent }, s.link]}
            {...(onLink ? { onLink } : {})}
          />
        </ScrollView>
      ) : null}
      <Pressable
        testID={`${testID}-update`}
        accessibilityRole="button"
        accessibilityLabel={content.action}
        onPress={onUpdate}
        style={({ pressed }) => [
          { backgroundColor: t.accent, borderRadius: t.radius, paddingVertical: 14, paddingHorizontal: 20, alignItems: 'center', minHeight: 48, justifyContent: 'center', opacity: pressed ? 0.8 : 1 },
          s.button,
        ]}
      >
        <Text style={[{ color: t.onAccent, fontSize: 17, fontWeight: '600' }, s.buttonText]}>{content.action}</Text>
      </Pressable>
      {content.later ? (
        <Pressable
          testID={`${testID}-later`}
          accessibilityRole="button"
          accessibilityLabel={content.later}
          onPress={onLater}
          style={({ pressed }) => [{ paddingVertical: 12, alignItems: 'center', minHeight: 44, justifyContent: 'center', opacity: pressed ? 0.6 : 1 }, s.later]}
        >
          <Text style={[{ color: t.muted, fontSize: 16 }, s.laterText]}>{content.later}</Text>
        </Pressable>
      ) : null}
    </View>
  );
  return mandatory ? (
    // Back on Android does nothing: the app must not continue.
    <Modal visible animationType="fade" presentationStyle="fullScreen" statusBarTranslucent onRequestClose={() => {}}>
      <View style={[{ flex: 1, backgroundColor: t.background }, s.container]}>{column}</View>
    </Modal>
  ) : (
    <Modal visible transparent animationType="fade" statusBarTranslucent onRequestClose={onLater}>
      <View style={[{ flex: 1, backgroundColor: t.backdrop, alignItems: 'center', justifyContent: 'center', padding: 24 }, s.container]}>{column}</View>
    </Modal>
  );
}

/**
 * Shows the update decision. Put it once inside `<PlatformProvider>`, near the root:
 *
 * ```tsx
 * <PlatformProvider ops={ops}>
 *   <App />
 *   <UpdatePrompt />
 * </PlatformProvider>
 * ```
 */
export function UpdatePrompt({ strings, theme, styles, onLink, onUpdate, onLater, testID }: UpdatePromptProps = {}): ReactElement | null {
  const ops = usePlatform();
  const updates = ops.updates as UpdatesApi | undefined;
  if (!updates) throw new Error('IAUTI Platform: add .with(updates()) to use <UpdatePrompt />.');
  const state = useStore(updates.state$);
  const scheme = useColorScheme();
  // Update was tapped on this prompt (spec §6.1 key): not again until it changes or the next launch.
  const [handledKey, setHandledKey] = useState<string | undefined>(undefined);
  if (state.outcome === 'recommended' && handledKey !== undefined && handledKey === state.promptKey) return null;

  const locale = ops.runtime.started$.get() ? ops.runtime.info().locale : undefined;
  const content = updatePromptContent(state, updates.text(), updatePromptStrings(locale, strings));
  return (
    <UpdatePromptView
      content={content}
      theme={{ ...UPDATE_PROMPT_THEMES[scheme === 'dark' ? 'dark' : 'light'], ...theme }}
      {...(styles ? { styles } : {})}
      {...(onLink ? { onLink } : {})}
      {...(testID ? { testID } : {})}
      onUpdate={() => {
        if (state.outcome === 'recommended') setHandledKey(state.promptKey);
        void updates.openStore().catch(() => {});
        onUpdate?.(state);
      }}
      onLater={() => {
        void updates.dismiss();
        onLater?.(state);
      }}
    />
  );
}
