import { Platform } from "react-native";
import type { StepDayEntryIn, StepSource } from "../types/api";

export interface StepReadResult {
  ok: boolean;
  source: StepSource;
  entries: StepDayEntryIn[];
  todayDate: string;
  todaySteps: number;
  totalSteps: number;
  message?: string;
  needsNativeRebuild?: boolean;
  canOpenSettings?: boolean;
}

export interface NativeStepProviderInfo {
  platform: "android" | "ios" | "web";
  providerLabel: string;
  source: StepSource;
  supported: boolean;
}

export function getLocalDateKey(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function formatStepsNumber(value: number): string {
  return Math.max(0, Math.round(value)).toLocaleString("de-DE");
}

interface DayWindow {
  dateKey: string;
  start: Date;
  end: Date;
}

/**
 * Builds local-midnight day windows from campaign start (up to maxDays back) through now.
 */
export function buildCampaignDayWindows(
  campaignStartedAt?: string | null,
  maxDays = 30
): DayWindow[] {
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);

  let startDay = new Date(todayStart);
  if (campaignStartedAt) {
    const parsed = new Date(campaignStartedAt);
    if (!Number.isNaN(parsed.getTime())) {
      const parsedStart = new Date(
        parsed.getFullYear(),
        parsed.getMonth(),
        parsed.getDate(),
        0,
        0,
        0,
        0
      );
      if (parsedStart <= todayStart) {
        startDay = parsedStart;
      }
    }
  }

  // Clamp to at most maxDays days so we never query huge historical windows
  const earliestAllowed = new Date(todayStart);
  earliestAllowed.setDate(earliestAllowed.getDate() - Math.max(0, maxDays - 1));
  if (startDay < earliestAllowed) {
    startDay = earliestAllowed;
  }

  const windows: DayWindow[] = [];
  const cursor = new Date(startDay);
  while (cursor <= todayStart) {
    const dayStart = new Date(
      cursor.getFullYear(),
      cursor.getMonth(),
      cursor.getDate(),
      0,
      0,
      0,
      0
    );
    const isToday = dayStart.getTime() === todayStart.getTime();
    const dayEnd = isToday
      ? now
      : new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate(), 23, 59, 59, 999);

    windows.push({
      dateKey: getLocalDateKey(dayStart),
      start: dayStart,
      end: dayEnd,
    });
    cursor.setDate(cursor.getDate() + 1);
  }

  return windows;
}

export function getNativeStepProviderInfo(): NativeStepProviderInfo {
  if (Platform.OS === "android") {
    return {
      platform: "android",
      providerLabel: "Health Connect",
      source: "health_connect",
      supported: true,
    };
  }
  if (Platform.OS === "ios") {
    return {
      platform: "ios",
      providerLabel: "Apple Health / Bewegung",
      source: "apple_health",
      supported: true,
    };
  }
  return {
    platform: "web",
    providerLabel: "Manuelle Eingabe",
    source: "manual",
    supported: false,
  };
}

export function openHealthConnectSettingsSafe(): boolean {
  if (Platform.OS !== "android") return false;
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const hc = require("react-native-health-connect");
    if (typeof hc?.openHealthConnectSettings === "function") {
      hc.openHealthConnectSettings();
      return true;
    }
  } catch {
    // ignore
  }
  return false;
}

