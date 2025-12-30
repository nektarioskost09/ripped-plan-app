import React, { useEffect, useMemo, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { BarChart, Bar, LineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid, ResponsiveContainer } from "recharts";
import { ChevronDown, Dumbbell, HeartPulse, Notebook, CalendarDays, Flame } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Progress } from "@/components/ui/progress";

// -----------------------------
// Helper Types
// -----------------------------

type StrengthExercise = {
  name: string;
  sets: number;
  reps: string; // e.g. "6–8" or "10–12 / leg"
  rest: string; // e.g. "2 min"
};

type StrengthEntry = StrengthExercise & {
  avgWeight?: number; // user input
  rpe?: number;       // user input
  notes?: string;
};

type RunSpec = {
  type: string; // Intervals, Tempo, etc
  workout: string; // description
  intensity: string; // cue text
};

type DayKind = "Strength" | "Cardio";

interface DayPlan {
  title: string;
  kind: DayKind;
  warmup: string;
  cooldown: string;
  recovery: string;
  strength?: StrengthEntry[];
  run?: {
    spec: RunSpec;
    timeMin?: number; // user input
    distanceKm?: number; // user input
    pace?: string; // user input
    rpe?: number; // user input
    notes?: string;
  };
}

interface WeekPlan {
  name: string; // W1..W8
  days: DayPlan[]; // 4 per week
}

interface PlanState {
  weeks: WeekPlan[];
  profile: {
    startWeight: number;
    targetWeight: number;
    bodyFatStart: number;
    tenKGoalMin: number;
  };
  logs: {
    // Summary per week the user can fill or auto-calc
    week: string;
    totalVolume?: number;
    totalRunKm?: number;
    avgRpe?: number;
    weight?: number;
  }[];
}

// -----------------------------
// Constants (warmups, cooldowns, menus)
// -----------------------------

const warmupsStrength = [
  "5–8 min: bike/row easy + T-spine openers, band pull-aparts, hip airplanes, shoulder CARs",
  "5–8 min: treadmill brisk walk + glute bridges, dead bugs, banded lateral walks, shoulder external rotations",
  "5–8 min: rower easy + cat-cow, world’s greatest stretch, ankle rocks, scapular pull-ups",
];

const warmupsRun = [
  "8–10 min: easy jog + leg swings (forward/side), A-skips, high knees, butt kicks",
  "8–10 min: easy jog + walking lunges, calf raises, ankle hops, 3 × strides",
];

const cooldowns = [
  "5–8 min: easy spin/walk + stretch lats, pecs, hip flexors, hamstrings, calves (30–45s each)",
  "5–8 min: slow walk + box breathing + foam roll back/glutes/quads/calves",
];

const recoveryMenu = [
  "Sauna 10–15 min (not immediately post heavy lower; hydrate). Massage 5–10 min back/legs.",
  "Contrast shower 5 min + Sauna 10 min. Avoid cryo within 6–8h of heavy lifting.",
  "Cryotherapy ok on run-intense days; 2–3 min. Gentle massage 5–10 min shoulders/knees.",
];

const strengthDays: Record<string, StrengthExercise[]> = {
  "pull": [
    { name: "Deadlift (hex or conventional)", sets: 4, reps: "5", rest: "2–3 min" },
    { name: "Pull-Up / Lat Pulldown (wide)", sets: 4, reps: "6–8", rest: "2 min" },
    { name: "Chest-Supported Row (machine/DB)", sets: 3, reps: "8–10", rest: "90 s" },
    { name: "Single-Arm Cable Row (neutral)", sets: 3, reps: "10–12", rest: "60–90 s" },
    { name: "Face Pull (rope)", sets: 3, reps: "12–15", rest: "60 s" },
    { name: "DB Hammer Curl", sets: 3, reps: "10–12", rest: "60 s" },
  ],
  "lower": [
    { name: "Trap-Bar RDL (hip hinge)", sets: 4, reps: "6–8", rest: "2 min" },
    { name: "Leg Press (feet high, shoulder-width)", sets: 4, reps: "8–10", rest: "2 min" },
    { name: "Low Step-Ups or Supported Split Squat", sets: 3, reps: "10–12 / leg", rest: "90 s" },
    { name: "Seated Hamstring Curl", sets: 3, reps: "10–12", rest: "60–90 s" },
    { name: "Seated Calf Raise", sets: 3, reps: "12–15", rest: "60 s" },
    { name: "Cable Pallof Press", sets: 3, reps: "10–12 / side", rest: "45–60 s" },
  ],
  "push": [
    { name: "Incline DB Bench Press", sets: 4, reps: "6–8", rest: "2 min" },
    { name: "Flat Machine Chest Press / Push-Up", sets: 3, reps: "8–10", rest: "90 s" },
    { name: "Seated Cable Fly (low-to-high)", sets: 3, reps: "10–12", rest: "60–90 s" },
    { name: "Landmine Press / Neutral DB Press", sets: 3, reps: "8–10", rest: "90 s" },
    { name: "Cable Lateral Raise", sets: 3, reps: "12–15", rest: "60 s" },
    { name: "Rope Triceps Pressdown", sets: 3, reps: "10–12", rest: "60 s" },
  ],
};

