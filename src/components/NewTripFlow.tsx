import { Image } from "expo-image";
import { ChevronLeft, Mic, Search } from "lucide-react-native";
import { memo, useCallback, useEffect, useRef, useState } from "react";
import type { ImageSourcePropType } from "react-native";
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  type TextInput,
  View,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { type Destination, searchLocalDestinations } from "@/data/destinations";
import { ONBOARDING_HEROES } from "@/data/seed";
import { isApiConfigured, searchDestinations } from "@/lib/api";
import type { DateString } from "@/data/types";
import { TASTE_CHIPS, composeTaste } from "@/data/tasteChips";
import { todayString } from "@/lib/dates";
import { useDictation } from "@/lib/dictation";
import { colors } from "@/theme/colors";
import {
  PHOTO_SCRIM,
  TOP_SCRIM_ALPHA,
  easedGradientColors,
  easedGradientLocations,
  easedScrim,
} from "@/theme/gradient";
import {
  HEADER_HEIGHT,
  ICON_SIZE,
  ICON_STROKE,
  SCREEN_PAD,
} from "@/theme/layout";
import { t } from "@/theme/type";
import { LinearGradient } from "expo-linear-gradient";
import { type CalendarRange, InlineCalendar } from "./InlineCalendar";
import { HeroPhoto } from "./HeroPhoto";
import { PillButton } from "./PillButton";
import { FieldInput } from "./SheetField";

type Props = {
  visible: boolean;
  onClose: () => void;
  /** Resolves to the new trip's id. The caller decides where to go next. */
  onCreate: (input: {
    city: string;
    country: string;
    startDate: DateString;
    endDate: DateString;
    taste?: string;
  }) => Promise<string>;
  /**
   * `planning` is true when they left through "Start planning" rather than
   * "I'll plan later", so the caller knows whether to open the planner on
   * arrival. The flow does not navigate: it only reports how it ended.
   */
  onCreated: (tripId: string, planning: boolean) => void;
};

const EMPTY_RANGE: CalendarRange = { start: null, end: null };

type Stage = "where" | "when" | "taste";

/**
 * The backdrop for every stage.
 *
 * Deliberately one fixed photo rather than the destination's own. A fetched
 * photo is not curated, and a busy one sitting behind the calendar makes the
 * day numbers hard to read, which is the one thing this screen cannot afford.
 * The destination photo still gets its reveal: it is the hero on Trip Detail,
 * which is where this flow lands.
 */
const BACKDROP: ImageSourcePropType = ONBOARDING_HEROES.mountainDusk;

