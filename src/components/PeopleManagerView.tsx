import { MessageCircle, Pencil, Plus, Trash2 } from 'lucide-react';
import {
  buildWhatsappUrl,
  computeShiftHours,
  ESCALA_FACIL_URL,
  formatBrl,
  formatHoursLabel,
  getInitials,
  type Person,
  type ScheduleDay,
  type Shift,
  type Subsector,
} from '../types/schedule';

interface PeopleManagerViewProps {
  people: Person[];
  shifts: Shift[];
  days: ScheduleDay[];
  subsectors: Subsector[];
  searchQuery: string;
  onAddPerson: () => void;
  onEditPerson: (person: Person) => void;
  onDeletePerson: (person: Person) => void;
  onEditShift: (shift: Shift) => void;
  onAddShiftForPerson: (personId: string) => void;
}

export function PeopleManagerView({
  people,
  shifts,
  days,
  subsectors,
  searchQuery,
  onAddPerson,
  onEditPerson,
  onDeletePerson,
  onEditShift,
  onAddShiftForPerson,
}: PeopleManagerViewProps) {
  const dayMap = new Map(days.map((d) => [d.id, d]));
  const subsectorMap = new Map(subsectors.map((s) => [s.id, s]));
  const q = searchQuery.trim().toLowerCase();

  const filteredPeople = q
    ? people.filter(
        (p) =>
          p.fullName.toLowerCase().includes(q) ||
          p.shortName.toLowerCase().includes(q) ||
          p.role.toLowerCase().includes(q)
      )
    : people;

  return (
    <section aria-label="Gestão de colaboradoras" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-[#1F151A]">Colaboradoras</h2>
          <p className="text-xs text-[#6B5460] mt-0.5">
            Inclua novas pessoas na equipe, edite nomes ou acompanhe a carga de plantões e valores.
          </p>
        </div>
        <button
          type="button"
          onClick={onAddPerson}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#8E2955] hover:bg-[#7C224A] rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          Incluir colaboradora
        </button>
      </div>

      {filteredPeople.length === 0 ? (
        <div className="bg-white border border-[#ECE0E6] rounded-xl p-10 text-center">
          <p className="text-sm font-medium text-[#1F151A]">
            {people.length === 0
              ? 'Nenhuma colaboradora cadastrada.'
              : 'Nenhuma colaboradora encontrada para essa busca.'}
          </p>
          {people.length === 0 && (
            <button
              type="button"
              onClick={onAddPerson}
              className="mt-4 px-4 py-2 text-xs font-medium text-white bg-[#8E2955] rounded-lg"
            >
              Adicionar primeira colaboradora
            </button>
          )}
        </div>
      ) : (
        <div className="bg-white border border-[#ECE0E6] rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left min-w-[780px]">
              <thead>
                <tr className="border-b border-[#EFE4EA] bg-[#FCF8FA] text-xs font-semibold text-[#6B5460]">
                  <th className="py-3 px-4">Colaboradora</th>
                  <th className="py-3 px-4">Nome na grade</th>
                  <th className="py-3 px-4">Plantões atribuídos</th>
                  <th className="py-3 px-4 text-right">Horas</th>
                  <th className="py-3 px-4 text-right">Total (R$)</th>
                  <th className="py-3 px-4 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F3EAEF]">
                {filteredPeople.map((person) => {
                  const personShifts = shifts
                    .filter((sh) => sh.personId === person.id)
                    .sort((a, b) => {
                      const dA = dayMap.get(a.dayId)?.order ?? 0;
                      const dB = dayMap.get(b.dayId)?.order ?? 0;
                      return dA - dB || a.startTime.localeCompare(b.startTime);
                    });

                  const totalHours = personShifts.reduce(
                    (acc, sh) => acc + computeShiftHours(sh.startTime, sh.endTime),
                    0
                  );
                  const totalValue = personShifts.reduce((acc, sh) => acc + sh.shiftValue, 0);

                  return (
                    <tr key={person.id} className="hover:bg-[#FDF9FB] transition-colors align-top">
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-3">
                          <div
                            className="w-8 h-8 rounded-full text-white text-xs font-semibold flex items-center justify-center shrink-0"
                            style={{ backgroundColor: person.avatarColor }}
                          >
                            {getInitials(person.fullName)}
                          </div>
                          <div>
                            <div className="text-sm font-semibold text-[#1F151A]">
                              {person.fullName}
                            </div>
                            <div className="text-xs text-[#6B5460]">
                              {person.role || 'Equipe de atendimento'}
                              {person.whatsapp ? (
                                <span className="font-mono tabular-nums"> · {person.whatsapp}</span>
                              ) : null}
                              {!person.active && ' · Inativa'}
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="py-3.5 px-4 text-xs font-medium text-[#3A2831]">
                        {person.shortName}
                      </td>

                      <td className="py-3.5 px-4">
                        {personShifts.length === 0 ? (
                          <span className="text-xs text-[#8A717E]">Sem plantões ainda</span>
                        ) : (
                          <div className="flex flex-wrap gap-1.5">
                            {personShifts.map((sh) => {
                              const d = dayMap.get(sh.dayId);
                              const sub = subsectorMap.get(sh.subsectorId);
                              return (
                                <button
                                  key={sh.id}
                                  type="button"
                                  onClick={() => onEditShift(sh)}
                                  title={`${d?.dayLabel ?? ''} · ${sub?.name ?? ''} (${sh.startTime}–${sh.endTime})`}
                                  className="px-2 py-0.5 text-[11px] rounded border border-[#E8D9E1] bg-[#FAF5F7] hover:border-[#8E2955] text-[#3A2831] transition-colors whitespace-nowrap"
                                >
                                  <span className="font-mono tabular-nums font-medium">
                                    {d?.dayLabel ?? '--'}
                                  </span>{' '}
                                  · {sub?.name.split(' ')[0] ?? ''}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </td>

                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-xs text-[#3A2831] whitespace-nowrap">
                        {formatHoursLabel(totalHours)} ({personShifts.length})
                      </td>

                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-xs font-semibold text-[#7C224A] whitespace-nowrap">
                        {formatBrl(totalValue)}
                      </td>

                      <td className="py-3.5 px-4 text-right">
                        <div className="inline-flex items-center justify-end gap-1">
                          <a
                            href={buildWhatsappUrl(
                              person.whatsapp,
                              `Oi ${person.shortName}! Confira seus plantões (${personShifts.length}) e valor de diárias (${formatBrl(totalValue)}). Escala Fácil: ${ESCALA_FACIL_URL}`
                            )}
                            target="_blank"
                            rel="noopener noreferrer"
                            title="Enviar escala no WhatsApp"
                            aria-label={`Enviar WhatsApp para ${person.fullName}`}
                            className="p-1.5 text-[#0B7A53] hover:bg-[#EAF6F0] rounded transition-colors"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                          </a>
                          <button
                            type="button"
                            onClick={() => onAddShiftForPerson(person.id)}
                            className="px-2.5 py-1 text-xs font-medium text-[#8E2955] hover:bg-[#F7ECF1] rounded transition-colors whitespace-nowrap"
                          >
                            + Plantão
                          </button>
                          <button
                            type="button"
                            onClick={() => onEditPerson(person)}
                            aria-label={`Editar ${person.fullName}`}
                            className="p-1.5 text-[#6B5460] hover:text-[#8E2955] hover:bg-[#FAF1F5] rounded transition-colors"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeletePerson(person)}
                            aria-label={`Remover ${person.fullName}`}
                            className="p-1.5 text-[#6B5460] hover:text-[#DC2626] hover:bg-[#FEF2F2] rounded transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
