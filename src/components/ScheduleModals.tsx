import {
  AlertTriangle,
  Check,
  Copy,
  FileDown,
  MessageCircle,
  Printer,
  Trash2,
  UserX,
  X,
} from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import {
  computeWeeklyNfBreakdown,
  downloadNfPdf,
  shareNfPdfViaWhatsApp,
} from '../lib/nfPdf';
import {
  AVATAR_COLOR_PRESETS,
  computeBreakMinutes,
  computeRecommendedBreakMinutes,
  computeShiftMinutes,
  createSafeId,
  formatBreakRuleLabel,
  formatBrl,
  formatMinutesAsDuration,
  parseTimeToMinutes,
  SUBSECTOR_COLOR_PRESETS,
  type ChangeLogEntry,
  type ChangeLogType,
  type ClosingReport,
  type Goal,
  type NfStatus,
  type Person,
  type ScheduleDay,
  type ScheduleMeta,
  type Shift,
  type ShiftPolicy,
  type SplitDirection,
  type Subsector,
} from '../types/schedule';

function ModalShell({
  title,
  subtitle,
  onClose,
  children,
}: {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
}) {
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg bg-white border border-[#E8D9E1] rounded-2xl shadow-xl overflow-hidden my-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-[#EFE4EA] flex items-start justify-between gap-4 bg-[#FCF8FA]">
          <div>
            <h3 className="text-base font-semibold text-[#1F151A]">{title}</h3>
            {subtitle && <p className="text-xs text-[#6B5460] mt-0.5">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar janela"
            className="p-1.5 rounded-lg text-[#6B5460] hover:text-[#1F151A] hover:bg-[#EFE4EA]/60 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-6">{children}</div>
      </div>
    </div>
  );
}

const INPUT_CLASS =
  'w-full px-3 py-2 text-sm text-[#1F151A] bg-white border border-[#DFCED7] rounded-lg focus:outline-none focus:border-[#8E2955] focus:ring-2 focus:ring-[#8E2955]/15';

// 1. SHIFT MODAL
export function ShiftModal({
  initialShift,
  defaultDayId,
  defaultSubsectorId,
  defaultPersonId,
  defaultShiftValue,
  days,
  subsectors,
  people,
  existingShifts,
  onSave,
  onDelete,
  onQuickAddPerson,
  onClose,
}: {
  initialShift?: Shift | null;
  defaultDayId?: string;
  defaultSubsectorId?: string;
  defaultPersonId?: string;
  defaultShiftValue: number;
  days: ScheduleDay[];
  subsectors: Subsector[];
  people: Person[];
  existingShifts: Shift[];
  onSave: (shift: Shift) => Promise<void> | void;
  onDelete?: (shift: Shift, options?: { isDropout?: boolean; reason?: string }) => Promise<void> | void;
  onQuickAddPerson: () => void;
  onClose: () => void;
}) {
  const [dayId, setDayId] = useState(initialShift?.dayId || defaultDayId || days[0]?.id || '');
  const [subsectorId, setSubsectorId] = useState(
    initialShift?.subsectorId || defaultSubsectorId || subsectors[0]?.id || ''
  );
  const [personId, setPersonId] = useState(
    initialShift?.personId || defaultPersonId || people[0]?.id || ''
  );
  const [startTime, setStartTime] = useState(initialShift?.startTime || '08:00');
  const [endTime, setEndTime] = useState(initialShift?.endTime || '18:00');
  const [hasBreak, setHasBreak] = useState(
    initialShift ? Boolean(initialShift.breakStart && initialShift.breakEnd) : true
  );
  const [breakStart, setBreakStart] = useState(initialShift?.breakStart || '12:30');
  const [breakEnd, setBreakEnd] = useState(initialShift?.breakEnd || '13:30');
  const [breakMinutes, setBreakMinutes] = useState(initialShift?.breakMinutes ?? 60);
  const [isPaidBreak, setIsPaidBreak] = useState(initialShift?.isPaidBreak ?? true);
  const [shiftValue, setShiftValue] = useState(initialShift?.shiftValue ?? defaultShiftValue);
  const [isSplitShift, setIsSplitShift] = useState(initialShift?.isSplitShift ?? false);
  const [splitDirection, setSplitDirection] = useState<SplitDirection>(
    initialShift?.splitDirection ?? 'after'
  );
  const [splitNote, setSplitNote] = useState(initialShift?.splitNote ?? '');
  const [saving, setSaving] = useState(false);

  const sameDayOtherShifts = existingShifts.filter(
    (s) => s.dayId === dayId && s.personId === personId && s.id !== initialShift?.id
  );

  const totalMinutes = computeShiftMinutes(startTime, endTime);
  const recommendedBreakMinutes = computeRecommendedBreakMinutes(startTime, endTime);

  const formatMinutesToClock = (mins: number) => {
    const normalized = ((Math.round(mins) % 1440) + 1440) % 1440;
    const h = Math.floor(normalized / 60);
    const m = normalized % 60;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  };

  const applyRecommendedBreak = () => {
    if (recommendedBreakMinutes <= 0) {
      setHasBreak(false);
      setBreakMinutes(0);
      return;
    }
    const startMin = parseTimeToMinutes(startTime);
    const midMin = startMin + Math.floor((totalMinutes - recommendedBreakMinutes) / 2);
    const roundedStart = Math.round(midMin / 15) * 15;
    setHasBreak(true);
    setBreakStart(formatMinutesToClock(roundedStart));
    setBreakEnd(formatMinutesToClock(roundedStart + recommendedBreakMinutes));
    setBreakMinutes(recommendedBreakMinutes);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dayId || !subsectorId || !personId) return;
    setSaving(true);
    try {
      await onSave({
        id: initialShift?.id || createSafeId('shift'),
        dayId,
        subsectorId,
        personId,
        startTime,
        endTime,
        breakStart: hasBreak ? breakStart : '',
        breakEnd: hasBreak ? breakEnd : '',
        breakMinutes: hasBreak ? Number(breakMinutes) || 0 : 0,
        isPaidBreak,
        shiftValue: Number(shiftValue) || 0,
        isSplitShift,
        splitDirection: isSplitShift ? (splitDirection === 'none' ? 'after' : splitDirection) : 'none',
        splitNote: isSplitShift ? splitNote.trim() : '',
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalShell
      title={initialShift ? 'Editar plantão' : 'Incluir plantão'}
      subtitle="Defina dia, subsetor, colaboradora, horário e valor do plantão."
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label className="block text-xs font-medium text-[#5A3D4B] mb-1">Dia</label>
            <select
              value={dayId}
              onChange={(e) => setDayId(e.target.value)}
              className={INPUT_CLASS}
              required
            >
              {days.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.dayLabel} · {d.weekday} {d.holidayTag ? `(${d.holidayTag})` : ''}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#5A3D4B] mb-1">Subsetor</label>
            <select
              value={subsectorId}
              onChange={(e) => setSubsectorId(e.target.value)}
              className={INPUT_CLASS}
              required
            >
              {subsectors.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="text-xs font-medium text-[#5A3D4B]">Colaboradora</label>
            <button
              type="button"
              onClick={onQuickAddPerson}
              className="text-xs font-medium text-[#8E2955] hover:underline"
            >
              + Nova colaboradora
            </button>
          </div>
          <select
            value={personId}
            onChange={(e) => setPersonId(e.target.value)}
            className={INPUT_CLASS}
            required
          >
            {people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.fullName} ({p.shortName})
              </option>
            ))}
          </select>
        </div>

        {sameDayOtherShifts.length > 0 && (
          <div className="flex items-start gap-2.5 p-3 rounded-lg bg-[#FEF9EC] border border-[#F3DFA8] text-xs text-[#7A5409]">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              Esta colaboradora já possui {sameDayOtherShifts.length} outro(s) plantão(ões) neste
              dia ({sameDayOtherShifts.map((s) => `${s.startTime}–${s.endTime}`).join(', ')}). Se
              for turno dividido entre dois subsetores, marque a opção abaixo.
            </span>
          </div>
        )}

        <div className="grid grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-medium text-[#5A3D4B] mb-1">Entrada</label>
            <input
              type="time"
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
              className={`${INPUT_CLASS} font-mono tabular-nums`}
              required
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#5A3D4B] mb-1">Saída</label>
            <input
              type="time"
              value={endTime}
              onChange={(e) => setEndTime(e.target.value)}
              className={`${INPUT_CLASS} font-mono tabular-nums`}
              required
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#5A3D4B] mb-1">Duração</label>
            <div className="px-3 py-2 text-sm font-mono tabular-nums font-semibold text-[#7C224A] bg-[#FAF5F7] border border-[#EFE4EA] rounded-lg">
              {formatMinutesAsDuration(totalMinutes)}
            </div>
          </div>
        </div>

        <div className="p-3.5 rounded-xl border border-[#EFE4EA] bg-[#FCF8FA] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-[#0B7A53] font-medium">
              {formatBreakRuleLabel(totalMinutes)}
            </span>
            <button
              type="button"
              onClick={applyRecommendedBreak}
              className="text-xs font-semibold text-[#8E2955] hover:underline whitespace-nowrap"
            >
              Aplicar {recommendedBreakMinutes > 0 ? `${recommendedBreakMinutes} min` : 'sem pausa'}
            </button>
          </div>

          <div className="flex items-center justify-between">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-[#1F151A] cursor-pointer">
              <input
                type="checkbox"
                checked={hasBreak}
                onChange={(e) => setHasBreak(e.target.checked)}
                className="accent-[#8E2955] rounded"
              />
              Incluir horário de pausa
            </label>
            {hasBreak && (
              <label className="inline-flex items-center gap-1.5 text-xs text-[#6B5460] cursor-pointer">
                <input
                  type="checkbox"
                  checked={isPaidBreak}
                  onChange={(e) => setIsPaidBreak(e.target.checked)}
                  className="accent-[#8E2955] rounded"
                />
                Pausa remunerada
              </label>
            )}
          </div>

          {hasBreak && (
            <>
              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-[11px] text-[#6B5460] mb-1">Início pausa</label>
                  <input
                    type="time"
                    value={breakStart}
                    onChange={(e) => {
                      const nextStart = e.target.value;
                      setBreakStart(nextStart);
                      if (nextStart && breakEnd) {
                        setBreakMinutes(computeBreakMinutes(nextStart, breakEnd));
                      }
                    }}
                    className={`${INPUT_CLASS} font-mono tabular-nums text-xs`}
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[#6B5460] mb-1">Fim pausa</label>
                  <input
                    type="time"
                    value={breakEnd}
                    onChange={(e) => {
                      const nextEnd = e.target.value;
                      setBreakEnd(nextEnd);
                      if (breakStart && nextEnd) {
                        setBreakMinutes(computeBreakMinutes(breakStart, nextEnd));
                      }
                    }}
                    className={`${INPUT_CLASS} font-mono tabular-nums text-xs`}
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[#6B5460] mb-1">Minutos</label>
                  <input
                    type="number"
                    min={0}
                    max={240}
                    value={breakMinutes}
                    onChange={(e) => setBreakMinutes(Number(e.target.value))}
                    className={`${INPUT_CLASS} font-mono tabular-nums text-xs`}
                  />
                </div>
              </div>
              <p className="text-[11px] text-[#6B5460] font-mono tabular-nums">
                Tempo líquido trabalhado: {formatMinutesAsDuration(totalMinutes - (Number(breakMinutes) || 0))}
              </p>
            </>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 items-end">
          <div>
            <label className="block text-xs font-medium text-[#5A3D4B] mb-1">
              Valor do plantão (R$)
            </label>
            <input
              type="number"
              min={0}
              step="0.01"
              value={shiftValue}
              onChange={(e) => setShiftValue(Number(e.target.value))}
              className={`${INPUT_CLASS} font-mono tabular-nums`}
              required
            />
          </div>

          <label className="inline-flex items-center gap-2 py-2.5 text-xs font-medium text-[#1F151A] cursor-pointer">
            <input
              type="checkbox"
              checked={isSplitShift}
              onChange={(e) => {
                const checked = e.target.checked;
                setIsSplitShift(checked);
                if (checked && shiftValue === defaultShiftValue) {
                  setShiftValue(defaultShiftValue / 2);
                }
              }}
              className="accent-[#8E2955] rounded"
            />
            Turno dividido entre dois subsetores (*)
          </label>
        </div>

        {isSplitShift && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3 rounded-xl border border-[#F3DFA8] bg-[#FEF9EC]">
            <div>
              <label className="block text-[11px] font-medium text-[#7A5409] mb-1">Ordem</label>
              <select
                value={splitDirection === 'none' ? 'after' : splitDirection}
                onChange={(e) => setSplitDirection(e.target.value as SplitDirection)}
                className={INPUT_CLASS}
              >
                <option value="after">Depois</option>
                <option value="before">Antes</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-medium text-[#7A5409] mb-1">
                Observação (ex: Confirmação às 13:00)
              </label>
              <input
                type="text"
                maxLength={120}
                value={splitNote}
                onChange={(e) => setSplitNote(e.target.value)}
                placeholder="Ex: Sup. Médicos até 13:00"
                className={INPUT_CLASS}
              />
            </div>
          </div>
        )}

        <div className="pt-3 border-t border-[#EFE4EA] flex flex-wrap items-center justify-between gap-2">
          {initialShift && onDelete ? (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={async () => {
                  await onDelete(initialShift, { isDropout: true });
                  onClose();
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#B45309] bg-[#FEF3C7]/70 hover:bg-[#FEF3C7] rounded-lg transition-colors"
              >
                <UserX className="w-3.5 h-3.5" />
                Desistência
              </button>
              <button
                type="button"
                onClick={async () => {
                  await onDelete(initialShift);
                  onClose();
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-2 text-xs font-medium text-[#DC2626] hover:bg-[#FEF2F2] rounded-lg transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Excluir
              </button>
            </div>
          ) : (
            <span />
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-[#5A3D4B] hover:bg-[#FAF1F5] rounded-lg transition-colors"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-medium text-white bg-[#8E2955] hover:bg-[#7C224A] disabled:opacity-60 rounded-lg transition-colors"
            >
              {saving ? 'Salvando...' : initialShift ? 'Salvar alterações' : 'Adicionar plantão'}
            </button>
          </div>
        </div>
      </form>
    </ModalShell>
  );
}

// 2. DAY MODAL
const WEEKDAYS_PT = [
  'Domingo',
  'Segunda-feira',
  'Terça-feira',
  'Quarta-feira',
  'Quinta-feira',
  'Sexta-feira',
  'Sábado',
];

function deriveFromIso(iso: string) {
  const parts = iso.split('-');
  if (parts.length !== 3) return { dayLabel: '', weekday: '' };
  const dateObj = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  return {
    dayLabel: `${parts[2]}/${parts[1]}`,
    weekday: WEEKDAYS_PT[dateObj.getDay()] ?? 'Dia útil',
  };
}

export function DayModal({
  initialDay,
  nextOrder,
  onSave,
  onDelete,
  onClose,
}: {
  initialDay?: ScheduleDay | null;
  nextOrder: number;
  onSave: (day: ScheduleDay) => Promise<void> | void;
  onDelete?: (day: ScheduleDay) => Promise<void> | void;
  onClose: () => void;
}) {
  const [dateIso, setDateIso] = useState(initialDay?.dateIso || '2027-01-04');
  const [dayLabel, setDayLabel] = useState(initialDay?.dayLabel || '04/01');
  const [weekday, setWeekday] = useState(initialDay?.weekday || 'Segunda-feira');
  const [holidayTag, setHolidayTag] = useState(initialDay?.holidayTag || '');
  const [openTime, setOpenTime] = useState(initialDay?.openTime || '08:00');
  const [closeTime, setCloseTime] = useState(initialDay?.closeTime || '20:00');
  const [notes, setNotes] = useState(initialDay?.notes || 'Pausa remunerada de 60 min');
  const [saving, setSaving] = useState(false);

  const handleDateChange = (newIso: string) => {
    setDateIso(newIso);
    const derived = deriveFromIso(newIso);
    if (derived.dayLabel) setDayLabel(derived.dayLabel);
    if (derived.weekday) setWeekday(derived.weekday);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSave({
        id: initialDay?.id || createSafeId('day'),
        dateIso,
        dayLabel: dayLabel.trim(),
        weekday: weekday.trim(),
        holidayTag: holidayTag.trim(),
        openTime,
        closeTime,
        notes: notes.trim(),
        order: initialDay?.order ?? nextOrder,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalShell
      title={initialDay ? `Editar dia ${initialDay.dayLabel}` : 'Incluir dia na escala'}
      subtitle="Configure a data, rótulo de feriado e horário de funcionamento."
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label className="block text-xs font-medium text-[#5A3D4B] mb-1">Data</label>
            <input
              type="date"
              value={dateIso}
              onChange={(e) => handleDateChange(e.target.value)}
              className={`${INPUT_CLASS} font-mono tabular-nums`}
              required
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#5A3D4B] mb-1">Rótulo (DD/MM)</label>
            <input
              type="text"
              maxLength={20}
              value={dayLabel}
              onChange={(e) => setDayLabel(e.target.value)}
              className={`${INPUT_CLASS} font-mono tabular-nums`}
              required
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label className="block text-xs font-medium text-[#5A3D4B] mb-1">Dia da semana</label>
            <input
              type="text"
              maxLength={30}
              value={weekday}
              onChange={(e) => setWeekday(e.target.value)}
              className={INPUT_CLASS}
              required
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#5A3D4B] mb-1">
              Feriado / Tag (opcional)
            </label>
            <input
              type="text"
              maxLength={40}
              value={holidayTag}
              onChange={(e) => setHolidayTag(e.target.value)}
              placeholder="Ex: Natal, Ano Novo"
              className={INPUT_CLASS}
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3.5">
          <div>
            <label className="block text-xs font-medium text-[#5A3D4B] mb-1">Abertura</label>
            <input
              type="time"
              value={openTime}
              onChange={(e) => setOpenTime(e.target.value)}
              className={`${INPUT_CLASS} font-mono tabular-nums`}
              required
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#5A3D4B] mb-1">Fechamento</label>
            <input
              type="time"
              value={closeTime}
              onChange={(e) => setCloseTime(e.target.value)}
              className={`${INPUT_CLASS} font-mono tabular-nums`}
              required
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-[#5A3D4B] mb-1">
            Observações do dia
          </label>
          <input
            type="text"
            maxLength={200}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Ex: Pausa remunerada de 60 min"
            className={INPUT_CLASS}
          />
        </div>

        <div className="pt-3 border-t border-[#EFE4EA] flex items-center justify-between gap-3">
          {initialDay && onDelete ? (
            <button
              type="button"
              onClick={async () => {
                await onDelete(initialDay);
                onClose();
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#DC2626] hover:bg-[#FEF2F2] rounded-lg transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Remover dia
            </button>
          ) : (
            <span />
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-[#5A3D4B] hover:bg-[#FAF1F5] rounded-lg"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-medium text-white bg-[#8E2955] hover:bg-[#7C224A] rounded-lg"
            >
              {saving ? 'Salvando...' : initialDay ? 'Salvar dia' : 'Adicionar dia'}
            </button>
          </div>
        </div>
      </form>
    </ModalShell>
  );
}

// 3. PERSON MODAL
export function PersonModal({
  initialPerson,
  onSave,
  onDelete,
  onClose,
}: {
  initialPerson?: Person | null;
  onSave: (person: Person) => Promise<void> | void;
  onDelete?: (person: Person) => Promise<void> | void;
  onClose: () => void;
}) {
  const [fullName, setFullName] = useState(initialPerson?.fullName || '');
  const [shortName, setShortName] = useState(initialPerson?.shortName || '');
  const [role, setRole] = useState(initialPerson?.role || '');
  const [whatsapp, setWhatsapp] = useState(initialPerson?.whatsapp || '');
  const [avatarColor, setAvatarColor] = useState(
    initialPerson?.avatarColor || AVATAR_COLOR_PRESETS[0]
  );
  const [active, setActive] = useState(initialPerson?.active ?? true);
  const [saving, setSaving] = useState(false);

  const handleFullNameChange = (val: string) => {
    setFullName(val);
    if (!initialPerson && !shortName) {
      setShortName(val.split(' ')[0] ?? '');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim()) return;
    setSaving(true);
    try {
      await onSave({
        id: initialPerson?.id || createSafeId('per'),
        fullName: fullName.trim(),
        shortName: shortName.trim() || fullName.trim().split(' ')[0],
        role: role.trim(),
        whatsapp: whatsapp.trim(),
        avatarColor,
        active,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalShell
      title={initialPerson ? 'Editar colaboradora' : 'Incluir colaboradora'}
      subtitle="Cadastre ou atualize os dados da pessoa na escala."
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-xs font-medium text-[#5A3D4B] mb-1">Nome completo</label>
          <input
            type="text"
            maxLength={100}
            value={fullName}
            onChange={(e) => handleFullNameChange(e.target.value)}
            placeholder="Ex: Maria Clara Oliveira"
            className={INPUT_CLASS}
            required
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label className="block text-xs font-medium text-[#5A3D4B] mb-1">
              Nome curto (na tabela)
            </label>
            <input
              type="text"
              maxLength={40}
              value={shortName}
              onChange={(e) => setShortName(e.target.value)}
              placeholder="Ex: Maria"
              className={INPUT_CLASS}
              required
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#5A3D4B] mb-1">
              WhatsApp (com DDD)
            </label>
            <input
              type="tel"
              maxLength={30}
              value={whatsapp}
              onChange={(e) => setWhatsapp(e.target.value)}
              placeholder="Ex: (11) 99999-9999"
              className={`${INPUT_CLASS} font-mono tabular-nums`}
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-[#5A3D4B] mb-1">
            Função / Área principal
          </label>
          <input
            type="text"
            maxLength={80}
            value={role}
            onChange={(e) => setRole(e.target.value)}
            placeholder="Ex: Auditoria, Chat geral"
            className={INPUT_CLASS}
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-[#5A3D4B] mb-1.5">Cor do avatar</label>
          <div className="flex flex-wrap items-center gap-2">
            {AVATAR_COLOR_PRESETS.map((color) => (
              <button
                key={color}
                type="button"
                onClick={() => setAvatarColor(color)}
                aria-label={`Selecionar cor ${color}`}
                className={`w-7 h-7 rounded-full transition-transform ${
                  avatarColor === color ? 'ring-2 ring-offset-2 ring-[#8E2955] scale-110' : ''
                }`}
                style={{ backgroundColor: color }}
              />
            ))}
          </div>
        </div>

        <label className="inline-flex items-center gap-2 text-xs font-medium text-[#1F151A] cursor-pointer">
          <input
            type="checkbox"
            checked={active}
            onChange={(e) => setActive(e.target.checked)}
            className="accent-[#8E2955] rounded"
          />
          Colaboradora ativa na escala
        </label>

        <div className="pt-3 border-t border-[#EFE4EA] flex items-center justify-between gap-3">
          {initialPerson && onDelete ? (
            <button
              type="button"
              onClick={async () => {
                await onDelete(initialPerson);
                onClose();
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#DC2626] hover:bg-[#FEF2F2] rounded-lg"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Remover
            </button>
          ) : (
            <span />
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-[#5A3D4B] hover:bg-[#FAF1F5] rounded-lg"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-medium text-white bg-[#8E2955] hover:bg-[#7C224A] rounded-lg"
            >
              {saving ? 'Salvando...' : initialPerson ? 'Salvar' : 'Adicionar pessoa'}
            </button>
          </div>
        </div>
      </form>
    </ModalShell>
  );
}

// 4. SUBSECTOR MODAL
export function SubsectorModal({
  initialSubsector,
  nextOrder,
  onSave,
  onDelete,
  onClose,
}: {
  initialSubsector?: Subsector | null;
  nextOrder: number;
  onSave: (sub: Subsector) => Promise<void> | void;
  onDelete?: (sub: Subsector) => Promise<void> | void;
  onClose: () => void;
}) {
  const [name, setName] = useState(initialSubsector?.name || '');
  const [color, setColor] = useState(initialSubsector?.color || SUBSECTOR_COLOR_PRESETS[0]);
  const [shiftPolicy, setShiftPolicy] = useState<ShiftPolicy>(
    initialSubsector?.shiftPolicy || 'all_day'
  );
  const [description, setDescription] = useState(initialSubsector?.description || '');
  const [order, setOrder] = useState(initialSubsector?.order ?? nextOrder);
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    try {
      await onSave({
        id: initialSubsector?.id || createSafeId('sub'),
        name: name.trim(),
        color,
        shiftPolicy,
        description: description.trim(),
        order: Number(order) || 0,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalShell
      title={initialSubsector ? 'Editar subsetor' : 'Incluir subsetor'}
      subtitle="Defina o nome, cor de identificação e política de turnos."
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-xs font-medium text-[#5A3D4B] mb-1">Nome do subsetor</label>
          <input
            type="text"
            maxLength={80}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Ex: Triagem Pós-Consulta"
            className={INPUT_CLASS}
            required
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label className="block text-xs font-medium text-[#5A3D4B] mb-1">
              Regra de funcionamento
            </label>
            <select
              value={shiftPolicy}
              onChange={(e) => setShiftPolicy(e.target.value as ShiftPolicy)}
              className={INPUT_CLASS}
            >
              <option value="all_day">Funcionamento integral</option>
              <option value="morning_only">Só turno da manhã</option>
              <option value="custom">Horário personalizado</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-[#5A3D4B] mb-1">Ordem na tabela</label>
            <input
              type="number"
              min={1}
              max={999}
              value={order}
              onChange={(e) => setOrder(Number(e.target.value))}
              className={`${INPUT_CLASS} font-mono tabular-nums`}
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-[#5A3D4B] mb-1.5">
            Cor identificadora
          </label>
          <div className="flex flex-wrap items-center gap-2">
            {SUBSECTOR_COLOR_PRESETS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setColor(c)}
                aria-label={`Selecionar cor ${c}`}
                className={`w-7 h-7 rounded-md transition-transform ${
                  color === c ? 'ring-2 ring-offset-2 ring-[#8E2955] scale-110' : ''
                }`}
                style={{ backgroundColor: c }}
              />
            ))}
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-[#5A3D4B] mb-1">Descrição</label>
          <textarea
            rows={2}
            maxLength={200}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Observações sobre o atendimento neste subsetor"
            className={INPUT_CLASS}
          />
        </div>

        <div className="pt-3 border-t border-[#EFE4EA] flex items-center justify-between gap-3">
          {initialSubsector && onDelete ? (
            <button
              type="button"
              onClick={async () => {
                await onDelete(initialSubsector);
                onClose();
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#DC2626] hover:bg-[#FEF2F2] rounded-lg"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Remover
            </button>
          ) : (
            <span />
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-[#5A3D4B] hover:bg-[#FAF1F5] rounded-lg"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-medium text-white bg-[#8E2955] hover:bg-[#7C224A] rounded-lg"
            >
              {saving ? 'Salvando...' : initialSubsector ? 'Salvar' : 'Adicionar subsetor'}
            </button>
          </div>
        </div>
      </form>
    </ModalShell>
  );
}

// 5. SCHEDULE META MODAL
export function ScheduleMetaModal({
  meta,
  onSave,
  onClose,
}: {
  meta: ScheduleMeta;
  onSave: (updates: Partial<ScheduleMeta>) => Promise<void> | void;
  onClose: () => void;
}) {
  const [brandName, setBrandName] = useState(meta.brandName);
  const [title, setTitle] = useState(meta.title);
  const [subtitle, setSubtitle] = useState(meta.subtitle);
  const [defaultShiftValue, setDefaultShiftValue] = useState(meta.defaultShiftValue);
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSave({
        brandName: brandName.trim(),
        title: title.trim(),
        subtitle: subtitle.trim(),
        defaultShiftValue: Number(defaultShiftValue) || 150,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalShell
      title="Editar informações da escala"
      subtitle="Atualize o título, período e valor padrão dos plantões."
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-xs font-medium text-[#5A3D4B] mb-1">Empresa / Equipe</label>
          <input
            type="text"
            maxLength={80}
            value={brandName}
            onChange={(e) => setBrandName(e.target.value)}
            className={INPUT_CLASS}
            required
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-[#5A3D4B] mb-1">Título da escala</label>
          <input
            type="text"
            maxLength={120}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className={INPUT_CLASS}
            required
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-[#5A3D4B] mb-1">
            Subtítulo / Período e política
          </label>
          <input
            type="text"
            maxLength={160}
            value={subtitle}
            onChange={(e) => setSubtitle(e.target.value)}
            className={INPUT_CLASS}
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-[#5A3D4B] mb-1">
            Valor padrão por plantão (R$)
          </label>
          <input
            type="number"
            min={0}
            step="0.01"
            value={defaultShiftValue}
            onChange={(e) => setDefaultShiftValue(Number(e.target.value))}
            className={`${INPUT_CLASS} font-mono tabular-nums`}
            required
          />
        </div>

        <div className="pt-3 border-t border-[#EFE4EA] flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-[#5A3D4B] hover:bg-[#FAF1F5] rounded-lg"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 text-xs font-medium text-white bg-[#8E2955] hover:bg-[#7C224A] rounded-lg"
          >
            {saving ? 'Salvando...' : 'Salvar alterações'}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

// 6. GOAL MODAL
export function GoalModal({
  initialGoal,
  defaultPersonId,
  people,
  onSave,
  onDelete,
  onClose,
}: {
  initialGoal?: Goal | null;
  defaultPersonId?: string;
  people: Person[];
  onSave: (goal: Goal) => Promise<void> | void;
  onDelete?: (goal: Goal) => Promise<void> | void;
  onClose: () => void;
}) {
  const [personId, setPersonId] = useState(
    initialGoal?.personId || defaultPersonId || people[0]?.id || ''
  );
  const [title, setTitle] = useState(initialGoal?.title || '');
  const [targetDescription, setTargetDescription] = useState(
    initialGoal?.targetDescription || ''
  );
  const [bonusValue, setBonusValue] = useState(initialGoal?.bonusValue ?? 100);
  const [competencia, setCompetencia] = useState(initialGoal?.competencia || '12/2026');
  const [achieved, setAchieved] = useState(initialGoal?.achieved ?? true);
  const [notes, setNotes] = useState(initialGoal?.notes || '');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!personId || !title.trim()) return;
    setSaving(true);
    try {
      await onSave({
        id: initialGoal?.id || createSafeId('goal'),
        personId,
        title: title.trim(),
        targetDescription: targetDescription.trim(),
        bonusValue: Math.max(0, Number(bonusValue) || 0),
        achieved,
        competencia: competencia.trim() || '12/2026',
        notes: notes.trim(),
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalShell
      title={initialGoal ? 'Editar meta / bonificação' : 'Incluir meta / bonificação'}
      subtitle="Defina a meta e o bônus que será somado às diárias na Nota Fiscal."
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-xs font-medium text-[#5A3D4B] mb-1">Colaboradora</label>
          <select
            value={personId}
            onChange={(e) => setPersonId(e.target.value)}
            className={INPUT_CLASS}
            required
          >
            {people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.fullName}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-medium text-[#5A3D4B] mb-1">Título da meta</label>
          <input
            type="text"
            maxLength={100}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Ex: Meta de SLA / Atendimentos"
            className={INPUT_CLASS}
            required
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label className="block text-xs font-medium text-[#5A3D4B] mb-1">
              Valor do bônus (R$)
            </label>
            <input
              type="number"
              min={0}
              step="0.01"
              value={bonusValue}
              onChange={(e) => setBonusValue(Number(e.target.value))}
              className={`${INPUT_CLASS} font-mono tabular-nums`}
              required
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#5A3D4B] mb-1">Competência</label>
            <input
              type="text"
              maxLength={40}
              value={competencia}
              onChange={(e) => setCompetencia(e.target.value)}
              placeholder="Ex: 12/2026"
              className={INPUT_CLASS}
              required
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-[#5A3D4B] mb-1">
            Critério / Descrição da meta
          </label>
          <input
            type="text"
            maxLength={160}
            value={targetDescription}
            onChange={(e) => setTargetDescription(e.target.value)}
            placeholder="Ex: 100% de presença nos plantões e SLA abaixo de 3 min"
            className={INPUT_CLASS}
          />
        </div>

        <label className="inline-flex items-center gap-2 text-xs font-medium text-[#1F151A] cursor-pointer">
          <input
            type="checkbox"
            checked={achieved}
            onChange={(e) => setAchieved(e.target.checked)}
            className="accent-[#8E2955] rounded"
          />
          Meta atingida (somar valor na Nota Fiscal)
        </label>

        <div>
          <label className="block text-xs font-medium text-[#5A3D4B] mb-1">Observações</label>
          <input
            type="text"
            maxLength={200}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className={INPUT_CLASS}
          />
        </div>

        <div className="pt-3 border-t border-[#EFE4EA] flex items-center justify-between gap-3">
          {initialGoal && onDelete ? (
            <button
              type="button"
              onClick={async () => {
                await onDelete(initialGoal);
                onClose();
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#DC2626] hover:bg-[#FEF2F2] rounded-lg"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Excluir
            </button>
          ) : (
            <span />
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-[#5A3D4B] hover:bg-[#FAF1F5] rounded-lg"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-medium text-white bg-[#8E2955] hover:bg-[#7C224A] rounded-lg"
            >
              {saving ? 'Salvando...' : initialGoal ? 'Salvar meta' : 'Adicionar meta'}
            </button>
          </div>
        </div>
      </form>
    </ModalShell>
  );
}

// 7. CLOSING REPORT MODAL
export function ReportModal({
  initialReport,
  onSave,
  onDelete,
  onClose,
}: {
  initialReport: ClosingReport;
  onSave: (report: ClosingReport) => Promise<void> | void;
  onDelete?: (report: ClosingReport) => Promise<void> | void;
  onClose: () => void;
}) {
  const [title, setTitle] = useState(initialReport.title);
  const [competencia, setCompetencia] = useState(initialReport.competencia);
  const [totalDiarias, setTotalDiarias] = useState(initialReport.totalDiarias);
  const [totalMetas, setTotalMetas] = useState(initialReport.totalMetas);
  const [nfStatus, setNfStatus] = useState<NfStatus>(initialReport.nfStatus);
  const [nfNumber, setNfNumber] = useState(initialReport.nfNumber);
  const [notes, setNotes] = useState(initialReport.notes);
  const [saving, setSaving] = useState(false);

  const computedTotal = Math.max(0, (Number(totalDiarias) || 0) + (Number(totalMetas) || 0));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSave({
        ...initialReport,
        title: title.trim(),
        competencia: competencia.trim(),
        totalDiarias: Math.max(0, Number(totalDiarias) || 0),
        totalMetas: Math.max(0, Number(totalMetas) || 0),
        totalNotaFiscal: computedTotal,
        nfStatus,
        nfNumber: nfNumber.trim(),
        notes: notes.trim(),
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalShell
      title="Relatório de fechamento e Nota Fiscal"
      subtitle={`${initialReport.personName} · ${initialReport.createdAtIso}`}
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-xs font-medium text-[#5A3D4B] mb-1">
            Título do relatório
          </label>
          <input
            type="text"
            maxLength={120}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className={INPUT_CLASS}
            required
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label className="block text-xs font-medium text-[#5A3D4B] mb-1">Competência</label>
            <input
              type="text"
              maxLength={60}
              value={competencia}
              onChange={(e) => setCompetencia(e.target.value)}
              className={INPUT_CLASS}
              required
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#5A3D4B] mb-1">
              Status da Nota Fiscal
            </label>
            <select
              value={nfStatus}
              onChange={(e) => setNfStatus(e.target.value as NfStatus)}
              className={INPUT_CLASS}
            >
              <option value="rascunho">Rascunho</option>
              <option value="aguardando_nf">Aguardando NF</option>
              <option value="nf_emitida">NF Emitida</option>
              <option value="paga">Paga</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-medium text-[#5A3D4B] mb-1">Diárias (R$)</label>
            <input
              type="number"
              min={0}
              step="0.01"
              value={totalDiarias}
              onChange={(e) => setTotalDiarias(Number(e.target.value))}
              className={`${INPUT_CLASS} font-mono tabular-nums`}
              required
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#5A3D4B] mb-1">Metas (R$)</label>
            <input
              type="number"
              min={0}
              step="0.01"
              value={totalMetas}
              onChange={(e) => setTotalMetas(Number(e.target.value))}
              className={`${INPUT_CLASS} font-mono tabular-nums`}
              required
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#5A3D4B] mb-1">Total NF</label>
            <div className="px-3 py-2 text-sm font-mono tabular-nums font-bold text-[#7C224A] bg-[#FAF5F7] border border-[#EFE4EA] rounded-lg">
              {formatBrl(computedTotal)}
            </div>
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-[#5A3D4B] mb-1">
            Número da Nota Fiscal (opcional)
          </label>
          <input
            type="text"
            maxLength={40}
            value={nfNumber}
            onChange={(e) => setNfNumber(e.target.value)}
            placeholder="Ex: NFS-e 000482"
            className={`${INPUT_CLASS} font-mono tabular-nums`}
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-[#5A3D4B] mb-1">
            Observações / Discriminação
          </label>
          <textarea
            rows={2}
            maxLength={300}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className={INPUT_CLASS}
          />
        </div>

        <div className="pt-3 border-t border-[#EFE4EA] flex items-center justify-between gap-3">
          {onDelete ? (
            <button
              type="button"
              onClick={async () => {
                await onDelete(initialReport);
                onClose();
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#DC2626] hover:bg-[#FEF2F2] rounded-lg"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Excluir
            </button>
          ) : (
            <span />
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-[#5A3D4B] hover:bg-[#FAF1F5] rounded-lg"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-medium text-white bg-[#8E2955] hover:bg-[#7C224A] rounded-lg"
            >
              {saving ? 'Salvando...' : 'Salvar relatório'}
            </button>
          </div>
        </div>
      </form>
    </ModalShell>
  );
}

// 8. NF PREVIEW MODAL (Emerald NF Slip matching Stephanye_Mary_Noronha PDF)
export function NfPreviewModal({
  personId,
  report,
  brandName,
  scheduleTitle,
  people,
  days,
  subsectors,
  shifts,
  goals,
  onSaveAsReport,
  onClose,
}: {
  personId: string | 'ALL';
  report?: ClosingReport;
  brandName: string;
  scheduleTitle: string;
  people: Person[];
  days: ScheduleDay[];
  subsectors: Subsector[];
  shifts: Shift[];
  goals: Goal[];
  onSaveAsReport?: (preset: Omit<ClosingReport, 'id'>) => void;
  onClose: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const [pdfNotice, setPdfNotice] = useState<string | null>(null);

  const person = personId !== 'ALL' ? people.find((p) => p.id === personId) : undefined;
  const breakdown = computeWeeklyNfBreakdown({
    personId,
    report,
    brandName,
    people,
    days,
    shifts,
    goals,
  });

  const scopedGoals = (
    personId === 'ALL' ? goals : goals.filter((g) => g.personId === personId)
  ).filter((g) => g.achieved);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(breakdown.whatsappMessage);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2500);
  };

  const handleDownloadPdf = () => {
    const filename = downloadNfPdf(breakdown);
    setPdfNotice(`Arquivo ${filename} baixado! Agora você pode encaminhá-lo no WhatsApp.`);
  };

  const handleForwardPdfToWhatsapp = async (e: React.MouseEvent<HTMLAnchorElement>) => {
    const testFile = new File([''], breakdown.filename, { type: 'application/pdf' });
    const canShareFile =
      typeof navigator !== 'undefined' &&
      typeof navigator.share === 'function' &&
      typeof navigator.canShare === 'function' &&
      navigator.canShare({ files: [testFile] });

    if (canShareFile) {
      e.preventDefault();
      const mode = await shareNfPdfViaWhatsApp(breakdown);
      if (mode === 'shared') {
        setPdfNotice(`PDF ${breakdown.filename} encaminhado para o WhatsApp!`);
        return;
      }
    }

    const filename = downloadNfPdf(breakdown);
    setPdfNotice(
      `PDF ${filename} baixado! Anexe o arquivo na conversa do WhatsApp que abriu.`
    );
  };

  return (
    <ModalShell
      title="Resumo para emissão de NF"
      subtitle={`${brandName} · ${scheduleTitle} (${subsectors.length} subsetores)`}
      onClose={onClose}
    >
      <div className="space-y-4">
        {/* Emerald NF Slip matching Stephanye_Mary_Noronha PDF */}
        <div className="border border-[#D5E6DD] rounded-xl overflow-hidden bg-white shadow-sm">
          <div className="bg-[#0B7A53] text-white px-5 py-4">
            <h4 className="text-lg font-bold tracking-tight">Resumo para emissão de NF</h4>
            <p className="text-xs text-white/90 mt-0.5">Período: {breakdown.periodLabel}</p>
          </div>

          <div className="p-5 space-y-5">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#5A6B63]">
                COLABORADORA
              </p>
              <p className="text-lg font-bold text-[#142B22] mt-0.5">
                {breakdown.collaboratorName}
              </p>
            </div>

            <div className="overflow-hidden">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b-2 border-[#0B7A53] text-[11px] font-semibold uppercase tracking-wider text-[#4C5E56]">
                    <th className="py-2 px-3">SEMANA</th>
                    <th className="py-2 px-3 text-right">VALOR</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E6EFEA]">
                  {breakdown.displayRows.map((row, idx) => (
                    <tr
                      key={`${row.label}-${idx}`}
                      className={idx % 2 === 0 ? 'bg-[#F4FAF7]' : 'bg-white'}
                    >
                      <td className="py-2.5 px-3 text-xs font-medium text-[#142B22]">{row.label}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-xs font-semibold text-[#142B22]">
                        {formatBrl(row.value)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="bg-[#EAF6F0] border border-[#B7DFCB] rounded-xl px-4 py-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#3B6252]">
                VALOR TOTAL PARA A NF
              </p>
              <p className="font-mono tabular-nums text-2xl font-bold text-[#0F4F38] mt-1">
                {formatBrl(breakdown.totalNf)}
              </p>
            </div>

            <p className="text-[11px] text-[#5A6B63]">
              Confira os valores. Em caso de dúvida, fale com a gestão antes de emitir a nota.
            </p>
          </div>
        </div>

        {pdfNotice && (
          <div className="px-3.5 py-2.5 rounded-lg bg-[#EAF6F0] border border-[#B7DFCB] text-xs text-[#0F4F38] font-medium">
            {pdfNotice}
          </div>
        )}

        <div className="pt-2 flex flex-wrap items-center justify-between gap-2 no-print">
          <div className="flex flex-wrap items-center gap-2">
            <a
              href={breakdown.whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={handleForwardPdfToWhatsapp}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#0B7A53] hover:bg-[#096343] rounded-lg transition-colors whitespace-nowrap"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              Encaminhar PDF para o Whats
            </a>
            <button
              type="button"
              onClick={handleDownloadPdf}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#0F4F38] bg-[#EAF6F0] border border-[#B7DFCB] hover:border-[#0B7A53] rounded-lg transition-colors whitespace-nowrap"
            >
              <FileDown className="w-3.5 h-3.5" />
              Baixar PDF
            </button>
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#5A3D4B] bg-white border border-[#E5D4DD] hover:border-[#8E2955] rounded-lg whitespace-nowrap"
            >
              {copied ? (
                <Check className="w-3.5 h-3.5 text-[#16A34A]" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              {copied ? 'Copiado!' : 'Copiar texto'}
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#5A3D4B] bg-white border border-[#E5D4DD] hover:border-[#8E2955] rounded-lg whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              Imprimir
            </button>
          </div>

          {!report && onSaveAsReport && (
            <button
              type="button"
              onClick={() => {
                onSaveAsReport({
                  title: person
                    ? `Fechamento NF · ${person.fullName}`
                    : 'Fechamento Consolidado · Escala Atual',
                  competencia: breakdown.periodLabel,
                  personId,
                  personName: person ? person.fullName : `Equipe Completa (${people.length})`,
                  shiftsCount: breakdown.shiftsCount,
                  totalHours: breakdown.totalHours,
                  totalDiarias: breakdown.totalDiarias,
                  totalMetas: breakdown.totalMetas,
                  totalNotaFiscal: breakdown.totalNf,
                  nfStatus: 'aguardando_nf',
                  nfNumber: '',
                  notes: `${breakdown.shiftsCount} plantões + ${scopedGoals.length} meta(s) atingida(s).`,
                  createdAtIso: new Date().toISOString().slice(0, 10),
                });
                onClose();
              }}
              className="px-4 py-2 text-xs font-medium text-white bg-[#8E2955] hover:bg-[#7C224A] rounded-lg whitespace-nowrap"
            >
              Salvar no histórico
            </button>
          )}
        </div>
      </div>
    </ModalShell>
  );
}

// 9. CHANGE LOG MODAL (Trocas de Função e Desistências)
export function ChangeLogModal({
  people,
  days,
  subsectors,
  defaultPersonId,
  onSave,
  onClose,
}: {
  people: Person[];
  days: ScheduleDay[];
  subsectors: Subsector[];
  defaultPersonId?: string;
  onSave: (entry: Omit<ChangeLogEntry, 'id' | 'createdAtIso'>) => Promise<void> | void;
  onClose: () => void;
}) {
  const [type, setType] = useState<ChangeLogType>('troca_funcao');
  const [personId, setPersonId] = useState(defaultPersonId || people[0]?.id || '');
  const [dayLabel, setDayLabel] = useState(days[0]?.dayLabel || '');
  const [subsectorName, setSubsectorName] = useState(subsectors[0]?.name || '');
  const [summary, setSummary] = useState('');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);

  const selectedPerson = people.find((p) => p.id === personId);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!personId || !selectedPerson) return;
    setSaving(true);
    try {
      const defaultSummary =
        type === 'desistencia'
          ? `${selectedPerson.fullName} desistiu do plantão (${dayLabel || 'escala'}${
              subsectorName ? ` · ${subsectorName}` : ''
            })`
          : type === 'troca_funcao'
            ? `${selectedPerson.fullName} trocou de função para ${subsectorName || 'outro subsetor'} (${dayLabel || 'escala'})`
            : type === 'substituicao'
              ? `Substituição registrada para ${selectedPerson.fullName} (${dayLabel || 'escala'})`
              : `${selectedPerson.fullName} teve alteração de horário (${dayLabel || 'escala'})`;

      await onSave({
        type,
        personId: selectedPerson.id,
        personName: selectedPerson.fullName,
        dayLabel: dayLabel.trim(),
        subsectorName: subsectorName.trim(),
        summary: summary.trim() || defaultSummary,
        reason: reason.trim(),
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalShell
      title="Registrar troca ou desistência"
      subtitle="A movimentação fica visível na Consulta Fácil para toda a equipe."
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label className="block text-xs font-medium text-[#5A3D4B] mb-1">
              Tipo de movimentação
            </label>
            <select
              value={type}
              onChange={(e) => setType(e.target.value as ChangeLogType)}
              className={INPUT_CLASS}
            >
              <option value="troca_funcao">Troca de função / subsetor</option>
              <option value="desistencia">Desistência</option>
              <option value="substituicao">Substituição</option>
              <option value="troca_horario">Troca de horário</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-[#5A3D4B] mb-1">Colaboradora</label>
            <select
              value={personId}
              onChange={(e) => setPersonId(e.target.value)}
              className={INPUT_CLASS}
              required
            >
              {people.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.fullName}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label className="block text-xs font-medium text-[#5A3D4B] mb-1">Dia</label>
            <select
              value={dayLabel}
              onChange={(e) => setDayLabel(e.target.value)}
              className={INPUT_CLASS}
            >
              <option value="">Geral / Sem dia específico</option>
              {days.map((d) => (
                <option key={d.id} value={d.dayLabel}>
                  {d.dayLabel} · {d.weekday}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-[#5A3D4B] mb-1">
              Função / Subsetor
            </label>
            <select
              value={subsectorName}
              onChange={(e) => setSubsectorName(e.target.value)}
              className={INPUT_CLASS}
            >
              <option value="">Selecionar subsetor</option>
              {subsectors.map((s) => (
                <option key={s.id} value={s.name}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-[#5A3D4B] mb-1">
            Descrição da alteração (opcional — preenche automaticamente se vazio)
          </label>
          <input
            type="text"
            maxLength={220}
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
            placeholder="Ex: Passou de Chat Geral para Pós-Venda no dia 26/12"
            className={INPUT_CLASS}
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-[#5A3D4B] mb-1">
            Motivo / Observação (opcional)
          </label>
          <input
            type="text"
            maxLength={200}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Ex: Imprevisto pessoal, ajuste de demanda"
            className={INPUT_CLASS}
          />
        </div>

        <div className="pt-3 border-t border-[#EFE4EA] flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-[#5A3D4B] hover:bg-[#FAF1F5] rounded-lg"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 text-xs font-medium text-white bg-[#8E2955] hover:bg-[#7C224A] rounded-lg"
          >
            {saving ? 'Registrando...' : 'Registrar movimentação'}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

