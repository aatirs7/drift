import { useRef } from 'react';
import type { ImageSourcePropType } from 'react-native';
import {
  FlatList,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ONBOARDING_HEROES } from '@/data/seed';
import { iconForType } from '@/lib/icons';
import { colors } from '@/theme/colors';
import { HEADER_HEIGHT, ICON_STROKE, SCREEN_PAD } from '@/theme/layout';
import { t } from '@/theme/type';
import { AppleMark } from './AppleMark';
import { HeroPhoto } from './HeroPhoto';
import { PillButton } from './PillButton';

type Slide = {
  key: string;
  hero: ImageSourcePropType;
  label: string;
  title: string;
  /** Only the itinerary slide carries the type icons. */
  icons?: boolean;
};

const SLIDES: Slide[] = [
  {
    key: 'kept',
    hero: ONBOARDING_HEROES.mountainDusk,
    label: 'For people going places',
    title: 'Every trip, beautifully kept.',
  },
  {
    key: 'itinerary',
    hero: ONBOARDING_HEROES.autumnForest,
    label: 'Your itinerary',
    title: 'Flights, hotels, days. One place.',
    icons: true,
  },
  {
    key: 'offline',
    hero: ONBOARDING_HEROES.blossomNight,
    label: 'Wherever you land',
    title: 'Your plans, even offline.',
  },
];

const ICON_ROW = ['flight', 'hotel', 'food'] as const;

const HERO_RATIO = 0.58;

type Props = {
  /** Called when either sign in button is pressed. */
  onDone: () => void;
};

/**
 * First launch: three slides, then the sign in screen. One horizontal pager,
 * so swiping off the last slide lands on sign in rather than dead ending.
 *
 * Neither sign in button authenticates. Clerk is deferred, so both fall
 * through to the passcode gate, which is still the real door.
 */
export function Onboarding({ onDone }: Props) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const list = useRef<FlatList<Slide | null>>(null);

  // A trailing null is the sign in page. Keeping it in the same list is what
  // makes the swipe from the last slide continuous.
  const pages: (Slide | null)[] = [...SLIDES, null];

  return (
    <View style={styles.screen}>
      <FlatList
        ref={list}
        data={pages}
        keyExtractor={(page, i) => page?.key ?? `signin-${i}`}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
        renderItem={({ item, index: i }) =>
          item ? (
            <SlideView
              slide={item}
              width={width}
              height={height}
              index={i}
              total={SLIDES.length}
            />
          ) : (
            <SignIn
              width={width}
              height={height}
              bottomInset={insets.bottom}
              onDone={onDone}
            />
          )
        }
      />

      <Text style={[t('wordmark'), styles.wordmark, { top: insets.top + 12 }]}>Drift</Text>
    </View>
  );
}

function SlideView({
  slide,
  width,
  height,
  index,
  total,
}: {
  slide: Slide;
  width: number;
  height: number;
  index: number;
  total: number;
}) {
  return (
    <View style={[styles.page, { width, height }]}>
      <HeroPhoto source={slide.hero} heightRatio={HERO_RATIO} />

      <View style={styles.block}>
        <Text style={[t('microLabel'), styles.label]}>{slide.label}</Text>
        <Text style={t('onboardTitle')}>{slide.title}</Text>

        {slide.icons ? (
          <View style={styles.icons}>
            {ICON_ROW.map((type) => {
              const Icon = iconForType(type);
              return (
                <Icon
                  key={type}
                  size={22}
                  strokeWidth={ICON_STROKE}
                  color={colors.textSecondary}
                />
              );
            })}
          </View>
        ) : null}
      </View>

      <View style={styles.dots}>
        {Array.from({ length: total }, (_, i) => (
          <View key={i} style={[styles.dot, i === index && styles.dotActive]} />
        ))}
      </View>
    </View>
  );
}

function SignIn({
  width,
  height,
  bottomInset,
  onDone,
}: {
  width: number;
  height: number;
  bottomInset: number;
  onDone: () => void;
}) {
  return (
    <View style={[styles.page, { width, height }]}>
      <HeroPhoto source={ONBOARDING_HEROES.mountainDusk} heightRatio={HERO_RATIO} />

      <View style={styles.block}>
        <Text style={t('heroTitle')}>Where to first?</Text>
        <Text style={[t('emptyBody'), styles.subtitle]}>Sign in to start your first trip</Text>
      </View>

      <View style={[styles.actions, { paddingBottom: bottomInset + 20 }]}>
        <PillButton label="Continue with Apple" onPress={onDone} glyph={<AppleMark />} />
        <PillButton label="Continue with email" onPress={onDone} variant="outline" />

        <Text style={[t('rowMeta'), styles.legal]}>
          By continuing you agree to the Terms and the Privacy Policy.
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  page: {
    // Width and height are both set in pixels at the call site. These are rows
    // in a horizontal list: flex would grow the page along the main axis and
    // fight its width, and a percentage height has no definite parent to
    // resolve against, which leaves the sign in buttons nothing to sit against.
    backgroundColor: colors.bg,
  },
  wordmark: {
    position: 'absolute',
    left: SCREEN_PAD,
    height: HEADER_HEIGHT,
  },
  block: {
    paddingHorizontal: SCREEN_PAD,
    // Pulls the copy up into the faded tail of the photo, the way every other
    // screen sits its title against the hero.
    marginTop: -28,
  },
  label: {
    marginBottom: 10,
  },
  icons: {
    flexDirection: 'row',
    gap: 18,
    marginTop: 22,
  },
  subtitle: {
    marginTop: 8,
  },
  actions: {
    marginTop: 'auto',
    paddingHorizontal: SCREEN_PAD,
    gap: 12,
  },
  legal: {
    textAlign: 'center',
    marginTop: 6,
  },
  dots: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 8,
    marginTop: 30,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.textTertiary,
    opacity: 0.5,
  },
  dotActive: {
    backgroundColor: colors.accent,
    opacity: 1,
  },
});
