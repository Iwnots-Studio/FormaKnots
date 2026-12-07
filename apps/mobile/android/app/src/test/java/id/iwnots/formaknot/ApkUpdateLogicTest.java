package id.iwnots.formaknot;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import org.junit.Test;

public class ApkUpdateLogicTest {
    private static final String BASE = "https://github.com/Iwnots-Studio/FormaKnots/releases/download/v0.3.1/";
    private static final String HEX_A = "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";

    @Test
    public void acceptsOnlyTheSignedReleaseApk() {
        assertTrue(ApkUpdateLogic.isAllowedApkUrl(BASE + "app-release.apk"));
        assertTrue(ApkUpdateLogic.isAllowedApkUrl(BASE.replace("v0.3.1", "v10.20.30") + "app-release.apk"));
    }

    @Test
    public void rejectsEverythingElse() {
        String[] bad = {
            null,
            "",
            BASE + "app-release-unsigned.apk",
            BASE + "app-release.apk.sig",
            BASE + "app-release.aab",
            BASE + "SHA256SUMS.txt",
            BASE + "app-release.apk?x=1",
            BASE + "app-release.apk#frag",
            BASE + "app-release.apk ",
            BASE + "../v0.3.0/app-release.apk",
            BASE + "%2e%2e/app-release.apk",
            "http://github.com/Iwnots-Studio/FormaKnots/releases/download/v0.3.1/app-release.apk",
            "https://github.com:444/Iwnots-Studio/FormaKnots/releases/download/v0.3.1/app-release.apk",
            "https://user@github.com/Iwnots-Studio/FormaKnots/releases/download/v0.3.1/app-release.apk",
            "https://github.com.evil.com/Iwnots-Studio/FormaKnots/releases/download/v0.3.1/app-release.apk",
            "https://evil.com/Iwnots-Studio/FormaKnots/releases/download/v0.3.1/app-release.apk",
            "https://github.com/Iwnots-Studio/FormaKnotsX/releases/download/v0.3.1/app-release.apk",
            "https://github.com/Iwnots-Studio/FormaKnots/releases/download/v0.3.1-beta/app-release.apk",
            "https://github.com/Iwnots-Studio/FormaKnots/releases/download/0.3.1/app-release.apk",
            "https://github.com/Iwnots-Studio/FormaKnots/releases/latest/download/app-release.apk",
            "https://github.com/Iwnots-Studio/FormaKnots/releases/download/v0.3.1/x/app-release.apk",
            "https://github.com/Iwnots-Studio/FormaKnots/releases/download/v0.3.1\\app-release.apk",
            "file:///sdcard/app-release.apk",
        };
        for (String url : bad) assertFalse("should reject: " + url, ApkUpdateLogic.isAllowedApkUrl(url));
    }

    @Test
    public void checksumsLiveNextToTheApk() {
        assertEquals(BASE + "SHA256SUMS.txt", ApkUpdateLogic.checksumsUrlFor(BASE + "app-release.apk"));
        assertNull(ApkUpdateLogic.checksumsUrlFor("https://evil.com/app-release.apk"));
    }

    @Test
    public void downloadHostsAreGitHubOnly() {
        assertTrue(ApkUpdateLogic.isAllowedDownloadHost("https", "github.com"));
        assertTrue(ApkUpdateLogic.isAllowedDownloadHost("https", "release-assets.githubusercontent.com"));
        assertTrue(ApkUpdateLogic.isAllowedDownloadHost("https", "Objects.GithubUserContent.com".replace("GithubUserContent", "githubusercontent")));
        assertFalse(ApkUpdateLogic.isAllowedDownloadHost("http", "github.com"));
        assertFalse(ApkUpdateLogic.isAllowedDownloadHost("https", "evilgithubusercontent.com"));
        assertFalse(ApkUpdateLogic.isAllowedDownloadHost("https", "githubusercontent.com.evil.com"));
        assertFalse(ApkUpdateLogic.isAllowedDownloadHost("https", "githubusercontent.com"));
        assertFalse(ApkUpdateLogic.isAllowedDownloadHost("https", null));
    }

    @Test
    public void parsesSha256sumOutput() {
        String sums = HEX_A + "  FormaKnot_0.3.1_x64-setup.exe\n"
            + HEX_A.replace('b', 'c') + "  app-release.apk.sig\n"
            + HEX_A.toUpperCase() + "  app-release.apk\r\n";
        assertEquals(HEX_A, ApkUpdateLogic.parseChecksum(sums, "app-release.apk"));
        assertEquals(HEX_A, ApkUpdateLogic.parseChecksum(HEX_A + " *app-release.apk", "app-release.apk"));
        assertEquals(HEX_A, ApkUpdateLogic.parseChecksum(HEX_A + "  ./app-release.apk", "app-release.apk"));
    }

    @Test
    public void refusesAmbiguousOrMalformedChecksumLists() {
        assertNull("only a similarly named file", ApkUpdateLogic.parseChecksum(HEX_A + "  app-release.apk.sig\n", "app-release.apk"));
        assertNull("listed twice", ApkUpdateLogic.parseChecksum(HEX_A + "  app-release.apk\n" + HEX_A + "  app-release.apk\n", "app-release.apk"));
        assertNull("short digest", ApkUpdateLogic.parseChecksum("abc123  app-release.apk\n", "app-release.apk"));
        assertNull("non-hex digest", ApkUpdateLogic.parseChecksum("z".repeat(64) + "  app-release.apk\n", "app-release.apk"));
        assertNull("empty", ApkUpdateLogic.parseChecksum("", "app-release.apk"));
        assertNull("null", ApkUpdateLogic.parseChecksum(null, "app-release.apk"));
    }

    @Test
    public void digestComparisonAndHex() throws Exception {
        byte[] d = MessageDigest.getInstance("SHA-256").digest("abc".getBytes(StandardCharsets.UTF_8));
        assertEquals(HEX_A, ApkUpdateLogic.toHex(d));
        assertTrue(ApkUpdateLogic.digestMatches(HEX_A, HEX_A.toUpperCase()));
        assertFalse(ApkUpdateLogic.digestMatches(HEX_A, HEX_A.replace('a', 'b')));
        assertFalse(ApkUpdateLogic.digestMatches(HEX_A, "short"));
        assertFalse(ApkUpdateLogic.digestMatches(null, HEX_A));
    }

    @Test
    public void onlyStrictlyNewerVersionCodesInstall() {
        assertTrue(ApkUpdateLogic.isNewerVersionCode(4, 3));
        assertFalse(ApkUpdateLogic.isNewerVersionCode(3, 3));
        assertFalse(ApkUpdateLogic.isNewerVersionCode(2, 3));
    }
}
