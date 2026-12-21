import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { buildSeedWorkspace } from '../data/seedSchedule';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import type {
  ChangeLogEntry,
  ClosingReport,
  Goal,
  Person,
  ScheduleDay,
  ScheduleMeta,
  ScheduleWorkspace,
  Shift,
  Subsector,
} from '../types/schedule';

function clamp(val: string | undefined, max: number): string {
  return (val ?? '').trim().slice(0, max);
}

function sanitizeDay(day: ScheduleDay) {
  return {
    dateIso: clamp(day.dateIso, 10),
    dayLabel: clamp(day.dayLabel, 20),
    weekday: clamp(day.weekday, 30),
    holidayTag: clamp(day.holidayTag, 40),
    openTime: clamp(day.openTime, 5),
    closeTime: clamp(day.closeTime, 5),
    notes: clamp(day.notes, 200),
    order: Number(day.order) || 0,
  };
}

function sanitizeSubsector(sub: Subsector) {
  return {
    name: clamp(sub.name, 80),
    color: /^#[0-9a-fA-F]{6}$/.test(sub.color) ? sub.color : '#8E2955',
    shiftPolicy: sub.shiftPolicy,
    description: clamp(sub.description, 200),
    order: Number(sub.order) || 0,
  };
}

function sanitizePerson(person: Person) {
  return {
    fullName: clamp(person.fullName, 100),
    shortName: clamp(person.shortName, 40),
    role: clamp(person.role, 80),
    avatarColor: /^#[0-9a-fA-F]{6}$/.test(person.avatarColor) ? person.avatarColor : '#9E3163',
    whatsapp: clamp(person.whatsapp, 30),
    active: Boolean(person.active),
  };
}

function sanitizeShift(shift: Shift) {
  return {
    dayId: clamp(shift.dayId, 128),
    subsectorId: clamp(shift.subsectorId, 128),
    personId: clamp(shift.personId, 128),
    startTime: clamp(shift.startTime, 5),
    endTime: clamp(shift.endTime, 5),
    breakStart: clamp(shift.breakStart, 5),
    breakEnd: clamp(shift.breakEnd, 5),
    breakMinutes: Math.max(0, Math.min(480, Number(shift.breakMinutes) || 0)),
    isPaidBreak: Boolean(shift.isPaidBreak),
    shiftValue: Math.max(0, Math.min(100000, Number(shift.shiftValue) || 0)),
    isSplitShift: Boolean(shift.isSplitShift),
    splitNote: clamp(shift.splitNote, 120),
    splitDirection: shift.splitDirection || 'none',
  };
}

function sanitizeGoal(goal: Goal) {
  return {
    personId: clamp(goal.personId, 128),
    title: clamp(goal.title, 100),
    targetDescription: clamp(goal.targetDescription, 160),
    bonusValue: Math.max(0, Math.min(1000000, Number(goal.bonusValue) || 0)),
    achieved: Boolean(goal.achieved),
    competencia: clamp(goal.competencia || '12/2026', 40),
    notes: clamp(goal.notes, 200),
  };
}

function sanitizeChangeLog(entry: ChangeLogEntry) {
  return {
    type: entry.type,
    personId: clamp(entry.personId || 'ALL', 128),
    personName: clamp(entry.personName, 100),
    dayLabel: clamp(entry.dayLabel, 30),
    subsectorName: clamp(entry.subsectorName, 80),
    summary: clamp(entry.summary, 220),
    reason: clamp(entry.reason, 200),
    createdAtIso: clamp(entry.createdAtIso, 30),
  };
}

function sanitizeReport(report: ClosingReport) {
  return {
    title: clamp(report.title, 120),
    competencia: clamp(report.competencia, 60),
    personId: clamp(report.personId || 'ALL', 128),
    personName: clamp(report.personName, 100),
    shiftsCount: Math.max(0, Number(report.shiftsCount) || 0),
    totalHours: Math.max(0, Number(report.totalHours) || 0),
    totalDiarias: Math.max(0, Number(report.totalDiarias) || 0),
    totalMetas: Math.max(0, Number(report.totalMetas) || 0),
    totalNotaFiscal: Math.max(0, Number(report.totalNotaFiscal) || 0),
    nfStatus: report.nfStatus || 'rascunho',
    nfNumber: clamp(report.nfNumber, 40),
    notes: clamp(report.notes, 300),
    createdAtIso: clamp(report.createdAtIso, 30),
  };
}

