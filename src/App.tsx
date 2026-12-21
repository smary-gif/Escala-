import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  Calendar,
  Download,
  FileDown,
  LogIn,
  LogOut,
  Pencil,
  Plus,
  Printer,
  Search,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { DayDetailView } from './components/DayDetailView';
import { OverviewMatrix } from './components/OverviewMatrix';
import { PeopleManagerView } from './components/PeopleManagerView';
import { QuickLookupView } from './components/QuickLookupView';
import { ReportsNfView } from './components/ReportsNfView';
import {
  ChangeLogModal,
  DayModal,
  GoalModal,
  NfPreviewModal,
  PersonModal,
  ReportModal,
  ScheduleMetaModal,
  ShiftModal,
  SubsectorModal,
} from './components/ScheduleModals';
import { SubsectorsManagerView } from './components/SubsectorsManagerView';
import { buildSeedWorkspace } from './data/seedSchedule';
import { auth, signInWithGoogle, signOutUser } from './lib/firebase';
import { downloadDayPdf, downloadSchedulePdf } from './lib/schedulePdf';
import { fetchEscalaFacilChanges } from './services/escalaFacilService';
import {
  deleteChangeLogDoc,
  deleteDayAndShifts,
  deleteGoalDoc,
  deletePersonAndShifts,
  deleteReportDoc,
  deleteShiftDoc,
  deleteSubsectorAndShifts,
  loadOrSeedUserSchedule,
  saveChangeLogDoc,
  saveDayDoc,
  saveGoalDoc,
  savePersonDoc,
  saveReportDoc,
  saveShiftDoc,
  saveSubsectorDoc,
  syncHolidayUpdateToCloud,
  updateScheduleMetaDoc,
} from './services/scheduleService';
import {
  createSafeId,
  formatBrl,
  type ChangeLogEntry,
  type ClosingReport,
  type Goal,
  type Person,
  type ScheduleDay,
  type ScheduleMeta,
  type ScheduleWorkspace,
  type Shift,
  type Subsector,
} from './types/schedule';

type ActiveTab = 'overview' | 'day' | 'lookup' | 'manage' | 'reports';

const LOCAL_WORKSPACE_KEY = 'clickcannabis_escala_workspace_v1';
const LOCAL_MIGRATION_MORNING_NIGHT_V7_KEY = 'clickcannabis_escala_migration_manha_noite_v7';
const CLOUD_MIGRATION_MORNING_NIGHT_V7_PREFIX = 'clickcannabis_escala_cloud_manha_noite_v7_';
const LOCAL_MIGRATION_VESPERAS_V8_KEY = 'clickcannabis_escala_migration_vesperas_pausas_v10';
const CLOUD_MIGRATION_VESPERAS_V8_PREFIX = 'clickcannabis_escala_cloud_vesperas_pausas_v10_';
const LOCAL_MIGRATION_ONLY_4_DAYS_V11_KEY = 'clickcannabis_escala_migration_4_dias_v11';
const CLOUD_MIGRATION_ONLY_4_DAYS_V11_PREFIX = 'clickcannabis_escala_cloud_4_dias_v11_';
const MORNING_PERSON_IDS = new Set([
  'per_ana',
  'per_steh',
  'per_simone',
  'per_greicy',
  'per_michele',
  'per_andreia',
  'per_carla',
  'per_jamily',
]);
const EVE_DAY_IDS = new Set(['day_2026_12_24', 'day_2026_12_31']);
const UPDATED_HOLIDAY_DAY_IDS = new Set([
  'day_2026_12_24',
  'day_2026_12_25',
  'day_2026_12_31',
  'day_2027_01_01',
]);
const INACTIVE_ATENA_NAMES = new Set([
  'ana carolina de sousa ferreira',
  'caroline schwantes machado',
  'carolyna fontes',
  'julyana oliveira',
  'luanna pinheiro do carmo',
  'naiara santos',
]);

function applyAll19HolidaysMigrationWithMeta(
  base: ScheduleWorkspace,
  seed: ScheduleWorkspace
): {
  workspace: ScheduleWorkspace;
  updatedHolidayDays: ScheduleDay[];
  updatedSubsectors: Subsector[];
  updatedPeople: Person[];
  oldShiftIdsToDelete: string[];
  newHolidayShifts: Shift[];
  removedPersonIds: string[];
  syncedLogs: ChangeLogEntry[];
} {
  const seedPeopleMap = new Map(seed.people.map((p) => [p.id, p]));
  const removedPersonIds: string[] = [];
  const removedPersonIdSet = new Set<string>();

  const updatedPeople: Person[] = [];
  for (const p of base.people) {
    if (INACTIVE_ATENA_NAMES.has(p.fullName.trim().toLowerCase())) {
      removedPersonIds.push(p.id);
      removedPersonIdSet.add(p.id);
      continue;
    }
    const seedMatch = seedPeopleMap.get(p.id);
    if (seedMatch) {
      updatedPeople.push({
        ...p,
        fullName: seedMatch.fullName,
        role: seedMatch.role,
        active: true,
      });
    } else {
      updatedPeople.push(p);
    }
  }
  const existingPersonIds = new Set(updatedPeople.map((p) => p.id));
  for (const sp of seed.people) {
    if (!existingPersonIds.has(sp.id)) {
      updatedPeople.push({ ...sp });
    }
  }

  const seedDayMap = new Map(seed.days.map((d) => [d.id, d]));
  const updatedDays = base.days.map((d) =>
    UPDATED_HOLIDAY_DAY_IDS.has(d.id) && seedDayMap.has(d.id)
      ? { ...seedDayMap.get(d.id)! }
      : d
  );
  const existingDayIds = new Set(updatedDays.map((d) => d.id));
  for (const id of UPDATED_HOLIDAY_DAY_IDS) {
    const seedDay = seedDayMap.get(id);
    if (seedDay && !existingDayIds.has(id)) {
      updatedDays.push({ ...seedDay });
    }
  }
  const updatedHolidayDays = updatedDays.filter((d) => UPDATED_HOLIDAY_DAY_IDS.has(d.id));

  const existingSubIds = new Set(base.subsectors.map((s) => s.id));
  const missingSubs = seed.subsectors.filter((s) => !existingSubIds.has(s.id));
  const updatedSubsectors =
    missingSubs.length > 0 ? [...base.subsectors, ...missingSubs] : base.subsectors;

  const oldHolidayShiftIds = base.shifts
    .filter((s) => UPDATED_HOLIDAY_DAY_IDS.has(s.dayId) || removedPersonIdSet.has(s.personId))
    .map((s) => s.id);
  const keptShifts = base.shifts.filter(
    (s) => !UPDATED_HOLIDAY_DAY_IDS.has(s.dayId) && !removedPersonIdSet.has(s.personId)
  );
  const newHolidayShifts = seed.shifts.filter((s) => UPDATED_HOLIDAY_DAY_IDS.has(s.dayId));
  const newShiftIdSet = new Set(newHolidayShifts.map((s) => s.id));
  const oldShiftIdsToDelete = oldHolidayShiftIds.filter((id) => !newShiftIdSet.has(id));

  const seedLog001 = seed.changelog.find((c) => c.id === 'log_001');
  const seedLog003 = seed.changelog.find((c) => c.id === 'log_003');
  const nextChangelog = base.changelog.map((entry) => {
    if (entry.id === 'log_001' && seedLog001) return { ...seedLog001 };
    if (entry.id === 'log_003' && seedLog003) return { ...seedLog003 };
    return entry;
  });
  if (seedLog003 && !nextChangelog.some((c) => c.id === 'log_003')) {
    nextChangelog.unshift({ ...seedLog003 });
  }
  const syncedLogs = [seedLog001, seedLog003].filter((x): x is ChangeLogEntry => Boolean(x));

  return {
    workspace: {
      ...base,
      days: updatedDays,
      subsectors: updatedSubsectors,
      people: updatedPeople,
      shifts: [...keptShifts, ...newHolidayShifts],
      changelog: nextChangelog,
    },
    updatedHolidayDays,
    updatedSubsectors: missingSubs,
    updatedPeople: seed.people.map(
      (sp) => updatedPeople.find((p) => p.id === sp.id) ?? sp
    ),
    oldShiftIdsToDelete,
    newHolidayShifts,
    removedPersonIds,
    syncedLogs,
  };
}

