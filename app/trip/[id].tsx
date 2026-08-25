import { useLocalSearchParams, useRouter } from 'expo-router';
import { MapPin, Menu, Plus } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AddItemSheet } from '@/components/AddItemSheet';
import { AddRow } from '@/components/AddRow';
import { ResumePlanCard } from '@/components/ResumePlanCard';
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
import { abandonPlanSession, isApiConfigured } from '@/lib/api';
import { confirmDeleteItem, confirmDiscardPlan, openTripMenu } from '@/lib/confirm';
import { formatShortDate } from '@/lib/dates';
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
  const { id, plan } = useLocalSearchParams<{ id: string; plan?: string }>();
  const {
    trips,
    items: allItems,
    documents: allDocuments,
    today,
    error,
    addItem,
    removeItem,
    removeTrip,
    refresh,
  } = useTrips();

  const trip = trips.find((candidate) => candidate.id === id);

  // Default to today when the trip is in progress, otherwise its first day.
  const status = trip ? tripStatus(trip, today) : 'upcoming';
  const [selected, setSelected] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  // Which day the planner is open on, or null when it is closed. v3 is day
  // level only: "Plan this trip" is out of scope and its menu row is gone.
  const [planning, setPlanning] = useState<string | null>(null);

  // Creation stage three sends plan=1 when they left through "Start planning",
  // so the planner opens on the first day the moment they arrive. Consumed
  // once, through a ref, because closing the planner must not reopen it.
  const arrived = useRef(false);
  useEffect(() => {
    if (arrived.current || plan !== '1' || !trip) return;
    arrived.current = true;
    setPlanning(trip.startDate);
  }, [plan, trip]);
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
  // At most one, because the server keeps a single active session per day.
  const session = trip.planSessions.find((candidate) => candidate.date === day);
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
        </View>

        {/*
          The day, and its temperature.

          The temperature used to float absolutely at the bottom right of the
          calendar block, which put it on top of the selected day's circle: 87
          degrees struck through the number 5. Giving it a row of its own,
          opposite the date it belongs to, says the same thing and cannot
          collide with anything.

          Weather is absent for a day outside the forecast window, a past day,
          a trip with no coordinate, and offline. It never shows a placeholder,
          so there is nothing on the right rather than a dash.
        */}
        <View style={styles.dayHeader}>
          <Text style={t('microLabel')}>{formatShortDate(day)}</Text>
          {temperature ? <Text style={t('rowMeta')}>{temperature}</Text> : null}
        </View>

        {session ? (
          /*
            A plan left half finished stands in place of the empty state, not
            beside it. A day with picks waiting is not an empty day, and
            offering "Plan this day" next to it would be offering to throw the
            picks away.
          */
          <ResumePlanCard
            session={session}
            onPress={() => setPlanning(day)}
            onLongPress={() =>
              confirmDiscardPlan(() => {
                if (isApiConfigured()) {
                  void abandonPlanSession(session.id)
                    .then(() => refresh())
                    .catch(() => undefined);
                }
              })
            }
          />
        ) : items.length > 0 ? (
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
          /*
            An empty day, with no container drawn around it.

            One line saying so, one offer, and one quiet way to do it yourself.
            The box that used to be here, and the second full width pill, made
            an empty day look like an error state. It is not one: most days of
            most trips are empty most of the time.
          */
          <View style={styles.emptyDay}>
            <Text style={[t('rowSubtitle'), styles.nothing]}>Nothing planned yet</Text>
            {/*
              Only when the places provider covers this destination. A planner
              that cannot verify anywhere here can only apologise, and that is
              known before the button is drawn.
            */}
            {trip.planSupported ? (
              <PillButton
                label="Plan this day"
                onPress={() => setPlanning(day)}
                variant="outline"
              />
            ) : null}
          </View>
        )}

        {/*
          Under the last item, or under the empty day's pill. The same row
          either way, because adding one yourself is the same act in both.
        */}
        <AddRow label="Add manually" onPress={() => setAdding(true)} />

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
          // Only when creation just handed us the taste. Every other entry
          // shows the ask and waits for a tap.
          autorun={plan === '1' && planning === trip.startDate}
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
  calendar: {
    marginTop: 22,
    paddingTop: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.hairline,
  },
  dayHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SCREEN_PAD,
    paddingTop: 16,
    paddingBottom: 6,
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
    paddingTop: 10,
    paddingBottom: 16,
  },
});
