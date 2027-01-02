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
 * The screen (spec §6.0): an optional image (the manifest's `image`, else the `image` prop), the
 * title, the message and the buttons. With no title and no body in the manifest, the SDK's own
 * title and body for the outcome explain why.
 *
 * Update opens the rule's link, the manifest's `storeUrl`, or the app's own store page
 * (`ops.updates.openStore()`). After Update on a recommended prompt it stays hidden until its
 * prompt key changes or the app launches again, like the native SDKs.
 */
import { useEffect, useState, type ReactElement } from 'react';
import {
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useColorScheme,
  View,
  type ImageSourcePropType,
  type ImageStyle,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import type { MessageText, TextFormat, UpdateState } from '@iauti/platform';
import { usePlatform, usePlatformModule, useStore } from './react';
import { PlatformText } from './text';

/** The words the prompt uses when the manifest gives none. */
export interface UpdatePromptStrings {
  recommendedTitle: string;
  requiredTitle: string;
  blockedTitle: string;
  /** Shown under the SDK's own title when the manifest gives no title and no body. */
  recommendedBody: string;
  requiredBody: string;
  blockedBody: string;
  update: string;
  later: string;
}

/** The SDK's own text, the same as the Swift and Android SDKs ship (en, de, ro, ru). */
export const UPDATE_PROMPT_STRINGS: Readonly<Record<'en' | 'de' | 'ro' | 'ru', UpdatePromptStrings>> = {
  en: {
    recommendedTitle: 'Update available',
    requiredTitle: 'Update required',
    blockedTitle: 'This version no longer works',
    recommendedBody: 'A new version is available with the latest fixes and improvements.',
    requiredBody: 'This version is no longer supported. Please update to keep using the app.',
    blockedBody: 'This version has stopped working. Please update to continue.',
    update: 'Update',
    later: 'Later',
  },
  de: {
    recommendedTitle: 'Update verfügbar',
    requiredTitle: 'Update erforderlich',
    blockedTitle: 'Diese Version funktioniert nicht mehr',
    recommendedBody: 'Eine neue Version mit den neuesten Korrekturen und Verbesserungen ist verfügbar.',
    requiredBody: 'Diese Version wird nicht mehr unterstützt. Bitte aktualisieren Sie, um die App weiter zu nutzen.',
    blockedBody: 'Diese Version funktioniert nicht mehr. Bitte aktualisieren Sie, um fortzufahren.',
    update: 'Aktualisieren',
    later: 'Später',
  },
  ro: {
    recommendedTitle: 'Actualizare disponibilă',
    requiredTitle: 'Actualizare necesară',
    blockedTitle: 'Această versiune nu mai funcționează',
    recommendedBody: 'Este disponibilă o versiune nouă, cu cele mai recente corecturi și îmbunătățiri.',
    requiredBody: 'Această versiune nu mai este acceptată. Actualizați pentru a folosi în continuare aplicația.',
    blockedBody: 'Această versiune nu mai funcționează. Actualizați pentru a continua.',
    update: 'Actualizați',
    later: 'Mai târziu',
  },
  ru: {
    recommendedTitle: 'Доступно обновление',
    requiredTitle: 'Требуется обновление',
    blockedTitle: 'Эта версия больше не работает',
    recommendedBody: 'Доступна новая версия с последними исправлениями и улучшениями.',
    requiredBody: 'Эта версия больше не поддерживается. Обновите приложение, чтобы продолжить им пользоваться.',
    blockedBody: 'Эта версия больше не работает. Обновите приложение, чтобы продолжить.',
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
  /** The image above the title. */
  image: StyleProp<ImageStyle>;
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
  /**
   * An image above the title (`require('./update.png')` or `{ uri }`), for when the manifest sets
   * none. The manifest's `image` wins, so the dashboard can swap it per rule.
   */
  image?: ImageSourcePropType;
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
  /** The manifest's image URL, else the app's own image. */
  image?: ImageSourcePropType;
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
  text: MessageText | undefined,
  strings: UpdatePromptStrings,
  appImage?: ImageSourcePropType,
): UpdatePromptContent | null {
  const kind = state.outcome;
  if (kind !== 'recommended' && kind !== 'required' && kind !== 'block') return null;
  if (!state.visible) return null;
  const own = kind === 'block' ? 'blocked' : kind;
  // Spec §6.0: no title and no body in the manifest → the SDK's own title and body say why.
  const bare = !text?.title && !text?.body;
  const title = text?.title || strings[`${own}Title`];
  const body = text?.body || (bare ? strings[`${own}Body`] : undefined);
  const image: ImageSourcePropType | undefined = state.image ? { uri: state.image } : appImage;
  return {
    kind,
    ...(image !== undefined ? { image } : {}),
    title,
    ...(body ? { body } : {}),
    format: text?.body ? (state.format ?? 'plain') : 'plain',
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

/** The fixed part of the layout; colours and radius come from the theme, `styles` goes on top. */
const base = StyleSheet.create({
  screen: { flex: 1 },
  backdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  page: { flex: 1, width: '100%', maxWidth: 560, alignSelf: 'center', justifyContent: 'center', padding: 24, paddingVertical: 48, gap: 16 },
  dialog: { width: '100%', maxWidth: 420, maxHeight: '85%', padding: 24, gap: 16 },
  image: { width: '100%', maxHeight: 180, alignSelf: 'center' },
  title: { fontSize: 20, fontWeight: '700' },
  pageTitle: { fontSize: 26 },
  bodyScroll: { flexGrow: 0, flexShrink: 1 },
  body: { fontSize: 16, lineHeight: 22 },
  button: { paddingVertical: 14, paddingHorizontal: 20, alignItems: 'center', minHeight: 48, justifyContent: 'center' },
  buttonText: { fontSize: 17, fontWeight: '600' },
  later: { paddingVertical: 12, alignItems: 'center', minHeight: 44, justifyContent: 'center' },
  laterPressed: { opacity: 0.6 },
  laterText: { fontSize: 16 },
});

/** The prompt's layout, without state: the modal for `content`, or null. */
export function UpdatePromptView({ content, onUpdate, onLater, theme: t, styles: s = {}, onLink, testID = 'update-prompt' }: UpdatePromptViewProps): ReactElement | null {
  if (!content) return null;
  const mandatory = content.kind !== 'recommended';
  const column = (
    <View
      testID={testID}
      accessibilityViewIsModal
      style={[
        mandatory ? base.page : [base.dialog, { backgroundColor: t.background, borderRadius: t.radius }],
        s.card,
      ]}
    >
      {content.image !== undefined ? <PromptImage source={content.image} style={s.image} testID={`${testID}-image`} /> : null}
      <Text testID={`${testID}-title`} accessibilityRole="header" style={[base.title, mandatory && base.pageTitle, { color: t.text }, s.title]}>
        {content.title}
      </Text>
      {content.body ? (
        <ScrollView style={base.bodyScroll} testID={`${testID}-body`}>
          <PlatformText
            source={content.body}
            format={content.format}
            style={[base.body, { color: t.text }, s.body]}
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
          base.button,
          { backgroundColor: t.accent, borderRadius: t.radius, opacity: pressed ? 0.8 : 1 },
          s.button,
        ]}
      >
        <Text style={[base.buttonText, { color: t.onAccent }, s.buttonText]}>{content.action}</Text>
      </Pressable>
      {content.later ? (
        <Pressable
          testID={`${testID}-later`}
          accessibilityRole="button"
          accessibilityLabel={content.later}
          onPress={onLater}
          style={({ pressed }) => [base.later, pressed && base.laterPressed, s.later]}
        >
          <Text style={[base.laterText, { color: t.muted }, s.laterText]}>{content.later}</Text>
        </Pressable>
      ) : null}
    </View>
  );
  return mandatory ? (
    // Back on Android does nothing: the app must not continue.
    <Modal visible animationType="fade" presentationStyle="fullScreen" statusBarTranslucent onRequestClose={() => {}}>
      <View style={[base.screen, { backgroundColor: t.background }, s.container]}>{column}</View>
    </Modal>
  ) : (
    <Modal visible transparent animationType="fade" statusBarTranslucent onRequestClose={onLater}>
      <View style={[base.backdrop, { backgroundColor: t.backdrop }, s.container]}>{column}</View>
    </Modal>
  );
}

/**
 * The image above the title (spec §6.0): fitted, at most 180 points high, never cropped. It shows
 * once its size is known; until then, or when it fails to load, the prompt shows without it.
 */
function PromptImage({ source, style, testID }: { source: ImageSourcePropType; style?: StyleProp<ImageStyle>; testID: string }): ReactElement | null {
  const [ratio, setRatio] = useState<number | null>(() => {
    const local = typeof source === 'number' ? Image.resolveAssetSource(source) : null;
    return local?.width && local.height ? local.width / local.height : null;
  });
  const uri = typeof source === 'object' && source !== null && !Array.isArray(source) ? (source as { uri?: string }).uri : undefined;
  useEffect(() => {
    if (!uri) return;
    let live = true;
    Image.getSize(
      uri,
      (w, h) => { if (live && w > 0 && h > 0) setRatio(w / h); },
      () => { if (live) setRatio(null); },
    );
    return () => { live = false; };
  }, [uri]);
  if (ratio === null) return null;
  return (
    <Image
      testID={testID}
      source={source}
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      resizeMode="contain"
      onError={() => setRatio(null)}
      style={[base.image, { aspectRatio: ratio }, style]}
    />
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
export function UpdatePrompt({ strings, image, theme, styles, onLink, onUpdate, onLater, testID }: UpdatePromptProps = {}): ReactElement | null {
  const ops = usePlatform();
  const updates = usePlatformModule('updates');
  const state = useStore(updates.state$);
  const scheme = useColorScheme();
  // Fetch the manifest's image as soon as it is known, so it is usually ready when the prompt opens.
  useEffect(() => {
    if (state.image) void Image.prefetch?.(state.image)?.catch(() => {});
  }, [state.image]);
  // Update was tapped on this prompt (spec §6.1 key): not again until it changes or the next launch.
  const [handledKey, setHandledKey] = useState<string | undefined>(undefined);
  if (state.outcome === 'recommended' && handledKey !== undefined && handledKey === state.promptKey) return null;

  const locale = ops.runtime.started$.get() ? ops.runtime.info().locale : undefined;
  const content = updatePromptContent(state, updates.text(), updatePromptStrings(locale, strings), image);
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