export async function loadOrSeedUserSchedule(
  uid: string,
  localDraft?: ScheduleWorkspace
): Promise<ScheduleWorkspace> {
  const schedulesPath = 'schedules';
  let existingScheduleId: string | null = null;
  let existingMeta: ScheduleMeta | null = null;

  try {
    const q = query(collection(db, schedulesPath), where('ownerId', '==', uid), limit(1));
    const snap = await getDocs(q);
    if (!snap.empty) {
      const firstDoc = snap.docs[0];
      const data = firstDoc.data();
      existingScheduleId = firstDoc.id;
      existingMeta = {
        id: firstDoc.id,
        title: String(data.title ?? 'Escala de Fim de Ano'),
        subtitle: String(data.subtitle ?? ''),
        brandName: String(data.brandName ?? 'ClickCannabis'),
        defaultShiftValue: Number(data.defaultShiftValue ?? 150),
        ownerId: String(data.ownerId ?? uid),
      };
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, schedulesPath);
  }

  if (existingScheduleId && existingMeta) {
    return fetchWorkspaceSubcollections(existingScheduleId, existingMeta);
  }

  const seed = localDraft ? { ...localDraft, meta: { ...localDraft.meta, ownerId: uid } } : buildSeedWorkspace(uid);
  const newScheduleId = `escala_${uid.slice(0, 18).replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const scheduleDocPath = `schedules/${newScheduleId}`;

  try {
    await setDoc(doc(db, 'schedules', newScheduleId), {
      title: clamp(seed.meta.title, 120),
      subtitle: clamp(seed.meta.subtitle, 160),
      brandName: clamp(seed.meta.brandName, 80),
      defaultShiftValue: Math.max(0, Number(seed.meta.defaultShiftValue) || 150),
      ownerId: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, scheduleDocPath);
  }

  const batch = writeBatch(db);
  for (const day of seed.days) {
    batch.set(doc(db, 'schedules', newScheduleId, 'days', day.id), sanitizeDay(day));
  }
  for (const sub of seed.subsectors) {
    batch.set(doc(db, 'schedules', newScheduleId, 'subsectors', sub.id), sanitizeSubsector(sub));
  }
  for (const person of seed.people) {
    batch.set(doc(db, 'schedules', newScheduleId, 'people', person.id), sanitizePerson(person));
  }
  for (const shift of seed.shifts) {
    batch.set(doc(db, 'schedules', newScheduleId, 'shifts', shift.id), sanitizeShift(shift));
  }
  for (const goal of seed.goals) {
    batch.set(doc(db, 'schedules', newScheduleId, 'goals', goal.id), sanitizeGoal(goal));
  }
  for (const report of seed.reports) {
    batch.set(doc(db, 'schedules', newScheduleId, 'reports', report.id), sanitizeReport(report));
  }
  for (const log of seed.changelog) {
    batch.set(doc(db, 'schedules', newScheduleId, 'changelog', log.id), sanitizeChangeLog(log));
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${scheduleDocPath}/seed`);
  }

  return {
    meta: { ...seed.meta, id: newScheduleId, ownerId: uid },
    days: seed.days,
    subsectors: seed.subsectors,
    people: seed.people,
    shifts: seed.shifts,
    goals: seed.goals,
    reports: seed.reports,
    changelog: seed.changelog,
  };
}

