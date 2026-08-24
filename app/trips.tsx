import { useLocalSearchParams, useRouter } from 'expo-router';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { HeaderBar } from '@/components/HeaderBar';
import { ListRow } from '@/components/ListRow';
import { useTrips } from '@/data/store';
import { formatTripRange, pastTrips, tripName, upcomingTrips } from '@/lib/trips';
import { colors } from '@/theme/colors';
import { HEADER_HEIGHT, SCREEN_PAD } from '@/theme/layout';
import { t } from '@/theme/type';

/** The VIEW ALL destination. Same row component, no hero. */
export default function AllTrips() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { filter } = useLocalSearchParams<{ filter?: string }>();
  const { trips: allTrips, today } = useTrips();

  const past = filter === 'past';
  const trips = past ? pastTrips(allTrips, today) : upcomingTrips(allTrips, today);

  return (
    <View style={styles.screen}>
      <HeaderBar onBack={() => router.back()} actions={[]} />

      <ScrollView
        contentContainerStyle={{
          paddingTop: insets.top + HEADER_HEIGHT + 8,
          paddingBottom: insets.bottom + 40,
        }}
        showsVerticalScrollIndicator={false}
      >
        <Text style={[t('microLabel'), styles.label]}>{past ? 'Past trips' : 'Upcoming'}</Text>

        {trips.map((trip, i) => (
          <ListRow
            key={trip.id}
            title={tripName(trip)}
            subtitle={formatTripRange(trip)}
            chevron={!past}
            dim={past}
            last={i === trips.length - 1}
            onPress={() => router.push(`/trip/${trip.id}`)}
          />
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  label: {
    paddingHorizontal: SCREEN_PAD,
    marginBottom: 10,
  },
});