const runWeeks: RunSpec[] = [
  { type: "Intervals", workout: "8 × 400 m w/ 200 m easy jog", intensity: "At ~5k pace (RPE 8)" },
  { type: "Tempo", workout: "20 min steady, comfortably hard", intensity: "~10k pace (RPE 7–8)" },
  { type: "Intervals", workout: "6 × 600 m w/ 300 m easy jog", intensity: "5–10k pace (RPE 8)" },
  { type: "Long Aerobic", workout: "7 km continuous easy", intensity: "Conversational (RPE 5–6)" },
  { type: "Tempo + Finish", workout: "2 × 12 min tempo, 3 min easy b/t", intensity: "~10k pace (RPE 7–8)" },
  { type: "Intervals", workout: "5 × 1 km w/ 400 m easy jog", intensity: "Near 10k pace (RPE 8)" },
  { type: "Race-Specific", workout: "3 × (2 km on, 2 min easy) — 6 km total on", intensity: "10k pace (RPE 8–9)" },
  { type: "Benchmark", workout: "10 km time trial / rehearsal", intensity: "Aim ~50:00 (RPE 9)" },
];

const STORAGE_KEY = "ripped_plan_v1";

function repsFirstNumber(reps: string): number {
  const m = reps.match(/\d+/);
  return m ? parseInt(m[0], 10) : 10;
}

function buildInitialWeeks(): WeekPlan[] {
  const weeks: WeekPlan[] = [];
  for (let w = 1; w <= 8; w++) {
    const warmS = warmupsStrength[(w - 1) % warmupsStrength.length];
    const cool = cooldowns[(w - 1) % cooldowns.length];
    const rec = recoveryMenu[(w - 1) % recoveryMenu.length];
    const warmS2 = warmupsStrength[w % warmupsStrength.length];
    const cool2 = cooldowns[w % cooldowns.length];
    const rec2 = recoveryMenu[w % recoveryMenu.length];
    const warmS3 = warmupsStrength[(w + 1) % warmupsStrength.length];
    const cool3 = cooldowns[(w + 1) % cooldowns.length];
    const rec3 = recoveryMenu[(w + 1) % recoveryMenu.length];
    const warmR = warmupsRun[(w - 1) % warmupsRun.length];

    weeks.push({
      name: `W${w}`,
      days: [
        {
          title: "Day 1 – Upper Pull (Back/Biceps)",
          kind: "Strength",
          warmup: warmS,
          cooldown: cool,
          recovery: rec,
          strength: strengthDays["pull"].map((e) => ({ ...e })),
        },
        {
          title: "Day 2 – Lower Body + Core (Knee-friendly)",
          kind: "Strength",
          warmup: warmS2,
          cooldown: cool2,
          recovery: rec2,
          strength: strengthDays["lower"].map((e) => ({ ...e })),
        },
        {
          title: "Day 3 – Upper Push (Chest/Shoulders/Triceps)",
          kind: "Strength",
          warmup: warmS3,
          cooldown: cool3,
          recovery: rec3,
          strength: strengthDays["push"].map((e) => ({ ...e })),
        },
        {
          title: "Day 4 – Key Run Session",
          kind: "Cardio",
          warmup: warmR,
          cooldown: cool,
          recovery: "Cryo ok post-run; Sauna later same day; gentle massage 5–8 min calves/hamstrings.",
          run: { spec: runWeeks[w - 1] },
        },
      ],
    });
  }
  return weeks;
}