async function fetchWorkspaceSubcollections(
  scheduleId: string,
  meta: ScheduleMeta
): Promise<ScheduleWorkspace> {
  const daysPath = `schedules/${scheduleId}/days`;
  const subsectorsPath = `schedules/${scheduleId}/subsectors`;
  const peoplePath = `schedules/${scheduleId}/people`;
  const shiftsPath = `schedules/${scheduleId}/shifts`;
  const goalsPath = `schedules/${scheduleId}/goals`;
  const reportsPath = `schedules/${scheduleId}/reports`;
  const changelogPath = `schedules/${scheduleId}/changelog`;

  try {
    const [daysSnap, subSnap, peopleSnap, shiftsSnap, goalsSnap, reportsSnap, changelogSnap] =
      await Promise.all([
        getDocs(query(collection(db, daysPath), orderBy('order', 'asc'), limit(200))),
        getDocs(query(collection(db, subsectorsPath), orderBy('order', 'asc'), limit(100))),
        getDocs(query(collection(db, peoplePath), limit(300))),
        getDocs(query(collection(db, shiftsPath), limit(500))),
        getDocs(query(collection(db, goalsPath), limit(300))),
        getDocs(query(collection(db, reportsPath), limit(200))),
        getDocs(query(collection(db, changelogPath), limit(200))),
      ]);

    const days: ScheduleDay[] = daysSnap.docs.map((d) => {
      const v = d.data();
      return {
        id: d.id,
        dateIso: String(v.dateIso ?? ''),
        dayLabel: String(v.dayLabel ?? ''),
        weekday: String(v.weekday ?? ''),
        holidayTag: String(v.holidayTag ?? ''),
        openTime: String(v.openTime ?? '08:00'),
        closeTime: String(v.closeTime ?? '20:00'),
        notes: String(v.notes ?? ''),
        order: Number(v.order ?? 0),
      };
    });

    const subsectors: Subsector[] = subSnap.docs.map((d) => {
      const v = d.data();
      return {
        id: d.id,
        name: String(v.name ?? ''),
        color: String(v.color ?? '#8E2955'),
        shiftPolicy: (v.shiftPolicy as Subsector['shiftPolicy']) ?? 'all_day',
        description: String(v.description ?? ''),
        order: Number(v.order ?? 0),
      };
    });

    const people: Person[] = peopleSnap.docs
      .map((d) => {
        const v = d.data();
        return {
          id: d.id,
          fullName: String(v.fullName ?? ''),
          shortName: String(v.shortName ?? ''),
          role: String(v.role ?? ''),
          avatarColor: String(v.avatarColor ?? '#9E3163'),
          whatsapp: String(v.whatsapp ?? ''),
          active: Boolean(v.active ?? true),
        };
      })
      .sort((a, b) => a.fullName.localeCompare(b.fullName, 'pt-BR'));

    const shifts: Shift[] = shiftsSnap.docs.map((d) => {
      const v = d.data();
      return {
        id: d.id,
        dayId: String(v.dayId ?? ''),
        subsectorId: String(v.subsectorId ?? ''),
        personId: String(v.personId ?? ''),
        startTime: String(v.startTime ?? '08:00'),
        endTime: String(v.endTime ?? '18:00'),
        breakStart: String(v.breakStart ?? ''),
        breakEnd: String(v.breakEnd ?? ''),
        breakMinutes: Number(v.breakMinutes ?? 0),
        isPaidBreak: Boolean(v.isPaidBreak ?? true),
        shiftValue: Number(v.shiftValue ?? 150),
        isSplitShift: Boolean(v.isSplitShift ?? false),
        splitNote: String(v.splitNote ?? ''),
        splitDirection: (v.splitDirection as Shift['splitDirection']) ?? 'none',
      };
    });

    const goals: Goal[] = goalsSnap.docs.map((d) => {
      const v = d.data();
      return {
        id: d.id,
        personId: String(v.personId ?? ''),
        title: String(v.title ?? ''),
        targetDescription: String(v.targetDescription ?? ''),
        bonusValue: Number(v.bonusValue ?? 0),
        achieved: Boolean(v.achieved ?? false),
        competencia: String(v.competencia ?? '12/2026'),
        notes: String(v.notes ?? ''),
      };
    });

    const reports: ClosingReport[] = reportsSnap.docs
      .map((d) => {
        const v = d.data();
        return {
          id: d.id,
          title: String(v.title ?? ''),
          competencia: String(v.competencia ?? ''),
          personId: String(v.personId ?? 'ALL'),
          personName: String(v.personName ?? ''),
          shiftsCount: Number(v.shiftsCount ?? 0),
          totalHours: Number(v.totalHours ?? 0),
          totalDiarias: Number(v.totalDiarias ?? 0),
          totalMetas: Number(v.totalMetas ?? 0),
          totalNotaFiscal: Number(v.totalNotaFiscal ?? 0),
          nfStatus: (v.nfStatus as ClosingReport['nfStatus']) ?? 'rascunho',
          nfNumber: String(v.nfNumber ?? ''),
          notes: String(v.notes ?? ''),
          createdAtIso: String(v.createdAtIso ?? ''),
        };
      })
      .sort((a, b) => b.createdAtIso.localeCompare(a.createdAtIso));

    const changelog: ChangeLogEntry[] = changelogSnap.docs
      .map((d) => {
        const v = d.data();
        return {
          id: d.id,
          type: (v.type as ChangeLogEntry['type']) ?? 'troca_funcao',
          personId: String(v.personId ?? 'ALL'),
          personName: String(v.personName ?? ''),
          dayLabel: String(v.dayLabel ?? ''),
          subsectorName: String(v.subsectorName ?? ''),
          summary: String(v.summary ?? ''),
          reason: String(v.reason ?? ''),
          createdAtIso: String(v.createdAtIso ?? ''),
        };
      })
      .sort((a, b) => b.createdAtIso.localeCompare(a.createdAtIso));

    return { meta, days, subsectors, people, shifts, goals, reports, changelog };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `schedules/${scheduleId}`);
  }
}

