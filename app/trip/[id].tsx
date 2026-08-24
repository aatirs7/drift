import { useLocalSearchParams, useRouter } from 'expo-router';
import { Menu, Plus } from 'lucide-react-native';
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CalendarStrip } from '@/components/CalendarStrip';
import { HeaderBar } from '@/components/HeaderBar';
import { HeroPhoto } from '@/components/HeroPhoto';
import { ListRow } from '@/components/ListRow';
import { SectionLabel } from '@/components/SectionLabel';
import { StackedDate } from '@/components/StackedDate';
import { Countdown, DayTicks } from '@/components/TripProgress';
import { TODAY, TRIPS, TRIP_DOCUMENTS, TRIP_ITEMS } from '@/data/seed';
import { DocumentIcon, iconForType } from '@/lib/icons';
import {
  dayOfTrip,
  daysToDeparture,
  formatRangeLabel,
  itemsForDate,
  stackedDate,
  tripLengthDays,
  tripName,
  tripStatus,
} from '@/lib/trips';
import { colors } from '@/theme/colors';
import { HERO_DETAIL, SCREEN_PAD } from '@/theme/layout';
import { t } from '@/theme/type';

export default function TripDetail() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();

  const trip = TRIPS.find((candidate) => candidate.id === id);

  // Default to today when the trip is in progress, otherwise its first day.
  const status = trip ? tripStatus(trip, TODAY) : 'upcoming';
  const [selected, setSelected] = useState(() =>
    trip ? (status === 'current' ? TODAY : trip.startDate) : TODAY
  );

  if (!trip) {
    return (
      <View style={styles.screen}>
        <HeaderBar onBack={() => router.back()} actions={[]} />
        <View style={styles.missing}>
          <Text style={t('emptyTitle')}>Trip not found</Text>
        </View>
      </View>
    );
  }

  const items = itemsForDate(TRIP_ITEMS, trip.id, selected);
  const documents = TRIP_DOCUMENTS.filter((doc) => doc.tripId === trip.id);

  return (
    <View style={styles.screen}>
      <HeaderBar
        onBack={() => router.back()}
        actions={[
          { icon: Plus, label: 'Add item' },
          { icon: Menu, label: 'Trip menu' },
        ]}
      />

      <ScrollView
        contentContainerStyle={{ paddingBottom: insets.bottom + 40 }}
        showsVerticalScrollIndicator={false}
      >
        <HeroPhoto source={trip.hero} heightRatio={HERO_DETAIL}>
          <View style={styles.head}>
            <View style={styles.headRow}>
              <Text style={t('microLabel')}>{formatRangeLabel(trip)}</Text>
              <StackedDate lines={stackedDate(TODAY, status)} />
            </View>
            <Text style={t('heroTitle')}>{tripName(trip)}</Text>
          </View>
        </HeroPhoto>

        <View style={styles.progress}>
          {status === 'current' ? (
            <DayTicks day={dayOfTrip(trip, TODAY)} total={tripLengthDays(trip)} />
          ) : status === 'upcoming' ? (
            <Countdown days={daysToDeparture(trip, TODAY)} />
          ) : null}
        </View>

        <View style={styles.calendar}>
          <CalendarStrip
            rangeStart={trip.startDate}
            rangeEnd={trip.endDate}
            selected={selected}
            onSelect={setSelected}
          />
        </View>

        {items.length > 0 ? (
          items.map((item, i) => (
            <ListRow
              key={item.id}
              icon={iconForType(item.type)}
              title={item.title}
              subtitle={item.subtitle}
              meta={item.time}
              last={i === items.length - 1}
            />
          ))
        ) : (
          <Text style={[t('rowSubtitle'), styles.nothing]}>Nothing planned for this day.</Text>
        )}

        {documents.length > 0 ? (
          <>
            <SectionLabel label="Other documents" />
            {documents.map((doc, i) => (
              <ListRow
                key={doc.id}
                icon={DocumentIcon}
                title={doc.title}
                subtitle={doc.subtitle}
                chevron
                last={i === documents.length - 1}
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
  head: {
    paddingHorizontal: SCREEN_PAD,
    paddingBottom: 14,
  },
  headRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  progress: {
    paddingHorizontal: SCREEN_PAD,
  },
  calendar: {
    marginTop: 22,
    marginBottom: 14,
    paddingTop: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.hairline,
  },
  missing: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nothing: {
    paddingHorizontal: SCREEN_PAD,
    paddingVertical: 18,
  },
});
