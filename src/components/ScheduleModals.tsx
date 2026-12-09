import { AlertTriangle, Trash2, X } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import {
  AVATAR_COLOR_PRESETS,
  computeShiftHours,
  createSafeId,
  formatHoursLabel,
  SUBSECTOR_COLOR_PRESETS,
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
  onDelete?: (shift: Shift) => Promise<void> | void;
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

  const hours = computeShiftHours(startTime, endTime);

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
              {formatHoursLabel(hours)}
            </div>
          </div>
        </div>

        <div className="p-3.5 rounded-xl border border-[#EFE4EA] bg-[#FCF8FA] space-y-3">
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
            <div className="grid grid-cols-3 gap-2.5">
              <div>
                <label className="block text-[11px] text-[#6B5460] mb-1">Início pausa</label>
                <input
                  type="time"
                  value={breakStart}
                  onChange={(e) => setBreakStart(e.target.value)}
                  className={`${INPUT_CLASS} font-mono tabular-nums text-xs`}
                />
              </div>
              <div>
                <label className="block text-[11px] text-[#6B5460] mb-1">Fim pausa</label>
                <input
                  type="time"
                  value={breakEnd}
                  onChange={(e) => setBreakEnd(e.target.value)}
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

        <div className="pt-3 border-t border-[#EFE4EA] flex items-center justify-between gap-3">
          {initialShift && onDelete ? (
            <button
              type="button"
              onClick={async () => {
                await onDelete(initialShift);
                onClose();
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#DC2626] hover:bg-[#FEF2F2] rounded-lg transition-colors"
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