export async function updateScheduleMetaDoc(scheduleId: string, meta: Partial<ScheduleMeta>) {
  const path = `schedules/${scheduleId}`;
  try {
    await updateDoc(doc(db, 'schedules', scheduleId), {
      ...(meta.title !== undefined ? { title: clamp(meta.title, 120) } : {}),
      ...(meta.subtitle !== undefined ? { subtitle: clamp(meta.subtitle, 160) } : {}),
      ...(meta.brandName !== undefined ? { brandName: clamp(meta.brandName, 80) } : {}),
      ...(meta.defaultShiftValue !== undefined
        ? { defaultShiftValue: Math.max(0, Number(meta.defaultShiftValue) || 0) }
        : {}),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function saveDayDoc(scheduleId: string, day: ScheduleDay) {
  const path = `schedules/${scheduleId}/days/${day.id}`;
  try {
    await setDoc(doc(db, 'schedules', scheduleId, 'days', day.id), sanitizeDay(day));
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteDayAndShifts(scheduleId: string, dayId: string, shiftIds: string[]) {
  const path = `schedules/${scheduleId}/days/${dayId}`;
  try {
    const batch = writeBatch(db);
    for (const shiftId of shiftIds) {
      batch.delete(doc(db, 'schedules', scheduleId, 'shifts', shiftId));
    }
    batch.delete(doc(db, 'schedules', scheduleId, 'days', dayId));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveSubsectorDoc(scheduleId: string, sub: Subsector) {
  const path = `schedules/${scheduleId}/subsectors/${sub.id}`;
  try {
    await setDoc(doc(db, 'schedules', scheduleId, 'subsectors', sub.id), sanitizeSubsector(sub));
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteSubsectorAndShifts(
  scheduleId: string,
  subsectorId: string,
  shiftIds: string[]
) {
  const path = `schedules/${scheduleId}/subsectors/${subsectorId}`;
  try {
    const batch = writeBatch(db);
    for (const shiftId of shiftIds) {
      batch.delete(doc(db, 'schedules', scheduleId, 'shifts', shiftId));
    }
    batch.delete(doc(db, 'schedules', scheduleId, 'subsectors', subsectorId));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function savePersonDoc(scheduleId: string, person: Person) {
  const path = `schedules/${scheduleId}/people/${person.id}`;
  try {
    await setDoc(doc(db, 'schedules', scheduleId, 'people', person.id), sanitizePerson(person));
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deletePersonAndShifts(
  scheduleId: string,
  personId: string,
  shiftIds: string[],
  goalIds: string[] = []
) {
  const path = `schedules/${scheduleId}/people/${personId}`;
  try {
    const batch = writeBatch(db);
    for (const shiftId of shiftIds) {
      batch.delete(doc(db, 'schedules', scheduleId, 'shifts', shiftId));
    }
    for (const goalId of goalIds) {
      batch.delete(doc(db, 'schedules', scheduleId, 'goals', goalId));
    }
    batch.delete(doc(db, 'schedules', scheduleId, 'people', personId));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveShiftDoc(scheduleId: string, shift: Shift) {
  const path = `schedules/${scheduleId}/shifts/${shift.id}`;
  try {
    await setDoc(doc(db, 'schedules', scheduleId, 'shifts', shift.id), sanitizeShift(shift));
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteShiftDoc(scheduleId: string, shiftId: string) {
  const path = `schedules/${scheduleId}/shifts/${shiftId}`;
  try {
    await deleteDoc(doc(db, 'schedules', scheduleId, 'shifts', shiftId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveGoalDoc(scheduleId: string, goal: Goal) {
  const path = `schedules/${scheduleId}/goals/${goal.id}`;
  try {
    await setDoc(doc(db, 'schedules', scheduleId, 'goals', goal.id), sanitizeGoal(goal));
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteGoalDoc(scheduleId: string, goalId: string) {
  const path = `schedules/${scheduleId}/goals/${goalId}`;
  try {
    await deleteDoc(doc(db, 'schedules', scheduleId, 'goals', goalId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveReportDoc(scheduleId: string, report: ClosingReport) {
  const path = `schedules/${scheduleId}/reports/${report.id}`;
  try {
    await setDoc(doc(db, 'schedules', scheduleId, 'reports', report.id), sanitizeReport(report));
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteReportDoc(scheduleId: string, reportId: string) {
  const path = `schedules/${scheduleId}/reports/${reportId}`;
  try {
    await deleteDoc(doc(db, 'schedules', scheduleId, 'reports', reportId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveChangeLogDoc(scheduleId: string, entry: ChangeLogEntry) {
  const path = `schedules/${scheduleId}/changelog/${entry.id}`;
  try {
    await setDoc(doc(db, 'schedules', scheduleId, 'changelog', entry.id), sanitizeChangeLog(entry));
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteChangeLogDoc(scheduleId: string, logId: string) {
  const path = `schedules/${scheduleId}/changelog/${logId}`;
  try {
    await deleteDoc(doc(db, 'schedules', scheduleId, 'changelog', logId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function syncHolidayUpdateToCloud(
  scheduleId: string,
  options: {
    days: ScheduleDay[];
    subsectors: Subsector[];
    people: Person[];
    oldShiftIdsToDelete: string[];
    newShifts: Shift[];
    removedPersonIds: string[];
    changelogs?: ChangeLogEntry[];
  }
) {
  const path = `schedules/${scheduleId}/holiday_sync`;
  try {
    const batch = writeBatch(db);
    for (const day of options.days) {
      batch.set(doc(db, 'schedules', scheduleId, 'days', day.id), sanitizeDay(day));
    }
    for (const sub of options.subsectors) {
      batch.set(doc(db, 'schedules', scheduleId, 'subsectors', sub.id), sanitizeSubsector(sub));
    }
    for (const person of options.people) {
      batch.set(doc(db, 'schedules', scheduleId, 'people', person.id), sanitizePerson(person));
    }
    for (const shiftId of options.oldShiftIdsToDelete) {
      batch.delete(doc(db, 'schedules', scheduleId, 'shifts', shiftId));
    }
    for (const shift of options.newShifts) {
      batch.set(doc(db, 'schedules', scheduleId, 'shifts', shift.id), sanitizeShift(shift));
    }
    for (const personId of options.removedPersonIds) {
      batch.delete(doc(db, 'schedules', scheduleId, 'people', personId));
    }
    if (options.changelogs) {
      for (const entry of options.changelogs) {
        batch.set(doc(db, 'schedules', scheduleId, 'changelog', entry.id), sanitizeChangeLog(entry));
      }
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

