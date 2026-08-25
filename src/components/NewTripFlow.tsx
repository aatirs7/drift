import { Image } from 'expo-image';
import { ChevronLeft, Search } from 'lucide-react-native';
import { memo, useEffect, useRef, useState } from 'react';
import type { ImageSourcePropType } from 'react-native';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { type Destination, searchLocalDestinations } from '@/data/destinations';
import { ONBOARDING_HEROES } from '@/data/seed';
import { isApiConfigured, searchDestinations } from '@/lib/api';
import type { DateString } from '@/data/types';
import { colors } from '@/theme/colors';
import {
  PHOTO_SCRIM,
  TOP_SCRIM_ALPHA,
  easedGradientColors,
  easedGradientLocations,
  easedScrim,
} from '@/theme/gradient';
import { HEADER_HEIGHT, ICON_SIZE, ICON_STROKE, SCREEN_PAD } from '@/theme/layout';
import { t } from '@/theme/type';
import { LinearGradient } from 'expo-linear-gradient';
import { type CalendarRange, InlineCalendar } from './InlineCalendar';
import { HeroPhoto } from './HeroPhoto';
import { PillButton } from './PillButton';
import { FieldInput } from './SheetField';

type Props = {
  visible: boolean;
  onClose: () => void;
  /** Resolves to the new trip's id. The caller decides where to go next. */
  onCreate: (input: {
    city: string;
    country: string;
    startDate: DateString;
    endDate: DateString;
  }) => Promise<string>;
  onCreated: (tripId: string) => void;
};

const EMPTY_RANGE: CalendarRange = { start: null, end: null };

/**
 * The backdrop for both stages.
 *
 * Deliberately one fixed photo rather than the destination's own. A fetched
 * photo is not curated, and a busy one sitting behind the calendar makes the
 * day numbers hard to read, which is the one thing this screen cannot afford.
 * The destination photo still gets its reveal: it is the hero on Trip Detail,
 * which is where this flow lands.
 */
const BACKDROP: ImageSourcePropType = ONBOARDING_HEROES.mountainDusk;

/**
 * Full screen, one question per screen: where, then when.
 *
 * This replaces the single sheet as the only way to create a trip. The
 * destination search and the calendar are the same pieces the sheet used, so
 * only the container and the pacing changed.
 *
 * The backdrop crossfades to the destination's own hero photo on select. That
 * photo has to be fetched through the API: UNSPLASH_ACCESS_KEY is server side
 * only. A slow or failed lookup simply leaves the bundled photo in place,
 * because the backdrop is atmosphere and must never block the flow.
 */
const BAND_RATIO = 0.32;

export function NewTripFlow({ visible, onClose, onCreate, onCreated }: Props) {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();

  const [stage, setStage] = useState<'where' | 'when'>('where');
  const [query, setQuery] = useState('');
  const [destination, setDestination] = useState<Destination | null>(null);
  const [range, setRange] = useState<CalendarRange>(EMPTY_RANGE);
  const [results, setResults] = useState<Destination[]>([]);
  const [saving, setSaving] = useState(false);
  const search = useRef(0);

  // Reset on open, so the closing animation plays over what the user had.
  useEffect(() => {
    if (!visible) return;
    setStage('where');
    setQuery('');
    setDestination(null);
    setRange(EMPTY_RANGE);
    setResults([]);
    setSaving(false);
  }, [visible]);

  // Debounced, because this is a network search on every keystroke. The
  // sequence number drops responses that arrive out of order, which is what
  // otherwise makes results flicker back to a shorter query.
  useEffect(() => {
    if (destination) {
      setResults([]);
      return;
    }

    const text = query.trim();
    if (text.length < 2) {
      setResults([]);
      return;
    }

    const local = searchLocalDestinations(text);
    if (!isApiConfigured()) {
      setResults(local);
      return;
    }

    const ticket = ++search.current;
    const timer = setTimeout(() => {
      void searchDestinations(text)
        .then(({ destinations }) => {
          if (ticket !== search.current) return;
          // An empty remote result is a real answer, not a failure, so it is
          // shown as is. The local list is only for an unreachable API.
          setResults(destinations);
        })
        .catch(() => {
          if (ticket !== search.current) return;
          setResults(local);
        });
    }, 250);

    return () => clearTimeout(timer);
  }, [query, destination]);

  function choose(picked: Destination) {
    setDestination(picked);
    setQuery(`${picked.city}, ${picked.country}`);
    setStage('when');
  }

  async function create() {
    if (!destination || !range.start || !range.end || saving) return;
    setSaving(true);
    try {
      const id = await onCreate({
        city: destination.city,
        country: destination.country,
        startDate: range.start,
        endDate: range.end,
      });
      onCreated(id);
    } catch {
      // The store surfaces the error on the screen underneath. Stay open so
      // the entered dates are not thrown away.
      setSaving(false);
    }
  }

  function back() {
    if (stage === 'when') {
      // Keep the destination. Back is a correction, not a restart.
      setStage('where');
      return;
    }
    onClose();
  }

  return (
    <Modal
      visible={visible}
      animationType="slide"
      statusBarTranslucent
      presentationStyle="overFullScreen"
      transparent
      onRequestClose={back}
    >
      <View style={styles.screen}>
        <Backdrop stage={stage} height={height} />

        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.fill}
        >
          <View style={[styles.header, { paddingTop: insets.top }]}>
            <Pressable
              onPress={back}
              hitSlop={12}
              accessibilityRole="button"
              accessibilityLabel={stage === 'when' ? 'Back' : 'Close'}
              style={({ pressed }) => [styles.back, pressed && styles.pressed]}
            >
              <ChevronLeft size={22} strokeWidth={ICON_STROKE} color={colors.textPrimary} />
            </Pressable>
          </View>

          {stage === 'where' ? (
            <View style={styles.body}>
              <Text style={[t('microLabel'), styles.label]}>New trip</Text>
              <Text style={[t('onboardTitle'), styles.prompt]}>Where to?</Text>

              <View style={styles.searchRow}>
                <Search
                  size={ICON_SIZE}
                  strokeWidth={ICON_STROKE}
                  color={colors.textTertiary}
                  style={styles.searchIcon}
                />
                <FieldInput
                  value={query}
                  onChangeText={(text) => {
                    setQuery(text);
                    // Only when there is something to clear. Setting it on
                    // every keystroke was a second render per character.
                    if (destination) setDestination(null);
                  }}
                  placeholder="Search a city"
                  // Not "words". iOS rewrites the text as you type under that,
                  // and a controlled input then fights the native field.
                  // Matching is case insensitive on both sides anyway, and
                  // selecting a result replaces the text outright.
                  autoCapitalize="none"
                  autoFocus
                />
              </View>

              {results.map((result) => (
                <Pressable
                  key={`${result.city}-${result.country}`}
                  onPress={() => choose(result)}
                  accessibilityRole="button"
                  accessibilityLabel={`${result.city}, ${result.country}`}
                  style={({ pressed }) => [styles.result, pressed && styles.pressed]}
                >
                  <Text style={t('sheetValue')} numberOfLines={1}>
                    {result.city}
                    <Text style={styles.country}>{`, ${result.country}`}</Text>
                  </Text>
                </Pressable>
              ))}
            </View>
          ) : (
            <View style={styles.body}>
              <Text style={[t('microLabel'), styles.label]} numberOfLines={1}>
                {destination ? `${destination.city}, ${destination.country}` : 'New trip'}
              </Text>
              <Text style={[t('onboardTitle'), styles.prompt]}>When?</Text>

              <View style={styles.calendar}>
                <InlineCalendar mode="range" value={range} onChange={setRange} />
              </View>

              <View style={[styles.footer, { paddingBottom: insets.bottom + 16 }]}>
                <PillButton
                  label="Create trip"
                  onPress={create}
                  disabled={!range.start || !range.end}
                  busy={saving}
                />
              </View>
            </View>
          )}
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}

