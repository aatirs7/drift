import { useRouter } from 'expo-router';
import { ChevronRight, Plus, User } from 'lucide-react-native';
import { useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { NewTripFlow } from '@/components/NewTripFlow';
import { EmptyState } from '@/components/EmptyState';
import { HeaderBar } from '@/components/HeaderBar';
import { HeroCreditLine } from '@/components/HeroCreditLine';
import { HeroPhoto } from '@/components/HeroPhoto';
import { ListRow } from '@/components/ListRow';
import { PillButton } from '@/components/PillButton';
import { ProfileSheet } from '@/components/ProfileSheet';
import { SectionLabel } from '@/components/SectionLabel';
import { StackedDate } from '@/components/StackedDate';
import { Countdown, DayTicks } from '@/components/TripProgress';
import { useHeroRotation } from '@/data/heroRotation';
import { useTrips } from '@/data/store';
import { confirmDeleteTrip } from '@/lib/confirm';
import { iconForType } from '@/lib/icons';
import {
  dayOfTrip,
  daysToDeparture,
  featuredTrip,
  firstItems,
  formatTripRange,
  itemSubtitle,
  itemsForDate,
  pastTrips,
  stackedDate,
  tripLengthDays,
  tripName,
  tripStatus,
  upcomingTrips,
} from '@/lib/trips';
import { colors } from '@/theme/colors';
import { HERO_HOME, ICON_STROKE, MAX_ROWS, SCREEN_PAD, SECTION_GAP } from '@/theme/layout';
import { t } from '@/theme/type';

/** Rows of the featured trip shown inline on Home. */
const FEATURED_ROWS = 3;

export default function Home() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { trips, items, today, loading, error, offline, refresh, addTrip, removeTrip } =
    useTrips();
  const [adding, setAdding] = useState(false);
  const [profile, setProfile] = useState(false);

  const featured = featuredTrip(trips, today);

  // Above the early return below: hooks cannot be called conditionally, and
  // this one deliberately accepts null so the loading and empty branches get a
  // photo too.
  const hero = useHeroRotation(featured ?? null);

  // First run deliberately lands on the empty state rather than opening the
  // creation flow. Being dropped straight into a city search gives no sense of
  // where you are. The empty state introduces the app and offers the same
  // action, one tap away.

  const header = (
    <HeaderBar
      wordmark="Drift"
      actions={[
        { icon: Plus, label: 'Add trip', onPress: () => setAdding(true) },
        { icon: User, label: 'Profile', onPress: () => setProfile(true) },
      ]}
    />
  );

  const sheets = (
    <>
      <NewTripFlow
        visible={adding}
        onClose={() => setAdding(false)}
        onCreate={addTrip}
        onCreated={(tripId, planning) => {
          setAdding(false);
          // Both buttons land on the new trip. `planning` says whether to open
          // the planner once there, which the trip screen reads off the route
          // rather than being told twice.
          router.push(planning ? `/trip/${tripId}?plan=1` : `/trip/${tripId}`);
        }}
      />
      <ProfileSheet visible={profile} onClose={() => setProfile(false)} />
    </>
  );

  if (!featured) {
    return (
      <View style={styles.screen}>
        {header}
        {loading ? (
          <>
            {/* A photo rather than a bare spinner, and the same photo the
                empty state will settle on, so nothing swaps underneath. */}
            <HeroPhoto source={hero.source} heightRatio={HERO_HOME} />
            <View style={styles.centered}>
              <ActivityIndicator color={colors.textTertiary} />
            </View>
          </>
        ) : (
          <EmptyState onStart={() => setAdding(true)} offline={offline} />
        )}
        {sheets}
      </View>
    );
  }

  const status = tripStatus(featured, today);
  const isCurrent = status === 'current';

  const rows = isCurrent
    ? itemsForDate(items, featured.id, today).slice(0, FEATURED_ROWS)
    : firstItems(items, featured.id, FEATURED_ROWS);

  const upcoming = upcomingTrips(trips, today).filter((trip) => trip.id !== featured.id);
  const past = pastTrips(trips, today);

  return (
    <View style={styles.screen}>
      {header}

      <ScrollView
        contentContainerStyle={{ paddingBottom: insets.bottom + 40 }}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={loading}
            onRefresh={refresh}
            tintColor={colors.textTertiary}
          />
        }
      >
        <HeroPhoto source={hero.source} heightRatio={HERO_HOME} transition={220}>
          {/*
            The hero is the only way into a trip that has no items yet, which
            a freshly added one never does.
          */}
          <Pressable
            onPress={() => router.push(`/trip/${featured.id}`)}
            onLongPress={() => confirmDeleteTrip(tripName(featured), () => removeTrip(featured.id))}
            accessibilityRole="button"
            accessibilityLabel={tripName(featured)}
            style={styles.featured}
          >
            <View style={styles.featuredHead}>
              <Text style={t('microLabel')}>{isCurrent ? 'Current trip' : 'Next trip'}</Text>
              <StackedDate lines={stackedDate(today, status)} />
            </View>

            <View style={styles.titleRow}>
              <Text style={t('heroTitle')}>{tripName(featured)}</Text>
              <ChevronRight
                size={20}
                strokeWidth={ICON_STROKE}
                color={colors.textTertiary}
                style={styles.titleChevron}
              />
            </View>

            {isCurrent ? (
              <DayTicks day={dayOfTrip(featured, today)} total={tripLengthDays(featured)} />
            ) : (
              <Countdown days={daysToDeparture(featured, today)} />
            )}
          </Pressable>
        </HeroPhoto>

        <HeroCreditLine credit={hero.credit} />

        {error ? <Text style={[t('rowMeta'), styles.error]}>{error} Showing saved trips.</Text> : null}

        <View style={styles.rows}>
          {rows.map((item, i) => (
            <ListRow
              key={item.id}
              icon={iconForType(item.type)}
              title={item.title}
              subtitle={itemSubtitle(item)}
              meta={item.time}
              chevron
              last={i === rows.length - 1}
              onPress={() => router.push(`/trip/${featured.id}`)}
            />
          ))}
        </View>

        {upcoming.length > 0 ? (
          <>
            <SectionLabel
              label="Upcoming"
              action="View all"
              onActionPress={() => router.push('/trips')}
            />
            {upcoming.slice(0, MAX_ROWS).map((trip, i, shown) => (
              <ListRow
                key={trip.id}
                title={tripName(trip)}
                subtitle={formatTripRange(trip)}
                chevron
                last={i === shown.length - 1}
                onPress={() => router.push(`/trip/${trip.id}`)}
                onLongPress={() => confirmDeleteTrip(tripName(trip), () => removeTrip(trip.id))}
              />
            ))}
          </>
        ) : null}

        {past.length > 0 ? (
          <>
            <SectionLabel
              label="Past trips"
              action="View all"
              onActionPress={() => router.push('/trips')}
            />
            {past.slice(0, MAX_ROWS).map((trip, i, shown) => (
              <ListRow
                key={trip.id}
                title={tripName(trip)}
                subtitle={formatTripRange(trip)}
                dim
                last={i === shown.length - 1}
                onPress={() => router.push(`/trip/${trip.id}`)}
                onLongPress={() => confirmDeleteTrip(tripName(trip), () => removeTrip(trip.id))}
              />
            ))}
          </>
        ) : null}
        <View style={styles.addTrip}>
          <PillButton label="Add a trip" onPress={() => setAdding(true)} variant="outline" />
        </View>
      </ScrollView>

      {sheets}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  featured: {
    paddingHorizontal: SCREEN_PAD,
    paddingBottom: 18,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  titleChevron: {
    marginLeft: 6,
    marginTop: 2,
  },
  featuredHead: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  error: {
    paddingHorizontal: SCREEN_PAD,
    paddingTop: 10,
  },
  rows: {
    marginTop: 4,
  },
  addTrip: {
    // The header plus is easy to miss, and it is the only way to add a trip
    // once the empty state and its button are gone.
    paddingHorizontal: SCREEN_PAD,
    marginTop: SECTION_GAP,
  },
});
