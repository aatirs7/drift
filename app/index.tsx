import { useRouter } from 'expo-router';
import { Bell, Plus, User } from 'lucide-react-native';
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { EmptyState } from '@/components/EmptyState';
import { HeaderBar } from '@/components/HeaderBar';
import { HeroCreditLine } from '@/components/HeroCreditLine';
import { HeroPhoto } from '@/components/HeroPhoto';
import { ListRow } from '@/components/ListRow';
import { SectionLabel } from '@/components/SectionLabel';
import { StackedDate } from '@/components/StackedDate';
import { Countdown, DayTicks } from '@/components/TripProgress';
import { useTrips } from '@/data/store';
import { iconForType } from '@/lib/icons';
import {
  dayOfTrip,
  daysToDeparture,
  featuredTrip,
  firstItems,
  formatTripRange,
  itemsForDate,
  pastTrips,
  stackedDate,
  tripLengthDays,
  tripName,
  tripStatus,
  upcomingTrips,
} from '@/lib/trips';
import { colors } from '@/theme/colors';
import { HERO_HOME, MAX_ROWS, SCREEN_PAD } from '@/theme/layout';
import { t } from '@/theme/type';

/** Rows of the featured trip shown inline on Home. */
const FEATURED_ROWS = 3;

export default function Home() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { trips, items, today, loading, error, refresh } = useTrips();

  const featured = featuredTrip(trips, today);

  if (!featured) {
    return (
      <View style={styles.screen}>
        <HeaderBar
          wordmark="Drift"
          actions={[
            { icon: Plus, label: 'Add trip' },
            { icon: User, label: 'Profile' },
          ]}
        />
        {loading ? (
          <View style={styles.centered}>
            <ActivityIndicator color={colors.textTertiary} />
          </View>
        ) : (
          <EmptyState />
        )}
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
      <HeaderBar
        wordmark="Drift"
        actions={[
          { icon: Bell, label: 'Notifications' },
          { icon: User, label: 'Profile' },
        ]}
      />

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
        <HeroPhoto source={featured.hero} heightRatio={HERO_HOME}>
          <View style={styles.featured}>
            <View style={styles.featuredHead}>
              <Text style={t('microLabel')}>{isCurrent ? 'Current trip' : 'Next trip'}</Text>
              <StackedDate lines={stackedDate(today, status)} />
            </View>

            <Text style={t('heroTitle')}>{tripName(featured)}</Text>

            {isCurrent ? (
              <DayTicks day={dayOfTrip(featured, today)} total={tripLengthDays(featured)} />
            ) : (
              <Countdown days={daysToDeparture(featured, today)} />
            )}
          </View>
        </HeroPhoto>

        <HeroCreditLine credit={featured.credit} />

        {error ? <Text style={[t('rowMeta'), styles.error]}>{error} Showing saved trips.</Text> : null}

        <View style={styles.rows}>
          {rows.map((item, i) => (
            <ListRow
              key={item.id}
              icon={iconForType(item.type)}
              title={item.title}
              subtitle={item.subtitle}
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
              action={upcoming.length > MAX_ROWS ? 'View all' : undefined}
              onActionPress={() => router.push('/trips?filter=upcoming')}
            />
            {upcoming.slice(0, MAX_ROWS).map((trip, i, shown) => (
              <ListRow
                key={trip.id}
                title={tripName(trip)}
                subtitle={formatTripRange(trip)}
                chevron
                last={i === shown.length - 1}
                onPress={() => router.push(`/trip/${trip.id}`)}
              />
            ))}
          </>
        ) : null}

        {past.length > 0 ? (
          <>
            <SectionLabel
              label="Past trips"
              action={past.length > MAX_ROWS ? 'View all' : undefined}
              onActionPress={() => router.push('/trips?filter=past')}
            />
            {past.slice(0, MAX_ROWS).map((trip, i, shown) => (
              <ListRow
                key={trip.id}
                title={tripName(trip)}
                subtitle={formatTripRange(trip)}
                dim
                last={i === shown.length - 1}
                onPress={() => router.push(`/trip/${trip.id}`)}
              />
            ))}
          </>
        ) : null}
      </ScrollView>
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
});