function applyVesperasHoursMigrationWithMeta(
  base: ScheduleWorkspace,
  seed: ScheduleWorkspace
): {
  workspace: ScheduleWorkspace;
  updatedEveDays: ScheduleDay[];
  updatedEveShifts: Shift[];
  syncedLogs: ChangeLogEntry[];
} {
  const seedDayMap = new Map(seed.days.map((d) => [d.id, d]));
  const updatedEveDays: ScheduleDay[] = [];
  const nextDays = base.days.map((d) => {
    if (!EVE_DAY_IDS.has(d.id)) return d;
    const seedDay = seedDayMap.get(d.id);
    if (!seedDay) return d;
    const updatedDay: ScheduleDay = {
      ...d,
      openTime: seedDay.openTime,
      closeTime: seedDay.closeTime,
      notes: seedDay.notes,
    };
    updatedEveDays.push(updatedDay);
    return updatedDay;
  });

  const seedEveShiftByKey = new Map(
    seed.shifts
      .filter((s) => EVE_DAY_IDS.has(s.dayId))
      .map((s) => [`${s.dayId}_${s.personId}`, s])
  );

  const updatedEveShifts: Shift[] = [];
  const nextShifts = base.shifts.map((s) => {
    if (!EVE_DAY_IDS.has(s.dayId)) return s;
    const seedMatch = seedEveShiftByKey.get(`${s.dayId}_${s.personId}`);
    const isMorning = MORNING_PERSON_IDS.has(s.personId);
    const startTime =
      seedMatch?.startTime ??
      (s.dayId === 'day_2026_12_24'
        ? isMorning
          ? '08:00'
          : '14:30'
        : isMorning
          ? '08:00'
          : '13:30');
    const endTime =
      seedMatch?.endTime ??
      (s.dayId === 'day_2026_12_24'
        ? isMorning
          ? '14:30'
          : '21:00'
        : isMorning
          ? '13:30'
          : '19:00');
    const breakStart =
      seedMatch?.breakStart ??
      (s.dayId === 'day_2026_12_24'
        ? isMorning
          ? '10:45'
          : '17:00'
        : isMorning
          ? '10:15'
          : '15:45');
    const breakEnd =
      seedMatch?.breakEnd ??
      (s.dayId === 'day_2026_12_24'
        ? isMorning
          ? '11:15'
          : '17:30'
        : isMorning
          ? '10:30'
          : '16:00');
    const breakMinutes =
      seedMatch?.breakMinutes ?? (s.dayId === 'day_2026_12_24' ? 30 : 15);
    if (
      s.startTime === startTime &&
      s.endTime === endTime &&
      s.breakStart === breakStart &&
      s.breakEnd === breakEnd &&
      s.breakMinutes === breakMinutes
    ) {
      return s;
    }
    const updatedShift: Shift = {
      ...s,
      startTime,
      endTime,
      breakStart,
      breakEnd,
      breakMinutes,
      isPaidBreak: true,
    };
    updatedEveShifts.push(updatedShift);
    return updatedShift;
  });

  const seedLog001 = seed.changelog.find((c) => c.id === 'log_001');
  const seedLog003 = seed.changelog.find((c) => c.id === 'log_003');
  const nextChangelog = base.changelog.map((entry) => {
    if (entry.id === 'log_001' && seedLog001) return { ...seedLog001 };
    if (entry.id === 'log_003' && seedLog003) return { ...seedLog003 };
    return entry;
  });
  if (seedLog003 && !nextChangelog.some((c) => c.id === 'log_003')) {
    nextChangelog.unshift({ ...seedLog003 });
  }
  const syncedLogs = [seedLog001, seedLog003].filter((x): x is ChangeLogEntry => Boolean(x));

  return {
    workspace: {
      ...base,
      days: nextDays,
      shifts: nextShifts,
      changelog: nextChangelog,
    },
    updatedEveDays,
    updatedEveShifts,
    syncedLogs,
  };
}

function applyOnlyFourHolidayDays(
  base: ScheduleWorkspace,
  seed: ScheduleWorkspace
): {
  workspace: ScheduleWorkspace;
  removedDays: Array<{ id: string; shiftIds: string[] }>;
  removedLogIds: string[];
  updatedReport?: ClosingReport;
  updatedSubtitle: string;
} {
  const keptDayIds = UPDATED_HOLIDAY_DAY_IDS;
  const removedDays = base.days
    .filter((d) => !keptDayIds.has(d.id))
    .map((d) => ({
      id: d.id,
      shiftIds: base.shifts.filter((s) => s.dayId === d.id).map((s) => s.id),
    }));

  const nextDays = base.days.filter((d) => keptDayIds.has(d.id));
  const nextShifts = base.shifts.filter((s) => keptDayIds.has(s.dayId));
  const removedLogIds = base.changelog.some((c) => c.id === 'log_002') ? ['log_002'] : [];
  const nextChangelog = base.changelog.filter((c) => c.id !== 'log_002');

  const seedReport = seed.reports[0];
  let updatedReport: ClosingReport | undefined;
  const nextReports = base.reports.map((r) => {
    if (r.id === 'rep_fim_de_ano_2026' && seedReport) {
      updatedReport = { ...seedReport };
      return updatedReport;
    }
    return r;
  });

  const updatedSubtitle = seed.meta.subtitle;

  return {
    workspace: {
      ...base,
      meta: {
        ...base.meta,
        subtitle: updatedSubtitle,
      },
      days: nextDays,
      shifts: nextShifts,
      reports: nextReports,
      changelog: nextChangelog,
    },
    removedDays,
    removedLogIds,
    updatedReport,
    updatedSubtitle,
  };
}

function persistLocalWorkspace(next: ScheduleWorkspace): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LOCAL_WORKSPACE_KEY, JSON.stringify(next));
  } catch {
    // Ignora erros de cota ou modo privado sem interromper a edição
  }
}

function loadInitialWorkspace(): ScheduleWorkspace {
  const seed = buildSeedWorkspace();
  if (typeof window === 'undefined') return seed;
  try {
    const raw = window.localStorage.getItem(LOCAL_WORKSPACE_KEY);
    if (!raw) {
      window.localStorage.setItem(LOCAL_MIGRATION_MORNING_NIGHT_V7_KEY, 'done');
      window.localStorage.setItem(LOCAL_MIGRATION_VESPERAS_V8_KEY, 'done');
      window.localStorage.setItem(LOCAL_MIGRATION_ONLY_4_DAYS_V11_KEY, 'done');
      persistLocalWorkspace(seed);
      return seed;
    }
    const parsed = JSON.parse(raw) as Partial<ScheduleWorkspace> | null;
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      !parsed.meta ||
      !Array.isArray(parsed.days) ||
      !Array.isArray(parsed.subsectors) ||
      !Array.isArray(parsed.people) ||
      !Array.isArray(parsed.shifts)
    ) {
      window.localStorage.setItem(LOCAL_MIGRATION_MORNING_NIGHT_V7_KEY, 'done');
      window.localStorage.setItem(LOCAL_MIGRATION_VESPERAS_V8_KEY, 'done');
      window.localStorage.setItem(LOCAL_MIGRATION_ONLY_4_DAYS_V11_KEY, 'done');
      persistLocalWorkspace(seed);
      return seed;
    }
    let loaded: ScheduleWorkspace = {
      meta: {
        ...seed.meta,
        ...parsed.meta,
      },
      days: parsed.days,
      subsectors: parsed.subsectors,
      people: parsed.people,
      shifts: parsed.shifts,
      goals: Array.isArray(parsed.goals) ? parsed.goals : seed.goals,
      reports: Array.isArray(parsed.reports) ? parsed.reports : seed.reports,
      changelog: Array.isArray(parsed.changelog) ? parsed.changelog : seed.changelog,
    };

    let migrated = false;
    if (window.localStorage.getItem(LOCAL_MIGRATION_MORNING_NIGHT_V7_KEY) !== 'done') {
      loaded = applyAll19HolidaysMigrationWithMeta(loaded, seed).workspace;
      window.localStorage.setItem(LOCAL_MIGRATION_MORNING_NIGHT_V7_KEY, 'done');
      window.localStorage.setItem(LOCAL_MIGRATION_VESPERAS_V8_KEY, 'done');
      migrated = true;
    } else if (window.localStorage.getItem(LOCAL_MIGRATION_VESPERAS_V8_KEY) !== 'done') {
      loaded = applyVesperasHoursMigrationWithMeta(loaded, seed).workspace;
      window.localStorage.setItem(LOCAL_MIGRATION_VESPERAS_V8_KEY, 'done');
      migrated = true;
    }

    if (window.localStorage.getItem(LOCAL_MIGRATION_ONLY_4_DAYS_V11_KEY) !== 'done') {
      loaded = applyOnlyFourHolidayDays(loaded, seed).workspace;
      window.localStorage.setItem(LOCAL_MIGRATION_ONLY_4_DAYS_V11_KEY, 'done');
      migrated = true;
    }

    if (migrated) {
      persistLocalWorkspace(loaded);
    }

    return loaded;
  } catch {
    return seed;
  }
}

