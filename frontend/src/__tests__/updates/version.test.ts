import { describe, expect, it } from "vitest";
import { classifyUpdate, compareVersions, formatVersion, getInstalledVersion, parseVersion } from "@/lib/updates/version";

describe("parseVersion", () => {
  it("accepts plain and v-prefixed versions", () => {
    expect(parseVersion("0.3.0")).toEqual({ major: 0, minor: 3, patch: 0 });
    expect(parseVersion("v10.20.30")).toEqual({ major: 10, minor: 20, patch: 30 });
    expect(parseVersion("  v1.2.3 ")).toEqual({ major: 1, minor: 2, patch: 3 });
  });

  it("rejects anything that is not exactly major.minor.patch", () => {
    for (const bad of ["", "1", "1.2", "1.2.3.4", "1.2.3-rc1", "1.2.3+build", "v1.2.x", "latest", "1.2.-3", "01a.2.3", "1.2.3\n4", "9999999.0.0"]) {
      expect(parseVersion(bad), bad).toBeNull();
    }
    for (const bad of [null, undefined, 3, {}, []]) expect(parseVersion(bad)).toBeNull();
  });
});

describe("compareVersions", () => {
  const v = (s: string) => parseVersion(s)!;
  it("orders numerically, not lexically", () => {
    expect(compareVersions(v("0.3.0"), v("0.10.0"))).toBe(-1);
    expect(compareVersions(v("0.2.10"), v("0.2.9"))).toBe(1);
    expect(compareVersions(v("1.0.0"), v("0.99.99"))).toBe(1);
    expect(compareVersions(v("0.3.0"), v("v0.3.0"))).toBe(0);
  });
});

describe("classifyUpdate", () => {
  const latest = parseVersion("0.4.0")!;
  it("covers every status", () => {
    expect(classifyUpdate(parseVersion("0.3.0"), latest)).toBe("update-available");
    expect(classifyUpdate(parseVersion("0.4.0"), latest)).toBe("up-to-date");
    expect(classifyUpdate(parseVersion("0.5.0"), latest)).toBe("ahead");
  });
  it("never claims up-to-date when the installed version is unknown", () => {
    expect(classifyUpdate(null, latest)).toBe("unknown");
    expect(getInstalledVersion(undefined)).toBeNull();
    expect(getInstalledVersion("garbage")).toBeNull();
    expect(formatVersion(getInstalledVersion("0.3.0")!)).toBe("0.3.0");
  });
});
