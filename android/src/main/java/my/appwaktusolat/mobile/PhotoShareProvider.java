package my.appwaktusolat.mobile;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
import android.util.Base64;

import java.io.File;
import java.io.FileNotFoundException;
import java.io.FileOutputStream;
import java.io.IOException;
import java.util.UUID;
import java.util.concurrent.TimeUnit;

public final class PhotoShareProvider extends ContentProvider {
    static Uri save(Context context, String encoded) throws IOException {
        if (encoded.length() > 12_000_000) throw new IOException("Photo too large");
        byte[] bytes = Base64.decode(encoded, Base64.DEFAULT);
        if (bytes.length < 3 || bytes[0] != (byte) 0xff || bytes[1] != (byte) 0xd8 || bytes[2] != (byte) 0xff) {
            throw new IOException("Expected JPEG");
        }
        File folder = folder(context);
        if (!folder.isDirectory() && !folder.mkdirs() && !folder.isDirectory()) throw new IOException("No photo folder");
        File[] expired = folder.listFiles(file -> System.currentTimeMillis() - file.lastModified() > TimeUnit.DAYS.toMillis(1));
        if (expired != null) for (File file : expired) file.delete();
        String name = "WaktuSolat-" + UUID.randomUUID() + ".jpg";
        try (FileOutputStream stream = new FileOutputStream(new File(folder, name))) {
            stream.write(bytes);
        }
        return new Uri.Builder().scheme("content").authority(context.getPackageName() + ".photos")
            .appendPath(name).build();
    }

    private static File folder(Context context) {
        return new File(context.getCacheDir(), "shared-prayer-photos");
    }

    private File photo(Uri uri) throws FileNotFoundException {
        String name = uri.getLastPathSegment();
        if (uri.getPathSegments().size() != 1 || name == null || !name.matches("WaktuSolat-[a-f0-9-]{36}\\.jpg")) {
            throw new FileNotFoundException();
        }
        File file = new File(folder(getContext()), name);
        if (!file.isFile()) throw new FileNotFoundException();
        return file;
    }

    @Override public boolean onCreate() { return true; }

    @Override public String getType(Uri uri) { return "image/jpeg"; }

    @Override public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException {
        if (!"r".equals(mode)) throw new FileNotFoundException("Read only");
        return ParcelFileDescriptor.open(photo(uri), ParcelFileDescriptor.MODE_READ_ONLY);
    }

    @Override public Cursor query(Uri uri, String[] projection, String where, String[] args, String sort) {
        String[] columns = projection == null ? new String[]{OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE} : projection;
        MatrixCursor cursor = new MatrixCursor(columns, 1);
        try {
            File file = photo(uri);
            Object[] values = new Object[columns.length];
            for (int i = 0; i < columns.length; i++) {
                if (OpenableColumns.DISPLAY_NAME.equals(columns[i])) values[i] = file.getName();
                if (OpenableColumns.SIZE.equals(columns[i])) values[i] = file.length();
            }
            cursor.addRow(values);
        } catch (FileNotFoundException missing) {
            // Return an empty cursor for an expired or invalid link.
        }
        return cursor;
    }

    @Override public Uri insert(Uri uri, ContentValues values) { throw new UnsupportedOperationException(); }
    @Override public int update(Uri uri, ContentValues values, String where, String[] args) { throw new UnsupportedOperationException(); }
    @Override public int delete(Uri uri, String where, String[] args) { throw new UnsupportedOperationException(); }
}
