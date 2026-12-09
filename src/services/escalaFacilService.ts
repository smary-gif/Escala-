import type { ChangeLogEntry, ChangeLogType, Person } from '../types/schedule';

export interface EscalaFacilSyncEvent {
  id: string;
  type: ChangeLogType;
  personName: string;
  dayLabel: string;
  subsectorName: string;
  summary: string;
  reason: string;
  createdAtIso: string;
}

export interface EscalaFacilSyncPayload {
  sourceUrl: string;
  syncedAt: string;
  events: EscalaFacilSyncEvent[];
  teamMembersCount: number;
}

function normalizeName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function findMatchingPerson(personName: string, people: Person[]): Person | undefined {
  const target = normalizeName(personName);
  if (!target) return undefined;

  const exact = people.find(
    (p) => normalizeName(p.fullName) === target || normalizeName(p.shortName) === target
  );
  if (exact) return exact;

  const targetFirst = target.split(/\s+/)[0] ?? '';
  return people.find((p) => {
    const full = normalizeName(p.fullName);
    const short = normalizeName(p.shortName);
    return (
      full.includes(target) ||
      target.includes(full) ||
      (targetFirst.length >= 3 && (short === targetFirst || full.startsWith(targetFirst)))
    );
  });
}

export async function fetchEscalaFacilChanges(people: Person[]): Promise<{
  entries: ChangeLogEntry[];
  syncedAt: string;
  teamMembersCount: number;
}> {
  const response = await fetch('/api/escala-facil/sync', {
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) {
    throw new Error('Não foi possível puxar os dados da Escala Fácil.');
  }

  const payload = (await response.json()) as EscalaFacilSyncPayload;
  const entries: ChangeLogEntry[] = (payload.events ?? []).map((ev) => {
    const matched = findMatchingPerson(ev.personName, people);
    return {
      id: ev.id,
      type: ev.type,
      personId: matched?.id ?? 'ALL',
      personName: matched?.fullName ?? ev.personName,
      dayLabel: ev.dayLabel,
      subsectorName: ev.subsectorName,
      summary: ev.summary,
      reason: ev.reason,
      createdAtIso: ev.createdAtIso,
    };
  });

  return {
    entries,
    syncedAt: payload.syncedAt,
    teamMembersCount: payload.teamMembersCount ?? 0,
  };
}
