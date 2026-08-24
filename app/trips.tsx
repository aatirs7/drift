import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { NewTripFlow } from '@/components/NewTripFlow';
import { HeaderBar } from '@/components/HeaderBar';
import { ListRow } from '@/components/ListRow';
import { PillButton } from '@/components/PillButton';
import { SectionLabel } from '@/components/SectionLabel';
import { useTrips } from '@/data/store';
import type { Trip } from '@/data/types';
import { confirmDeleteTrip } from '@/lib/confirm';
import { formatTripRange, pastTrips, tripName, upcomingTrips } from '@/lib/trips';
import { colors } from '@/theme/colors';
import { HEADER_HEIGHT, PILL_HEIGHT, SCREEN_PAD } from '@/theme/layout';
import { t } from '@/theme/type';

/**
 * The VIEW ALL destination. No hero, no caps: every trip in both sections,
 * which is the point of getting here from a capped section on Home.
 */
export default function AllTrips() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { trips: allTrips, today, addTrip, removeTrip } = useTrips();
  const [adding, setAdding] = useState(false);

  const upcoming = upcomingTrips(allTrips, today);
  const past = pastTrips(allTrips, today);

  function section(label: string, trips: Trip[], dim: boolean) {
    if (trips.length === 0) return null;

    return (
      <>
        <SectionLabel label={label} />
        {trips.map((trip, i) => (
          <ListRow
            key={trip.id}
            title={tripName(trip)}
            subtitle={formatTripRange(trip)}
            chevron
            dim={dim}
            last={i === trips.length - 1}
            onPress={() => router.push(`/trip/${trip.id}`)}
            onLongPress={() => confirmDeleteTrip(tripName(trip), () => removeTrip(trip.id))}
          />
        ))}
      </>
    );
  }

  return (
    <View style={styles.screen}>
      <HeaderBar onBack={() => router.back()} actions={[]} />

      <ScrollView
        contentContainerStyle={{
          paddingTop: insets.top + HEADER_HEIGHT + 8,
          // Clear of the pinned button, so the last row is never covered.
          paddingBottom: insets.bottom + PILL_HEIGHT + 40,
        }}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.title}>
          <Text style={t('microLabel')}>All trips</Text>
          <Text style={[t('heroTitle'), styles.heading]}>Trips</Text>
        </View>

        {section('Upcoming', upcoming, false)}
        {section('Past', past, true)}
      </ScrollView>

      <View style={[styles.dock, { paddingBottom: insets.bottom + 14 }]}>
        <PillButton label="Add trip" onPress={() => setAdding(true)} />
      </View>

      <NewTripFlow
        visible={adding}
        onClose={() => setAdding(false)}
        onCreate={addTrip}
        onCreated={(tripId) => {
          setAdding(false);
          router.push(`/trip/${tripId}`);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  title: {
    paddingHorizontal: SCREEN_PAD,
    marginBottom: 4,
  },
  heading: {
    marginTop: 6,
  },
  dock: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: SCREEN_PAD,
    paddingTop: 12,
    backgroundColor: colors.bg,
  },
});
