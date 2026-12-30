"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  Activity,
  Camera,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Footprints,
  Heart,
  Link2,
  Loader2,
  Mountain,
  Plus,
  RefreshCw,
  Sparkles,
  Timer,
  Trash2,
  Unlink,
  X,
} from "lucide-react";
import type {
  CardioSessionData,
  RunKind,
  RunSplit,
  TrainingSession,
} from "@/lib/types";
import { formatPace, generateId, paceMinPerKm } from "@/lib/formulas";

interface CardioFormProps {
  customCardioTypes: string[];
  initial?: CardioSessionData;
  saveState?: "idle" | "saving" | "saved";
  onAutoSave?: (data: CardioSessionData) => void;
  onSubmit: (data: CardioSessionData) => void;
  onCancel: () => void;
  onDiscard?: () => void;
  onImportStrava?: (sessions: TrainingSession[]) => Promise<void> | void;
}

const RUN_KINDS: { value: RunKind; label: string }[] = [
  { value: "easy", label: "Easy" },
  { value: "tempo", label: "Tempo" },
  { value: "intervals", label: "Intervals" },
  { value: "long", label: "Long" },
  { value: "race", label: "Race / TT" },
  { value: "recovery", label: "Recovery" },
];

const RUN_KEYWORDS = [
  "run",
  "jog",
  "sprint",
  "interval",
  "road work",
  "home route",
  "trail",
  "marathon",
  "tempo",
  "track",
  "5k",
  "10k",
  "half",
  "mile",
  "km",
];

function isRunLikeType(type: string): boolean {
  const lower = type.trim().toLowerCase();
  if (!lower) return false;
  return RUN_KEYWORDS.some((kw) => lower.includes(kw));
}

function getInitialTotalSeconds(initial?: CardioSessionData): number {
  if (!initial) return 0;
  if (
    typeof initial.durationSeconds === "number" &&
    Number.isFinite(initial.durationSeconds) &&
    initial.durationSeconds > 0
  ) {
    return Math.round(initial.durationSeconds);
  }
  if (
    typeof initial.durationMinutes === "number" &&
    Number.isFinite(initial.durationMinutes) &&
    initial.durationMinutes > 0
  ) {
    return Math.round(initial.durationMinutes * 60);
  }
  return 0;
}

function splitTotalSeconds(totalSeconds: number): {
  h: number;
  m: number;
  s: number;
} {
  const clamped = Math.max(0, Math.round(totalSeconds));
  const h = Math.floor(clamped / 3600);
  const m = Math.floor((clamped % 3600) / 60);
  const s = clamped % 60;
  return { h, m, s };
}