function loadState(): PlanState {
  const saved = typeof window !== "undefined" ? window.localStorage.getItem(STORAGE_KEY) : null;
  if (saved) {
    try {
      return JSON.parse(saved) as PlanState;
    } catch {
      /* fallthrough */
    }
  }
  return {
    weeks: buildInitialWeeks(),
    profile: { startWeight: 148, targetWeight: 158, bodyFatStart: 14, tenKGoalMin: 50 },
    logs: Array.from({ length: 8 }).map((_, i) => ({ week: `W${i + 1}` })),
  };
}

function saveState(state: PlanState) {
  if (typeof window !== "undefined") {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }
}

function WeekSummary({ week, index }: { week: WeekPlan; index: number }) {
  // Compute totals from the entries
  const { totalVolume, totalRunKm, avgRpe } = useMemo(() => {
    let vol = 0;
    let rpeSum = 0;
    let rpeCount = 0;
    let runKm = 0;
    week.days.forEach((d) => {
      if (d.kind === "Strength" && d.strength) {
        d.strength.forEach((ex) => {
          const reps = repsFirstNumber(ex.reps);
          const setVol = (ex.avgWeight || 0) * reps * ex.sets;
          vol += setVol;
          if (typeof ex.rpe === "number") {
            rpeSum += ex.rpe;
            rpeCount += 1;
          }
        });
      } else if (d.kind === "Cardio" && d.run) {
        runKm += d.run.distanceKm || 0;
        if (typeof d.run.rpe === "number") {
          rpeSum += d.run.rpe;
          rpeCount += 1;
        }
      }
    });
    return {
      totalVolume: Math.round(vol),
      totalRunKm: Math.round(runKm * 100) / 100,
      avgRpe: rpeCount ? Math.round((rpeSum / rpeCount) * 10) / 10 : 0,
    };
  }, [week]);

  // Simple weekly targets (adaptive):
  // Strength target grows slightly week to week; run target depends on session type
  const baseVol = 12000; // starting point for intermediate lifter; adjust live via actual inputs
  const volTarget = baseVol + index * 1500; // progressive target
  const runTarget = Math.max(5, index < 3 ? 4 + index : 6 + index); // km target heuristic

  const volPct = Math.min(100, Math.round((totalVolume / volTarget) * 100));
  const runPct = Math.min(100, Math.round((totalRunKm / runTarget) * 100));

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3 text-slate-200">
        <Flame className="h-4 w-4" />
        <span className="text-sm">Weekly Volume: {totalVolume.toLocaleString()} lb / Target ~{volTarget.toLocaleString()} lb</span>
      </div>
      <Progress value={volPct} className="h-2" />
      <div className="flex items-center gap-3 text-slate-200">
        <HeartPulse className="h-4 w-4" />
        <span className="text-sm">Run Distance: {totalRunKm} km / Target ~{runTarget} km</span>
      </div>
      <Progress value={runPct} className="h-2" />
      <div className="text-xs text-slate-400">Avg RPE: {avgRpe || "—"}</div>
    </div>
  );
}

