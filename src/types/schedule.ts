export type ShiftPolicy = 'all_day' | 'morning_only' | 'custom';
export type SplitDirection = 'none' | 'before' | 'after';

export interface ScheduleMeta {
  id: string;
  title: string;
  subtitle: string;
  brandName: string;
  defaultShiftValue: number;
  ownerId: string;
}

export interface ScheduleDay {
  id: string;
  dateIso: string; // YYYY-MM-DD
  dayLabel: string; // e.g. 24/12
  weekday: string; // e.g. Quinta-feira
  holidayTag: string; // e.g. Natal | Ano Novo | ''
  openTime: string; // HH:MM
  closeTime: string; // HH:MM
  notes: string;
  order: number;
}

export interface Subsector {
  id: string;
  name: string;
  color: string; // #RRGGBB
  shiftPolicy: ShiftPolicy;
  description: string;
  order: number;
}

export interface Person {
  id: string;
  fullName: string;
  shortName: string;
  role: string;
  avatarColor: string; // #RRGGBB
  whatsapp?: string;
  active: boolean;
}

export interface Shift {
  id: string;
  dayId: string;
  subsectorId: string;
  personId: string;
  startTime: string; // HH:MM
  endTime: string; // HH:MM
  breakStart: string; // HH:MM or ''
  breakEnd: string; // HH:MM or ''
  breakMinutes: number;
  isPaidBreak: boolean;
  shiftValue: number;
  isSplitShift: boolean;
  splitNote: string;
  splitDirection: SplitDirection;
}

export type NfStatus = 'rascunho' | 'aguardando_nf' | 'nf_emitida' | 'paga';

export interface Goal {
  id: string;
  personId: string;
  title: string;
  targetDescription: string;
  bonusValue: number;
  achieved: boolean;
  competencia: string;
  notes: string;
}

export interface ClosingReport {
  id: string;
  title: string;
  competencia: string;
  personId: string; // 'ALL' or specific Person ID
  personName: string;
  shiftsCount: number;
  totalHours: number;
  totalDiarias: number;
  totalMetas: number;
  totalNotaFiscal: number;
  nfStatus: NfStatus;
  nfNumber: string;
  notes: string;
  createdAtIso: string;
}

export type ChangeLogType =
  | 'troca_funcao'
  | 'desistencia'
  | 'substituicao'
  | 'troca_horario'
  | 'inclusao';

export interface ChangeLogEntry {
  id: string;
  type: ChangeLogType;
  personId: string;
  personName: string;
  dayLabel: string;
  subsectorName: string;
  summary: string;
  reason: string;
  createdAtIso: string;
}

export interface ScheduleWorkspace {
  meta: ScheduleMeta;
  days: ScheduleDay[];
  subsectors: Subsector[];
  people: Person[];
  shifts: Shift[];
  goals: Goal[];
  reports: ClosingReport[];
  changelog: ChangeLogEntry[];
}

export const ESCALA_FACIL_URL = 'https://escala-facil-consulta.base44.app/';

export function buildWhatsappUrl(phone: string | undefined, message: string): string {
  const digits = (phone ?? '').replace(/\D/g, '');
  const withCountry = digits.length >= 10 && digits.length <= 11 ? `55${digits}` : digits;
  const base = withCountry ? `https://wa.me/${withCountry}` : 'https://wa.me/';
  return `${base}?text=${encodeURIComponent(message)}`;
}

export function buildEscalaFacilLink(customUrl?: string): string {
  const trimmed = customUrl?.trim();
  return trimmed || ESCALA_FACIL_URL;
}

export function buildLookupLink(personId: string): string {
  if (typeof window === 'undefined') return `${ESCALA_FACIL_URL}?consulta=${personId}`;
  const shareOrigin = window.location.origin.replace('https://ais-dev-', 'https://ais-pre-');
  return `${shareOrigin}${window.location.pathname}?consulta=${encodeURIComponent(personId)}`;
}