/**
 * The photo behind the flow, memoized on purpose.
 *
 * It does not depend on anything the user types, but it used to re-render on
 * every keystroke along with two eleven stop gradients, because it lived
 * inline in the component. A controlled TextInput whose re-render is slow
 * falls out of step with the native text field, and that is what made letters
 * appear to glitch while typing a destination.
 */
const Backdrop = memo(function Backdrop({
  stage,
  height,
}: {
  stage: 'where' | 'when';
  height: number;
}) {
  if (stage === 'when') {
    // The calendar needs a plain field behind it. HeroPhoto ends on exactly
    // `bg`, so below the band there is nothing to compete with the day
    // numbers, which a full bleed photo always does.
    return (
      <View style={[styles.band, { height: Math.round(height * BAND_RATIO) }]}>
        <HeroPhoto source={BACKDROP} heightRatio={BAND_RATIO} />
        {/* The destination sits on this band as a dim micro-label, and dim
            grey on bright snow is unreadable. */}
        <View style={styles.bandScrim} />
      </View>
    );
  }

  return (
    <>
      <Image
        source={BACKDROP}
        style={StyleSheet.absoluteFill}
        contentFit="cover"
        transition={0}
        cachePolicy="memory-disk"
      />
      <View style={styles.photoScrim} />

      {/* The prompt sits at the top, so the top has to be dark enough to
          carry white type. Same scrim the hero uses, same reason. */}
      <LinearGradient
        colors={easedScrim(TOP_SCRIM_ALPHA + 0.3)}
        locations={easedGradientLocations}
        start={{ x: 0.5, y: 1 }}
        end={{ x: 0.5, y: 0 }}
        style={styles.topScrim}
      />

      <LinearGradient
        colors={easedGradientColors}
        locations={easedGradientLocations}
        start={{ x: 0.5, y: 0.25 }}
        end={{ x: 0.5, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
    </>
  );
});

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  fill: {
    flex: 1,
  },
  photoScrim: {
    pointerEvents: 'none',
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: PHOTO_SCRIM,
  },
  band: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    overflow: 'hidden',
  },
  bandScrim: {
    pointerEvents: 'none',
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: colors.scrim,
  },
  topScrim: {
    pointerEvents: 'none',
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: '52%',
  },
  header: {
    height: HEADER_HEIGHT + 44,
    justifyContent: 'flex-end',
    paddingHorizontal: SCREEN_PAD,
  },
  back: {
    width: 32,
    height: 32,
    marginLeft: -8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: {
    flex: 1,
    paddingTop: 18,
  },
  label: {
    paddingHorizontal: SCREEN_PAD,
    marginBottom: 10,
  },
  prompt: {
    paddingHorizontal: SCREEN_PAD,
    marginBottom: 26,
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: SCREEN_PAD,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.hairline,
  },
  searchIcon: {
    marginRight: 12,
  },
  result: {
    paddingHorizontal: SCREEN_PAD,
    paddingVertical: 15,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.hairline,
  },
  country: {
    color: colors.textSecondary,
  },
  calendar: {
    flex: 1,
    minHeight: 260,
  },
  footer: {
    paddingHorizontal: SCREEN_PAD,
    paddingTop: 12,
  },
  pressed: {
    opacity: 0.55,
  },
});