function DayCard({ day, onChange }: { day: DayPlan; onChange: (d: DayPlan) => void }) {
  return (
    <Card className="bg-slate-900/60 border-slate-800">
      <CardHeader className="pb-2">
        <CardTitle className="text-slate-100 text-base flex items-center gap-2">
          {day.kind === "Strength" ? <Dumbbell className="h-4 w-4" /> : <HeartPulse className="h-4 w-4" />}
          {day.title}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="text-sm text-slate-300"><span className="font-semibold">Warm-up:</span> {day.warmup}</div>

        {day.kind === "Strength" && day.strength && (
          <div className="space-y-3">
            {day.strength.map((ex, idx) => (
              <div key={idx} className="rounded-xl border border-slate-800 p-3 bg-slate-900/50">
                <div className="text-slate-100 font-medium mb-1">{ex.name}</div>
                <div className="text-xs text-slate-400 mb-2">Sets {ex.sets} · Reps {ex.reps} · Rest {ex.rest}</div>
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="text-xs text-slate-400">Avg Weight (lb)</label>
                    <Input
                      type="number"
                      inputMode="decimal"
                      className="bg-slate-800 border-slate-700 text-slate-100"
                      value={ex.avgWeight ?? ""}
                      onChange={(e) => {
                        const v = e.target.value === "" ? undefined : Number(e.target.value);
                        const next = { ...day };
                        if (next.strength) next.strength[idx] = { ...ex, avgWeight: v };
                        onChange(next);
                      }}
                    />
                  </div>
                  <div>
                    <label className="text-xs text-slate-400">RPE (1–10)</label>
                    <Input
                      type="number"
                      inputMode="numeric"
                      className="bg-slate-800 border-slate-700 text-slate-100"
                      value={ex.rpe ?? ""}
                      onChange={(e) => {
                        const v = e.target.value === "" ? undefined : Number(e.target.value);
                        const next = { ...day };
                        if (next.strength) next.strength[idx] = { ...ex, rpe: v };
                        onChange(next);
                      }}
                    />
                  </div>
                  <div>
                    <label className="text-xs text-slate-400">Notes</label>
                    <Input
                      type="text"
                      className="bg-slate-800 border-slate-700 text-slate-100"
                      value={ex.notes ?? ""}
                      onChange={(e) => {
                        const next = { ...day };
                        if (next.strength) next.strength[idx] = { ...ex, notes: e.target.value };
                        onChange(next);
                      }}
                    />
                  </div>
                </div>
              </div>
            ))}
            <div className="text-xs text-slate-400">Optional finisher: 8–12 min easy jog/bike (RPE 4–5).</div>
          </div>
        )}

        {day.kind === "Cardio" && day.run && (
          <div className="space-y-3">
            <div className="rounded-xl border border-slate-800 p-3 bg-slate-900/50">
              <div className="text-slate-100 font-medium mb-1">{day.run.spec.type}</div>
              <div className="text-xs text-slate-400 mb-2">Workout: {day.run.spec.workout}</div>
              <div className="text-xs text-slate-400 mb-3">Target: {day.run.spec.intensity}</div>
              <div className="grid grid-cols-4 gap-2">
                <div>
                  <label className="text-xs text-slate-400">Time (min)</label>
                  <Input
                    type="number"
                    inputMode="decimal"
                    className="bg-slate-800 border-slate-700 text-slate-100"
                    value={day.run.timeMin ?? ""}
                    onChange={(e) => onChange({ ...day, run: { ...day.run!, timeMin: e.target.value === "" ? undefined : Number(e.target.value) } })}
                  />
                </div>
                <div>
                  <label className="text-xs text-slate-400">Distance (km)</label>
                  <Input
                    type="number"
                    inputMode="decimal"
                    className="bg-slate-800 border-slate-700 text-slate-100"
                    value={day.run.distanceKm ?? ""}
                    onChange={(e) => onChange({ ...day, run: { ...day.run!, distanceKm: e.target.value === "" ? undefined : Number(e.target.value) } })}
                  />
                </div>
                <div>
                  <label className="text-xs text-slate-400">Avg Pace</label>
                  <Input
                    type="text"
                    placeholder="min/km or min/mi"
                    className="bg-slate-800 border-slate-700 text-slate-100"
                    value={day.run.pace ?? ""}
                    onChange={(e) => onChange({ ...day, run: { ...day.run!, pace: e.target.value } })}
                  />
                </div>
                <div>
                  <label className="text-xs text-slate-400">RPE (1–10)</label>
                  <Input
                    type="number"
                    inputMode="numeric"
                    className="bg-slate-800 border-slate-700 text-slate-100"
                    value={day.run.rpe ?? ""}
                    onChange={(e) => onChange({ ...day, run: { ...day.run!, rpe: e.target.value === "" ? undefined : Number(e.target.value) } })}
                  />
                </div>
              </div>
              <div className="mt-2">
                <label className="text-xs text-slate-400">Notes</label>
                <Input
                  type="text"
                  className="bg-slate-800 border-slate-700 text-slate-100"
                  value={day.run.notes ?? ""}
                  onChange={(e) => onChange({ ...day, run: { ...day.run!, notes: e.target.value } })}
                />
              </div>
            </div>
          </div>
        )}

        <div className="text-sm text-slate-300"><span className="font-semibold">Cooldown:</span> {day.cooldown}</div>
        <div className="text-sm text-slate-300"><span className="font-semibold">Recovery:</span> {day.recovery}</div>
      </CardContent>
    </Card>
  );
}