export function createSafeId(prefix: string): string {
  const randomPart = Math.random().toString(36).slice(2, 8);
  const timePart = Date.now().toString(36).slice(-5);
  return `${prefix}_${timePart}_${randomPart}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

export function parseTimeToMinutes(hhmm: string): number {
  const match = /^(\d{2}):(\d{2})$/.exec(hhmm.trim());
  if (!match) return 0;
  return Number(match[1]) * 60 + Number(match[2]);
}

export function computeShiftHours(startTime: string, endTime: string): number {
  const start = parseTimeToMinutes(startTime);
  let end = parseTimeToMinutes(endTime);
  if (end <= start) end += 24 * 60;
  return Math.round(((end - start) / 60) * 10) / 10;
}

export function formatHoursLabel(hours: number): string {
  return Number.isInteger(hours) ? `${hours}h` : `${hours.toFixed(1).replace('.', ',')}h`;
}

export function computeShiftMinutes(startTime: string, endTime: string): number {
  const start = parseTimeToMinutes(startTime);
  let end = parseTimeToMinutes(endTime);
  if (end <= start) end += 24 * 60;
  return end - start;
}

export function computeBreakMinutes(breakStart: string, breakEnd: string): number {
  if (!breakStart || !breakEnd) return 0;
  const start = parseTimeToMinutes(breakStart);
  let end = parseTimeToMinutes(breakEnd);
  if (end <= start) end += 24 * 60;
  return end - start;
}

export function computeRecommendedBreakMinutes(startTime: string, endTime: string): number {
  const totalMinutes = computeShiftMinutes(startTime, endTime);
  if (totalMinutes > 480) return 60; // Acima de 8h (ex.: 10h): 60 min (1h)
  if (totalMinutes > 360) return 30; // Acima de 6h até 8h (ex.: 6h30 em 24/12): 30 min
  if (totalMinutes > 240) return 15; // Entre 4h e 6h (ex.: 5h30 em 31/12): 15 min
  return 0; // Até 4h: sem pausa obrigatória
}

export function formatMinutesAsDuration(totalMinutes: number): string {
  const safe = Math.max(0, Math.round(totalMinutes));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  if (h === 0) return `${m} min`;
  if (m === 0) return `${h}h`;
  return `${h}h${String(m).padStart(2, '0')}`;
}

export function formatBreakRuleLabel(shiftMinutes: number): string {
  if (shiftMinutes > 480) return 'Pausa de 60 min (jornada acima de 8h)';
  if (shiftMinutes > 360) return 'Pausa de 30 min (jornada de 6h a 8h · 6h líquido)';
  if (shiftMinutes > 240) return 'Pausa de 15 min (jornada de 4h a 6h)';
  return 'Sem pausa obrigatória (jornada até 4h)';
}

export function formatBrl(value: number): string {
  return value.toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function formatDayShortHeader(dateIso: string): { dayNum: string; monthAbbr: string } {
  const parts = dateIso.split('-');
  if (parts.length !== 3) return { dayNum: '--', monthAbbr: '---' };
  const months = ['JAN', 'FEV', 'MAR', 'ABR', 'MAI', 'JUN', 'JUL', 'AGO', 'SET', 'OUT', 'NOV', 'DEZ'];
  const monthIdx = Math.max(0, Math.min(11, Number(parts[1]) - 1));
  return {
    dayNum: parts[2],
    monthAbbr: months[monthIdx],
  };
}

export function formatWeekdayShort(weekday: string): string {
  return weekday.replace(/-feira$/i, '');
}

export function getInitials(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return '?';
  return trimmed.charAt(0).toUpperCase();
}

export const SUBSECTOR_COLOR_PRESETS = [
  '#C2416C',
  '#7E3B8A',
  '#C26B4A',
  '#B8860B',
  '#B8326A',
  '#D6336C',
  '#2E7D6B',
  '#2F5D8C',
];

export const AVATAR_COLOR_PRESETS = [
  '#9E3163',
  '#B5446E',
  '#7D3C7A',
  '#B0603F',
  '#A67B17',
  '#8C2B54',
  '#6E3562',
  '#4A5568',
];
