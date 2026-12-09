import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  Calendar,
  Download,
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
import {
  DayModal,
  PersonModal,
  ScheduleMetaModal,
  ShiftModal,
  SubsectorModal,
} from './components/ScheduleModals';
import { SubsectorsManagerView } from './components/SubsectorsManagerView';
import { buildSeedWorkspace } from './data/seedSchedule';
import { auth, signInWithGoogle, signOutUser } from './lib/firebase';
import {
  deleteDayAndShifts,
  deletePersonAndShifts,
  deleteShiftDoc,
  deleteSubsectorAndShifts,
  loadOrSeedUserSchedule,
  saveDayDoc,
  savePersonDoc,
  saveShiftDoc,
  saveSubsectorDoc,
  updateScheduleMetaDoc,
} from './services/scheduleService';
import {
  computeShiftHours,
  formatBrl,
  type Person,
  type ScheduleDay,
  type ScheduleMeta,
  type ScheduleWorkspace,
  type Shift,
  type Subsector,
} from './types/schedule';

type ActiveTab = 'overview' | 'day' | 'people' | 'subsectors';

export default function App() {
  const [workspace, setWorkspace] = useState<ScheduleWorkspace>(() => buildSeedWorkspace());
  const [activeTab, setActiveTab] = useState<ActiveTab>('overview');
  const [selectedDayId, setSelectedDayId] = useState<string>(() => SEED_DEFAULT_DAY());
  const [searchQuery, setSearchQuery] = useState('');

  // Auth & Cloud sync state
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [loadingCloud, setLoadingCloud] = useState(false);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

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

  useEffect(() => {
    if (!authReady || !user) return;
    let cancelled = false;
    setLoadingCloud(true);
    setAuthError(null);

    loadOrSeedUserSchedule(user.uid, workspace)
      .then((loaded) => {
        if (cancelled) return;
        setWorkspace(loaded);
        if (loaded.days.length > 0 && !loaded.days.some((d) => d.id === selectedDayId)) {
          setSelectedDayId(loaded.days[0].id);
        }
        setSyncNotice('Escala sincronizada com a nuvem');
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

  const totalPayout = useMemo(
    () => workspace.shifts.reduce((acc, sh) => acc + sh.shiftValue, 0),
    [workspace.shifts]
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

  // CRUD Handlers
  const handleSaveMeta = async (updates: Partial<ScheduleMeta>) => {
    setWorkspace((prev) => ({
      ...prev,
      meta: { ...prev.meta, ...updates },
    }));
    if (user) {
      await updateScheduleMetaDoc(workspace.meta.id, updates);
      setSyncNotice('Informações salvas');
    }
  };

  const handleSaveShift = async (shift: Shift) => {
    setWorkspace((prev) => {
      const exists = prev.shifts.some((s) => s.id === shift.id);
      return {
        ...prev,
        shifts: exists
          ? prev.shifts.map((s) => (s.id === shift.id ? shift : s))
          : [...prev.shifts, shift],
      };
    });
    if (user) {
      await saveShiftDoc(workspace.meta.id, shift);
      setSyncNotice('Plantão salvo na nuvem');
    }
  };

  const handleDeleteShift = async (shift: Shift) => {
    setWorkspace((prev) => ({
      ...prev,
      shifts: prev.shifts.filter((s) => s.id !== shift.id),
    }));
    if (user) {
      await deleteShiftDoc(workspace.meta.id, shift.id);
      setSyncNotice('Plantão removido');
    }
  };

  const handleSaveDay = async (day: ScheduleDay) => {
    setWorkspace((prev) => {
      const exists = prev.days.some((d) => d.id === day.id);
      return {
        ...prev,
        days: exists ? prev.days.map((d) => (d.id === day.id ? day : d)) : [...prev.days, day],
      };
    });
    setSelectedDayId(day.id);
    if (user) {
      await saveDayDoc(workspace.meta.id, day);
      setSyncNotice('Dia salvo na nuvem');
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
        setWorkspace((prev) => ({
          ...prev,
          days: prev.days.filter((d) => d.id !== day.id),
          shifts: prev.shifts.filter((s) => s.dayId !== day.id),
        }));
        if (user) {
          await deleteDayAndShifts(
            workspace.meta.id,
            day.id,
            affectedShifts.map((s) => s.id)
          );
          setSyncNotice('Dia removido');
        }
      },
    });
  };

  const handleSavePerson = async (person: Person) => {
    setWorkspace((prev) => {
      const exists = prev.people.some((p) => p.id === person.id);
      return {
        ...prev,
        people: exists
          ? prev.people.map((p) => (p.id === person.id ? person : p))
          : [...prev.people, person],
      };
    });
    if (user) {
      await savePersonDoc(workspace.meta.id, person);
      setSyncNotice('Colaboradora salva');
    }
  };

  const requestDeletePerson = (person: Person) => {
    const affectedShifts = workspace.shifts.filter((s) => s.personId === person.id);
    setConfirmDelete({
      title: `Remover ${person.fullName}?`,
      message:
        affectedShifts.length > 0
          ? `Esta colaboradora possui ${affectedShifts.length} plantão(ões) na escala que também serão removidos.`
          : 'A colaboradora será removida da lista.',
      onConfirm: async () => {
        setWorkspace((prev) => ({
          ...prev,
          people: prev.people.filter((p) => p.id !== person.id),
          shifts: prev.shifts.filter((s) => s.personId !== person.id),
        }));
        if (user) {
          await deletePersonAndShifts(
            workspace.meta.id,
            person.id,
            affectedShifts.map((s) => s.id)
          );
          setSyncNotice('Colaboradora removida');
        }
      },
    });
  };

  const handleSaveSubsector = async (sub: Subsector) => {
    setWorkspace((prev) => {
      const exists = prev.subsectors.some((s) => s.id === sub.id);
      return {
        ...prev,
        subsectors: exists
          ? prev.subsectors.map((s) => (s.id === sub.id ? sub : s))
          : [...prev.subsectors, sub],
      };
    });
    if (user) {
      await saveSubsectorDoc(workspace.meta.id, sub);
      setSyncNotice('Subsetor salvo');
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
        setWorkspace((prev) => ({
          ...prev,
          subsectors: prev.subsectors.filter((s) => s.id !== sub.id),
          shifts: prev.shifts.filter((s) => s.subsectorId !== sub.id),
        }));
        if (user) {
          await deleteSubsectorAndShifts(
            workspace.meta.id,
            sub.id,
            affectedShifts.map((s) => s.id)
          );
          setSyncNotice('Subsetor removido');
        }
      },
    });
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
      'Horas',
      'Pausa',
      'Turno Dividido',
      'Observacao',
      'Valor (R$)',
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
        const hrs = computeShiftHours(sh.startTime, sh.endTime);
        return [
          d?.dateIso ?? '',
          d?.weekday ?? '',
          d?.holidayTag ?? '',
          d ? `${d.openTime}-${d.closeTime}` : '',
          sub?.name ?? '',
          p?.fullName ?? '',
          sh.startTime,
          sh.endTime,
          String(hrs),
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
                ['day', 'Escala por Dia'],
                ['people', 'Colaboradoras'],
                ['subsectors', 'Subsetores'],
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
              ['people', 'Colaboradoras'],
              ['subsectors', 'Subsetores'],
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
        {/* Hero Banner matching ClickCannabis PDF */}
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
              plantões · <span className="font-mono tabular-nums">{formatBrl(totalPayout)}</span>
            </div>
          </div>
          <div className="bg-white border border-[#ECE0E6] rounded-xl p-4 sm:p-5 text-center">
            <div className="font-mono tabular-nums text-2xl sm:text-3xl font-bold text-[#7C224A]">
              {sortedSubsectors.length}
            </div>
            <div className="text-xs text-[#6B5460] mt-1">subsetores ativos</div>
          </div>
        </section>

        {/* Workspace Toolbar: Search, Export, Print, Cloud Auth */}
        <section className="no-print flex flex-wrap items-center justify-between gap-3 bg-white border border-[#ECE0E6] rounded-xl px-4 py-3">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search className="w-4 h-4 text-[#8A717E] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filtrar colaboradora ou subsetor..."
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

        {/* Loading skeleton when syncing from Firestore */}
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
                onDeleteShift={handleDeleteShift}
                onAddSubsector={() => setSubsectorModalState({ open: true })}
              />
            )}

            {activeTab === 'people' && (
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
            )}

            {activeTab === 'subsectors' && (
              <SubsectorsManagerView
                subsectors={sortedSubsectors}
                shifts={workspace.shifts}
                onAddSubsector={() => setSubsectorModalState({ open: true })}
                onEditSubsector={(subsector) => setSubsectorModalState({ open: true, subsector })}
                onDeleteSubsector={requestDeleteSubsector}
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
            ? 'Alterações sincronizadas automaticamente no banco de dados'
            : 'Entre com Google para salvar alterações na nuvem'}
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

function SEED_DEFAULT_DAY(): string {
  return 'day_2026_12_24';
}