function Dashboard({ state }: { state: PlanState }) {
  const weightData = state.logs.map((l) => ({ name: l.week, weight: l.weight ?? null }));
  const volData = state.logs.map((l) => ({ name: l.week, volume: l.totalVolume ?? 0, runKm: l.totalRunKm ?? 0 }));

  return (
    <div className="space-y-4">
      <Card className="bg-slate-900/60 border-slate-800">
        <CardHeader className="pb-2">
          <CardTitle className="text-slate-100 text-base">Progress Overview</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-3 gap-3 text-center">
            <div>
              <div className="text-xs text-slate-400">Start</div>
              <div className="text-xl text-slate-100 font-semibold">{state.profile.startWeight} lb</div>
            </div>
            <div>
              <div className="text-xs text-slate-400">Target</div>
              <div className="text-xl text-slate-100 font-semibold">{state.profile.targetWeight} lb</div>
            </div>
            <div>
              <div className="text-xs text-slate-400">Body Fat</div>
              <div className="text-xl text-slate-100 font-semibold">{state.profile.bodyFatStart}%</div>
            </div>
          </div>
          <div className="mt-4 h-36">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={weightData} margin={{ left: 4, right: 4, top: 8, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="name" hide />
                <YAxis hide />
                <Tooltip />
                <Line type="monotone" dataKey="weight" dot strokeWidth={2} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </CardContent>
      </Card>

      <Card className="bg-slate-900/60 border-slate-800">
        <CardHeader className="pb-2">
          <CardTitle className="text-slate-100 text-base">Weekly Volume & Run Distance</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="h-40">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={volData} barSize={16} margin={{ left: 4, right: 4, top: 8, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="name" />
                <YAxis />
                <Tooltip />
                <Bar dataKey="volume" />
                <Line type="monotone" dataKey="runKm" strokeWidth={2} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

export default function RippedPlanApp() {
  const [state, setState] = useState<PlanState>(() => loadState());

  // Derive weekly totals live and store in logs
  useEffect(() => {
    const newLogs = state.weeks.map((week, i) => {
      let vol = 0;
      let runKm = 0;
      let rpeSum = 0;
      let rpeCount = 0;
      week.days.forEach((d) => {
        if (d.kind === "Strength" && d.strength) {
          d.strength.forEach((ex) => {
            const reps = repsFirstNumber(ex.reps);
            vol += (ex.avgWeight || 0) * reps * ex.sets;
            if (typeof ex.rpe === "number") { rpeSum += ex.rpe; rpeCount += 1; }
          });
        } else if (d.kind === "Cardio" && d.run) {
          runKm += d.run.distanceKm || 0;
          if (typeof d.run.rpe === "number") { rpeSum += d.run.rpe; rpeCount += 1; }
        }
      });
      return {
        ...(state.logs[i] || { week: `W${i + 1}` }),
        week: `W${i + 1}`,
        totalVolume: Math.round(vol),
        totalRunKm: Math.round(runKm * 100) / 100,
        avgRpe: rpeCount ? Math.round((rpeSum / rpeCount) * 10) / 10 : 0,
      };
    });
    setState((s) => ({ ...s, logs: newLogs }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.weeks]);

  // Persist
  useEffect(() => { saveState(state); }, [state]);

  const updateDay = (wIdx: number, dIdx: number, day: DayPlan) => {
    setState((s) => {
      const weeks = s.weeks.map((w, i) =>
        i === wIdx ? { ...w, days: w.days.map((d, j) => (j === dIdx ? day : d)) } : w
      );
      return { ...s, weeks };
    });
  };

  const updateProfile = (key: keyof PlanState["profile"], value: number) => {
    setState((s) => ({ ...s, profile: { ...s.profile, [key]: value } }));
  };

  const updateWeightLog = (wIdx: number, value: number | undefined) => {
    setState((s) => {
      const logs = s.logs.map((l, i) => (i === wIdx ? { ...l, weight: value } : l));
      return { ...s, logs };
    });
  };

  return (
    <div className="dark min-h-screen bg-slate-950 text-slate-100">
      <div className="mx-auto max-w-sm px-4 py-4 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Dumbbell className="h-5 w-5" />
            <h1 className="text-lg font-semibold">8-Week Ripped Plan</h1>
          </div>
          <CalendarDays className="h-5 w-5" />
        </div>

        {/* Profile Targets */}
        <Card className="bg-slate-900/60 border-slate-800">
          <CardHeader className="pb-2">
            <CardTitle className="text-slate-100 text-base">Targets</CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-3 gap-2">
            <div>
              <div className="text-xs text-slate-400">Start (lb)</div>
              <Input
                type="number"
                className="bg-slate-800 border-slate-700"
                value={state.profile.startWeight}
                onChange={(e) => updateProfile("startWeight", Number(e.target.value))}
              />
            </div>
            <div>
              <div className="text-xs text-slate-400">Target (lb)</div>
              <Input
                type="number"
                className="bg-slate-800 border-slate-700"
                value={state.profile.targetWeight}
                onChange={(e) => updateProfile("targetWeight", Number(e.target.value))}
              />
            </div>
            <div>
              <div className="text-xs text-slate-400">Body Fat %</div>
              <Input
                type="number"
                className="bg-slate-800 border-slate-700"
                value={state.profile.bodyFatStart}
                onChange={(e) => updateProfile("bodyFatStart", Number(e.target.value))}
              />
            </div>
            <div className="col-span-3">
              <div className="text-xs text-slate-400">10k Goal (min)</div>
              <Input
                type="number"
                className="bg-slate-800 border-slate-700"
                value={state.profile.tenKGoalMin}
                onChange={(e) => updateProfile("tenKGoalMin", Number(e.target.value))}
              />
            </div>
          </CardContent>
        </Card>

        {/* Dashboard */}
        <Dashboard state={state} />

        {/* Weekly Weight quick log */}
        <Card className="bg-slate-900/60 border-slate-800">
          <CardHeader className="pb-2">
            <CardTitle className="text-slate-100 text-base flex items-center gap-2">
              <Notebook className="h-4 w-4" /> Weekly Check-ins
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {state.logs.map((l, i) => (
              <div key={l.week} className="grid grid-cols-3 items-center gap-2">
                <div className="text-sm text-slate-300">{l.week}</div>
                <Input
                  type="number"
                  placeholder="Weight (lb)"
                  className="bg-slate-800 border-slate-700"
                  value={l.weight ?? ""}
                  onChange={(e) => updateWeightLog(i, e.target.value === "" ? undefined : Number(e.target.value))}
                />
                <div className="text-right text-xs text-slate-400">Vol: {l.totalVolume?.toLocaleString() || 0} lb · Run: {l.totalRunKm || 0} km</div>
              </div>
            ))}
          </CardContent>
        </Card>

        {/* Weeks Accordion */}
        <Accordion type="single" collapsible className="w-full">
          {state.weeks.map((week, wIdx) => (
            <AccordionItem key={week.name} value={week.name} className="border-slate-800">
              <AccordionTrigger className="text-left text-slate-100">
                <div className="w-full">
                  <div className="flex items-center justify-between">
                    <div className="font-semibold">{week.name}</div>
                    <ChevronDown className="h-4 w-4" />
                  </div>
                  <div className="mt-2"><WeekSummary week={week} index={wIdx} /></div>
                </div>
              </AccordionTrigger>
              <AccordionContent>
                <div className="space-y-3">
                  {week.days.map((day, dIdx) => (
                    <DayCard key={dIdx} day={day} onChange={(nd) => updateDay(wIdx, dIdx, nd)} />
                  ))}
                </div>
              </AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>

        <div className="pb-6" />
      </div>
    </div>
  );
}
