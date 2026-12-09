package my.appwaktusolat.mobile;

import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.NavigableMap;
import java.util.TreeMap;

public final class PrayerPlanTest {
    public static void main(String[] args) {
        LocalDate day = LocalDate.of(2026, 12, 9);
        NavigableMap<Long, String> times = new TreeMap<>();
        PrayerPlan.add(times, day, "05:55:00", 0);
        PrayerPlan.add(times, day, "13:08:00", 1);
        PrayerPlan.add(times, day, "", 2);
        PrayerPlan.add(times, day.plusDays(1), "05:55:00", 0);
        long zohor = OffsetDateTime.parse("2026-12-09T13:08:00+08:00").toInstant().toEpochMilli();
        long reminder = zohor - PrayerPlan.FIVE_MINUTES;
        long tomorrow = OffsetDateTime.parse("2026-12-10T05:55:00+08:00").toInstant().toEpochMilli();

        assert times.size() == 3;
        assert "Zohor".equals(times.get(zohor));
        assert PrayerPlan.next(times, reminder - 1, PrayerPlan.FIVE_MINUTES) == zohor;
        assert PrayerPlan.next(times, reminder, PrayerPlan.FIVE_MINUTES) == tomorrow;
        assert PrayerPlan.next(times, reminder, 0) == zohor;
        assert PrayerPlan.next(times, zohor, 0) == tomorrow;
        assert PrayerPlan.timely(reminder, zohor, true);
        assert !PrayerPlan.timely(reminder - 1, zohor, true);
        assert !PrayerPlan.timely(zohor, zohor, true);
        assert PrayerPlan.timely(zohor, zohor, false);
        assert !PrayerPlan.timely(zohor + PrayerPlan.FIVE_MINUTES, zohor, false);
        assert PrayerPlan.jakimDate("05-Ogos-2026").equals(LocalDate.of(2026, 8, 5));
        assert PrayerPlan.jakimDate("31-Feb-2026") == null;
        System.out.println("Peringatan −5 minit, waktu azan, amaran lewat, pertukaran hari dan tarikh JAKIM: lulus.");
    }
}