function getInitialConsultaParam(): string | null {
  if (typeof window === 'undefined') return null;
  const params = new URLSearchParams(window.location.search);
  const val = params.get('consulta')?.trim();
  return val ? val : null;
}

export default function App() {
  const [workspace, setWorkspace] = useState<ScheduleWorkspace>(() => loadInitialWorkspace());

  const commitWorkspace = (updater: (prev: ScheduleWorkspace) => ScheduleWorkspace) => {
    setWorkspace((prev) => {
      const next = updater(prev);
      if (next !== prev) {
        persistLocalWorkspace(next);
      }
      return next;
    });
  };

  const [activeTab, setActiveTab] = useState<ActiveTab>(() =>
    getInitialConsultaParam() ? 'lookup' : 'overview'
  );
  const [manageSection, setManageSection] = useState<'people' | 'subsectors'>('people');
  const [selectedDayId, setSelectedDayId] = useState<string>(() => {
    const initial = loadInitialWorkspace();
    const preferred = 'day_2026_12_24';
    return initial.days.some((d) => d.id === preferred)
      ? preferred
      : initial.days[0]?.id || preferred;
  });
  const [lookupPersonId, setLookupPersonId] = useState<string>(() => {
    const param = getInitialConsultaParam();
    if (param) return param;
    const initial = loadInitialWorkspace();
    const preferred = 'per_natalia';
    return initial.people.some((p) => p.id === preferred)
      ? preferred
      : initial.people[0]?.id || preferred;
  });
  const [searchQuery, setSearchQuery] = useState('');

  // Auth & Cloud sync state
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [loadingCloud, setLoadingCloud] = useState(false);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [syncingEscalaFacil, setSyncingEscalaFacil] = useState(false);
  const [lastEscalaFacilSync, setLastEscalaFacilSync] = useState<string | null>(null);
  const [escalaFacilError, setEscalaFacilError] = useState<string | null>(null);

  // Modal states
  const [shiftModalState, setShiftModalState] = useState<{
    open: boolean;
    shift?: Shift | null;
    dayId?: string;
    subsectorId?: string;
    personId?: string;
  }>({ open: false });

  const [dayModalState, setDayModalState] = useState<{
    open: boolean;
    day?: ScheduleDay | null;
  }>({ open: false });

  const [personModalState, setPersonModalState] = useState<{
    open: boolean;
    person?: Person | null;
  }>({ open: false });

  const [subsectorModalState, setSubsectorModalState] = useState<{
    open: boolean;
    subsector?: Subsector | null;
  }>({ open: false });

  const [goalModalState, setGoalModalState] = useState<{
    open: boolean;
    goal?: Goal | null;
    defaultPersonId?: string;
  }>({ open: false });

  const [reportModalState, setReportModalState] = useState<{
    open: boolean;
    report?: ClosingReport | null;
  }>({ open: false });

  const [nfPreviewState, setNfPreviewState] = useState<{
    open: boolean;
    personId: string | 'ALL';
    report?: ClosingReport;
  }>({ open: false, personId: 'ALL' });

  const [changeLogModalState, setChangeLogModalState] = useState<{
    open: boolean;
    defaultPersonId?: string;
  }>({ open: false });

  const [metaModalOpen, setMetaModalOpen] = useState(false);

  const [confirmDelete, setConfirmDelete] = useState<{
    title: string;
    message: string;
    onConfirm: () => Promise<void>;
  } | null>(null);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  const handleSyncEscalaFacil = async (silent = false, targetWs?: ScheduleWorkspace) => {
    const baseWs = targetWs ?? workspace;
    setSyncingEscalaFacil(true);
    setEscalaFacilError(null);
    try {
      const { entries, syncedAt } = await fetchEscalaFacilChanges(baseWs.people);
      setLastEscalaFacilSync(syncedAt);

      const existingIds = new Set(baseWs.changelog.map((c) => c.id));
      const newEntries = entries.filter((e) => !existingIds.has(e.id));

      if (newEntries.length > 0) {
        commitWorkspace((prev) => {
          const prevIds = new Set(prev.changelog.map((c) => c.id));
          const uniqueNew = newEntries.filter((e) => !prevIds.has(e.id));
          if (uniqueNew.length === 0) return prev;
          return {
            ...prev,
            changelog: [...uniqueNew, ...prev.changelog],
          };
        });
        if (user && baseWs.meta.id !== 'escala_default') {
          await Promise.all(
            newEntries.map((entry) => saveChangeLogDoc(baseWs.meta.id, entry))
          );
        }
        if (!silent) {
          setSyncNotice(`${newEntries.length} movimentação(ões) puxada(s) da Escala Fácil`);
        }
      } else if (!silent) {
        setSyncNotice('Escala Fácil já está atualizada');
      }
    } catch (err) {
      if (!silent) {
        setEscalaFacilError(
          err instanceof Error ? err.message : 'Erro ao puxar dados da Escala Fácil'
        );
      }
    } finally {
      setSyncingEscalaFacil(false);
    }
  };

  useEffect(() => {
    if (!authReady || !user) return;
    let cancelled = false;
    setLoadingCloud(true);
    setAuthError(null);

    loadOrSeedUserSchedule(user.uid, workspace)
      .then(async (loaded) => {
        if (cancelled) return;
        const seed = buildSeedWorkspace(user.uid);
        const cloudV7Key = `${CLOUD_MIGRATION_MORNING_NIGHT_V7_PREFIX}${user.uid}`;
        const cloudV8Key = `${CLOUD_MIGRATION_VESPERAS_V8_PREFIX}${user.uid}`;
        const cloudV7Done = window.localStorage.getItem(cloudV7Key) === 'done';
        const cloudV8Done = window.localStorage.getItem(cloudV8Key) === 'done';
        let finalWorkspace = loaded;

        if (!cloudV7Done) {
          const migration = applyAll19HolidaysMigrationWithMeta(loaded, seed);
          finalWorkspace = migration.workspace;
          window.localStorage.setItem(cloudV7Key, 'done');
          window.localStorage.setItem(cloudV8Key, 'done');
          window.localStorage.setItem(LOCAL_MIGRATION_MORNING_NIGHT_V7_KEY, 'done');
          window.localStorage.setItem(LOCAL_MIGRATION_VESPERAS_V8_KEY, 'done');
          try {
            await syncHolidayUpdateToCloud(loaded.meta.id, {
              days: migration.updatedHolidayDays,
              subsectors: migration.updatedSubsectors,
              people: migration.updatedPeople,
              oldShiftIdsToDelete: migration.oldShiftIdsToDelete,
              newShifts: migration.newHolidayShifts,
              removedPersonIds: migration.removedPersonIds,
              changelogs: migration.syncedLogs,
            });
          } catch (err) {
            if (!cancelled) {
              setAuthError(
                err instanceof Error
                  ? err.message
                  : 'Atualizado localmente, mas houve erro ao sincronizar feriados na nuvem.'
              );
            }
          }
        } else if (!cloudV8Done) {
          const migration = applyVesperasHoursMigrationWithMeta(loaded, seed);
          finalWorkspace = migration.workspace;
          window.localStorage.setItem(cloudV8Key, 'done');
          window.localStorage.setItem(LOCAL_MIGRATION_VESPERAS_V8_KEY, 'done');
          try {
            await syncHolidayUpdateToCloud(loaded.meta.id, {
              days: migration.updatedEveDays,
              subsectors: [],
              people: [],
              oldShiftIdsToDelete: [],
              newShifts: migration.updatedEveShifts,
              removedPersonIds: [],
              changelogs: migration.syncedLogs,
            });
          } catch (err) {
            if (!cancelled) {
              setAuthError(
                err instanceof Error
                  ? err.message
                  : 'Horários das vésperas atualizados localmente, mas houve erro ao sincronizar na nuvem.'
              );
            }
          }
        }

        const cloudV11Key = `${CLOUD_MIGRATION_ONLY_4_DAYS_V11_PREFIX}${user.uid}`;
        const cloudV11Done = window.localStorage.getItem(cloudV11Key) === 'done';
        if (!cloudV11Done) {
          const trim = applyOnlyFourHolidayDays(finalWorkspace, seed);
          finalWorkspace = trim.workspace;
          window.localStorage.setItem(cloudV11Key, 'done');
          window.localStorage.setItem(LOCAL_MIGRATION_ONLY_4_DAYS_V11_KEY, 'done');
          try {
            await Promise.all([
              ...trim.removedDays.map((rd) =>
                deleteDayAndShifts(loaded.meta.id, rd.id, rd.shiftIds)
              ),
              ...trim.removedLogIds.map((logId) =>
                deleteChangeLogDoc(loaded.meta.id, logId)
              ),
              trim.updatedReport
                ? saveReportDoc(loaded.meta.id, trim.updatedReport)
                : Promise.resolve(),
              updateScheduleMetaDoc(loaded.meta.id, { subtitle: trim.updatedSubtitle }),
            ]);
          } catch (err) {
            if (!cancelled) {
              setAuthError(
                err instanceof Error
                  ? err.message
                  : 'Dias atualizados localmente, mas houve erro ao remover na nuvem.'
              );
            }
          }
        }

        if (cancelled) return;
        persistLocalWorkspace(finalWorkspace);
        setWorkspace(finalWorkspace);
        if (
          finalWorkspace.days.length > 0 &&
          !finalWorkspace.days.some((d) => d.id === selectedDayId)
        ) {
          setSelectedDayId(finalWorkspace.days[0].id);
        }
        setSyncNotice('Escala sincronizada (8 manhã · 11 tarde/noite)');
        void handleSyncEscalaFacil(true, finalWorkspace);
      })
      .catch((err) => {
        if (cancelled) return;
        setAuthError(err instanceof Error ? err.message : 'Erro ao sincronizar escala.');
      })
      .finally(() => {
        if (!cancelled) setLoadingCloud(false);
      });

    return () => {
      cancelled = true;
    };
  }, [authReady, user?.uid]);

  useEffect(() => {
    if (!syncNotice) return;
    const t = window.setTimeout(() => setSyncNotice(null), 3500);
    return () => window.clearTimeout(t);
  }, [syncNotice]);

  useEffect(() => {
    persistLocalWorkspace(workspace);
  }, [workspace]);

  useEffect(() => {
    void handleSyncEscalaFacil(true);
  }, []);

  const sortedDays = useMemo(
    () =>
      [...workspace.days].sort(
        (a, b) => a.order - b.order || a.dateIso.localeCompare(b.dateIso)
      ),
    [workspace.days]
  );

  const sortedSubsectors = useMemo(
    () =>
      [...workspace.subsectors].sort(
        (a, b) => a.order - b.order || a.name.localeCompare(b.name, 'pt-BR')
      ),
    [workspace.subsectors]
  );

  const sortedPeople = useMemo(
    () => [...workspace.people].sort((a, b) => a.fullName.localeCompare(b.fullName, 'pt-BR')),
    [workspace.people]
  );

  const totalDiarias = useMemo(
    () => workspace.shifts.reduce((acc, sh) => acc + sh.shiftValue, 0),
    [workspace.shifts]
  );

  const totalMetasAtingidas = useMemo(
    () =>
      workspace.goals
        .filter((g) => g.achieved)
        .reduce((acc, g) => acc + g.bonusValue, 0),
    [workspace.goals]
  );

  const handleGoogleSignIn = async () => {
    setAuthError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Não foi possível concluir o login com Google.'
      );
    }
  };

  const handleSignOut = async () => {
    await signOutUser();
    setSyncNotice('Sessão encerrada · modo local ativo');
  };

  const handleSelectLookupPerson = (personId: string) => {
    setLookupPersonId(personId);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      if (url.searchParams.has('consulta')) {
        url.searchParams.set('consulta', personId);
        window.history.replaceState({}, '', url.toString());
      }
    }
  };

  const recordChangeLog = async (
    entryInput: Omit<ChangeLogEntry, 'id' | 'createdAtIso'>,
    scheduleIdOverride?: string
  ) => {
    const entry: ChangeLogEntry = {
      ...entryInput,
      id: createSafeId('log'),
      createdAtIso: new Date().toISOString().slice(0, 19),
    };
    commitWorkspace((prev) => ({
      ...prev,
      changelog: [entry, ...prev.changelog],
    }));
    if (user) {
      try {
        await saveChangeLogDoc(scheduleIdOverride || workspace.meta.id, entry);
      } catch (err) {
        setAuthError(
          err instanceof Error
            ? err.message
            : 'Erro ao sincronizar histórico na nuvem (salvo localmente).'
        );
      }
    }
  };

  const handleDeleteChangeLog = async (entry: ChangeLogEntry) => {
    commitWorkspace((prev) => ({
      ...prev,
      changelog: prev.changelog.filter((c) => c.id !== entry.id),
    }));
    if (user) {
      try {
        await deleteChangeLogDoc(workspace.meta.id, entry.id);
        setSyncNotice('Registro removido');
      } catch (err) {
        setAuthError(err instanceof Error ? err.message : 'Erro ao remover registro na nuvem.');
      }
    } else {
      setSyncNotice('Registro removido localmente');
    }
  };

  // CRUD Handlers
  const handleSaveMeta = async (updates: Partial<ScheduleMeta>) => {
    setAuthError(null);
    commitWorkspace((prev) => ({
      ...prev,
      meta: { ...prev.meta, ...updates },
    }));
    if (user) {
      try {
        await updateScheduleMetaDoc(workspace.meta.id, updates);
        setSyncNotice('Informações salvas na nuvem');
      } catch (err) {
        setAuthError(
          err instanceof Error
            ? err.message
            : 'Erro ao salvar cabeçalho na nuvem (mantido localmente).'
        );
      }
    } else {
      setSyncNotice('Cabeçalho salvo neste navegador');
    }
  };

  const handleSaveShift = async (shift: Shift) => {
    setAuthError(null);
    const prevShift = workspace.shifts.find((s) => s.id === shift.id);
    const dayMap = new Map(workspace.days.map((d) => [d.id, d]));
    const subMap = new Map(workspace.subsectors.map((s) => [s.id, s]));
    const perMap = new Map(workspace.people.map((p) => [p.id, p]));

    commitWorkspace((prev) => {
      const exists = prev.shifts.some((s) => s.id === shift.id);
      return {
        ...prev,
        shifts: exists
          ? prev.shifts.map((s) => (s.id === shift.id ? shift : s))
          : [...prev.shifts, shift],
      };
    });
    if (user) {
      try {
        await saveShiftDoc(workspace.meta.id, shift);
        setSyncNotice('Plantão salvo na nuvem');
      } catch (err) {
        setAuthError(
          err instanceof Error
            ? err.message
            : 'Erro ao salvar plantão na nuvem (mantido neste navegador).'
        );
      }
    } else {
      setSyncNotice('Plantão salvo neste navegador');
    }

    if (prevShift) {
      const newPerson = perMap.get(shift.personId);
      const oldPerson = perMap.get(prevShift.personId);
      const newSub = subMap.get(shift.subsectorId);
      const oldSub = subMap.get(prevShift.subsectorId);
      const newDay = dayMap.get(shift.dayId);
      const oldDay = dayMap.get(prevShift.dayId);

      if (prevShift.personId !== shift.personId && newPerson && oldPerson) {
        await recordChangeLog({
          type: 'substituicao',
          personId: newPerson.id,
          personName: newPerson.fullName,
          dayLabel: newDay?.dayLabel || '',
          subsectorName: newSub?.name || '',
          summary: `${newPerson.fullName} substituiu ${oldPerson.fullName} em ${newSub?.name ?? 'subsetor'} (${newDay?.dayLabel ?? ''})`,
          reason: '',
        });
      } else if (prevShift.subsectorId !== shift.subsectorId && newPerson && oldSub && newSub) {
        await recordChangeLog({
          type: 'troca_funcao',
          personId: newPerson.id,
          personName: newPerson.fullName,
          dayLabel: newDay?.dayLabel || '',
          subsectorName: `${oldSub.name} → ${newSub.name}`,
          summary: `${newPerson.fullName} trocou de função em ${newDay?.dayLabel ?? ''}: ${oldSub.name} → ${newSub.name}`,
          reason: '',
        });
      } else if (
        (prevShift.dayId !== shift.dayId ||
          prevShift.startTime !== shift.startTime ||
          prevShift.endTime !== shift.endTime) &&
        newPerson
      ) {
        await recordChangeLog({
          type: 'troca_horario',
          personId: newPerson.id,
          personName: newPerson.fullName,
          dayLabel: newDay?.dayLabel || '',
          subsectorName: newSub?.name || '',
          summary: `${newPerson.fullName} alterou horário: ${oldDay?.dayLabel ?? ''} (${prevShift.startTime}–${prevShift.endTime}) → ${newDay?.dayLabel ?? ''} (${shift.startTime}–${shift.endTime})`,
          reason: '',
        });
      }
    }
  };

  const handleDeleteShift = async (
    shift: Shift,
    options?: { isDropout?: boolean; reason?: string }
  ) => {
    setAuthError(null);
    const person = workspace.people.find((p) => p.id === shift.personId);
    const day = workspace.days.find((d) => d.id === shift.dayId);
    const sub = workspace.subsectors.find((s) => s.id === shift.subsectorId);

    commitWorkspace((prev) => ({
      ...prev,
      shifts: prev.shifts.filter((s) => s.id !== shift.id),
    }));
    if (user) {
      try {
        await deleteShiftDoc(workspace.meta.id, shift.id);
        setSyncNotice(options?.isDropout ? 'Desistência registrada' : 'Plantão removido');
      } catch (err) {
        setAuthError(err instanceof Error ? err.message : 'Erro ao remover plantão na nuvem.');
      }
    } else {
      setSyncNotice(
        options?.isDropout
          ? 'Desistência registrada neste navegador'
          : 'Plantão removido neste navegador'
      );
    }

    if (options?.isDropout && person) {
      await recordChangeLog({
        type: 'desistencia',
        personId: person.id,
        personName: person.fullName,
        dayLabel: day?.dayLabel || '',
        subsectorName: sub?.name || '',
        summary: `${person.fullName} desistiu do plantão de ${day?.dayLabel ?? ''} (${sub?.name ?? ''} · ${shift.startTime}–${shift.endTime})`,
        reason: options.reason ?? '',
      });
    }
  };

  const requestDropoutShift = (shift: Shift) => {
    const person = workspace.people.find((p) => p.id === shift.personId);
    const day = workspace.days.find((d) => d.id === shift.dayId);
    const sub = workspace.subsectors.find((s) => s.id === shift.subsectorId);
    setConfirmDelete({
      title: `Registrar desistência de ${person?.shortName ?? 'colaboradora'}?`,
      message: `O plantão de ${day?.dayLabel ?? ''} (${sub?.name ?? ''} · ${shift.startTime}–${shift.endTime}) será removido e a desistência aparecerá na Consulta Fácil.`,
      onConfirm: async () => {
        await handleDeleteShift(shift, { isDropout: true });
      },
    });
  };

  const handleSaveDay = async (day: ScheduleDay) => {
    setAuthError(null);
    commitWorkspace((prev) => {
      const exists = prev.days.some((d) => d.id === day.id);
      return {
        ...prev,
        days: exists ? prev.days.map((d) => (d.id === day.id ? day : d)) : [...prev.days, day],
      };
    });
    setSelectedDayId(day.id);
    if (user) {
      try {
        await saveDayDoc(workspace.meta.id, day);
        setSyncNotice('Dia salvo na nuvem');
      } catch (err) {
        setAuthError(
          err instanceof Error ? err.message : 'Erro ao salvar dia na nuvem (mantido localmente).'
        );
      }
    } else {
      setSyncNotice('Dia salvo neste navegador');
    }
  };

  const requestDeleteDay = (day: ScheduleDay) => {
    const affectedShifts = workspace.shifts.filter((s) => s.dayId === day.id);
    setConfirmDelete({
      title: `Remover dia ${day.dayLabel}?`,
      message:
        affectedShifts.length > 0
          ? `Isso também removerá ${affectedShifts.length} plantão(ões) alocado(s) neste dia.`
          : 'Este dia será removido da escala.',
      onConfirm: async () => {
        setAuthError(null);
        commitWorkspace((prev) => ({
          ...prev,
          days: prev.days.filter((d) => d.id !== day.id),
          shifts: prev.shifts.filter((s) => s.dayId !== day.id),
        }));
        if (user) {
          try {
            await deleteDayAndShifts(
              workspace.meta.id,
              day.id,
              affectedShifts.map((s) => s.id)
            );
            setSyncNotice('Dia removido');
          } catch (err) {
            setAuthError(err instanceof Error ? err.message : 'Erro ao remover dia na nuvem.');
          }
        } else {
          setSyncNotice('Dia removido neste navegador');
        }
      },
    });
  };

  const handleSavePerson = async (person: Person) => {
    setAuthError(null);
    const prevPerson = workspace.people.find((p) => p.id === person.id);
    commitWorkspace((prev) => {
      const exists = prev.people.some((p) => p.id === person.id);
      return {
        ...prev,
        people: exists
          ? prev.people.map((p) => (p.id === person.id ? person : p))
          : [...prev.people, person],
      };
    });
    if (user) {
      try {
        await savePersonDoc(workspace.meta.id, person);
        setSyncNotice('Colaboradora salva na nuvem');
      } catch (err) {
        setAuthError(
          err instanceof Error
            ? err.message
            : 'Erro ao salvar colaboradora na nuvem (mantida localmente).'
        );
      }
    } else {
      setSyncNotice('Colaboradora salva neste navegador');
    }

    if (prevPerson) {
      if (prevPerson.role.trim() !== person.role.trim() && (prevPerson.role || person.role)) {
        await recordChangeLog({
          type: 'troca_funcao',
          personId: person.id,
          personName: person.fullName,
          dayLabel: '',
          subsectorName: person.role || 'Sem área definida',
          summary: `${person.fullName} alterou função principal: ${prevPerson.role || '—'} → ${person.role || '—'}`,
          reason: '',
        });
      }
      if (prevPerson.active && !person.active) {
        await recordChangeLog({
          type: 'desistencia',
          personId: person.id,
          personName: person.fullName,
          dayLabel: '',
          subsectorName: person.role || '',
          summary: `${person.fullName} marcada como inativa / saída da escala`,
          reason: '',
        });
      }
    }
  };

  const requestDeletePerson = (person: Person) => {
    const affectedShifts = workspace.shifts.filter((s) => s.personId === person.id);
    const affectedGoals = workspace.goals.filter((g) => g.personId === person.id);
    setConfirmDelete({
      title: `Remover ${person.fullName}?`,
      message:
        affectedShifts.length > 0 || affectedGoals.length > 0
          ? `Esta colaboradora possui ${affectedShifts.length} plantão(ões) e ${affectedGoals.length} meta(s) que também serão removidos.`
          : 'A colaboradora será removida da lista.',
      onConfirm: async () => {
        setAuthError(null);
        commitWorkspace((prev) => ({
          ...prev,
          people: prev.people.filter((p) => p.id !== person.id),
          shifts: prev.shifts.filter((s) => s.personId !== person.id),
          goals: prev.goals.filter((g) => g.personId !== person.id),
        }));
        if (user) {
          try {
            await deletePersonAndShifts(
              workspace.meta.id,
              person.id,
              affectedShifts.map((s) => s.id),
              affectedGoals.map((g) => g.id)
            );
            setSyncNotice('Colaboradora removida');
          } catch (err) {
            setAuthError(
              err instanceof Error ? err.message : 'Erro ao remover colaboradora na nuvem.'
            );
          }
        } else {
          setSyncNotice('Colaboradora removida neste navegador');
        }
        await recordChangeLog({
          type: 'desistencia',
          personId: person.id,
          personName: person.fullName,
          dayLabel: '',
          subsectorName: person.role || '',
          summary: `${person.fullName} desistiu / saiu da escala (${affectedShifts.length} plantão(ões) liberado(s))`,
          reason: '',
        });
      },
    });
  };

  const handleSaveSubsector = async (sub: Subsector) => {
    setAuthError(null);
    commitWorkspace((prev) => {
      const exists = prev.subsectors.some((s) => s.id === sub.id);
      return {
        ...prev,
        subsectors: exists
          ? prev.subsectors.map((s) => (s.id === sub.id ? sub : s))
          : [...prev.subsectors, sub],
      };
    });
    if (user) {
      try {
        await saveSubsectorDoc(workspace.meta.id, sub);
        setSyncNotice('Subsetor salvo na nuvem');
      } catch (err) {
        setAuthError(
          err instanceof Error
            ? err.message
            : 'Erro ao salvar subsetor na nuvem (mantido localmente).'
        );
      }
    } else {
      setSyncNotice('Subsetor salvo neste navegador');
    }
  };

  const requestDeleteSubsector = (sub: Subsector) => {
    const affectedShifts = workspace.shifts.filter((s) => s.subsectorId === sub.id);
    setConfirmDelete({
      title: `Remover subsetor ${sub.name}?`,
      message:
        affectedShifts.length > 0
          ? `Existem ${affectedShifts.length} plantão(ões) vinculados a este subsetor que também serão removidos.`
          : 'O subsetor será removido da escala.',
      onConfirm: async () => {
        setAuthError(null);
        commitWorkspace((prev) => ({
          ...prev,
          subsectors: prev.subsectors.filter((s) => s.id !== sub.id),
          shifts: prev.shifts.filter((s) => s.subsectorId !== sub.id),
        }));
        if (user) {
          try {
            await deleteSubsectorAndShifts(
              workspace.meta.id,
              sub.id,
              affectedShifts.map((s) => s.id)
            );
            setSyncNotice('Subsetor removido');
          } catch (err) {
            setAuthError(
              err instanceof Error ? err.message : 'Erro ao remover subsetor na nuvem.'
            );
          }
        } else {
          setSyncNotice('Subsetor removido neste navegador');
        }
      },
    });
  };

  const handleSaveGoal = async (goal: Goal) => {
    setAuthError(null);
    commitWorkspace((prev) => {
      const exists = prev.goals.some((g) => g.id === goal.id);
      return {
        ...prev,
        goals: exists
          ? prev.goals.map((g) => (g.id === goal.id ? goal : g))
          : [...prev.goals, goal],
      };
    });
    if (user) {
      try {
        await saveGoalDoc(workspace.meta.id, goal);
        setSyncNotice('Meta salva na nuvem');
      } catch (err) {
        setAuthError(
          err instanceof Error ? err.message : 'Erro ao salvar meta na nuvem (mantida localmente).'
        );
      }
    } else {
      setSyncNotice('Meta salva neste navegador');
    }
  };

  const handleToggleGoalAchieved = async (goal: Goal) => {
    const updated: Goal = { ...goal, achieved: !goal.achieved };
    await handleSaveGoal(updated);
  };

  const handleDeleteGoal = async (goal: Goal) => {
    setAuthError(null);
    commitWorkspace((prev) => ({
      ...prev,
      goals: prev.goals.filter((g) => g.id !== goal.id),
    }));
    if (user) {
      try {
        await deleteGoalDoc(workspace.meta.id, goal.id);
        setSyncNotice('Meta removida');
      } catch (err) {
        setAuthError(err instanceof Error ? err.message : 'Erro ao remover meta na nuvem.');
      }
    } else {
      setSyncNotice('Meta removida neste navegador');
    }
  };

  const handleSaveSnapshotReport = async (preset: Omit<ClosingReport, 'id'>) => {
    setAuthError(null);
    const report: ClosingReport = {
      ...preset,
      id: createSafeId('rep'),
    };
    commitWorkspace((prev) => ({
      ...prev,
      reports: [report, ...prev.reports],
    }));
    if (user) {
      try {
        await saveReportDoc(workspace.meta.id, report);
        setSyncNotice('Fechamento salvo no histórico na nuvem');
      } catch (err) {
        setAuthError(
          err instanceof Error
            ? err.message
            : 'Erro ao salvar fechamento na nuvem (mantido localmente).'
        );
      }
    } else {
      setSyncNotice('Fechamento salvo no histórico local');
    }
  };

  const handleSaveReport = async (report: ClosingReport) => {
    setAuthError(null);
    commitWorkspace((prev) => ({
      ...prev,
      reports: prev.reports.map((r) => (r.id === report.id ? report : r)),
    }));
    if (user) {
      try {
        await saveReportDoc(workspace.meta.id, report);
        setSyncNotice('Relatório atualizado na nuvem');
      } catch (err) {
        setAuthError(
          err instanceof Error
            ? err.message
            : 'Erro ao atualizar relatório na nuvem (mantido localmente).'
        );
      }
    } else {
      setSyncNotice('Relatório salvo neste navegador');
    }
  };

  const handleDeleteReport = async (report: ClosingReport) => {
    setAuthError(null);
    commitWorkspace((prev) => ({
      ...prev,
      reports: prev.reports.filter((r) => r.id !== report.id),
    }));
    if (user) {
      try {
        await deleteReportDoc(workspace.meta.id, report.id);
        setSyncNotice('Relatório removido');
      } catch (err) {
        setAuthError(err instanceof Error ? err.message : 'Erro ao remover relatório na nuvem.');
      }
    } else {
      setSyncNotice('Relatório removido neste navegador');
    }
  };

  const handleExportCsv = () => {
    const dayMap = new Map(sortedDays.map((d) => [d.id, d]));
    const subMap = new Map(sortedSubsectors.map((s) => [s.id, s]));
    const perMap = new Map(sortedPeople.map((p) => [p.id, p]));

    const header = [
      'Data',
      'Dia',
      'Feriado',
      'Funcionamento',
      'Subsetor',
      'Colaboradora',
      'Entrada',
      'Saida',
      'Pausa',
      'Turno Dividido',
      'Observacao',
      'Diaria (R$)',
    ];

    const rows = workspace.shifts
      .slice()
      .sort((a, b) => {
        const dA = dayMap.get(a.dayId)?.order ?? 0;
        const dB = dayMap.get(b.dayId)?.order ?? 0;
        const sA = subMap.get(a.subsectorId)?.order ?? 0;
        const sB = subMap.get(b.subsectorId)?.order ?? 0;
        return dA - dB || sA - sB || a.startTime.localeCompare(b.startTime);
      })
      .map((sh) => {
        const d = dayMap.get(sh.dayId);
        const sub = subMap.get(sh.subsectorId);
        const p = perMap.get(sh.personId);
        return [
          d?.dateIso ?? '',
          d?.weekday ?? '',
          d?.holidayTag ?? '',
          d ? `${d.openTime}-${d.closeTime}` : '',
          sub?.name ?? '',
          p?.fullName ?? '',
          sh.startTime,
          sh.endTime,
          sh.breakStart && sh.breakEnd ? `${sh.breakStart}-${sh.breakEnd}` : '-',
          sh.isSplitShift ? 'Sim' : 'Não',
          sh.splitNote || '',
          sh.shiftValue.toFixed(2).replace('.', ','),
        ]
          .map((cell) => `"${String(cell).replace(/"/g, '""')}"`)
          .join(';');
      });

    const csv = '\uFEFF' + [header.join(';'), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'escala-clickcannabis.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="min-h-screen bg-[#FDFBFC] text-[#1F151A] flex flex-col">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="no-print sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-[#EFE4EA]">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-8 h-16 flex items-center justify-between gap-8">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('overview');
            }}
            className="text-lg font-bold tracking-tight text-[#7C224A] whitespace-nowrap shrink-0"
          >
            {workspace.meta.brandName}
          </a>

          <nav
            aria-label="Seções da escala"
            className="hidden md:flex items-center gap-6 text-sm font-medium"
          >
            {(
              [
                ['overview', 'Visão Geral'],
                ['day', 'Por Dia'],
                ['lookup', 'Consulta Fácil'],
                ['manage', 'Equipe & Áreas'],
                ['reports', 'Relatórios NF'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setActiveTab(key)}
                className={`py-5 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === key
                    ? 'border-[#8E2955] text-[#7C224A]'
                    : 'border-transparent text-[#6B5460] hover:text-[#1F151A]'
                }`}
              >
                {label}
              </button>
            ))}
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={() =>
                setShiftModalState({
                  open: true,
                  dayId: activeTab === 'day' ? selectedDayId : sortedDays[0]?.id,
                  subsectorId: sortedSubsectors[0]?.id,
                })
              }
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#8E2955] hover:bg-[#7C224A] rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              Novo plantão
            </button>
          </div>
        </div>

        {/* Mobile Nav */}
        <div className="md:hidden border-t border-[#F3EAEF] px-4 py-2 flex items-center gap-2 overflow-x-auto">
          {(
            [
              ['overview', 'Visão Geral'],
              ['day', 'Por Dia'],
              ['lookup', 'Consulta'],
              ['manage', 'Equipe'],
              ['reports', 'Relatórios NF'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setActiveTab(key)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 ${
                activeTab === key ? 'bg-[#F5E8EE] text-[#7C224A]' : 'text-[#6B5460]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </header>

      <main id="top" className="flex-1 max-w-[1280px] w-full mx-auto px-4 sm:px-8 py-6 space-y-6">
        {/* Hero Banner */}
        <section className="rounded-2xl bg-gradient-to-r from-[#7C224A] via-[#8E2955] to-[#A63A66] text-white p-6 sm:p-7 flex flex-wrap items-center justify-between gap-6">
          <div className="flex items-center gap-4 min-w-0">
            <div className="w-12 h-12 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
              <Calendar className="w-6 h-6 text-white" />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-semibold tracking-[0.14em] uppercase text-white/80">
                {workspace.meta.brandName}
              </p>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight mt-0.5">
                {workspace.meta.title}
              </h1>
              <p className="text-xs sm:text-sm text-white/90 mt-1">{workspace.meta.subtitle}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setMetaModalOpen(true)}
            className="no-print inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-white/15 hover:bg-white/25 text-white rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Pencil className="w-3.5 h-3.5" />
            Editar cabeçalho
          </button>
        </section>

        {/* 4-Column KPI Strip */}
        <section
          aria-label="Indicadores da escala"
          className="grid grid-cols-2 lg:grid-cols-4 gap-3.5"
        >
          <div className="bg-white border border-[#ECE0E6] rounded-xl p-4 sm:p-5 text-center">
            <div className="font-mono tabular-nums text-2xl sm:text-3xl font-bold text-[#7C224A]">
              {sortedDays.length}
            </div>
            <div className="text-xs text-[#6B5460] mt-1">dias de escala</div>
          </div>
          <div className="bg-white border border-[#ECE0E6] rounded-xl p-4 sm:p-5 text-center">
            <div className="font-mono tabular-nums text-2xl sm:text-3xl font-bold text-[#7C224A]">
              {sortedPeople.length}
            </div>
            <div className="text-xs text-[#6B5460] mt-1">colaboradoras</div>
          </div>
          <div className="bg-white border border-[#ECE0E6] rounded-xl p-4 sm:p-5 text-center">
            <div className="font-mono tabular-nums text-2xl sm:text-3xl font-bold text-[#7C224A]">
              {workspace.shifts.length}
            </div>
            <div className="text-xs text-[#6B5460] mt-1">
              plantões · <span className="font-mono tabular-nums">{formatBrl(totalDiarias)}</span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setActiveTab('reports')}
            className="bg-white border border-[#ECE0E6] hover:border-[#8E2955] rounded-xl p-4 sm:p-5 text-center transition-colors"
          >
            <div className="font-mono tabular-nums text-2xl sm:text-3xl font-bold text-[#7C224A]">
              {formatBrl(totalDiarias + totalMetasAtingidas)}
            </div>
            <div className="text-xs text-[#6B5460] mt-1">
              diárias + metas (NF)
            </div>
          </button>
        </section>

        {/* Workspace Toolbar */}
        <section className="no-print flex flex-wrap items-center justify-between gap-3 bg-white border border-[#ECE0E6] rounded-xl px-4 py-3">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search className="w-4 h-4 text-[#8A717E] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar colaboradora, subsetor ou relatório..."
              className="w-full pl-9 pr-3 py-1.5 text-xs text-[#1F151A] bg-[#FCF8FA] border border-[#E8D9E1] rounded-lg focus:outline-none focus:border-[#8E2955]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {syncNotice && (
              <span className="text-xs text-[#16A34A] font-medium px-2">{syncNotice}</span>
            )}
            {authError && (
              <span className="text-xs text-[#DC2626] font-medium px-2">{authError}</span>
            )}

            <button
              type="button"
              onClick={() => {
                const file = downloadSchedulePdf(workspace);
                setSyncNotice(`PDF gerado: ${file}`);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#8E2955] hover:bg-[#7C224A] rounded-lg transition-colors whitespace-nowrap"
            >
              <FileDown className="w-3.5 h-3.5" />
              Baixar PDF
            </button>

            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#5A3D4B] hover:bg-[#FAF1F5] border border-[#E5D4DD] rounded-lg transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Exportar CSV
            </button>

            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#5A3D4B] hover:bg-[#FAF1F5] border border-[#E5D4DD] rounded-lg transition-colors whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              Imprimir
            </button>

            {user ? (
              <div className="inline-flex items-center gap-2 pl-2 border-l border-[#EFE4EA]">
                <span className="text-xs text-[#5A3D4B] hidden sm:inline truncate max-w-[160px]">
                  {user.displayName || user.email}
                </span>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#6B5460] hover:text-[#1F151A] hover:bg-[#FAF1F5] rounded-lg transition-colors whitespace-nowrap"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Sair
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={handleGoogleSignIn}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#7C224A] bg-[#F7ECF1] hover:bg-[#EFE0E8] rounded-lg transition-colors whitespace-nowrap"
              >
                <LogIn className="w-3.5 h-3.5" />
                Salvar na nuvem (Google)
              </button>
            )}
          </div>
        </section>

        {loadingCloud ? (
          <div className="bg-white border border-[#ECE0E6] rounded-xl p-6 space-y-4">
            <div className="h-5 w-48 bg-[#F3EAEF] rounded animate-pulse" />
            <div className="space-y-2.5">
              {[1, 2, 3, 4, 5].map((i) => (
                <div key={i} className="h-11 w-full bg-[#FAF5F7] rounded-lg animate-pulse" />
              ))}
            </div>
          </div>
        ) : (
          <>
            {activeTab === 'overview' && (
              <OverviewMatrix
                days={sortedDays}
                subsectors={sortedSubsectors}
                people={sortedPeople}
                shifts={workspace.shifts}
                searchQuery={searchQuery}
                onEditShift={(shift) => setShiftModalState({ open: true, shift })}
                onAddShift={(dayId, subsectorId) =>
                  setShiftModalState({ open: true, dayId, subsectorId })
                }
                onEditDay={(day) => setDayModalState({ open: true, day })}
                onSelectDayView={(dayId) => {
                  setSelectedDayId(dayId);
                  setActiveTab('day');
                }}
                onAddDay={() => setDayModalState({ open: true })}
                onEditSubsector={(subsector) => setSubsectorModalState({ open: true, subsector })}
                onAddSubsector={() => setSubsectorModalState({ open: true })}
              />
            )}

            {activeTab === 'day' && (
              <DayDetailView
                days={sortedDays}
                selectedDayId={selectedDayId}
                onSelectDay={setSelectedDayId}
                subsectors={sortedSubsectors}
                people={sortedPeople}
                shifts={workspace.shifts}
                searchQuery={searchQuery}
                onEditDay={(day) => setDayModalState({ open: true, day })}
                onAddDay={() => setDayModalState({ open: true })}
                onEditShift={(shift) => setShiftModalState({ open: true, shift })}
                onAddShift={(dayId, subsectorId) =>
                  setShiftModalState({ open: true, dayId, subsectorId })
                }
                onDeleteShift={(shift) => handleDeleteShift(shift)}
                onAddSubsector={() => setSubsectorModalState({ open: true })}
                onDownloadDayPdf={(day) => {
                  const file = downloadDayPdf(
                    day,
                    sortedSubsectors,
                    sortedPeople,
                    workspace.shifts,
                    workspace.meta
                  );
                  setSyncNotice(`PDF gerado: ${file}`);
                }}
              />
            )}

            {activeTab === 'lookup' && (
              <QuickLookupView
                brandName={workspace.meta.brandName}
                people={sortedPeople}
                days={sortedDays}
                subsectors={sortedSubsectors}
                shifts={workspace.shifts}
                goals={workspace.goals}
                changelog={workspace.changelog}
                searchQuery={searchQuery}
                selectedPersonId={lookupPersonId}
                syncingEscalaFacil={syncingEscalaFacil}
                lastEscalaFacilSync={lastEscalaFacilSync}
                escalaFacilError={escalaFacilError}
                onSelectPerson={handleSelectLookupPerson}
                onEditShift={(shift) => setShiftModalState({ open: true, shift })}
                onAddShiftForPerson={(personId) =>
                  setShiftModalState({
                    open: true,
                    personId,
                    dayId: sortedDays[0]?.id,
                    subsectorId: sortedSubsectors[0]?.id,
                  })
                }
                onReportDropout={requestDropoutShift}
                onOpenNfPreview={(personId) => setNfPreviewState({ open: true, personId })}
                onAddChangeLog={(personId) =>
                  setChangeLogModalState({ open: true, defaultPersonId: personId })
                }
                onDeleteChangeLog={handleDeleteChangeLog}
                onSyncEscalaFacil={() => void handleSyncEscalaFacil(false)}
              />
            )}

            {activeTab === 'manage' && (
              <div className="space-y-6">
                <div className="flex items-center gap-1 p-1 bg-[#F5EDF1] rounded-lg w-fit no-print">
                  <button
                    type="button"
                    onClick={() => setManageSection('people')}
                    className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      manageSection === 'people'
                        ? 'bg-white text-[#7C224A] shadow-sm'
                        : 'text-[#6B5460] hover:text-[#1F151A]'
                    }`}
                  >
                    Colaboradoras ({sortedPeople.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setManageSection('subsectors')}
                    className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      manageSection === 'subsectors'
                        ? 'bg-white text-[#7C224A] shadow-sm'
                        : 'text-[#6B5460] hover:text-[#1F151A]'
                    }`}
                  >
                    Subsetores ({sortedSubsectors.length})
                  </button>
                </div>

                {manageSection === 'people' ? (
                  <PeopleManagerView
                    people={sortedPeople}
                    shifts={workspace.shifts}
                    days={sortedDays}
                    subsectors={sortedSubsectors}
                    searchQuery={searchQuery}
                    onAddPerson={() => setPersonModalState({ open: true })}
                    onEditPerson={(person) => setPersonModalState({ open: true, person })}
                    onDeletePerson={requestDeletePerson}
                    onEditShift={(shift) => setShiftModalState({ open: true, shift })}
                    onAddShiftForPerson={(personId) =>
                      setShiftModalState({
                        open: true,
                        personId,
                        dayId: sortedDays[0]?.id,
                        subsectorId: sortedSubsectors[0]?.id,
                      })
                    }
                  />
                ) : (
                  <SubsectorsManagerView
                    subsectors={sortedSubsectors}
                    shifts={workspace.shifts}
                    onAddSubsector={() => setSubsectorModalState({ open: true })}
                    onEditSubsector={(subsector) =>
                      setSubsectorModalState({ open: true, subsector })
                    }
                    onDeleteSubsector={requestDeleteSubsector}
                  />
                )}
              </div>
            )}

            {activeTab === 'reports' && (
              <ReportsNfView
                people={sortedPeople}
                days={sortedDays}
                subsectors={sortedSubsectors}
                shifts={workspace.shifts}
                goals={workspace.goals}
                reports={workspace.reports}
                searchQuery={searchQuery}
                onAddGoal={(personId) =>
                  setGoalModalState({ open: true, defaultPersonId: personId })
                }
                onEditGoal={(goal) => setGoalModalState({ open: true, goal })}
                onToggleGoalAchieved={handleToggleGoalAchieved}
                onDeleteGoal={handleDeleteGoal}
                onSaveSnapshotReport={handleSaveSnapshotReport}
                onEditReport={(report) => setReportModalState({ open: true, report })}
                onDeleteReport={handleDeleteReport}
                onOpenNfPreview={(personId, report) =>
                  setNfPreviewState({ open: true, personId, report })
                }
              />
            )}
          </>
        )}
      </main>

      <footer className="max-w-[1280px] w-full mx-auto px-4 sm:px-8 py-6 border-t border-[#EFE4EA] flex flex-wrap items-center justify-between gap-4 text-xs text-[#6B5460]">
        <span>
          {workspace.meta.brandName} · {workspace.meta.title}
        </span>
        <span>
          {user
            ? 'Alterações sincronizadas automaticamente na nuvem e neste navegador'
            : 'Salvo automaticamente neste navegador · Entre com Google para sincronizar na nuvem'}
        </span>
      </footer>

      {/* Modals */}
      {shiftModalState.open && (
        <ShiftModal
          initialShift={shiftModalState.shift}
          defaultDayId={shiftModalState.dayId}
          defaultSubsectorId={shiftModalState.subsectorId}
          defaultPersonId={shiftModalState.personId}
          defaultShiftValue={workspace.meta.defaultShiftValue}
          days={sortedDays}
          subsectors={sortedSubsectors}
          people={sortedPeople}
          existingShifts={workspace.shifts}
          onSave={handleSaveShift}
          onDelete={handleDeleteShift}
          onQuickAddPerson={() => setPersonModalState({ open: true })}
          onClose={() => setShiftModalState({ open: false })}
        />
      )}

      {dayModalState.open && (
        <DayModal
          initialDay={dayModalState.day}
          nextOrder={(sortedDays[sortedDays.length - 1]?.order ?? 0) + 1}
          onSave={handleSaveDay}
          onDelete={requestDeleteDay}
          onClose={() => setDayModalState({ open: false })}
        />
      )}

      {personModalState.open && (
        <PersonModal
          initialPerson={personModalState.person}
          onSave={handleSavePerson}
          onDelete={requestDeletePerson}
          onClose={() => setPersonModalState({ open: false })}
        />
      )}

      {subsectorModalState.open && (
        <SubsectorModal
          initialSubsector={subsectorModalState.subsector}
          nextOrder={(sortedSubsectors[sortedSubsectors.length - 1]?.order ?? 0) + 1}
          onSave={handleSaveSubsector}
          onDelete={requestDeleteSubsector}
          onClose={() => setSubsectorModalState({ open: false })}
        />
      )}

      {goalModalState.open && (
        <GoalModal
          initialGoal={goalModalState.goal}
          defaultPersonId={goalModalState.defaultPersonId}
          people={sortedPeople}
          onSave={handleSaveGoal}
          onDelete={handleDeleteGoal}
          onClose={() => setGoalModalState({ open: false })}
        />
      )}

      {reportModalState.open && reportModalState.report && (
        <ReportModal
          initialReport={reportModalState.report}
          onSave={handleSaveReport}
          onDelete={handleDeleteReport}
          onClose={() => setReportModalState({ open: false })}
        />
      )}

      {nfPreviewState.open && (
        <NfPreviewModal
          personId={nfPreviewState.personId}
          report={nfPreviewState.report}
          brandName={workspace.meta.brandName}
          scheduleTitle={workspace.meta.title}
          people={sortedPeople}
          days={sortedDays}
          subsectors={sortedSubsectors}
          shifts={workspace.shifts}
          goals={workspace.goals}
          onSaveAsReport={handleSaveSnapshotReport}
          onClose={() => setNfPreviewState({ open: false, personId: 'ALL' })}
        />
      )}

      {changeLogModalState.open && (
        <ChangeLogModal
          people={sortedPeople}
          days={sortedDays}
          subsectors={sortedSubsectors}
          defaultPersonId={changeLogModalState.defaultPersonId}
          onSave={async (entry) => {
            await recordChangeLog(entry);
            setSyncNotice('Movimentação registrada');
          }}
          onClose={() => setChangeLogModalState({ open: false })}
        />
      )}

      {metaModalOpen && (
        <ScheduleMetaModal
          meta={workspace.meta}
          onSave={handleSaveMeta}
          onClose={() => setMetaModalOpen(false)}
        />
      )}

      {confirmDelete && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setConfirmDelete(null)}
        >
          <div
            className="w-full max-w-md bg-white border border-[#E8D9E1] rounded-2xl p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-base font-semibold text-[#1F151A]">{confirmDelete.title}</h3>
            <p className="mt-2 text-sm text-[#6B5460] leading-relaxed">{confirmDelete.message}</p>
            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="px-4 py-2 text-xs font-medium text-[#5A3D4B] hover:bg-[#FAF1F5] rounded-lg"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={async () => {
                  const fn = confirmDelete.onConfirm;
                  setConfirmDelete(null);
                  await fn();
                }}
                className="px-4 py-2 text-xs font-medium text-white bg-[#DC2626] hover:bg-[#B91C1C] rounded-lg"
              >
                Confirmar remoção
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