function formatHms(totalSeconds: number): string {
  if (!totalSeconds || !Number.isFinite(totalSeconds) || totalSeconds <= 0) {
    return "—";
  }
  const { h, m, s } = splitTotalSeconds(totalSeconds);
  if (h > 0) {
    return `${h}:${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
  }
  return `${m}:${s.toString().padStart(2, "0")}`;
}

function parseNonNegInt(value: string): number {
  const n = parseInt(value, 10);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function parseNonNegFloat(value: string): number {
  const n = parseFloat(value);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

interface EditableSplit {
  id: string;
  label: string;
  distanceStr: string;
  minStr: string;
  secStr: string;
}

function toEditableSplits(splits?: RunSplit[]): EditableSplit[] {
  if (!splits?.length) return [];
  return splits.map((sp) => {
    const mins = Math.floor(Math.max(0, sp.durationSeconds) / 60);
    const secs = Math.round(Math.max(0, sp.durationSeconds) % 60);
    return {
      id: sp.id,
      label: sp.label,
      distanceStr:
        typeof sp.distanceKm === "number" && sp.distanceKm > 0
          ? String(sp.distanceKm)
          : "",
      minStr: mins > 0 ? String(mins) : "",
      secStr: secs > 0 ? secs.toString().padStart(2, "0") : "",
    };
  });
}

function serializeSplits(rows: EditableSplit[]): RunSplit[] {
  const out: RunSplit[] = [];
  for (const row of rows) {
    const durationSeconds =
      parseNonNegInt(row.minStr) * 60 + parseNonNegInt(row.secStr);
    if (durationSeconds <= 0) continue;
    const distanceKm = parseNonNegFloat(row.distanceStr);
    const split: RunSplit = {
      id: row.id,
      label: row.label.trim() || `Split ${out.length + 1}`,
      durationSeconds,
    };
    if (distanceKm > 0) {
      split.distanceKm = Math.round(distanceKm * 100) / 100;
    }
    out.push(split);
  }
  return out;
}

function buildCardioPayload(params: {
  cardioType: string;
  totalSeconds: number;
  runMode: boolean;
  runKind?: RunKind;
  distanceKm: number;
  avgHeartRate: number;
  elevationGainM: number;
  cadenceSpm: number;
  splits: EditableSplit[];
  notes: string;
  stravaActivityId?: number;
  source?: "manual" | "strava";
}): CardioSessionData | null {
  const type = params.cardioType.trim();
  const hasDuration = params.totalSeconds > 0;
  const hasDistance = params.runMode && params.distanceKm > 0;
  if (!type || (!hasDuration && !hasDistance)) return null;

  const durationSeconds = Math.max(0, Math.round(params.totalSeconds));
  const durationMinutes = Math.round((durationSeconds / 60) * 100) / 100;

  const data: CardioSessionData = {
    cardioType: type,
    durationMinutes,
    durationSeconds,
    runMode: params.runMode,
  };

  if (params.runMode) {
    if (params.runKind) {
      data.runKind = params.runKind;
    }
    if (params.distanceKm > 0) {
      data.distanceKm = Math.round(params.distanceKm * 100) / 100;
    }
    if (params.avgHeartRate > 0) {
      data.avgHeartRate = Math.round(params.avgHeartRate);
    }
    if (params.elevationGainM > 0) {
      data.elevationGainM = Math.round(params.elevationGainM);
    }
    if (params.cadenceSpm > 0) {
      data.cadenceSpm = Math.round(params.cadenceSpm);
    }
    const cleanSplits = serializeSplits(params.splits);
    if (cleanSplits.length > 0) {
      data.splits = cleanSplits;
    }
  }

  const trimmedNotes = params.notes.trim();
  if (trimmedNotes) {
    data.notes = trimmedNotes;
  }

  if (params.stravaActivityId !== undefined) {
    data.stravaActivityId = params.stravaActivityId;
  }
  if (params.source) {
    data.source = params.source;
  }

  return data;
}

interface StravaStatusState {
  loading: boolean;
  configured: boolean;
  connected: boolean;
  athleteName: string | null;
}

export function CardioForm({
  customCardioTypes,
  initial,
  saveState = "idle",
  onAutoSave,
  onSubmit,
  onCancel,
  onDiscard,
  onImportStrava,
}: CardioFormProps) {
  const initialTotalSeconds = getInitialTotalSeconds(initial);
  const initialHms = splitTotalSeconds(initialTotalSeconds);
  const initialRunMode =
    initial?.runMode ?? (initial?.cardioType ? isRunLikeType(initial.cardioType) : false);
  const hasInitialAdvanced = Boolean(
    (initial?.avgHeartRate && initial.avgHeartRate > 0) ||
      (initial?.elevationGainM && initial.elevationGainM > 0) ||
      (initial?.cadenceSpm && initial.cadenceSpm > 0) ||
      (initial?.splits && initial.splits.length > 0)
  );

  const [cardioType, setCardioType] = useState(initial?.cardioType ?? "");
  const [customType, setCustomType] = useState("");
  const [runMode, setRunMode] = useState(initialRunMode);
  const [runKind, setRunKind] = useState<RunKind | undefined>(initial?.runKind);

  // Duration HH : MM : SS inputs
  const [hoursStr, setHoursStr] = useState(initialHms.h > 0 ? String(initialHms.h) : "");
  const [minutesStr, setMinutesStr] = useState(
    initialHms.m > 0 || initialHms.h > 0 ? String(initialHms.m) : ""
  );
  const [secondsStr, setSecondsStr] = useState(
    initialHms.s > 0 ? String(initialHms.s) : ""
  );

  // Distance & Bi-directional pace calculator
  const [distanceStr, setDistanceStr] = useState(
    initial?.distanceKm && initial.distanceKm > 0 ? String(initial.distanceKm) : ""
  );
  const [targetPaceMinStr, setTargetPaceMinStr] = useState(() => {
    if (initialRunMode && initial?.distanceKm && initialTotalSeconds > 0) {
      const pace = paceMinPerKm(initialTotalSeconds / 60, initial.distanceKm);
      if (pace > 0 && Number.isFinite(pace)) {
        const totalPaceSec = Math.round(pace * 60);
        return String(Math.floor(totalPaceSec / 60));
      }
    }
    return "";
  });
  const [targetPaceSecStr, setTargetPaceSecStr] = useState(() => {
    if (initialRunMode && initial?.distanceKm && initialTotalSeconds > 0) {
      const pace = paceMinPerKm(initialTotalSeconds / 60, initial.distanceKm);
      if (pace > 0 && Number.isFinite(pace)) {
        const totalPaceSec = Math.round(pace * 60);
        return String(totalPaceSec % 60).padStart(2, "0");
      }
    }
    return "";
  });
  const [calcDriver, setCalcDriver] = useState<"time" | "pace">("time");

  // Advanced stats & splits
  const [showAdvanced, setShowAdvanced] = useState(hasInitialAdvanced);
  const [avgHrStr, setAvgHrStr] = useState(
    initial?.avgHeartRate && initial.avgHeartRate > 0 ? String(initial.avgHeartRate) : ""
  );
  const [elevationStr, setElevationStr] = useState(
    initial?.elevationGainM && initial.elevationGainM > 0
      ? String(initial.elevationGainM)
      : ""
  );
  const [cadenceStr, setCadenceStr] = useState(
    initial?.cadenceSpm && initial.cadenceSpm > 0 ? String(initial.cadenceSpm) : ""
  );
  const [splits, setSplits] = useState<EditableSplit[]>(() =>
    toEditableSplits(initial?.splits)
  );
  const [notes, setNotes] = useState(initial?.notes ?? "");

  // Strava screenshot scanner state (Gemini Vision)
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [scanConfigured, setScanConfigured] = useState<boolean | null>(null);
  const [scanBusy, setScanBusy] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [scanSummary, setScanSummary] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);

  // Strava OAuth import state
  const [stravaStatus, setStravaStatus] = useState<StravaStatusState>({
    loading: true,
    configured: false,
    connected: false,
    athleteName: null,
  });
  const [stravaBusy, setStravaBusy] = useState(false);
  const [stravaError, setStravaError] = useState<string | null>(null);
  const [stravaFeedback, setStravaFeedback] = useState<string | null>(null);
  const [stravaActivities, setStravaActivities] = useState<TrainingSession[] | null>(
    null
  );
  const [selectedStravaIds, setSelectedStravaIds] = useState<Set<string>>(
    () => new Set()
  );

  // Derived numeric values
  const totalSeconds =
    parseNonNegInt(hoursStr) * 3600 +
    parseNonNegInt(minutesStr) * 60 +
    parseNonNegInt(secondsStr);
  const distanceKm = parseNonNegFloat(distanceStr);
  const avgHeartRate = parseNonNegInt(avgHrStr);
  const elevationGainM = parseNonNegInt(elevationStr);
  const cadenceSpm = parseNonNegInt(cadenceStr);

  const applyTotalSecondsToFields = (sec: number) => {
    const { h, m, s } = splitTotalSeconds(sec);
    setHoursStr(h > 0 ? String(h) : "");
    setMinutesStr(h > 0 || m > 0 ? String(m) : "");
    setSecondsStr(s > 0 ? String(s) : "");
  };

  const handleSelectType = (type: string) => {
    setCardioType(type);
    setCustomType("");
    if (isRunLikeType(type)) {
      setRunMode(true);
    }
  };

  const handleCustomTypeChange = (val: string) => {
    setCustomType(val);
    setCardioType(val);
    if (isRunLikeType(val)) {
      setRunMode(true);
    }
  };

  const handleDistanceChange = (val: string) => {
    setDistanceStr(val);
    const dist = parseNonNegFloat(val);
    const targetPaceSecPerKm =
      parseNonNegInt(targetPaceMinStr) * 60 + parseNonNegInt(targetPaceSecStr);

    if (calcDriver === "pace" && dist > 0 && targetPaceSecPerKm > 0) {
      applyTotalSecondsToFields(Math.round(dist * targetPaceSecPerKm));
    } else if (calcDriver === "time" && dist > 0 && totalSeconds > 0) {
      const paceSec = Math.round(totalSeconds / dist);
      setTargetPaceMinStr(String(Math.floor(paceSec / 60)));
      setTargetPaceSecStr(String(paceSec % 60).padStart(2, "0"));
    }
  };

  const handleDurationChange = (field: "h" | "m" | "s", val: string) => {
    const cleaned = val.replace(/[^\d]/g, "");
    const nextH = field === "h" ? cleaned : hoursStr;
    const nextM = field === "m" ? cleaned : minutesStr;
    const nextS = field === "s" ? cleaned : secondsStr;

    if (field === "h") setHoursStr(cleaned);
    if (field === "m") setMinutesStr(cleaned);
    if (field === "s") setSecondsStr(cleaned);
    setCalcDriver("time");

    const nextTotal =
      parseNonNegInt(nextH) * 3600 +
      parseNonNegInt(nextM) * 60 +
      parseNonNegInt(nextS);
    if (runMode && distanceKm > 0 && nextTotal > 0) {
      const paceSec = Math.round(nextTotal / distanceKm);
      setTargetPaceMinStr(String(Math.floor(paceSec / 60)));
      setTargetPaceSecStr(String(paceSec % 60).padStart(2, "0"));
    } else if (nextTotal === 0 && calcDriver === "time") {
      setTargetPaceMinStr("");
      setTargetPaceSecStr("");
    }
  };

  const handleTargetPaceChange = (field: "m" | "s", val: string) => {
    const cleaned = val.replace(/[^\d]/g, "");
    const nextM = field === "m" ? cleaned : targetPaceMinStr;
    const nextS = field === "s" ? cleaned : targetPaceSecStr;

    if (field === "m") setTargetPaceMinStr(cleaned);
    if (field === "s") setTargetPaceSecStr(cleaned);
    setCalcDriver("pace");

    const paceSecPerKm = parseNonNegInt(nextM) * 60 + parseNonNegInt(nextS);
    if (distanceKm > 0 && paceSecPerKm > 0) {
      applyTotalSecondsToFields(Math.round(distanceKm * paceSecPerKm));
    }
  };

  const liveMetrics = useMemo(() => {
    if (!runMode || distanceKm <= 0 || totalSeconds <= 0) return null;
    const durationMinutes = totalSeconds / 60;
    const pace = paceMinPerKm(durationMinutes, distanceKm);
    const speedKmh = distanceKm / (totalSeconds / 3600);
    const secPerKm = totalSeconds / distanceKm;
    return {
      pace,
      paceFormatted: formatPace(pace),
      speedKmh: Math.round(speedKmh * 10) / 10,
      proj5k: formatHms(Math.round(secPerKm * 5)),
      proj10k: formatHms(Math.round(secPerKm * 10)),
    };
  }, [runMode, distanceKm, totalSeconds]);

  const currentPayload = useMemo(
    () =>
      buildCardioPayload({
        cardioType: cardioType.trim() || customType.trim(),
        totalSeconds,
        runMode,
        runKind,
        distanceKm,
        avgHeartRate,
        elevationGainM,
        cadenceSpm,
        splits,
        notes,
        stravaActivityId: initial?.stravaActivityId,
        source: initial?.source,
      }),
    [
      cardioType,
      customType,
      totalSeconds,
      runMode,
      runKind,
      distanceKm,
      avgHeartRate,
      elevationGainM,
      cadenceSpm,
      splits,
      notes,
      initial?.stravaActivityId,
      initial?.source,
    ]
  );

  // Instant Auto-Save (skips initial snapshot so opening a blank form creates nothing)
  const onAutoSaveRef = useRef(onAutoSave);
  useEffect(() => {
    onAutoSaveRef.current = onAutoSave;
  }, [onAutoSave]);

  const initialSerialized = useMemo(
    () =>
      JSON.stringify(
        buildCardioPayload({
          cardioType: initial?.cardioType ?? "",
          totalSeconds: initialTotalSeconds,
          runMode: initialRunMode,
          runKind: initial?.runKind,
          distanceKm: initial?.distanceKm ?? 0,
          avgHeartRate: initial?.avgHeartRate ?? 0,
          elevationGainM: initial?.elevationGainM ?? 0,
          cadenceSpm: initial?.cadenceSpm ?? 0,
          splits: toEditableSplits(initial?.splits),
          notes: initial?.notes ?? "",
          stravaActivityId: initial?.stravaActivityId,
          source: initial?.source,
        })
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  const lastSentRef = useRef<string>(initialSerialized);

  useEffect(() => {
    const autoSaveFn = onAutoSaveRef.current;
    if (!autoSaveFn || !currentPayload) return;
    const serialized = JSON.stringify(currentPayload);
    if (serialized === lastSentRef.current) return;
    lastSentRef.current = serialized;
    autoSaveFn(currentPayload);
  }, [currentPayload]);

  // Strava status check on mount
  useEffect(() => {
    let cancelled = false;
    fetch("/api/strava/status", { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) throw new Error("status_failed");
        return (await res.json()) as {
          configured: boolean;
          connected: boolean;
          athleteName: string | null;
        };
      })
      .then((json) => {
        if (cancelled) return;
        setStravaStatus({
          loading: false,
          configured: Boolean(json.configured),
          connected: Boolean(json.connected),
          athleteName: json.athleteName ?? null,
        });
      })
      .catch(() => {
        if (cancelled) return;
        setStravaStatus({
          loading: false,
          configured: false,
          connected: false,
          athleteName: null,
        });
      });

    return () => {
      cancelled = true;
    };
  }, []);

  // Check if Gemini Vision screenshot scanning is configured
  useEffect(() => {
    let cancelled = false;
    fetch("/api/strava/parse-screenshot", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : { configured: false }))
      .then((json: { configured?: boolean }) => {
        if (!cancelled) setScanConfigured(Boolean(json.configured));
      })
      .catch(() => {
        if (!cancelled) setScanConfigured(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Revoke object URL on preview change/unmount
  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const handleScreenshotFile = async (file: File) => {
    if (!file.type.startsWith("image/")) {
      setScanError("Please upload an image file (PNG, JPEG, WebP, or HEIC).");
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      setScanError("Screenshot must be under 8 MB.");
      return;
    }

    setScanError(null);
    setScanSummary(null);
    setScanBusy(true);
    setPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return URL.createObjectURL(file);
    });

    try {
      const formData = new FormData();
      formData.append("image", file);
      const res = await fetch("/api/strava/parse-screenshot", {
        method: "POST",
        body: formData,
      });
      const json = (await res.json()) as {
        ok?: boolean;
        error?: string;
        message?: string;
        cardio?: Partial<CardioSessionData>;
        summary?: string;
      };

      if (json.error === "not_configured") {
        setScanConfigured(false);
        setScanError(
          json.message || "Add GEMINI_API_KEY in .env.local to scan screenshots."
        );
        return;
      }

      if (!res.ok || !json.ok || !json.cardio) {
        setScanError(
          json.message || "Could not extract workout stats from that image."
        );
        return;
      }

      const extracted = json.cardio;
      const nextRunMode =
        typeof extracted.runMode === "boolean"
          ? extracted.runMode
          : Boolean(extracted.distanceKm && extracted.distanceKm > 0);

      setRunMode(nextRunMode);
      setCardioType(
        extracted.cardioType || (nextRunMode ? "Outdoor Run" : "Cardio")
      );
      setCustomType("");
      if (extracted.runKind) {
        setRunKind(extracted.runKind);
      }
      if (extracted.durationSeconds && extracted.durationSeconds > 0) {
        applyTotalSecondsToFields(extracted.durationSeconds);
      }
      if (extracted.distanceKm && extracted.distanceKm > 0) {
        setDistanceStr(String(extracted.distanceKm));
      }
      if (
        nextRunMode &&
        extracted.distanceKm &&
        extracted.distanceKm > 0 &&
        extracted.durationSeconds &&
        extracted.durationSeconds > 0
      ) {
        const pace = paceMinPerKm(
          extracted.durationSeconds / 60,
          extracted.distanceKm
        );
        if (pace > 0 && Number.isFinite(pace)) {
          const totalPaceSec = Math.round(pace * 60);
          setTargetPaceMinStr(String(Math.floor(totalPaceSec / 60)));
          setTargetPaceSecStr(String(totalPaceSec % 60).padStart(2, "0"));
        }
      }

      let foundAdvanced = false;
      if (extracted.avgHeartRate && extracted.avgHeartRate > 0) {
        setAvgHrStr(String(extracted.avgHeartRate));
        foundAdvanced = true;
      }
      if (extracted.elevationGainM !== undefined && extracted.elevationGainM >= 0) {
        setElevationStr(String(extracted.elevationGainM));
        foundAdvanced = true;
      }
      if (extracted.cadenceSpm && extracted.cadenceSpm > 0) {
        setCadenceStr(String(extracted.cadenceSpm));
        foundAdvanced = true;
      }
      if (extracted.splits && extracted.splits.length > 0) {
        setSplits(toEditableSplits(extracted.splits));
        foundAdvanced = true;
      }
      if (foundAdvanced) {
        setShowAdvanced(true);
      }
      if (extracted.notes && extracted.notes.trim()) {
        setNotes(extracted.notes.trim());
      }

      setScanConfigured(true);
      setScanSummary(
        json.summary || "Extracted workout stats from screenshot."
      );
      toast.success("Imported stats from Strava screenshot");
    } catch {
      setScanError("Failed to scan screenshot. Check your connection and try again.");
    } finally {
      setScanBusy(false);
    }
  };

  const handlePasteScreenshot = (e: React.ClipboardEvent<HTMLFormElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of Array.from(items)) {
      if (item.type.startsWith("image/")) {
        const file = item.getAsFile();
        if (file) {
          e.preventDefault();
          void handleScreenshotFile(file);
          break;
        }
      }
    }
  };

  const handleSyncStrava = async () => {
    setStravaBusy(true);
    setStravaError(null);
    setStravaFeedback(null);
    try {
      const res = await fetch("/api/strava/activities?per_page=30", {
        cache: "no-store",
      });
      if (res.status === 401) {
        setStravaStatus((prev) => ({
          ...prev,
          connected: false,
          athleteName: null,
        }));
        setStravaActivities(null);
        setStravaError("Strava session expired. Please reconnect.");
        return;
      }
      if (!res.ok) {
        setStravaError("Could not reach Strava right now. Try again shortly.");
        return;
      }
      const data = (await res.json()) as {
        activities?: TrainingSession[];
        athleteName?: string | null;
      };
      const items = data.activities ?? [];
      if (data.athleteName) {
        setStravaStatus((prev) => ({
          ...prev,
          athleteName: data.athleteName ?? prev.athleteName,
        }));
      }
      if (items.length === 0) {
        setStravaActivities([]);
        setSelectedStravaIds(new Set());
        setStravaFeedback("No recent Strava activities found.");
        return;
      }
      setStravaActivities(items);
      setSelectedStravaIds(new Set(items.map((a) => a.id)));
    } catch {
      setStravaError("Network error while syncing Strava activities.");
    } finally {
      setStravaBusy(false);
    }
  };

  const handleImportSelectedStrava = async () => {
    if (!stravaActivities || !onImportStrava) return;
    const chosen = stravaActivities.filter((a) => selectedStravaIds.has(a.id));
    if (chosen.length === 0) return;
    setStravaBusy(true);
    setStravaError(null);
    try {
      await onImportStrava(chosen);
      setStravaFeedback(
        `Imported ${chosen.length} Strava ${chosen.length === 1 ? "activity" : "activities"}.`
      );
      setStravaActivities(null);
      setSelectedStravaIds(new Set());
    } catch {
      setStravaError("Failed to import selected activities.");
    } finally {
      setStravaBusy(false);
    }
  };

  const handleDisconnectStrava = async () => {
    setStravaBusy(true);
    setStravaError(null);
    setStravaFeedback(null);
    try {
      await fetch("/api/strava/disconnect", { method: "POST" });
      setStravaStatus((prev) => ({
        ...prev,
        connected: false,
        athleteName: null,
      }));
      setStravaActivities(null);
      setSelectedStravaIds(new Set());
    } catch {
      setStravaError("Could not disconnect Strava.");
    } finally {
      setStravaBusy(false);
    }
  };

  const toggleStravaItem = (id: string) => {
    setSelectedStravaIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleAddSplit = () => {
    setSplits((prev) => [
      ...prev,
      {
        id: generateId(),
        label: `Split ${prev.length + 1}`,
        distanceStr: "",
        minStr: "",
        secStr: "",
      },
    ]);
  };

  const handleUpdateSplit = (
    id: string,
    patch: Partial<Omit<EditableSplit, "id">>
  ) => {
    setSplits((prev) =>
      prev.map((row) => (row.id === id ? { ...row, ...patch } : row))
    );
  };

  const handleRemoveSplit = (id: string) => {
    setSplits((prev) => prev.filter((row) => row.id !== id));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentPayload) return;
    onSubmit(currentPayload);
  };

  const selectedTypeDisplay = cardioType.trim() || customType.trim();

  return (
    <form
      onSubmit={handleSubmit}
      onPaste={handlePasteScreenshot}
      className="space-y-5"
    >
      {/* Header + Auto-save indicator */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-emerald-400">
          {runMode ? (
            <Footprints className="h-5 w-5" />
          ) : (
            <Heart className="h-5 w-5" />
          )}
          <h3 className="text-lg font-semibold">
            {runMode ? "Running Session" : "Cardio Session"}
          </h3>
        </div>

        {onAutoSave && saveState !== "idle" && (
          <span
            className={[
              "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium",
              saveState === "saving"
                ? "bg-[var(--bg-elevated)] text-[var(--ink-secondary)]"
                : "bg-emerald-500/15 text-emerald-300",
            ].join(" ")}
          >
            {saveState === "saving" ? (
              <>
                <Loader2 className="h-3 w-3 animate-spin" />
                Saving…
              </>
            ) : (
              <>
                <Check className="h-3 w-3" />
                Saved
              </>
            )}
          </span>
        )}
      </div>

      {/* Scan Strava Screenshot (Gemini Vision) */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragActive(false);
          const dropped = e.dataTransfer.files?.[0];
          if (dropped) void handleScreenshotFile(dropped);
        }}
        className={[
          "rounded-2xl border border-dashed p-3.5 transition-colors",
          dragActive
            ? "border-[var(--lime-active)] bg-[var(--wash-lime)]"
            : "border-[var(--line-strong)] bg-[var(--bg-elevated)]/65",
        ].join(" ")}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/heic,image/heif"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void handleScreenshotFile(file);
            e.target.value = "";
          }}
        />

        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            {previewUrl ? (
              <div className="relative h-11 w-11 shrink-0 overflow-hidden rounded-xl border border-[var(--line-subtle)] bg-[var(--bg-card)]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={previewUrl}
                  alt="Uploaded Strava screenshot preview"
                  className="h-full w-full object-cover"
                />
                {!scanBusy && (
                  <button
                    type="button"
                    aria-label="Clear screenshot preview"
                    onClick={() => {
                      setPreviewUrl(null);
                      setScanSummary(null);
                      setScanError(null);
                    }}
                    className="absolute top-0.5 right-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-[#06080c]/85 text-[var(--ink-primary)]"
                  >
                    <X className="h-2.5 w-2.5" />
                  </button>
                )}
              </div>
            ) : (
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--wash-cyan)] text-[#1ab8ff]">
                <Camera className="h-5 w-5" />
              </span>
            )}
            <div className="min-w-0">
              <p className="flex items-center gap-1.5 text-[13px] font-semibold text-[var(--ink-primary)]">
                <span>Scan Strava Screenshot</span>
                <Sparkles className="h-3.5 w-3.5 text-[var(--lime-active)]" />
              </p>
              <p className="truncate text-[11px] text-[var(--ink-muted)]">
                {scanBusy
                  ? "Reading distance, time, pace & HR…"
                  : scanConfigured === false
                    ? "Add GEMINI_API_KEY in .env.local to scan"
                    : "Upload, drop, or paste (Cmd+V) a run screenshot"}
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={scanBusy}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[var(--lime-active)] px-3 py-2 text-xs font-bold text-[var(--ink-on-neon)] transition hover:bg-[var(--lime-hover)] disabled:opacity-50"
          >
            {scanBusy ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Scanning…
              </>
            ) : (
              "Upload"
            )}
          </button>
        </div>

        {scanSummary && (
          <p className="mt-2.5 flex items-center gap-1.5 text-[11px] font-medium text-emerald-300">
            <Check className="h-3.5 w-3.5 shrink-0" />
            <span>{scanSummary}</span>
          </p>
        )}

        {scanError && (
          <p className="mt-2 text-[11px] font-medium text-red-400">
            {scanError}
          </p>
        )}
      </div>

      {/* Compact Strava OAuth Bar (shown only when Strava OAuth keys are configured) */}
      {!stravaStatus.loading && stravaStatus.configured && (
        <div className="rounded-xl border border-[var(--line-subtle)] bg-[var(--bg-elevated)]/60 px-3 py-2.5">
          {!stravaStatus.connected ? (
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs text-[var(--ink-secondary)]">
                <Activity className="h-4 w-4 text-orange-400" />
                <span>Sync runs directly from Strava</span>
              </div>
              <a
                href="/api/strava/auth"
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[#fc4c02] px-3 py-1.5 text-xs font-semibold text-[#180802] transition hover:bg-[#e34402]"
              >
                <Link2 className="h-3.5 w-3.5" />
                Connect Strava
              </a>
            </div>
          ) : (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs text-[var(--ink-primary)]">
                  <Activity className="h-4 w-4 text-orange-400" />
                  <span className="font-medium">
                    {stravaStatus.athleteName ?? "Strava Connected"}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={stravaBusy}
                    onClick={handleSyncStrava}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500/15 px-2.5 py-1 text-xs font-medium text-emerald-300 ring-1 ring-emerald-500/30 transition hover:bg-emerald-500/25 disabled:opacity-50"
                  >
                    {stravaBusy ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <RefreshCw className="h-3.5 w-3.5" />
                    )}
                    Sync Recent Activities
                  </button>
                  <button
                    type="button"
                    disabled={stravaBusy}
                    onClick={handleDisconnectStrava}
                    className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] text-[var(--ink-muted)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--ink-secondary)] disabled:opacity-50"
                  >
                    <Unlink className="h-3 w-3" />
                    Disconnect
                  </button>
                </div>
              </div>

              {stravaError && (
                <p className="text-[11px] text-red-400">{stravaError}</p>
              )}
              {stravaFeedback && (
                <p className="text-[11px] text-emerald-400">{stravaFeedback}</p>
              )}

              {stravaActivities && stravaActivities.length > 0 && (
                <div className="space-y-2 border-t border-[var(--line-subtle)] pt-2">
                  <div className="flex items-center justify-between text-[11px] text-[var(--ink-secondary)]">
                    <span>
                      {selectedStravaIds.size} of {stravaActivities.length}{" "}
                      selected
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedStravaIds((prev) =>
                          prev.size === stravaActivities.length
                            ? new Set()
                            : new Set(stravaActivities.map((a) => a.id))
                        )
                      }
                      className="text-emerald-400 hover:text-emerald-300"
                    >
                      {selectedStravaIds.size === stravaActivities.length
                        ? "Clear all"
                        : "Select all"}
                    </button>
                  </div>
                  <div className="max-h-44 space-y-1 overflow-y-auto pr-1">
                    {stravaActivities.map((act) => {
                      const c = act.cardio;
                      const sec = c?.durationSeconds ?? (c?.durationMinutes ?? 0) * 60;
                      const dist = c?.distanceKm;
                      const paceStr =
                        c?.runMode && dist && dist > 0 && sec > 0
                          ? `${formatPace(paceMinPerKm(sec / 60, dist))} /km`
                          : null;
                      const checked = selectedStravaIds.has(act.id);
                      return (
                        <label
                          key={act.id}
                          className={[
                            "flex cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-xs transition",
                            checked
                              ? "bg-emerald-500/10 text-[var(--ink-primary)]"
                              : "bg-[var(--bg-surface)]/60 text-[var(--ink-secondary)] hover:bg-[var(--bg-surface)]",
                          ].join(" ")}
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleStravaItem(act.id)}
                              className="h-3.5 w-3.5 accent-emerald-500"
                            />
                            <div className="min-w-0">
                              <p className="truncate font-medium">
                                {c?.cardioType ?? "Activity"}
                              </p>
                              <p className="text-[10px] text-[var(--ink-muted)]">
                                {act.date}
                              </p>
                            </div>
                          </div>
                          <div className="shrink-0 text-right text-[11px] tabular-nums text-[var(--ink-secondary)]">
                            {dist ? `${dist.toFixed(2)} km · ` : ""}
                            {formatHms(sec)}
                            {paceStr ? (
                              <span className="ml-1 text-emerald-400">
                                ({paceStr})
                              </span>
                            ) : null}
                          </div>
                        </label>
                      );
                    })}
                  </div>
                  <div className="flex gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setStravaActivities(null);
                        setSelectedStravaIds(new Set());
                      }}
                      className="flex-1 rounded-lg border border-[var(--line-subtle)] py-1.5 text-xs font-medium text-[var(--ink-secondary)] transition hover:bg-[var(--bg-hover)]"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={
                        stravaBusy ||
                        selectedStravaIds.size === 0 ||
                        !onImportStrava
                      }
                      onClick={handleImportSelectedStrava}
                      className="flex-1 rounded-lg bg-emerald-500 py-1.5 text-xs font-semibold text-[#08150e] transition hover:bg-emerald-400 disabled:opacity-40"
                    >
                      Import {selectedStravaIds.size} Selected
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Run / Other Cardio Segmented Toggle */}
      <div className="grid grid-cols-2 rounded-xl bg-[var(--bg-elevated)] p-1">
        <button
          type="button"
          onClick={() => setRunMode(true)}
          className={[
            "flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition",
            runMode
              ? "bg-emerald-500 text-[#08150e] shadow-sm"
              : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]",
          ].join(" ")}
        >
          <Footprints className="h-3.5 w-3.5" />
          Run
        </button>
        <button
          type="button"
          onClick={() => setRunMode(false)}
          className={[
            "flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition",
            !runMode
              ? "bg-emerald-500 text-[#08150e] shadow-sm"
              : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]",
          ].join(" ")}
        >
          <Heart className="h-3.5 w-3.5" />
          Other Cardio
        </button>
      </div>

      {/* Cardio Type Picker */}
      <div>
        <label className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-[var(--ink-muted)]">
          {runMode ? "Route / Run Type" : "Cardio Type"}
        </label>
        <div className="mb-2 flex flex-wrap gap-1.5">
          {customCardioTypes.map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => handleSelectType(t)}
              className={[
                "rounded-full border px-2.5 py-1 text-xs font-medium transition",
                cardioType === t
                  ? "border-emerald-500 bg-emerald-500 text-[#08150e]"
                  : "border-emerald-500/30 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20",
              ].join(" ")}
            >
              {t}
            </button>
          ))}
        </div>
        <div className="flex gap-2">
          <input
            type="text"
            value={customType}
            onChange={(e) => handleCustomTypeChange(e.target.value)}
            placeholder={
              runMode
                ? "Or type a route / run name…"
                : "Or type a new cardio type…"
            }
            className="flex-1 rounded-xl border border-[var(--line-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] outline-none focus:border-emerald-500/50 focus:ring-2 focus:ring-emerald-500/20"
          />
          <button
            type="button"
            onClick={() => {
              if (customType.trim()) handleSelectType(customType.trim());
            }}
            className="rounded-xl bg-emerald-500 px-3 py-2 text-[#08150e] transition hover:bg-emerald-400"
            aria-label="Use custom cardio type"
          >
            <Plus className="h-4 w-4" />
          </button>
        </div>
        {selectedTypeDisplay && (
          <p className="mt-1.5 text-xs text-emerald-400">
            Selected: <strong>{selectedTypeDisplay}</strong>
          </p>
        )}
      </div>

      {/* Run Kind Quick Pills */}
      {runMode && (
        <div>
          <label className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-[var(--ink-muted)]">
            Run Kind
          </label>
          <div className="flex flex-wrap gap-1.5">
            {RUN_KINDS.map((kind) => {
              const active = runKind === kind.value;
              return (
                <button
                  key={kind.value}
                  type="button"
                  onClick={() =>
                    setRunKind((prev) =>
                      prev === kind.value ? undefined : kind.value
                    )
                  }
                  className={[
                    "rounded-full border px-3 py-1 text-xs font-medium transition",
                    active
                      ? "border-emerald-400 bg-emerald-500/20 text-emerald-200"
                      : "border-[var(--line-subtle)] bg-[var(--bg-elevated)] text-[var(--ink-secondary)] hover:border-[var(--line-strong)] hover:text-[var(--ink-primary)]",
                  ].join(" ")}
                >
                  {kind.label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Duration HH : MM : SS */}
      <div>
        <label className="mb-1.5 flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-[var(--ink-muted)]">
          <Clock className="h-3.5 w-3.5" />
          Duration (HH : MM : SS)
        </label>
        <div className="grid grid-cols-3 gap-2">
          <div>
            <input
              type="text"
              inputMode="numeric"
              value={hoursStr}
              onChange={(e) => handleDurationChange("h", e.target.value)}
              placeholder="0"
              aria-label="Hours"
              className="w-full rounded-xl border border-[var(--line-subtle)] bg-[var(--bg-elevated)] px-3 py-2.5 text-center text-base font-medium tabular-nums text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] outline-none focus:border-emerald-500/50 focus:ring-2 focus:ring-emerald-500/20"
            />
            <span className="mt-1 block text-center text-[10px] uppercase tracking-wide text-[var(--ink-muted)]">
              hr
            </span>
          </div>
          <div>
            <input
              type="text"
              inputMode="numeric"
              value={minutesStr}
              onChange={(e) => handleDurationChange("m", e.target.value)}
              placeholder="00"
              aria-label="Minutes"
              className="w-full rounded-xl border border-[var(--line-subtle)] bg-[var(--bg-elevated)] px-3 py-2.5 text-center text-base font-medium tabular-nums text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] outline-none focus:border-emerald-500/50 focus:ring-2 focus:ring-emerald-500/20"
            />
            <span className="mt-1 block text-center text-[10px] uppercase tracking-wide text-[var(--ink-muted)]">
              min
            </span>
          </div>
          <div>
            <input
              type="text"
              inputMode="numeric"
              value={secondsStr}
              onChange={(e) => handleDurationChange("s", e.target.value)}
              placeholder="00"
              aria-label="Seconds"
              className="w-full rounded-xl border border-[var(--line-subtle)] bg-[var(--bg-elevated)] px-3 py-2.5 text-center text-base font-medium tabular-nums text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] outline-none focus:border-emerald-500/50 focus:ring-2 focus:ring-emerald-500/20"
            />
            <span className="mt-1 block text-center text-[10px] uppercase tracking-wide text-[var(--ink-muted)]">
              sec
            </span>
          </div>
        </div>
      </div>

      {/* Bi-directional Live Run Calculator */}
      {runMode && (
        <div className="space-y-4 rounded-2xl border border-[var(--line-subtle)] bg-[var(--bg-elevated)]/70 p-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-[var(--ink-secondary)]">
                Distance (km)
              </label>
              <input
                type="number"
                inputMode="decimal"
                min={0}
                step="0.01"
                value={distanceStr}
                onChange={(e) => handleDistanceChange(e.target.value)}
                placeholder="e.g. 5.00"
                className="w-full rounded-xl border border-[var(--line-subtle)] bg-[var(--bg-surface)] px-3 py-2.5 text-base font-medium tabular-nums text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] outline-none focus:border-emerald-500/50 focus:ring-2 focus:ring-emerald-500/20"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-[var(--ink-secondary)]">
                Target Pace (MM:SS /km)
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  inputMode="numeric"
                  value={targetPaceMinStr}
                  onChange={(e) => handleTargetPaceChange("m", e.target.value)}
                  placeholder="5"
                  aria-label="Target pace minutes"
                  className="w-full rounded-xl border border-[var(--line-subtle)] bg-[var(--bg-surface)] px-2.5 py-2.5 text-center text-base font-medium tabular-nums text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] outline-none focus:border-emerald-500/50 focus:ring-2 focus:ring-emerald-500/20"
                />
                <span className="text-[var(--ink-muted)]">:</span>
                <input
                  type="text"
                  inputMode="numeric"
                  value={targetPaceSecStr}
                  onChange={(e) => handleTargetPaceChange("s", e.target.value)}
                  placeholder="00"
                  aria-label="Target pace seconds"
                  className="w-full rounded-xl border border-[var(--line-subtle)] bg-[var(--bg-surface)] px-2.5 py-2.5 text-center text-base font-medium tabular-nums text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] outline-none focus:border-emerald-500/50 focus:ring-2 focus:ring-emerald-500/20"
                />
                <span className="shrink-0 text-xs text-[var(--ink-muted)]">/km</span>
              </div>
            </div>
          </div>

          <p className="text-[11px] text-[var(--ink-muted)]">
            Enter distance + time for live pace &amp; splits, or enter distance
            + target pace to auto-fill duration.
          </p>

          {liveMetrics && (
            <div className="grid grid-cols-2 divide-x divide-[var(--line-subtle)] border-t border-[var(--line-subtle)] pt-3 sm:grid-cols-4">
              <div className="px-2 py-1 text-center">
                <p className="text-[10px] font-medium uppercase tracking-wide text-emerald-400">
                  Pace
                </p>
                <p className="text-lg font-semibold tabular-nums text-emerald-300">
                  {liveMetrics.paceFormatted}
                  <span className="ml-0.5 text-[10px] font-normal text-emerald-500">
                    /km
                  </span>
                </p>
              </div>
              <div className="px-2 py-1 text-center">
                <p className="text-[10px] font-medium uppercase tracking-wide text-[var(--ink-muted)]">
                  Speed
                </p>
                <p className="text-lg font-semibold tabular-nums text-[var(--ink-primary)]">
                  {liveMetrics.speedKmh.toFixed(1)}
                  <span className="ml-0.5 text-[10px] font-normal text-[var(--ink-muted)]">
                    km/h
                  </span>
                </p>
              </div>
              <div className="border-t border-[var(--line-subtle)] px-2 py-1 pt-2 text-center sm:border-t-0 sm:pt-1">
                <p className="text-[10px] font-medium uppercase tracking-wide text-[var(--ink-muted)]">
                  Proj. 5K
                </p>
                <p className="text-lg font-semibold tabular-nums text-[var(--ink-primary)]">
                  {liveMetrics.proj5k}
                </p>
              </div>
              <div className="border-t border-[var(--line-subtle)] px-2 py-1 pt-2 text-center sm:border-t-0 sm:pt-1">
                <p className="text-[10px] font-medium uppercase tracking-wide text-[var(--ink-muted)]">
                  Proj. 10K
                </p>
                <p className="text-lg font-semibold tabular-nums text-[var(--ink-primary)]">
                  {liveMetrics.proj10k}
                </p>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Progressive Disclosure: Advanced Run Stats & Splits */}
      {runMode && (
        <div className="rounded-2xl border border-[var(--line-subtle)] bg-[var(--bg-elevated)]/40">
          <button
            type="button"
            onClick={() => setShowAdvanced((v) => !v)}
            className="flex w-full items-center justify-between px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-[var(--ink-secondary)] transition hover:text-[var(--ink-primary)]"
          >
            <span className="flex items-center gap-2">
              <Timer className="h-3.5 w-3.5 text-emerald-400" />
              Advanced Run Stats &amp; Splits
              {(avgHeartRate > 0 ||
                elevationGainM > 0 ||
                cadenceSpm > 0 ||
                splits.length > 0) && (
                <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-medium normal-case text-emerald-300">
                  Added
                </span>
              )}
            </span>
            {showAdvanced ? (
              <ChevronUp className="h-4 w-4 text-[var(--ink-muted)]" />
            ) : (
              <ChevronDown className="h-4 w-4 text-[var(--ink-muted)]" />
            )}
          </button>

          {showAdvanced && (
            <div className="space-y-4 border-t border-[var(--line-subtle)] px-4 pb-4 pt-3">
              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="mb-1 flex items-center gap-1 text-[10px] font-medium uppercase tracking-wide text-[var(--ink-muted)]">
                    <Heart className="h-3 w-3 text-red-400" />
                    Avg HR
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      inputMode="numeric"
                      value={avgHrStr}
                      onChange={(e) =>
                        setAvgHrStr(e.target.value.replace(/[^\d]/g, ""))
                      }
                      placeholder="155"
                      className="w-full rounded-xl border border-[var(--line-subtle)] bg-[var(--bg-surface)] px-2.5 py-2 pr-9 text-sm tabular-nums text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] outline-none focus:border-emerald-500/50"
                    />
                    <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[10px] text-[var(--ink-muted)]">
                      bpm
                    </span>
                  </div>
                </div>

                <div>
                  <label className="mb-1 flex items-center gap-1 text-[10px] font-medium uppercase tracking-wide text-[var(--ink-muted)]">
                    <Mountain className="h-3 w-3 text-emerald-400" />
                    Elev Gain
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      inputMode="numeric"
                      value={elevationStr}
                      onChange={(e) =>
                        setElevationStr(e.target.value.replace(/[^\d]/g, ""))
                      }
                      placeholder="65"
                      className="w-full rounded-xl border border-[var(--line-subtle)] bg-[var(--bg-surface)] px-2.5 py-2 pr-6 text-sm tabular-nums text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] outline-none focus:border-emerald-500/50"
                    />
                    <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[10px] text-[var(--ink-muted)]">
                      m
                    </span>
                  </div>
                </div>

                <div>
                  <label className="mb-1 flex items-center gap-1 text-[10px] font-medium uppercase tracking-wide text-[var(--ink-muted)]">
                    <Footprints className="h-3 w-3 text-sky-400" />
                    Cadence
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      inputMode="numeric"
                      value={cadenceStr}
                      onChange={(e) =>
                        setCadenceStr(e.target.value.replace(/[^\d]/g, ""))
                      }
                      placeholder="176"
                      className="w-full rounded-xl border border-[var(--line-subtle)] bg-[var(--bg-surface)] px-2.5 py-2 pr-9 text-sm tabular-nums text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] outline-none focus:border-emerald-500/50"
                    />
                    <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[10px] text-[var(--ink-muted)]">
                      spm
                    </span>
                  </div>
                </div>
              </div>

              {/* Splits / Intervals */}
              <div className="space-y-2 border-t border-[var(--line-subtle)] pt-3">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--ink-secondary)]">
                    Splits / Intervals
                  </span>
                  <button
                    type="button"
                    onClick={handleAddSplit}
                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/15 px-2.5 py-1 text-[11px] font-medium text-emerald-300 transition hover:bg-emerald-500/25"
                  >
                    <Plus className="h-3 w-3" />
                    Add Split
                  </button>
                </div>

                {splits.length === 0 ? (
                  <p className="text-[11px] text-[var(--ink-muted)]">
                    Optional — log lap times or interval repeats (MM:SS).
                  </p>
                ) : (
                  <div className="space-y-2">
                    {splits.map((row) => (
                      <div
                        key={row.id}
                        className="flex items-center gap-1.5 rounded-xl bg-[var(--bg-surface)]/80 p-2"
                      >
                        <input
                          type="text"
                          value={row.label}
                          onChange={(e) =>
                            handleUpdateSplit(row.id, { label: e.target.value })
                          }
                          placeholder="Label"
                          className="min-w-0 flex-1 rounded-lg border border-[var(--line-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] outline-none focus:border-emerald-500/50"
                        />
                        <div className="relative w-20 shrink-0">
                          <input
                            type="number"
                            inputMode="decimal"
                            min={0}
                            step="0.01"
                            value={row.distanceStr}
                            onChange={(e) =>
                              handleUpdateSplit(row.id, {
                                distanceStr: e.target.value,
                              })
                            }
                            placeholder="km"
                            className="w-full rounded-lg border border-[var(--line-subtle)] bg-[var(--bg-elevated)] px-2 py-1.5 text-right text-xs tabular-nums text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] outline-none focus:border-emerald-500/50"
                          />
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          <input
                            type="text"
                            inputMode="numeric"
                            value={row.minStr}
                            onChange={(e) =>
                              handleUpdateSplit(row.id, {
                                minStr: e.target.value.replace(/[^\d]/g, ""),
                              })
                            }
                            placeholder="MM"
                            aria-label="Split minutes"
                            className="w-10 rounded-lg border border-[var(--line-subtle)] bg-[var(--bg-elevated)] px-1.5 py-1.5 text-center text-xs tabular-nums text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] outline-none focus:border-emerald-500/50"
                          />
                          <span className="text-xs text-[var(--ink-muted)]">:</span>
                          <input
                            type="text"
                            inputMode="numeric"
                            value={row.secStr}
                            onChange={(e) =>
                              handleUpdateSplit(row.id, {
                                secStr: e.target.value.replace(/[^\d]/g, ""),
                              })
                            }
                            placeholder="SS"
                            aria-label="Split seconds"
                            className="w-10 rounded-lg border border-[var(--line-subtle)] bg-[var(--bg-elevated)] px-1.5 py-1.5 text-center text-xs tabular-nums text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] outline-none focus:border-emerald-500/50"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRemoveSplit(row.id)}
                          className="rounded-lg p-1.5 text-[var(--ink-muted)] transition hover:bg-red-500/15 hover:text-red-400"
                          aria-label="Remove split"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Notes */}
      <div>
        <label className="mb-1.5 block text-sm font-medium text-[var(--ink-secondary)]">
          Notes (optional)
        </label>
        <textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          rows={2}
          className="w-full resize-none rounded-xl border border-[var(--line-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] outline-none focus:border-emerald-500/50 focus:ring-2 focus:ring-emerald-500/20"
          placeholder="How did it feel?"
        />
      </div>

      {/* Footer Actions */}
      <div className="flex gap-3 pt-2">
        {onAutoSave ? (
          <>
            {onDiscard ? (
              <button
                type="button"
                onClick={onDiscard}
                className="flex-1 rounded-xl border border-red-500/30 py-2.5 text-sm font-medium text-red-400 transition hover:bg-red-500/10"
              >
                Discard
              </button>
            ) : (
              <button
                type="button"
                onClick={onCancel}
                className="flex-1 rounded-xl border border-[var(--line-subtle)] py-2.5 text-sm font-medium text-[var(--ink-secondary)] transition hover:bg-[var(--bg-hover)]"
              >
                Cancel
              </button>
            )}
            <button
              type="submit"
              disabled={!currentPayload}
              className="flex-1 rounded-xl bg-emerald-500 py-2.5 text-sm font-semibold text-[#08150e] shadow-sm transition hover:bg-emerald-400 disabled:opacity-40"
            >
              Done
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={onCancel}
              className="flex-1 rounded-xl border border-[var(--line-subtle)] py-2.5 text-sm font-medium text-[var(--ink-secondary)] transition hover:bg-[var(--bg-hover)]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!currentPayload}
              className="flex-1 rounded-xl bg-emerald-500 py-2.5 text-sm font-semibold text-[#08150e] shadow-sm transition hover:bg-emerald-400 disabled:opacity-40"
            >
              Save Session
            </button>
          </>
        )}
      </div>
    </form>
  );
}
