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

export interface ScheduleWorkspace {
  meta: ScheduleMeta;
  days: ScheduleDay[];
  subsectors: Subsector[];
  people: Person[];
  shifts: Shift[];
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
