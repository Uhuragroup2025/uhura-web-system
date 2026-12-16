import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  NewBusinessOpportunity,
  ClientProfile,
  ProductBacklogTemplate,
  QuoteProposal,
  UserItem
} from '../types';
import { isEligibleScopingLeader, isEligibleTeamMember } from './teamCandidates';
import { useHubSpotConnected } from './hubspotConnection';
import {
  HubSpotCompanyItem,
  HubSpotContactItem,
  HubSpotMeetingNote,
  HubSpotCompanyDeal,
  getOpenHubspotDealsForCompany,
  searchHubspotCompanies
} from './hubspotSimulatedData';
import { formatCurrency } from '../../../utils/formatters';
import {
  Target,
  X,
  Building2,
  User,
  Calendar,
  CheckCircle2,
  Sparkles,
  Search,
  ChevronDown,
  Folder,
  Mail
} from 'lucide-react';
import { useSubmitOnce } from '../ui/useSubmitOnce';
import { InfoTip } from '../ui/InfoTip';
import { businessHoursBetween } from './scopeDeadline';
import { userRoleLabel } from '../userRoleLabel';

interface NewOpportunityModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSaveOpportunity: (newOpp: NewBusinessOpportunity, commercialUserIds?: string[]) => void;
  existingClients: ClientProfile[];
  templates?: ProductBacklogTemplate[];
  initialMode?: 'hubspot' | 'manual';
  users?: UserItem[];
  /** Quien crea el negocio: queda como comercial por defecto si trae negocios. */
  currentUser?: UserItem | null;
  /** Negocios de ECO: para saber si un negocio de HubSpot ya está en ECO (§37.15). */
  opportunities?: NewBusinessOpportunity[];
  /** Abre un negocio de ECO que ya existe (en vez de crear otro). */
  onOpenOpportunity?: (opportunityId: string) => void;
}