/**
 * Full screen, one question per screen: where, then when, then what kind.
 *
 * This replaces the single sheet as the only way to create a trip. The
 * destination search and the calendar are the same pieces the sheet used, so
 * only the container and the pacing changed.
 *
 * Nothing is written until the third stage is left, by either of its buttons.
 * The flow can be abandoned at any point before that and the database will
 * never know it happened.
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

  const [stage, setStage] = useState<Stage>("where");
  const [query, setQuery] = useState("");
  const [destination, setDestination] = useState<Destination | null>(null);
  const [range, setRange] = useState<CalendarRange>(EMPTY_RANGE);
  const [results, setResults] = useState<Destination[]>([]);
  const [taste, setTaste] = useState("");
  const [saving, setSaving] = useState(false);
  const search = useRef(0);
  // The dictation glyph focuses the field rather than listening itself. The
  // iOS keyboard already has a microphone, and a second speech stack would be
  // a permission prompt and a dependency to say the same thing.
  const tasteInput = useRef<TextInput | null>(null);
  const dictation = useDictation(taste, setTaste);
  /**
   * Which chips are on.
   *
   * The composed sentence is the field's value while any are selected, and
   * typing takes over: an edit no longer matches the selection, so the
   * selection clears rather than fighting the cursor for the field.
   */
  const [picked, setPicked] = useState<Set<string>>(new Set());

  function toggleChip(label: string) {
    const next = new Set(picked);
    if (next.has(label)) next.delete(label);
    else next.add(label);
    setPicked(next);
    setTaste(composeTaste(next));
  }

  function typeTaste(text: string) {
    setTaste(text);
    if (picked.size > 0) setPicked(new Set());
  }

  // Reset on open, so the closing animation plays over what the user had.
  useEffect(() => {
    if (!visible) return;
    setStage("where");
    setQuery("");
    setDestination(null);
    setRange(EMPTY_RANGE);
    setResults([]);
    setTaste("");
    setPicked(new Set());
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

  // Stable, so the memoized results list is not rebuilt by a new function
  // identity on every keystroke, which would undo the point of memoizing it.
  const choose = useCallback((picked: Destination) => {
    setDestination(picked);
    setQuery(`${picked.city}, ${picked.country}`);
    setStage("when");
  }, []);

  /**
   * Create the trip, and leave.
   *
   * This is the only place a trip row is created, which is why the When stage
   * now advances instead of saving. Someone who opens the flow, picks Kyoto,
   * picks dates and then changes their mind leaves nothing behind. Before
   * this, they left a trip.
   */
  async function create(planning: boolean) {
    if (!destination || !range.start || !range.end || saving) return;
    setSaving(true);
    try {
      const id = await onCreate({
        city: destination.city,
        country: destination.country,
        startDate: range.start,
        endDate: range.end,
        taste: taste.trim(),
      });
      onCreated(id, planning);
    } catch {
      // The store surfaces the error on the screen underneath. Stay open so
      // everything entered is not thrown away.
      setSaving(false);
    }
  }

  function back() {
    // Back is a correction, not a restart, so every stage keeps what the ones
    // before it collected.
    if (stage === "taste") {
      setStage("when");
      return;
    }
    if (stage === "when") {
      setStage("where");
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
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          style={styles.fill}
        >
          <View style={[styles.header, { paddingTop: insets.top }]}>
            <Pressable
              onPress={back}
              hitSlop={12}
              accessibilityRole="button"
              accessibilityLabel={stage === "when" ? "Back" : "Close"}
              style={({ pressed }) => [styles.back, pressed && styles.pressed]}
            >
              <ChevronLeft
                size={22}
                strokeWidth={ICON_STROKE}
                color={colors.textPrimary}
              />
            </Pressable>
          </View>

          {stage === "where" ? (
            <View style={styles.body}>
              <Text style={[t("microLabel"), styles.label]}>New trip</Text>
              <Text style={[t("onboardTitle"), styles.prompt]}>Where to?</Text>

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

              <SearchResults results={results} onChoose={choose} />
            </View>
          ) : stage === "when" ? (
            <View style={styles.body}>
              <Text style={[t("microLabel"), styles.label]} numberOfLines={1}>
                {destination
                  ? `${destination.city}, ${destination.country}`
                  : "New trip"}
              </Text>
              <Text style={[t("onboardTitle"), styles.prompt]}>When?</Text>

              <View style={styles.calendar}>
                <InlineCalendar
                  mode="range"
                  value={range}
                  onChange={setRange}
                  // Nobody plans a trip they have already taken. The calendar
                  // opens on this month with everything before today dimmed
                  // and untappable, rather than opening somewhere in the past
                  // and asking the traveller to scroll out of it.
                  minDate={todayString()}
                />
              </View>

              <View
                style={[styles.footer, { paddingBottom: insets.bottom + 16 }]}
              >
                <PillButton
                  label="Create trip"
                  onPress={() => setStage("taste")}
                  disabled={!range.start || !range.end}
                />
              </View>
            </View>
          ) : (
            /*
              What kind of trip.

              Left aligned, on the same type scale as Where to? and When?, so
              the three questions read as one sequence rather than as two
              screens and a form. The mockup centred this one; matching the two
              stages it follows matters more than matching the render.
            */
            <View style={styles.body}>
              <Text style={[t("microLabel"), styles.label]} numberOfLines={1}>
                {destination
                  ? `${destination.city}, ${destination.country}`
                  : "New trip"}
              </Text>
              <Text style={[t("onboardTitle"), styles.prompt]}>
                What kind of trip?
              </Text>

              <View style={styles.tasteField}>
                {/*
                  The input carries the flex, not the row.

                  A TextInput sizes to its content, so without this it grew
                  past the row and pushed the microphone off the right edge of
                  the screen. The glyph is not decoration: it is the only thing
                  on the screen that says dictation is available.
                */}
                <View style={styles.tasteInput}>
                  <FieldInput
                    inputRef={tasteInput}
                    value={taste}
                    onChangeText={typeTaste}
                    placeholder="First time in Japan, food obsessed, one slow day"
                    multiline
                  />
                </View>
                <Pressable
                  onPress={dictation.toggle}
                  hitSlop={12}
                  accessibilityRole="button"
                  accessibilityLabel={
                    dictation.listening ? "Stop dictating" : "Dictate"
                  }
                  accessibilityState={{ selected: dictation.listening }}
                  style={({ pressed }) => [
                    styles.mic,
                    pressed && styles.pressed,
                  ]}
                >
                  <Mic
                    size={ICON_SIZE}
                    strokeWidth={ICON_STROKE}
                    color={
                      dictation.listening ? colors.accent : colors.textTertiary
                    }
                  />
                </Pressable>
              </View>

              {dictation.problem ? (
                <Text style={[t("rowMeta"), styles.dictationNote]}>
                  {dictation.problem}
                </Text>
              ) : null}

              {/* Somewhere to start for anyone who does not want to write. Each
                  fills the field and stays editable, because the point is the
                  traveller's own words and not the three we suggested. */}
              <View style={styles.chips}>
                {TASTE_CHIPS.map((chip) => (
                  <View key={chip.label} style={styles.chip}>
                    <PillButton
                      label={chip.label}
                      onPress={() => toggleChip(chip.label)}
                      // Filled when it is on. An outline pill that is selected
                      // and an outline pill that is not have to look like two
                      // different things, and the app only has one accent.
                      variant={picked.has(chip.label) ? "solid" : "outline"}
                      compact
                    />
                  </View>
                ))}
              </View>

              <View
                style={[styles.footer, { paddingBottom: insets.bottom + 16 }]}
              >
                <PillButton
                  label="Start planning"
                  onPress={() => void create(true)}
                  busy={saving}
                />
                <Pressable
                  onPress={() => void create(false)}
                  disabled={saving}
                  accessibilityRole="button"
                  style={({ pressed }) => [
                    styles.later,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text style={t("rowMeta")}>I'll plan later</Text>
                </Pressable>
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
/**
 * The search results, memoized away from the typing.
 *
 * A controlled TextInput re-renders its whole tree on every keystroke, and
 * this tree contains a modal, two eleven stop gradients and, once results
 * arrive, a list of rows. When that work does not finish inside a frame the
 * native field and React's idea of the value drift apart, and the letters
 * appear to stutter and jump as they are typed.
 *
 * The backdrop was memoized for this reason once already. This is the other
 * half: the rows only change when the results change, so they are only rebuilt
 * when the results change, and a keystroke that finds the same list does
 * almost no work at all.
 */
const SearchResults = memo(function SearchResults({
  results,
  onChoose,
}: {
  results: Destination[];
  onChoose: (picked: Destination) => void;
}) {
  return (
    <>
      {results.map((result) => (
        <Pressable
          key={`${result.city}-${result.country}`}
          onPress={() => onChoose(result)}
          accessibilityRole="button"
          accessibilityLabel={`${result.city}, ${result.country}`}
          style={({ pressed }) => [styles.result, pressed && styles.pressed]}
        >
          <Text style={t("sheetValue")} numberOfLines={1}>
            {result.city}
            <Text style={styles.country}>{`, ${result.country}`}</Text>
          </Text>
        </Pressable>
      ))}
    </>
  );
});

const Backdrop = memo(function Backdrop({
  stage,
  height,
}: {
  stage: Stage;
  height: number;
}) {
  if (stage === "when") {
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
    pointerEvents: "none",
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: PHOTO_SCRIM,
  },
  band: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    overflow: "hidden",
  },
  bandScrim: {
    pointerEvents: "none",
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: colors.scrim,
  },
  topScrim: {
    pointerEvents: "none",
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    height: "52%",
  },
  header: {
    height: HEADER_HEIGHT + 44,
    justifyContent: "flex-end",
    paddingHorizontal: SCREEN_PAD,
  },
  back: {
    width: 32,
    height: 32,
    marginLeft: -8,
    alignItems: "center",
    justifyContent: "center",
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
    flexDirection: "row",
    alignItems: "center",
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
  tasteInput: {
    flex: 1,
  },
  tasteField: {
    flexDirection: "row",
    alignItems: "flex-start",
    paddingHorizontal: SCREEN_PAD,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.hairline,
  },
  mic: {
    width: 44,
    height: 44,
    marginLeft: 4,
    marginRight: -10,
    marginTop: -10,
    alignItems: "center",
    justifyContent: "center",
  },
  dictationNote: {
    paddingHorizontal: SCREEN_PAD,
    paddingTop: 10,
  },
  chips: {
    flexDirection: "row",
    flexWrap: "wrap",
    paddingHorizontal: SCREEN_PAD,
    paddingTop: 16,
  },
  chip: {
    marginRight: 8,
    marginBottom: 8,
  },
  later: {
    alignItems: "center",
    paddingTop: 16,
  },
  footer: {
    paddingHorizontal: SCREEN_PAD,
    paddingTop: 12,
  },
  pressed: {
    opacity: 0.55,
  },
});
