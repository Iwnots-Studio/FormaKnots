package id.iwnots.formaknot;

import java.net.URI;
import java.util.Locale;
import java.util.regex.Pattern;

/**
 * Pure, Android-free rules for the in-app APK update (ADR-007). Kept separate from
 * {@link ApkUpdater} so they can be unit-tested on the JVM.
 */
final class ApkUpdateLogic {
    private ApkUpdateLogic() {}

    static final String APK_NAME = "app-release.apk";
    static final String SUMS_NAME = "SHA256SUMS.txt";
    static final long MAX_APK_BYTES = 300L * 1024 * 1024;
    static final int MAX_SUMS_BYTES = 64 * 1024;

    private static final Pattern APK_PATH = Pattern.compile(
        "^/Iwnots-Studio/FormaKnots/releases/download/v\\d{1,4}\\.\\d{1,4}\\.\\d{1,4}/" + Pattern.quote(APK_NAME) + "$"
    );
    private static final Pattern SHA256_HEX = Pattern.compile("^[0-9a-fA-F]{64}$");

    /** Only the signed release APK of FormaKnot's own GitHub releases may be downloaded. */
    static boolean isAllowedApkUrl(String url) {
        if (url == null || url.length() > 2048) return false;
        for (int i = 0; i < url.length(); i++) {
            char ch = url.charAt(i);
            if (ch <= 0x20 || ch == 0x7f || ch == '\\') return false;
        }
        URI uri;
        try {
            uri = new URI(url);
        } catch (Exception e) {
            return false;
        }
        if (!"https".equals(uri.getScheme())) return false;
        if (!"github.com".equals(uri.getHost())) return false;
        if (uri.getPort() != -1 || uri.getUserInfo() != null) return false;
        if (uri.getRawQuery() != null || uri.getRawFragment() != null) return false;
        String path = uri.getRawPath();
        return path != null && APK_PATH.matcher(path).matches();
    }

    /** The checksum file lives next to the APK in the same release. */
    static String checksumsUrlFor(String apkUrl) {
        if (!isAllowedApkUrl(apkUrl)) return null;
        return apkUrl.substring(0, apkUrl.length() - APK_NAME.length()) + SUMS_NAME;
    }

    /** GitHub serves release assets from github.com and redirects to its own CDN hosts. */
    static boolean isAllowedDownloadHost(String protocol, String host) {
        if (!"https".equals(protocol) || host == null) return false;
        String h = host.toLowerCase(Locale.ROOT);
        return h.equals("github.com") || h.endsWith(".githubusercontent.com");
    }

    /**
     * Finds the SHA-256 of {@code fileName} in `sha256sum` output (`<hex>  name` or `<hex> *name`).
     * Returns lower-case hex, or null when the file is not listed exactly once with a valid digest.
     */
    static String parseChecksum(String sumsText, String fileName) {
        if (sumsText == null || fileName == null) return null;
        String found = null;
        for (String raw : sumsText.split("\\r?\\n")) {
            String line = raw.trim();
            int sep = line.indexOf(' ');
            if (sep != 64) continue;
            String hex = line.substring(0, 64);
            String name = line.substring(65).trim();
            if (name.startsWith("*")) name = name.substring(1);
            if (name.startsWith("./")) name = name.substring(2);
            if (!name.equals(fileName)) continue;
            if (!SHA256_HEX.matcher(hex).matches()) return null;
            if (found != null) return null; // ambiguous: refuse rather than guess
            found = hex.toLowerCase(Locale.ROOT);
        }
        return found;
    }

    static boolean digestMatches(String expectedHex, String actualHex) {
        if (expectedHex == null || actualHex == null) return false;
        if (!SHA256_HEX.matcher(expectedHex).matches() || !SHA256_HEX.matcher(actualHex).matches()) return false;
        return expectedHex.equalsIgnoreCase(actualHex);
    }

    static String toHex(byte[] bytes) {
        char[] digits = "0123456789abcdef".toCharArray();
        char[] out = new char[bytes.length * 2];
        for (int i = 0; i < bytes.length; i++) {
            out[i * 2] = digits[(bytes[i] >> 4) & 0xf];
            out[i * 2 + 1] = digits[bytes[i] & 0xf];
        }
        return new String(out);
    }

    /** An update must strictly raise versionCode, otherwise Android refuses it as a downgrade. */
    static boolean isNewerVersionCode(long candidate, long installed) {
        return candidate > installed;
    }
}