async function readAndroidHealthConnectSteps(
  campaignStartedAt?: string | null
): Promise<StepReadResult> {
  const todayDate = getLocalDateKey();
  let hc: any;
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    hc = require("react-native-health-connect");
  } catch {
    return {
      ok: false,
      source: "health_connect",
      entries: [],
      todayDate,
      todaySteps: 0,
      totalSteps: 0,
      needsNativeRebuild: true,
      message:
        "Health Connect ist in diesem App-Build noch nicht enthalten (neuer EAS-Build erforderlich). Du kannst deine Schritte stattdessen manuell übernehmen.",
    };
  }

  try {
    const status = await hc.getSdkStatus();
    // SdkAvailabilityStatus.SDK_AVAILABLE === 3
    const availableStatus = hc.SdkAvailabilityStatus?.SDK_AVAILABLE ?? 3;
    if (status !== availableStatus) {
      return {
        ok: false,
        source: "health_connect",
        entries: [],
        todayDate,
        todaySteps: 0,
        totalSteps: 0,
        canOpenSettings: true,
        message:
          "Health Connect ist auf diesem Gerät nicht verfügbar oder muss aktualisiert werden. Du kannst deine Schritte manuell übernehmen.",
      };
    }

    const initialized = await hc.initialize();
    if (!initialized) {
      return {
        ok: false,
        source: "health_connect",
        entries: [],
        todayDate,
        todaySteps: 0,
        totalSteps: 0,
        message: "Health Connect konnte nicht initialisiert werden.",
      };
    }

    // Check / request Steps read permission
    let granted: any[] = [];
    if (typeof hc.getGrantedPermissions === "function") {
      granted = (await hc.getGrantedPermissions()) || [];
    }
    const hasStepsPerm = granted.some(
      (p: any) => p?.recordType === "Steps" && p?.accessType === "read"
    );
    if (!hasStepsPerm) {
      const requested = await hc.requestPermission([
        { accessType: "read", recordType: "Steps" },
      ]);
      const nowHasPerm = (requested || []).some(
        (p: any) => p?.recordType === "Steps" && p?.accessType === "read"
      );
      if (!nowHasPerm) {
        return {
          ok: false,
          source: "health_connect",
          entries: [],
          todayDate,
          todaySteps: 0,
          totalSteps: 0,
          canOpenSettings: true,
          message:
            "Bitte erlaube den Lesezugriff auf Schritte in Health Connect, um Schritte automatisch zu übernehmen.",
        };
      }
    }

    const windows = buildCampaignDayWindows(campaignStartedAt, 30);
    const entries: StepDayEntryIn[] = [];
    let todaySteps = 0;
    let totalSteps = 0;

    for (const win of windows) {
      const agg = await hc.aggregateRecord({
        recordType: "Steps",
        timeRangeFilter: {
          operator: "between",
          startTime: win.start.toISOString(),
          endTime: win.end.toISOString(),
        },
      });
      const count = Math.max(0, Math.round(Number(agg?.COUNT_TOTAL ?? 0)));
      entries.push({
        step_date: win.dateKey,
        steps: count,
        source: "health_connect",
      });
      totalSteps += count;
      if (win.dateKey === todayDate) {
        todaySteps = count;
      }
    }

    return {
      ok: true,
      source: "health_connect",
      entries,
      todayDate,
      todaySteps,
      totalSteps,
    };
  } catch (err: any) {
    const rawMsg = String(err?.message || err || "");
    const looksUnlinked =
      rawMsg.includes("doesn't seem to be linked") ||
      rawMsg.includes("null is not an object") ||
      rawMsg.includes("TurboModule") ||
      rawMsg.includes("NativeModule");
    return {
      ok: false,
      source: "health_connect",
      entries: [],
      todayDate,
      todaySteps: 0,
      totalSteps: 0,
      needsNativeRebuild: looksUnlinked,
      canOpenSettings: !looksUnlinked,
      message: looksUnlinked
        ? "Health Connect benötigt einen neuen nativen App-Build (EAS Build). Nutze solange gerne die manuelle Eingabe."
        : `Schritte konnten nicht aus Health Connect gelesen werden: ${rawMsg}`,
    };
  }
}

async function readIosPedometerSteps(
  campaignStartedAt?: string | null
): Promise<StepReadResult> {
  const todayDate = getLocalDateKey();
  let Pedometer: any;
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const sensors = require("expo-sensors");
    Pedometer = sensors?.Pedometer;
  } catch {
    return {
      ok: false,
      source: "apple_health",
      entries: [],
      todayDate,
      todaySteps: 0,
      totalSteps: 0,
      needsNativeRebuild: true,
      message:
        "Bewegungs-/Schritt-Sensor ist in diesem App-Build nicht enthalten. Nutze gerne die manuelle Eingabe.",
    };
  }

  try {
    const isAvailable = await Pedometer.isAvailableAsync();
    if (!isAvailable) {
      return {
        ok: false,
        source: "apple_health",
        entries: [],
        todayDate,
        todaySteps: 0,
        totalSteps: 0,
        message: "Auf diesem Gerät ist kein Schrittzähler verfügbar.",
      };
    }

    if (typeof Pedometer.requestPermissionsAsync === "function") {
      const perm = await Pedometer.requestPermissionsAsync();
      if (!perm?.granted) {
        return {
          ok: false,
          source: "apple_health",
          entries: [],
          todayDate,
          todaySteps: 0,
          totalSteps: 0,
          message:
            "Bitte erlaube den Zugriff auf Bewegung & Fitness in den iOS-Einstellungen.",
        };
      }
    }

    // CoreMotion keeps ~7 days of historical step data reliably on iOS
    const windows = buildCampaignDayWindows(campaignStartedAt, 7);
    const entries: StepDayEntryIn[] = [];
    let todaySteps = 0;
    let totalSteps = 0;

    for (const win of windows) {
      const result = await Pedometer.getStepCountAsync(win.start, win.end);
      const count = Math.max(0, Math.round(Number(result?.steps ?? 0)));
      entries.push({
        step_date: win.dateKey,
        steps: count,
        source: "apple_health",
      });
      totalSteps += count;
      if (win.dateKey === todayDate) {
        todaySteps = count;
      }
    }

    return {
      ok: true,
      source: "apple_health",
      entries,
      todayDate,
      todaySteps,
      totalSteps,
    };
  } catch (err: any) {
    return {
      ok: false,
      source: "apple_health",
      entries: [],
      todayDate,
      todaySteps: 0,
      totalSteps: 0,
      message: `Schritte konnten nicht ausgelesen werden: ${err?.message || "Unbekannter Fehler"}`,
    };
  }
}

export async function readStepsFromDevice(
  campaignStartedAt?: string | null
): Promise<StepReadResult> {
  if (Platform.OS === "android") {
    return readAndroidHealthConnectSteps(campaignStartedAt);
  }
  if (Platform.OS === "ios") {
    return readIosPedometerSteps(campaignStartedAt);
  }
  return {
    ok: false,
    source: "manual",
    entries: [],
    todayDate: getLocalDateKey(),
    todaySteps: 0,
    totalSteps: 0,
    message:
      "Im Browser gibt es keinen direkten Schrittzähler. Übernimm deine Schritte einfach manuell.",
  };
}
