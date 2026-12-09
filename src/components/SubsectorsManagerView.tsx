import { Pencil, Plus, Trash2 } from 'lucide-react';
import type { Shift, Subsector } from '../types/schedule';

interface SubsectorsManagerViewProps {
  subsectors: Subsector[];
  shifts: Shift[];
  onAddSubsector: () => void;
  onEditSubsector: (subsector: Subsector) => void;
  onDeleteSubsector: (subsector: Subsector) => void;
}

const POLICY_LABELS: Record<Subsector['shiftPolicy'], string> = {
  all_day: 'Funcionamento integral',
  morning_only: 'Turno da manhã',
  custom: 'Horário personalizado',
};

export function SubsectorsManagerView({
  subsectors,
  shifts,
  onAddSubsector,
  onEditSubsector,
  onDeleteSubsector,
}: SubsectorsManagerViewProps) {
  return (
    <section aria-label="Gestão de subsetores" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-[#1F151A]">Subsetores</h2>
          <p className="text-xs text-[#6B5460] mt-0.5">
            Adicione novos subsetores, ajuste cores identificadoras e regras de turno.
          </p>
        </div>
        <button
          type="button"
          onClick={onAddSubsector}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#8E2955] hover:bg-[#7C224A] rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          Incluir subsetor
        </button>
      </div>

      {subsectors.length === 0 ? (
        <div className="bg-white border border-[#ECE0E6] rounded-xl p-10 text-center">
          <p className="text-sm font-medium text-[#1F151A]">Nenhum subsetor cadastrado.</p>
          <button
            type="button"
            onClick={onAddSubsector}
            className="mt-4 px-4 py-2 text-xs font-medium text-white bg-[#8E2955] rounded-lg"
          >
            Adicionar primeiro subsetor
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {subsectors.map((sub) => {
            const count = shifts.filter((sh) => sh.subsectorId === sub.id).length;
            return (
              <article
                key={sub.id}
                className="bg-white border border-[#ECE0E6] rounded-xl p-5 flex flex-col justify-between gap-4"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <span
                        className="w-3 h-3 rounded-[4px] mt-1 shrink-0"
                        style={{ backgroundColor: sub.color }}
                        aria-hidden="true"
                      />
                      <div className="min-w-0">
                        <h3 className="text-sm font-semibold text-[#1F151A] leading-snug">
                          {sub.name}
                        </h3>
                        <p className="text-xs text-[#8E2955] mt-0.5">
                          {POLICY_LABELS[sub.shiftPolicy]}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => onEditSubsector(sub)}
                        aria-label={`Editar ${sub.name}`}
                        className="p-1.5 text-[#6B5460] hover:text-[#8E2955] hover:bg-[#FAF1F5] rounded transition-colors"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteSubsector(sub)}
                        aria-label={`Remover ${sub.name}`}
                        className="p-1.5 text-[#6B5460] hover:text-[#DC2626] hover:bg-[#FEF2F2] rounded transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {sub.description && (
                    <p className="mt-3 text-xs text-[#6B5460] leading-relaxed">
                      {sub.description}
                    </p>
                  )}
                </div>

                <div className="pt-3 border-t border-[#F3EAEF] flex items-center justify-between text-xs text-[#6B5460]">
                  <span>Ordem #{sub.order}</span>
                  <span className="font-mono tabular-nums font-semibold text-[#1F151A]">
                    {count} {count === 1 ? 'plantão' : 'plantões'}
                  </span>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
