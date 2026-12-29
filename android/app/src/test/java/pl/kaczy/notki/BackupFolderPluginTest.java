package pl.kaczy.notki;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;

public class BackupFolderPluginTest {

    private static String name(int day, String hour) {
        return String.format("notki-kopia-2026-12-%02d-%s.json", day, hour);
    }

    @Test
    public void zostajeSiedemDniPoJednejKopii() {
        List<String> names = new ArrayList<>();
        for (int d = 1; d <= 9; d++) names.add(name(d, "0700"));
        assertEquals(Arrays.asList(1, 0), BackupFolderPlugin.expired(names, 7));
        assertEquals(Collections.emptyList(), BackupFolderPlugin.expired(names.subList(0, 7), 7));
    }

    @Test
    public void kilkaKopiiJednegoDniaNieWypychaStarszychDni() {
        List<String> names = Arrays.asList(name(1, "0700"), name(2, "0700"), name(2, "0900"), name(2, "1200"));
        assertEquals(Arrays.asList(2, 1), BackupFolderPlugin.expired(names, 7));
    }

    @Test
    public void nazwaTylkoZKopii() {
        assertTrue(BackupFolderPlugin.validName("notki-kopia-2026-12-29-0700-szyfrowana.json"));
        assertFalse(BackupFolderPlugin.validName("../notki-kopia-2026-12-29-0700.json"));
        assertFalse(BackupFolderPlugin.validName("notatka.json"));
        assertFalse(BackupFolderPlugin.validName(null));
    }
}
