package my.appwaktusolat.mobile;

import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.format.DateTimeParseException;
import java.util.NavigableMap;

final class PrayerPlan {
    static final ZoneId MALAYSIA = ZoneId.of("Asia/Kuala_Lumpur");
    static final long FIVE_MINUTES = 5 * 60_000L;
    static final String[] KEYS = {"fajr", "dhuhr", "asr", "maghrib", "isha"};
    static final String[] LABELS = {"Subuh", "Zohor", "Asar", "Maghrib", "Isyak"};
    private static final String[] MONTHS = {"Jan", "Feb", "Mac", "Apr", "Mei", "Jun",
        "Jul", "Ogos", "Sep", "Okt", "Nov", "Dis"};

    static LocalDate jakimDate(String value) {
        String[] parts = value.split("-");
        if (parts.length != 3) return null;
        try {
            for (int i = 0; i < MONTHS.length; i++) {
                if (MONTHS[i].equals(parts[1])) {
                    return LocalDate.of(Integer.parseInt(parts[2]), i + 1, Integer.parseInt(parts[0]));
                }
            }
        } catch (RuntimeException invalid) {
            return null;
        }
        return null;
    }

    static void add(NavigableMap<Long, String> timeline, LocalDate date, String time, int prayer) {
        try {
            long moment = date.atTime(LocalTime.parse(time)).atZone(MALAYSIA).toInstant().toEpochMilli();
            timeline.put(moment, LABELS[prayer]);
        } catch (DateTimeParseException invalid) {
            // Ignore missing or malformed times in upstream data.
        }
    }

    static Long next(NavigableMap<Long, String> timeline, long now, long advance) {
        return timeline.higherKey(now + advance);
    }

    static boolean timely(long now, long prayer, boolean reminder) {
        return reminder ? now >= prayer - FIVE_MINUTES && now < prayer
            : now >= prayer && now - prayer < FIVE_MINUTES;
    }

    private PrayerPlan() {}
}