export const NewOpportunityModal: React.FC<NewOpportunityModalProps> = ({
  isOpen,
  onClose,
  onSaveOpportunity,
  existingClients = [],
  initialMode = 'hubspot',
  users = [],
  currentUser = null,
  opportunities = [],
  onOpenOpportunity
}) => {
  // Mode toggle: 'hubspot' | 'manual'
  const [mode, setMode] = useState<'hubspot' | 'manual'>(initialMode);
  // HubSpot manda (5 Dic 2026): con HubSpot conectado se busca allá primero. «Crear sin HubSpot» queda como
  // respaldo dentro del mismo flujo (HubSpot caído o la empresa aún no existe) y se vincula después en la Cotización.
  const hubspotConnected = useHubSpotConnected();
  useEffect(() => { if (!hubspotConnected) setMode('manual'); }, [hubspotConnected]);

  // Available leaders for assignment (filtered from users)
  const availableUsers = users.filter((user) => user.status === 'Active');
  const eligibleLeaders = availableUsers.filter(isEligibleScopingLeader);

  // Commercial team members filtered strictly by functional capacity 'commercial'
  const commercialUsers: UserItem[] = useMemo(() => {
    // Quienes traen negocios: Comercial, Client Relationship y Dirección (p. ej. Catalina, Luisa y Ana María)
    return availableUsers.filter(isEligibleTeamMember).filter(
      (u: UserItem) =>
        u.accessLevel === 'commercial' ||
        u.accessLevel === 'client_relationship' ||
        u.accessLevel === 'executive' ||
        (u.department && u.department.toLowerCase().includes('comercial')) ||
        (u.jobTitle && u.jobTitle.toLowerCase().includes('comercial'))
    );
  }, [availableUsers]);

  // HubSpot Search & Selected Entities State
  const [companySearchQuery, setCompanySearchQuery] = useState<string>('');
  const [selectedCompany, setSelectedCompany] = useState<HubSpotCompanyItem | null>(null);
  const [isSearchingCompany, setIsSearchingCompany] = useState<boolean>(false);
  const companyDropdownRef = useRef<HTMLDivElement>(null);
  const [selectedContactId, setSelectedContactId] = useState<string>('');
  const [selectedNoteId, setSelectedNoteId] = useState<string>('');
  // Negocio de HubSpot que ya existía (§37.15): '' = sin elegir, 'new' = es otro, o el id del negocio
  const [dealChoice, setDealChoice] = useState<string>('');

  // Manual Mode State (Replicating Screenshot 2)
  // Respaldo sin HubSpot: un solo campo «Empresa». Si coincide con un cliente de ECO se enlaza; si no, queda como prospecto.
  const [selectedExistingClientId, setSelectedExistingClientId] = useState<string>('');
  const [companySuggestOpen, setCompanySuggestOpen] = useState(false);
  const [manualContactRole, setManualContactRole] = useState<string>('');
  const [manualCompanyName, setManualCompanyName] = useState<string>('');
  const [manualContactName, setManualContactName] = useState<string>('');
  const [manualContactEmail, setManualContactEmail] = useState<string>('');
  const [driveFolderUrl, setDriveFolderUrl] = useState<string>('');

  // General fields
  const [title, setTitle] = useState<string>('');
  // El nombre lo pone ECO (empresa o negocio de HubSpot) hasta que la persona lo escriba a mano (16 Dic 2026).
  // Antes, al cambiar de empresa se quedaba el nombre de la primera («Danone S.A. · Propuesta GeoTours Colombia»).
  const [titleIsAuto, setTitleIsAuto] = useState(true);
  const setAutoTitle = (next: string) => {
    if (titleIsAuto || !title.trim()) {
      setTitle(next);
      setTitleIsAuto(true);
    }
  };
  const [briefText, setBriefText] = useState<string>('');
  const [selectedLeadUserIds, setSelectedLeadUserIds] = useState<string[]>([]);
  const [commercialUserIds, setCommercialUserIds] = useState<string[]>([]);
  const [leadersOpen, setLeadersOpen] = useState(false);
  const [commercialOpen, setCommercialOpen] = useState(false);
  const leadersDropdownRef = useRef<HTMLDivElement>(null);
  const commercialDropdownRef = useRef<HTMLDivElement>(null);

  const toLocalDate = (time: number) => {
    return new Date(time).toISOString().slice(0, 10);
  };
  const [deliveryDate, setDeliveryDate] = useState(() => toLocalDate(Date.now() + 3 * 86400000));
  const [deliveryError, setDeliveryError] = useState('');

  // Close dropdowns on outside click
  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      const target = event.target as Node;
      if (companyDropdownRef.current && !companyDropdownRef.current.contains(target)) {
        setIsSearchingCompany(false);
      }
      if (leadersDropdownRef.current && !leadersDropdownRef.current.contains(target)) {
        setLeadersOpen(false);
      }
      if (commercialDropdownRef.current && !commercialDropdownRef.current.contains(target)) {
        setCommercialOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
    };
  }, []);

  // Reset modal state on open
  useEffect(() => {
    if (isOpen) {
      setMode(initialMode || 'hubspot');
      setSelectedExistingClientId('');
      setCompanySuggestOpen(false);
      setManualContactRole('');
      setManualCompanyName('');
      setManualContactName('');
      setManualContactEmail('');
      setDriveFolderUrl('');
      setCompanySearchQuery('');
      setSelectedCompany(null);
      setIsSearchingCompany(false);
      setSelectedContactId('');
      setSelectedNoteId('');
      setDealChoice('');
      setTitle('');
      setTitleIsAuto(true);
      setBriefText('');
      setDeliveryDate(toLocalDate(Date.now() + 3 * 86400000));
      setDeliveryError('');
      setLeadersOpen(false);
      setCommercialOpen(false);
      // Comercial por defecto = quien crea el negocio (si trae negocios); si no, se elige a mano (23 Nov 2026)
      const meCommercial = currentUser ? commercialUsers.find((u) => u.id === currentUser.id || u.name === currentUser.name) : undefined;
      setCommercialUserIds(meCommercial ? [meCommercial.id] : []);
      if (eligibleLeaders.length > 0) {
        setSelectedLeadUserIds([eligibleLeaders[0].id]);
      }
    }
  }, [isOpen, initialMode, existingClients]);

  // Filtered HubSpot Companies
  const matchingCompanies = useMemo(() => {
    return searchHubspotCompanies(companySearchQuery);
  }, [companySearchQuery]);

  const hasNoCompanyMatch = useMemo(() => {
    return companySearchQuery.trim().length > 0 && matchingCompanies.length === 0;
  }, [companySearchQuery, matchingCompanies.length]);

  // Handle selecting a company from HubSpot
  const handleSelectCompany = (company: HubSpotCompanyItem) => {
    setSelectedCompany(company);
    setDealChoice('');
    setCompanySearchQuery(company.name);
    setIsSearchingCompany(false);

    if (company.contacts.length > 0) {
      setSelectedContactId(company.contacts[0].id);
    } else {
      setSelectedContactId('');
    }

    if (company.notes.length > 0) {
      setSelectedNoteId(company.notes[0].id);
      setBriefText(company.notes[0].fullContent);
    } else {
      setSelectedNoteId('');
      setBriefText('');
    }

    setAutoTitle(`Propuesta ${company.name}`);
  };

  // Negocios abiertos de la empresa en HubSpot y si ya están en ECO (§37.15)
  const companyDeals: { deal: HubSpotCompanyDeal; ecoOpp?: NewBusinessOpportunity }[] = useMemo(() => {
    if (!selectedCompany) return [];
    return getOpenHubspotDealsForCompany(selectedCompany.id).map((deal) => ({
      deal,
      ecoOpp: opportunities.find(
        (o) =>
          o.hubspotOrphanDeal?.dealId === deal.id ||
          o.hubspotDealId === deal.id ||
          o.quotes.some((q) => q.commercialStructure?.some((s) => s.hubspotDealId === deal.id))
      )
    }));
  }, [selectedCompany, opportunities]);
  const selectableDeals = companyDeals.filter((d) => !d.ecoOpp);
  const chosenDeal = selectableDeals.find((d) => d.deal.id === dealChoice)?.deal;
  const needsDealChoice = mode === 'hubspot' && selectableDeals.length > 0 && !dealChoice;

  const handleChooseDeal = (choice: string) => {
    setDealChoice(choice);
    const deal = selectableDeals.find((d) => d.deal.id === choice)?.deal;
    // El título toma el nombre del negocio de HubSpot si no lo han cambiado
    if (deal) setAutoTitle(deal.name);
    else if (selectedCompany) setAutoTitle(`Propuesta ${selectedCompany.name}`);
  };

  const currentContact: HubSpotContactItem | undefined = useMemo(() => {
    if (!selectedCompany) return undefined;
    return selectedCompany.contacts.find((c) => c.id === selectedContactId);
  }, [selectedCompany, selectedContactId]);

  const currentNote: HubSpotMeetingNote | undefined = useMemo(() => {
    if (!selectedCompany) return undefined;
    return selectedCompany.notes.find((n) => n.id === selectedNoteId);
  }, [selectedCompany, selectedNoteId]);

  const manualQuery = manualCompanyName.trim().toLowerCase();
  const manualClientSuggestions = manualQuery.length >= 2
    ? existingClients.filter((c) => c.name.toLowerCase().includes(manualQuery)).slice(0, 5)
    : [];
  const manualLinkedClient =
    existingClients.find((c) => c.id === selectedExistingClientId) ||
    existingClients.find((c) => c.name.toLowerCase().trim() === manualQuery) ||
    null;

  const { busy, claim } = useSubmitOnce(); // evita el doble guardado (§34.17)
  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isFormValid || !claim()) return; // doble clic: no crear el negocio dos veces

    let clientMatch: ClientProfile | null = null;
    let prospectName = '';
    let contactN = '';
    let contactE = '';
    let hubCompanyId: string | null = null;
    let hubContactId: string | null = null;
    let hubNoteId: string | null = null;
    let hubNoteSnippet: string | undefined = undefined;

    if (mode === 'hubspot') {
      if (!selectedCompany) return;
      hubCompanyId = selectedCompany.id;
      hubContactId = currentContact?.id || null;
      hubNoteId = currentNote?.id || null;
      hubNoteSnippet = currentNote?.snippet || undefined;
      prospectName = selectedCompany.name;
      contactN = currentContact?.name || '';
      contactE = currentContact?.email || '';

      clientMatch = existingClients.find(
        (c) =>
          c.hubspotCompanyId === selectedCompany.id ||
          c.name.toLowerCase().trim() === selectedCompany.name.toLowerCase().trim()
      ) || null;
    } else {
      // Modo manual
      const typedCompany = manualCompanyName.trim();
      if (!typedCompany) return;
      clientMatch =
        existingClients.find((c) => c.id === selectedExistingClientId) ||
        existingClients.find((c) => c.name.toLowerCase().trim() === typedCompany.toLowerCase()) ||
        null;
      prospectName = clientMatch ? clientMatch.name : typedCompany;
      contactN = manualContactName.trim();
      contactE = manualContactEmail.trim();
    }

    const oppId = `opp-${Date.now()}`;
    const defaultQuoteId = `quote-${oppId}`;

    // 6:00 p. m. hora Colombia del día elegido (fin de la jornada hábil)
    const deliveryTime = new Date(`${deliveryDate}T18:00:00-05:00`).getTime();
    const deadlineTimestamp = Number.isFinite(deliveryTime)
      ? new Date(deliveryTime).toISOString()
      : new Date(Date.now() + 3 * 86400000).toISOString();
    // Plazo total en horas HÁBILES (lun–vie, 8–12 y 2–6, sin festivos), igual que «quedan ~N h».
    // Antes eran horas de reloj: «Plazo: 79 h · quedan ~16 h» no cuadraba.
    const safeHandoffHours = Math.max(1, Math.round(businessHoursBetween(new Date(), new Date(deadlineTimestamp))));

    const selectedLeaders = eligibleLeaders.filter((user) => selectedLeadUserIds.includes(user.id));
    if (selectedLeaders.length === 0) return;
    const resolvedLeadUserId = selectedLeaders[0].id;
    const resolvedLeadUserName = selectedLeaders.map((u) => u.name).join(', ');

    const selectedCommercials = commercialUsers.filter((user) => commercialUserIds.includes(user.id));
    if (selectedCommercials.length === 0) return;
    const resolvedCommercialOwner = selectedCommercials.map((u) => u.name).join(', ');

    const initialQuote: QuoteProposal = {
      id: defaultQuoteId,
      opportunityId: oppId,
      versionLabel: 'V1 - Alcance Base',
      order: 1,
      status: 'draft',
      deliverables: [],
      totalHoursRollup: 0,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    const newOpp: NewBusinessOpportunity = {
      id: oppId,
      title: title.trim() || `Propuesta ${prospectName}`,
      type: clientMatch ? 'upsell' : 'new_client',
      clientId: clientMatch ? clientMatch.id : null,
      prospectAccountName: prospectName,
      contactName: contactN || undefined,
      contactEmail: contactE || undefined,
      contactRole: mode === 'manual' ? manualContactRole.trim() || undefined : currentContact?.role || undefined,
      leadUserId: resolvedLeadUserId,
      leadUserIds: selectedLeaders.map((user) => user.id),
      leadUserName: resolvedLeadUserName,
      commercialOwner: resolvedCommercialOwner,
      handoffHours: safeHandoffHours,
      handoffDeadline: deadlineTimestamp,

      // Datos de HubSpot si aplica
      hubspotCompanyId: hubCompanyId,
      hubspotContactId: hubContactId,
      hubspotBriefNoteId: hubNoteId,
      hubspotBriefNoteSnippet: hubNoteSnippet,
      hubspotDealStage: null,
      // Negocio que ya existía en HubSpot (§37.15): el primer servicio lo usa al crear los negocios
      ...(mode === 'hubspot' && chosenDeal
        ? {
            hubspotOrphanDeal: {
              dealId: chosenDeal.id,
              dealName: chosenDeal.name,
              companyName: prospectName,
              ownerName: chosenDeal.ownerName,
              amount: chosenDeal.amount,
              stage: chosenDeal.stage,
              receivedAt: new Date().toISOString(),
              history: [{ stage: chosenDeal.stage, at: new Date().toISOString() }],
              source: 'nuevo_negocio' as const
            }
          }
        : {}),

      driveFolderUrl: driveFolderUrl.trim() || undefined,
      status: 'discovery',
      briefSummary: briefText.trim() || hubNoteSnippet || undefined,
      quotes: [initialQuote],
      startConditions: {
        contractSignedRequired: true,
        contractSignedCompleted: false,
        downPaymentRequired: 'required',
        downPaymentPercentage: 50,
        downPaymentReceived: false,
        fiscalDocsRequiredBeforeBilling: true,
        fiscalDocsCompleted: false,
        onboardingCompleted: false
      },
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    onSaveOpportunity(
      newOpp,
      commercialUsers.filter((user) => commercialUserIds.includes(user.id)).map((user) => user.id)
    );
    onClose();
  };

  // Carpeta de Drive obligatoria (15 Dic 2026, §37.11): viaja al proyecto y al cliente al ganar
  const isDriveValid = /^https?:\/\/\S+\.\S+/.test(driveFolderUrl.trim());
  const isFormValid = isDriveValid && (
    mode === 'hubspot'
      ? Boolean(selectedCompany && !hasNoCompanyMatch && !needsDealChoice && selectedContactId && title.trim() && selectedLeadUserIds.length > 0 && commercialUserIds.length > 0)
      : Boolean(
          manualCompanyName.trim() &&
          manualContactName.trim() &&
          /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(manualContactEmail.trim()) &&
          title.trim() &&
          selectedLeadUserIds.length > 0 &&
          commercialUserIds.length > 0
        ));

  return (
    <div
      className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        className="bg-white w-full max-w-xl rounded-2xl shadow-2xl border border-[#e2e8f0] overflow-hidden flex flex-col max-h-[92vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header con icono, badge y Segmented Control (Traer desde HubSpot / Crear manualmente) */}
        <div className="p-5 bg-gradient-to-r from-[#140b24] via-[#2a134a] to-[#501f92] text-white space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <span className="p-2.5 rounded-xl bg-white text-[#501f92] shadow-sm flex items-center justify-center">
                <Target className="w-5 h-5 stroke-[2.2]" />
              </span>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-base font-extrabold tracking-tight">Nuevo negocio</h3>
                  <span className="text-white/80">
                    <InfoTip label="Qué es un nuevo negocio">
                      Aquí Comercial registra un negocio en prospección (de HubSpot, o manual si HubSpot no responde) para que uno o varios líderes armen el alcance. Al crearlo, ECO les asigna la tarea de alcance con la fecha límite que pongas y empieza a contar el plazo. El cliente en ECO se crea cuando el negocio se gana.
                    </InfoTip>
                  </span>
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="text-white/60 hover:text-white p-1 rounded-lg transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

        </div>

        {/* Formulario */}
        <form onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto flex-1 text-xs">
          {mode === 'hubspot' ? (
            /* ========================================================================= */
            /* MODO HUBSPOT (Screenshot 1) */
            /* ========================================================================= */
            <>
              {/* 1. Empresa / cliente en HubSpot */}
              <div className="p-3.5 bg-[#fff7ed] rounded-2xl border border-[#ffedd5] space-y-2.5">
                <div className="flex items-center justify-between">
                  <label className="font-extrabold text-[#9a3412] text-xs flex items-center gap-1.5">
                    <Building2 className="w-4 h-4 text-[#ea580c]" />
                    <span>Empresa / cliente en HubSpot:</span>
                    <span className="text-red-500">*</span>
                  </label>
                  <span className="text-[10px] text-[#c2410c] font-medium">Búsqueda en directorio HubSpot</span>
                </div>

                <div className="relative" ref={companyDropdownRef}>
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 absolute left-3 top-3 text-[#9a3412]" />
                    <input
                      type="text"
                      required
                      placeholder="Buscar empresa por nombre o dominio (ej: Danone, GeoTours, Bambú...)"
                      value={companySearchQuery}
                      onFocus={() => setIsSearchingCompany(true)}
                      onChange={(e) => {
                        setCompanySearchQuery(e.target.value);
                        setIsSearchingCompany(true);
                        if (selectedCompany && e.target.value !== selectedCompany.name) {
                          setSelectedCompany(null);
                          setSelectedContactId('');
                          setSelectedNoteId('');
                        }
                      }}
                      className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-[#fed7aa] bg-white text-[#0f172a] text-xs font-semibold focus:ring-2 focus:ring-[#ea580c] focus:outline-none placeholder:text-[#94a3b8] placeholder:font-normal"
                    />
                  </div>

                  {isSearchingCompany && (
                    <div className="absolute left-0 right-0 top-full mt-1.5 bg-white rounded-xl border border-[#cbd5e1] shadow-xl z-20 max-h-52 overflow-y-auto divide-y divide-[#f1f5f9]">
                      {matchingCompanies.length === 0 && (
                        <div className="p-2.5 text-[11px] text-[#64748b] flex flex-wrap items-center justify-between gap-2">
                          <span>No encontramos esa empresa en HubSpot.</span>
                          <button type="button" onClick={() => { setMode('manual'); setIsSearchingCompany(false); if (!manualCompanyName) setManualCompanyName(companySearchQuery); }} className="font-bold text-[#c2410c] underline underline-offset-2 cursor-pointer">Crear sin HubSpot</button>
                        </div>
                      )}
                      {matchingCompanies.map((c) => (
                        <button
                          type="button"
                          key={c.id}
                          onClick={() => handleSelectCompany(c)}
                          className="w-full p-2.5 text-left hover:bg-[#fff7ed] transition-colors flex items-center justify-between group cursor-pointer"
                        >
                          <div>
                            <strong className="text-xs text-[#0f172a] group-hover:text-[#ea580c] block">
                              {c.name}
                            </strong>
                            <span className="text-[10.5px] text-[#64748b]">
                              {c.domain} · {(c as any).city || 'Colombia'}
                            </span>
                          </div>
                          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[#f1f5f9] text-[#64748b]">
                            {c.id}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {!selectedCompany && (
                  <p className="text-[11px] text-[#9a3412]">
                    ¿No aparece o HubSpot no responde?{' '}
                    <button type="button" onClick={() => { setMode('manual'); setIsSearchingCompany(false); }} className="font-bold underline underline-offset-2 cursor-pointer hover:text-[#ea580c]">
                      Crear sin HubSpot
                    </button>{' '}
                    y lo vinculas después en la Cotización.
                  </p>
                )}

                {selectedCompany && (
                  <div className="p-2.5 rounded-xl bg-white border border-[#fed7aa] flex items-center justify-between text-xs">
                    <span className="font-bold text-[#0f172a] flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4 text-[#16a34a]" />
                      <span>{selectedCompany.name}</span>
                    </span>
                    <span className="text-[10.5px] text-[#ea580c] font-semibold">
                      {selectedCompany.contacts.length} contacto(s) · {selectedCompany.notes.length} nota(s)
                    </span>
                  </div>
                )}
              </div>

              {/* 1b. Negocios que ya existen en HubSpot para esta empresa (16 Dic 2026, §37.15).
                  Si Comercial se adelantó y lo creó allá, se usa ese y no se crea otro al cotizar. */}
              {selectedCompany && companyDeals.length > 0 && (
                <fieldset className="p-3.5 rounded-2xl border border-[#fed7aa] bg-white space-y-2">
                  <legend className="px-1 font-extrabold text-[#9a3412] text-xs flex items-center gap-1.5">
                    <span>{selectableDeals.length > 0 ? `${selectedCompany.name} ya tiene ${selectableDeals.length === 1 ? 'un negocio abierto' : `${selectableDeals.length} negocios abiertos`} en HubSpot` : `Negocios de ${selectedCompany.name} en HubSpot`}</span>
                    <InfoTip label="Por qué preguntamos">
                      Si Comercial ya creó el negocio en HubSpot, ECO usa ese mismo y no crea otro al cotizar. Así no quedan negocios repetidos en HubSpot ni toca unirlo a mano en la Cotización.
                    </InfoTip>
                  </legend>
                  {selectableDeals.length > 0 && (
                    <p className="text-[11px] text-[#64748b]">¿Es uno de estos? <span className="text-red-500">*</span></p>
                  )}
                  <div className="space-y-1.5">
                    {companyDeals.map(({ deal, ecoOpp }) => {
                      const meta = [
                        deal.stage,
                        deal.amount ? formatCurrency(deal.amount, 'COP') : 'sin valor',
                        deal.ownerName,
                        `creado ${new Date(deal.createdAt).toLocaleDateString('es-CO', { day: 'numeric', month: 'short' })}`
                      ].filter(Boolean).join(' · ');
                      if (ecoOpp) {
                        return (
                          <div key={deal.id} className="p-2.5 rounded-xl border border-[#e2e8f0] bg-[#f8fafc] flex items-center justify-between gap-2 flex-wrap">
                            <span className="min-w-0">
                              <strong className="block text-[#475569]">{deal.name}</strong>
                              <span className="text-[10.5px] text-[#94a3b8]">{meta}</span>
                            </span>
                            <span className="flex items-center gap-2 text-[11px] text-[#64748b]">
                              <span>Ya está en ECO</span>
                              {onOpenOpportunity && (
                                <button
                                  type="button"
                                  onClick={() => { onClose(); onOpenOpportunity(ecoOpp.id); }}
                                  className="px-2.5 py-1 rounded-lg border border-[#cbd5e1] bg-white font-bold text-[#501f92] hover:border-[#501f92] cursor-pointer"
                                >
                                  Abrir
                                </button>
                              )}
                            </span>
                          </div>
                        );
                      }
                      const checked = dealChoice === deal.id;
                      return (
                        <label key={deal.id} className={`p-2.5 rounded-xl border flex items-start gap-2.5 cursor-pointer transition-colors ${checked ? 'border-[#ea580c] bg-[#fff7ed] ring-1 ring-[#ea580c]/30' : 'border-[#e2e8f0] hover:border-[#fdba74]'}`}>
                          <input type="radio" name="hubspot-deal" className="mt-0.5 accent-[#ea580c]" checked={checked} onChange={() => handleChooseDeal(deal.id)} />
                          <span className="min-w-0">
                            <strong className="block text-[#0f172a]">Usar «{deal.name}»</strong>
                            <span className="text-[10.5px] text-[#64748b]">{meta}</span>
                          </span>
                        </label>
                      );
                    })}
                    {selectableDeals.length > 0 && (
                      <label className={`p-2.5 rounded-xl border flex items-start gap-2.5 cursor-pointer transition-colors ${dealChoice === 'new' ? 'border-[#501f92] bg-[#faf8ff] ring-1 ring-[#501f92]/20' : 'border-[#e2e8f0] hover:border-[#c4b5fd]'}`}>
                        <input type="radio" name="hubspot-deal" className="mt-0.5 accent-[#501f92]" checked={dealChoice === 'new'} onChange={() => handleChooseDeal('new')} />
                        <span>
                          <strong className="block text-[#0f172a]">Es otro negocio</strong>
                          <span className="text-[10.5px] text-[#64748b]">ECO lo crea al sincronizar con HubSpot, cuando la cotización esté lista.</span>
                        </span>
                      </label>
                    )}
                  </div>
                  {chosenDeal && (
                    <p className="text-[11px] text-[#166534]">Al sincronizar con HubSpot desde la Cotización, el primer servicio queda en «{chosenDeal.name}». No se crea otro.</p>
                  )}
                </fieldset>
              )}

              {/* 2. Contacto principal en HubSpot */}
              <div className="space-y-1">
                <label className="font-bold text-[#475569] block">
                  Contacto principal en HubSpot: <span className="text-red-500">*</span>
                </label>
                {selectedCompany ? (
                  <select
                    required
                    value={selectedContactId}
                    onChange={(e) => setSelectedContactId(e.target.value)}
                    className="w-full p-2.5 rounded-xl border border-[#cbd5e1] font-semibold text-[#0f172a] bg-white focus:ring-2 focus:ring-[#501f92] text-xs"
                  >
                    <option value="">Selecciona un contacto asociado...</option>
                    {selectedCompany.contacts.map((contact) => (
                      <option key={contact.id} value={contact.id}>
                        {contact.name} ({contact.role || 'Contacto'}) — {contact.email}
                      </option>
                    ))}
                  </select>
                ) : (
                  <div className="p-2.5 rounded-xl bg-[#f8fafc] border border-[#e2e8f0] text-[#94a3b8] text-xs italic">
                    Selecciona primero una empresa en HubSpot para habilitar los contactos asociados.
                  </div>
                )}
              </div>

              {/* 3. Brief / nota de reunión en HubSpot */}
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="font-bold text-[#475569] block">
                    Brief / nota de reunión en HubSpot: <span className="text-red-500">*</span>
                  </label>
                  <span className="text-[10px] text-[#64748b]">Texto copiado de notas HubSpot</span>
                </div>
                {selectedCompany ? (
                  <select
                    required
                    value={selectedNoteId}
                    onChange={(e) => {
                      const noteId = e.target.value;
                      setSelectedNoteId(noteId);
                      const note = selectedCompany.notes.find((n) => n.id === noteId);
                      if (note) setBriefText(note.fullContent);
                    }}
                    className="w-full p-2.5 rounded-xl border border-[#cbd5e1] font-medium text-[#0f172a] bg-white focus:ring-2 focus:ring-[#501f92] text-xs"
                  >
                    <option value="">Selecciona una nota de reunión asociada...</option>
                    {selectedCompany.notes.map((note) => (
                      <option key={note.id} value={note.id}>
                        [{note.date}] {note.author ? `${note.author} · ` : ''}{note.snippet.slice(0, 70)}...
                      </option>
                    ))}
                  </select>
                ) : (
                  <div className="p-2.5 rounded-xl bg-[#f8fafc] border border-[#e2e8f0] text-[#94a3b8] text-xs italic">
                    Selecciona primero una empresa en HubSpot para consultar sus notas de brief.
                  </div>
                )}
              </div>
            </>
          ) : (
            /* ========================================================================= */
            /* MODO MANUAL (Screenshot 2: Idéntico a Producción) */
            /* ========================================================================= */
            <>
              {/* Respaldo sin HubSpot: se vincula después desde la tarjeta de HubSpot de la Cotización */}
              {hubspotConnected ? (
                <div className="p-3 rounded-xl border border-[#fed7aa] bg-[#fff7ed] text-[11px] text-[#9a3412] flex flex-wrap items-center justify-between gap-2">
                  <span><strong>Sin HubSpot por ahora.</strong> El negocio queda «Sin vincular» y lo vinculas a su empresa en la Cotización antes de sincronizar con HubSpot.</span>
                  <button type="button" onClick={() => setMode('hubspot')} className="font-bold underline underline-offset-2 cursor-pointer hover:text-[#ea580c]">← Buscar en HubSpot</button>
                </div>
              ) : (
                <div className="p-3 rounded-xl border border-[#e2e8f0] bg-[#f8fafc] text-[11px] text-[#475569]">
                  HubSpot está desconectado: el negocio se crea en ECO (modo manual).
                </div>
              )}

              {/* Empresa: un solo campo. Sugiere clientes de ECO para no duplicar; si no eliges ninguno queda como prospecto */}
              <div className="space-y-1 relative">
                <label className="font-bold text-[#475569] block">
                  Empresa: <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="Ej: Danone S.A., GeoTours, BrandCo..."
                  value={manualCompanyName}
                  onFocus={() => setCompanySuggestOpen(true)}
                  onBlur={() => setTimeout(() => setCompanySuggestOpen(false), 150)}
                  onChange={(e) => {
                    setManualCompanyName(e.target.value);
                    setSelectedExistingClientId('');
                    setCompanySuggestOpen(true);
                    // El nombre sugerido sigue a la empresa mientras nadie lo haya cambiado a mano
                    setAutoTitle(`Propuesta ${e.target.value}`);
                  }}
                  className="w-full p-2.5 rounded-xl border border-[#cbd5e1] text-[#0f172a] font-semibold bg-white focus:ring-2 focus:ring-[#501f92] text-xs"
                />
                {companySuggestOpen && !selectedExistingClientId && manualClientSuggestions.length > 0 && (
                  <div className="absolute z-10 left-0 right-0 mt-1 bg-white border border-[#e2e8f0] rounded-xl shadow-lg overflow-hidden">
                    <p className="px-3 pt-2 pb-1 text-[10px] font-bold uppercase tracking-wider text-[#64748b]">Ya es cliente en ECO</p>
                    {manualClientSuggestions.map((client) => (
                      <button
                        key={client.id}
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => {
                          setSelectedExistingClientId(client.id);
                          setManualCompanyName(client.name);
                          setCompanySuggestOpen(false);
                          setAutoTitle(`Propuesta ${client.name}`);
                        }}
                        className="w-full text-left px-3 py-2 text-xs font-semibold text-[#0f172a] hover:bg-[#f5f3ff] cursor-pointer"
                      >
                        {client.name}
                      </button>
                    ))}
                  </div>
                )}
                {manualCompanyName.trim() && (
                  <p className="text-[10px] text-[#64748b]">
                    {manualLinkedClient
                      ? <>Ya es cliente en ECO: se enlaza a <strong className="text-[#501f92]">{manualLinkedClient.name}</strong></>
                      : <>Empresa nueva: queda como prospecto. El cliente se crea en ECO cuando el negocio se gana.</>}
                  </p>
                )}
              </div>
            </>
          )}

          {/* Nombre / Título del negocio */}
          <div className="space-y-1">
            <label className="font-bold text-[#475569] block">
              Nombre del negocio:{' '}
              <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              required
              placeholder="Ej: Rediseño ecommerce Bonafont..."
              value={title}
              onChange={(e) => { setTitle(e.target.value); setTitleIsAuto(!e.target.value.trim()); }}
              className="w-full p-2.5 rounded-xl border border-[#cbd5e1] text-[#0f172a] font-bold focus:ring-2 focus:ring-[#501f92] text-xs bg-white"
            />
          </div>

          {/* Brief (opcional) */}
          <div className="space-y-1">
            <label className="font-bold text-[#475569] block">
              Brief:
            </label>
            <textarea
              rows={6}
              placeholder="Contexto y requerimiento recibido del cliente"
              value={briefText}
              onChange={(e) => setBriefText(e.target.value)}
              className="w-full p-2.5 rounded-xl border border-[#cbd5e1] text-[#0f172a] bg-white focus:ring-2 focus:ring-[#501f92] text-xs min-h-[120px] resize-y"
            />
          </div>

          {/* Contacto Principal & Email (en modo manual) */}
          {mode === 'manual' && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <label className="font-bold text-[#475569] block">Contacto principal: <span className="text-red-500">*</span></label>
                <input
                  type="text"
                  placeholder="Ej: Carlos Mendoza"
                  value={manualContactName}
                  onChange={(e) => setManualContactName(e.target.value)}
                  className="w-full p-2.5 rounded-xl border border-[#cbd5e1] text-[#0f172a] bg-white focus:ring-2 focus:ring-[#501f92] text-xs"
                />
              </div>

              <div className="space-y-1">
                <label className="font-bold text-[#475569] block">Correo del contacto: <span className="text-red-500">*</span></label>
                <input
                  type="email"
                  placeholder="carlos@empresa.com"
                  value={manualContactEmail}
                  onChange={(e) => setManualContactEmail(e.target.value)}
                  className="w-full p-2.5 rounded-xl border border-[#cbd5e1] text-[#0f172a] bg-white focus:ring-2 focus:ring-[#501f92] text-xs"
                />
              </div>

              <div className="space-y-1">
                <label className="font-bold text-[#475569] block">Cargo:</label>
                <input
                  type="text"
                  placeholder="Ej: Gerente de marca"
                  value={manualContactRole}
                  onChange={(e) => setManualContactRole(e.target.value)}
                  className="w-full p-2.5 rounded-xl border border-[#cbd5e1] text-[#0f172a] bg-white focus:ring-2 focus:ring-[#501f92] text-xs"
                />
              </div>
            </div>
          )}

          {/* Responsable de alcance y Owner comercial (Multi-check) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            {/* Responsable de Alcance (Multi-check) */}
            <div className="space-y-1 relative" ref={leadersDropdownRef}>
              <div className="flex items-center justify-between">
                <label className="font-bold text-[#475569] block text-xs">
                  Responsables del alcance:{' '}
                  <span className="text-red-500">*</span>
                </label>
                <span className="text-[10px] text-[#64748b] font-semibold">
                  {selectedLeadUserIds.length} {selectedLeadUserIds.length === 1 ? 'seleccionado' : 'seleccionados'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setLeadersOpen((prev) => !prev);
                  setCommercialOpen(false);
                }}
                className={`w-full p-2.5 rounded-xl border text-left text-xs flex items-center justify-between transition-all bg-white cursor-pointer ${
                  selectedLeadUserIds.length === 0
                    ? 'border-red-300 ring-1 ring-red-200'
                    : 'border-[#cbd5e1] hover:border-[#501f92] focus:ring-2 focus:ring-[#501f92]'
                }`}
              >
                <span className="truncate font-semibold text-[#0f172a]">
                  {selectedLeadUserIds.length === 0
                    ? 'Seleccionar responsable(s)...'
                    : selectedLeadUserIds.length === 1
                    ? eligibleLeaders.find((u) => u.id === selectedLeadUserIds[0])?.name || '1 líder'
                    : `${eligibleLeaders.find((u) => u.id === selectedLeadUserIds[0])?.name} +${selectedLeadUserIds.length - 1} más`}
                </span>
                <ChevronDown className={`w-3.5 h-3.5 text-[#64748b] transition-transform ${leadersOpen ? 'rotate-180' : ''}`} />
              </button>

              {leadersOpen && (
                <div className="absolute left-0 right-0 top-full mt-1 z-30 bg-white border border-[#cbd5e1] rounded-2xl shadow-xl p-2 space-y-1 max-h-56 overflow-y-auto animate-in fade-in duration-150">
                  <div className="flex items-center justify-between pb-1.5 px-1 border-b border-[#f1f5f9] text-[10px]">
                    <span className="font-bold text-[#64748b] uppercase tracking-wider">Líderes disponibles</span>
                    <div className="flex items-center gap-1.5 font-bold">
                      <button
                        type="button"
                        onClick={() => setSelectedLeadUserIds(eligibleLeaders.map((u) => u.id))}
                        className="text-[#501f92] hover:underline cursor-pointer"
                      >
                        Todos
                      </button>
                      <span className="text-[#cbd5e1]">·</span>
                      <button
                        type="button"
                        onClick={() => setSelectedLeadUserIds([])}
                        className="text-[#64748b] hover:underline cursor-pointer"
                      >
                        Limpiar
                      </button>
                    </div>
                  </div>
                  <div className="space-y-0.5 pt-1">
                    {eligibleLeaders.map((u) => {
                      const isChecked = selectedLeadUserIds.includes(u.id);
                      return (
                        <label
                          key={u.id}
                          className="flex items-center gap-2.5 p-2 rounded-xl hover:bg-[#f8fafc] cursor-pointer text-xs transition-colors"
                        >
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => {
                              setSelectedLeadUserIds((prev) =>
                                isChecked ? prev.filter((id) => id !== u.id) : [...prev, u.id]
                              );
                            }}
                            className="w-4 h-4 rounded text-[#501f92] focus:ring-[#501f92] border-[#cbd5e1] cursor-pointer accent-[#501f92]"
                          />
                          <div className="min-w-0 flex-1">
                            <span className="font-bold text-[#0f172a] block truncate">{u.name}</span>
                            <span className="text-[10px] text-[#64748b] block truncate">{userRoleLabel(u, 'Líder')}</span>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Owner Comercial en Uhura (Multi-check) */}
            <div className="space-y-1 relative" ref={commercialDropdownRef}>
              <div className="flex items-center justify-between">
                <label className="font-bold text-[#475569] block text-xs">
                  Responsable comercial:{' '}
                  <span className="text-red-500">*</span>
                </label>
                <span className="text-[10px] text-[#64748b] font-semibold">
                  {commercialUserIds.length} {commercialUserIds.length === 1 ? 'seleccionado' : 'seleccionados'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setCommercialOpen((prev) => !prev);
                  setLeadersOpen(false);
                }}
                className={`w-full p-2.5 rounded-xl border text-left text-xs flex items-center justify-between transition-all bg-white cursor-pointer ${
                  commercialUserIds.length === 0
                    ? 'border-red-300 ring-1 ring-red-200'
                    : 'border-[#cbd5e1] hover:border-[#501f92] focus:ring-2 focus:ring-[#501f92]'
                }`}
              >
                <span className="truncate font-semibold text-[#0f172a]">
                  {commercialUserIds.length === 0
                    ? 'Seleccionar comercial(es)...'
                    : commercialUserIds.length === 1
                    ? commercialUsers.find((u) => u.id === commercialUserIds[0])?.name || '1 comercial'
                    : `${commercialUsers.find((u) => u.id === commercialUserIds[0])?.name} +${commercialUserIds.length - 1} más`}
                </span>
                <ChevronDown className={`w-3.5 h-3.5 text-[#64748b] transition-transform ${commercialOpen ? 'rotate-180' : ''}`} />
              </button>

              {commercialOpen && (
                <div className="absolute left-0 right-0 top-full mt-1 z-30 bg-white border border-[#cbd5e1] rounded-2xl shadow-xl p-2 space-y-1 max-h-56 overflow-y-auto animate-in fade-in duration-150">
                  <div className="flex items-center justify-between pb-1.5 px-1 border-b border-[#f1f5f9] text-[10px]">
                    <span className="font-bold text-[#64748b] uppercase tracking-wider">Equipo Comercial</span>
                    <div className="flex items-center gap-1.5 font-bold">
                      <button
                        type="button"
                        onClick={() => setCommercialUserIds(commercialUsers.map((u) => u.id))}
                        className="text-[#ea580c] hover:underline cursor-pointer"
                      >
                        Todos
                      </button>
                      <span className="text-[#cbd5e1]">·</span>
                      <button
                        type="button"
                        onClick={() => setCommercialUserIds([])}
                        className="text-[#64748b] hover:underline cursor-pointer"
                      >
                        Limpiar
                      </button>
                    </div>
                  </div>
                  <div className="space-y-0.5 pt-1">
                    {commercialUsers.map((u) => {
                      const isChecked = commercialUserIds.includes(u.id);
                      return (
                        <label
                          key={u.id}
                          className="flex items-center gap-2.5 p-2 rounded-xl hover:bg-[#f8fafc] cursor-pointer text-xs transition-colors"
                        >
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => {
                              setCommercialUserIds((prev) =>
                                isChecked ? prev.filter((id) => id !== u.id) : [...prev, u.id]
                              );
                            }}
                            className="w-4 h-4 rounded text-[#ea580c] focus:ring-[#ea580c] border-[#cbd5e1] cursor-pointer accent-[#ea580c]"
                          />
                          <div className="min-w-0 flex-1">
                            <span className="font-bold text-[#0f172a] block truncate">{u.name}</span>
                            <span className="text-[10px] text-[#64748b] block truncate">{userRoleLabel(u, 'Comercial')}</span>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Fecha límite del dimensionamiento técnico (no es la entrega del proyecto) */}
          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <label className="font-bold text-[#475569] block">
                Fecha límite del alcance: <span className="text-red-500">*</span>
              </label>
              <span className="text-[10px] font-semibold text-[#501f92] bg-[#f5f3ff] px-2 py-0.5 rounded">
                Para el líder técnico
              </span>
            </div>
            <input
              type="date"
              required
              value={deliveryDate}
              onChange={(e) => {
                setDeliveryDate(e.target.value);
                setDeliveryError('');
              }}
              className="w-full p-2.5 rounded-xl border border-[#cbd5e1] text-[#0f172a] font-medium bg-white focus:ring-2 focus:ring-[#501f92] text-xs"
            />
            {deliveryError && <p className="text-[11px] text-red-500 font-bold">{deliveryError}</p>}
          </div>

          {/* Carpeta Google Drive (Screenshot 2) */}
          <div className="p-3.5 bg-[#f8fafc] rounded-2xl border border-[#e2e8f0] space-y-1.5">
            <label className="font-bold text-[#334155] flex items-center gap-1.5 text-xs">
              <Folder className="w-4 h-4 text-[#501f92]" />
              <span>Carpeta Google Drive:</span>
              <span className="text-red-500">*</span>
            </label>
            <input
              type="url"
              placeholder="https://drive.google.com/drive/folders/..."
              value={driveFolderUrl}
              onChange={(e) => setDriveFolderUrl(e.target.value)}
              className="w-full p-2.5 rounded-xl border border-[#cbd5e1] text-xs text-[#0f172a] bg-white focus:ring-2 focus:ring-[#501f92]"
            />
            {driveFolderUrl.trim() && !isDriveValid ? (
              <p className="text-[11px] text-red-500 font-bold">Pega el enlace completo de la carpeta (empieza por https://).</p>
            ) : (
              <p className="text-[10.5px] text-[#64748b]">
                Brief, propuesta y documentos. Si se gana, pasa al proyecto y al cliente («Ver carpeta»): ahí Comercial deja los insumos y el equipo los entregables.
              </p>
            )}
          </div>

          {/* Footer Actions */}
          <div className="pt-3 border-t border-[#f1f5f9] flex items-center justify-between flex-wrap gap-2">
            {needsDealChoice ? (
              <p className="text-[11px] text-[#c2410c] font-semibold">
                Elige si es uno de los negocios que ya están en HubSpot.
              </p>
            ) : (
              <p className="text-[11px] text-[#64748b] italic">
                El líder decidirá si usar plantilla o hacer a medida al abrir <strong>Alcance</strong>.
              </p>
            )}

            <div className="flex items-center gap-2 ml-auto">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-semibold text-[#64748b] hover:bg-[#f1f5f9] rounded-xl transition-colors cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={!isFormValid || busy}
                aria-busy={busy}
                className="px-5 py-2.5 text-xs font-bold text-white bg-[#501f92] hover:bg-[#3d1572] disabled:bg-[#cbd5e1] disabled:cursor-not-allowed rounded-xl shadow-xs transition-all cursor-pointer flex items-center gap-2 hover:scale-[1.01]"
              >
                <CheckCircle2 className="w-4 h-4 text-[#d4ff4a]" />
                <span>{busy ? 'Guardando…' : 'Crear negocio'}</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
