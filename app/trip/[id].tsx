import { useLocalSearchParams, useRouter } from 'expo-router';
import { MapPin, Menu, Plus } from 'lucide-react-native';
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AddItemSheet } from '@/components/AddItemSheet';
import { PillButton } from '@/components/PillButton';
import { PlanFlow } from '@/components/PlanFlow';
import { CalendarStrip } from '@/components/CalendarStrip';
import { HeaderBar } from '@/components/HeaderBar';
import { HeroCreditLine } from '@/components/HeroCreditLine';
import { HeroPhoto } from '@/components/HeroPhoto';
import { ListRow } from '@/components/ListRow';
import { TripDocuments } from '@/components/TripDocuments';
import { StackedDate } from '@/components/StackedDate';
import { Countdown, DayTicks } from '@/components/TripProgress';
import { useTrips } from '@/data/store';
import { confirmDeleteItem, openTripMenu } from '@/lib/confirm';
import { iconForType } from '@/lib/icons';
import { locationOf, openInMaps } from '@/lib/maps';
import {
  dayOfTrip,
  daysToDeparture,
  formatRangeLabel,
  itemSubtitle,
  itemsForDate,
  stackedDate,
  tripLengthDays,
  tripName,
  tripStatus,
} from '@/lib/trips';
import { formatTemperature, useWeather } from '@/lib/weather';
import { colors } from '@/theme/colors';
import { HERO_DETAIL, SCREEN_PAD } from '@/theme/layout';
import { t } from '@/theme/type';

export default function TripDetail() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const {
    trips,
    items: allItems,
    documents: allDocuments,
    today,
    error,
    addItem,
    removeItem,
    removeTrip,
  } = useTrips();

  const trip = trips.find((candidate) => candidate.id === id);

  // Default to today when the trip is in progress, otherwise its first day.
  const status = trip ? tripStatus(trip, today) : 'upcoming';
  const [selected, setSelected] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  // Which day the planner is open on, or null when it is closed. v3 is day
  // level only: "Plan this trip" is out of scope and its menu row is gone.
  const [planning, setPlanning] = useState<string | null>(null);
  const day = selected ?? (trip ? (status === 'current' ? today : trip.startDate) : today);

  // Hooks cannot sit below the missing trip return, so this runs with an empty
  // id for a trip that does not exist. That request is never made, because the
  // screen unmounts, and an empty forecast renders nothing either way.
  const forecast = useWeather(trip?.id ?? '');
  const tempC = forecast[day];
  const temperature = tempC === undefined ? null : formatTemperature(tempC);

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

  const items = itemsForDate(allItems, trip.id, day);
  const documents = allDocuments.filter((doc) => doc.tripId === trip.id);

  return (
    <View style={styles.screen}>
      <HeaderBar
        onBack={() => router.back()}
        actions={[
          { icon: Plus, label: 'Add item', onPress: () => setAdding(true) },
          {
            icon: Menu,
            label: 'Trip menu',
            onPress: () =>
              openTripMenu(
                tripName(trip),
                null,
                () => {
                  removeTrip(trip.id);
                  router.back();
                }
              ),
          },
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
              <StackedDate lines={stackedDate(today, status)} />
            </View>
            <Text style={t('heroTitle')}>{tripName(trip)}</Text>
          </View>
        </HeroPhoto>

        <HeroCreditLine credit={trip.credit} />

        {error ? <Text style={[t('rowMeta'), styles.error]}>{error}</Text> : null}

        <View style={styles.progress}>
          {status === 'current' ? (
            <DayTicks day={dayOfTrip(trip, today)} total={tripLengthDays(trip)} />
          ) : status === 'upcoming' ? (
            <Countdown days={daysToDeparture(trip, today)} />
          ) : null}
        </View>

        <View style={styles.calendar}>
          <CalendarStrip
            rangeStart={trip.startDate}
            rangeEnd={trip.endDate}
            selected={day}
            onSelect={setSelected}
          />

          {/*
            The selected day's temperature, at the boundary below the strip.
            Absent for a day outside the forecast window, a past day, a trip
            with no coordinate, and offline. Weather never shows a placeholder,
            so there is nothing here rather than a dash.
          */}
          {temperature ? (
            <Text style={[t('rowMeta'), styles.temperature]}>{temperature}</Text>
          ) : null}
        </View>

        {items.length > 0 ? (
          items.map((item, i) => {
            // No pin when there is nowhere to go. An affordance that opens an
            // empty map search is worse than no affordance.
            const location = locationOf(item);
            return (
              <ListRow
                key={item.id}
                icon={iconForType(item.type)}
                title={item.title}
                subtitle={itemSubtitle(item)}
                meta={item.time}
                last={i === items.length - 1}
                action={
                  location
                    ? {
                        icon: MapPin,
                        label: `Open ${item.title} in Maps`,
                        onPress: () => void openInMaps(location),
                      }
                    : undefined
                }
                onLongPress={() => confirmDeleteItem(item.title, () => removeItem(item.id))}
              />
            );
          })
        ) : (
          <View style={styles.emptyDay}>
            <Text style={[t('rowSubtitle'), styles.nothing]}>Nothing planned for this day.</Text>
            <PillButton
              label="Add your first item"
              onPress={() => setAdding(true)}
              variant="outline"
            />
            {/*
              Only when the places provider covers this destination. A planner
              that cannot verify anywhere here can only apologise, and that is
              known before the button is drawn.
              The container has no gap, so the second pill carries its own.
            */}
            {trip.planSupported ? (
              <View style={styles.planPill}>
                <PillButton
                  label="Plan this day"
                  onPress={() => setPlanning(day)}
                  variant="outline"
                />
              </View>
            ) : null}
          </View>
        )}

        {/*
          Always rendered, unlike the other sections. An empty documents
          section is still the only place to attach the first one, so hiding
          it until one exists would hide the way to create one.
        */}
        <TripDocuments tripId={trip.id} documents={documents} />
      </ScrollView>

      {/*
        The minimum that opens the v3 flow. This screen is being restructured
        in parallel (the day header, the resume card and the retired pills),
        so nothing more is done here than compiling and reaching the planner.
      */}
      {planning ? (
        <PlanFlow
          visible
          trip={trip}
          date={planning}
          existing={itemsForDate(allItems, trip.id, planning)}
          onClose={() => setPlanning(null)}
          // Ordinary items from here on. The store inserts each optimistically
          // and itemsForDate sorts the day, so arranged picks land in place
          // among whatever was already booked.
          onAdd={(accepted) => accepted.forEach((input) => addItem(trip.id, input))}
        />
      ) : null}

      <AddItemSheet
        visible={adding}
        trip={trip}
        defaultDate={day}
        onClose={() => setAdding(false)}
        onSubmit={(input) => addItem(trip.id, input)}
      />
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
  error: {
    paddingHorizontal: SCREEN_PAD,
    paddingTop: 10,
  },
  progress: {
    paddingHorizontal: SCREEN_PAD,
  },
  temperature: {
    position: 'absolute',
    right: SCREEN_PAD,
    bottom: 0,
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
  emptyDay: {
    paddingHorizontal: SCREEN_PAD,
  },
  nothing: {
    paddingVertical: 18,
  },
  planPill: {
    marginTop: 10,
  },
});
