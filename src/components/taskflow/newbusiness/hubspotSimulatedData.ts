import { HubSpotDealStage } from '../types';

export interface HubSpotContactItem {
  id: string;
  name: string;
  email: string;
  phone?: string;
  role?: string;
}

export interface HubSpotMeetingNote {
  id: string;
  date: string;
  author: string;
  snippet: string;
  fullContent: string;
}

export interface HubSpotCompanyItem {
  id: string;
  name: string;
  domain: string;
  industry: string;
  contacts: HubSpotContactItem[];
  notes: HubSpotMeetingNote[];
}

export const HUBSPOT_SIMULATED_COMPANIES: HubSpotCompanyItem[] = [
  {
    id: 'hs-comp-danone',
    name: 'Danone S.A.',
    domain: 'danone.com',
    industry: 'Alimentos & Bebidas',
    contacts: [
      {
        id: 'hs-cnt-dan-01',
        name: 'Carlos Mendoza',
        email: 'carlos.mendoza@danone.com',
        phone: '+57 (311) 889-0012',
        role: 'Director de Marketing Digital'
      },
      {
        id: 'hs-cnt-dan-02',
        name: 'Valentina Restrepo',
        email: 'vrestrepo@danone.com',
        phone: '+57 (310) 554-1190',
        role: 'Product Lead Ecommerce'
      }
    ],
    notes: [
      {
        id: 'hs-note-dan-101',
        date: '24 Oct 2026',
        author: 'Luisa Fernanda Urazán (Comercial)',
        snippet: 'Reunión Discovery: Requieren rediseño completo de ecommerce Bonafont B2C y módulo corporativo con Pasarela PayU...',
        fullContent: 'Reunión Discovery: Requieren rediseño completo de ecommerce Bonafont B2C y módulo corporativo con Pasarela PayU. Necesitan lanzar en 6 semanas para temporada navideña. Presupuesto aprobado preliminar de 45M COP.'
      },
      {
        id: 'hs-note-dan-102',
        date: '18 Oct 2026',
        author: 'Catalina Gómez (Dirección Comercial)',
        snippet: 'Llamada de exploración inicial: Interés en servicio continuo de performance y pauta digital multicanal...',
        fullContent: 'Llamada de exploración inicial: Interés en servicio continuo de performance y pauta digital multicanal para Q1. Buscan agencia con reporting automatizado.'
      }
    ]
  },
  {
    id: 'hs-comp-geotours',
    name: 'GeoTours Colombia',
    domain: 'geotours.co',
    industry: 'Turismo & Hotelería',
    contacts: [
      {
        id: 'hs-cnt-geo-01',
        name: 'Mariana Restrepo',
        email: 'mrestrepo@geotours.co',
        phone: '+57 (314) 776-5544',
        role: 'Gerente General'
      },
      {
        id: 'hs-cnt-geo-02',
        name: 'Esteban Cárdenas',
        email: 'ecardenas@geotours.co',
        phone: '+57 (301) 332-9011',
        role: 'Coordinador de Operaciones'
      }
    ],
    notes: [
      {
        id: 'hs-note-geo-201',
        date: '25 Oct 2026',
        author: 'Luisa Fernanda Urazán (Comercial)',
        snippet: 'Briefing técnico: Portal turístico con motor de reservas sincronizado a Booking API y pagos en dólares y pesos...',
        fullContent: 'Briefing técnico: Portal turístico con motor de reservas sincronizado a Booking API y pagos en dólares y pesos. Duración estimada 8 semanas. Requieren cotización urgente.'
      }
    ]
  },
  {
    id: 'hs-comp-bambu',
    name: 'Bambú BPO',
    domain: 'bambubpo.com',
    industry: 'Servicios Empresariales',
    contacts: [
      {
        id: 'hs-cnt-bam-01',
        name: 'Felipe Jaramillo',
        email: 'felipe@bambubpo.com',
        phone: '+57 (300) 443-1289',
        role: 'VP de Crecimiento'
      }
    ],
    notes: [
      {
        id: 'hs-note-bam-301',
        date: '22 Oct 2026',
        author: 'Catalina Gómez (Dirección Comercial)',
        snippet: 'Reunión de alineación: Campaña integral B2B de generación de leads en LinkedIn y landing de conversión...',
        fullContent: 'Reunión de alineación: Campaña integral B2B de generación de leads en LinkedIn y landing de conversión. Modalidad mixta: landing puntual + fee mensual de creativos y pauta.'
      }
    ]
  },
  {
    id: 'hs-comp-acrip',
    name: 'Acrip Nacional',
    domain: 'acrip.co',
    industry: 'Gremial / RRHH',
    contacts: [
      {
        id: 'hs-cnt-acr-01',
        name: 'Beatriz Salazar',
        email: 'bsalazar@acrip.co',
        phone: '+57 (315) 880-9921',
        role: 'Directora de Comunicaciones'
      }
    ],
    notes: [
      {
        id: 'hs-note-acr-401',
        date: '26 Oct 2026',
        author: 'Luisa Fernanda Urazán (Comercial)',
        snippet: 'Nota de reunión: Rediseño del portal de afiliados y revista digital con sistema de suscripción y acceso privado...',
        fullContent: 'Nota de reunión: Rediseño del portal de afiliados y revista digital con sistema de suscripción y acceso privado. Alcance en 5 semanas.'
      }
    ]
  },
  {
    id: 'hs-comp-alqueria',
    name: 'Alquería S.A.',
    domain: 'alqueria.com.co',
    industry: 'Consumo Masivo',
    contacts: [
      {
        id: 'hs-cnt-alq-01',
        name: 'Andrés Morales',
        email: 'andres.morales@alqueria.com.co',
        phone: '+57 (312) 667-4400',
        role: 'Líder de Transformación Digital'
      }
    ],
    notes: [
      {
        id: 'hs-note-alq-501',
        date: '27 Oct 2026',
        author: 'Catalina Gómez (Dirección Comercial)',
        snippet: 'Discovery: App interna de seguimiento de rutas y micrositio de sostenibilidad para stakeholders...',
        fullContent: 'Discovery: App interna de seguimiento de rutas y micrositio de sostenibilidad para stakeholders. Esperan propuesta de arquitectura antes del viernes.'
      }
    ]
  }
];

export const HUBSPOT_PIPELINE_NAME = 'Pipeline de ventas';

/** Etapa en la que ECO crea los negocios (1 por servicio) cuando la cotización está lista. */
export const HUBSPOT_INITIAL_STAGE: HubSpotDealStage = 'Elaboración de propuesta y cotización';

/** Ganado para ECO: habilita convertir el servicio en proyecto. */
export const isWonHubSpotStage = (stage?: HubSpotDealStage | string | null) =>
  stage === 'Cierre ganado' || stage === 'Información enviada para facturación';

const OPEN_STAGE_BADGE = 'bg-[#fffbeb] text-[#b45309] border-[#fde68a]';

/**
 * Pipeline real de Uhura en HubSpot (en orden). En producción no se busca por nombre:
 * el administrador del sistema mapea en Integraciones › HubSpot qué etapa es «crear», «ganado»,
 * «perdido» y «enviado para facturar» (BACKEND_REQUIREMENTS §35).
 */
export const HUBSPOT_STAGES: { stage: HubSpotDealStage; description: string; badgeColor: string }[] = [
  { stage: 'Cita programada', description: 'Antes de ECO: Comercial agenda la primera cita.', badgeColor: OPEN_STAGE_BADGE },
  { stage: 'Reunión presentación UHURA y captura de necesidad', description: 'Antes de ECO: reunión con el cliente; de aquí sale la petición de alcance.', badgeColor: OPEN_STAGE_BADGE },
  { stage: 'Elaboración de propuesta y cotización', description: 'ECO crea aquí el negocio cuando la cotización está lista.', badgeColor: 'bg-[#501f92]/10 text-[#501f92] border-[#d8b4fe]' },
  { stage: 'Presentación de propuesta y envío a cliente', description: 'Comercial envió la propuesta al cliente.', badgeColor: 'bg-[#501f92]/10 text-[#501f92] border-[#d8b4fe]' },
  { stage: 'Ajustes cotización o propuesta', description: 'El cliente pidió cambios a la propuesta.', badgeColor: OPEN_STAGE_BADGE },
  { stage: 'Contrato o acuerdo enviado para firma', description: 'Contrato o acuerdo enviado; falta la firma.', badgeColor: OPEN_STAGE_BADGE },
  { stage: 'Cierre ganado', description: 'Servicio aprobado por el cliente. Habilita crear el proyecto.', badgeColor: 'bg-[#059669]/10 text-[#047857] border-[#a7f3d0]' },
  { stage: 'Cierre perdido', description: 'Servicio no aprobado. No se convierte en proyecto.', badgeColor: 'bg-[#dc2626]/10 text-[#dc2626] border-[#fecaca]' },
  { stage: 'Información enviada para facturación', description: 'Servicio aprobado y enviado a facturación. No bloquea el proyecto.', badgeColor: 'bg-[#3b82f6]/10 text-[#1d4ed8] border-[#bfdbfe]' }
];

export const searchHubspotCompanies = (query: string): HubSpotCompanyItem[] => {
  const q = query.toLowerCase().trim();
  if (!q) return HUBSPOT_SIMULATED_COMPANIES;
  return HUBSPOT_SIMULATED_COMPANIES.filter(
    (c) =>
      c.name.toLowerCase().includes(q) ||
      c.domain.toLowerCase().includes(q) ||
      c.industry.toLowerCase().includes(q)
  );
};

export const getHubspotCompanyById = (id?: string | null): HubSpotCompanyItem | undefined => {
  if (!id) return undefined;
  return HUBSPOT_SIMULATED_COMPANIES.find((c) => c.id === id);
};

let counter = 1000;
// Enlaces directos a HubSpot (15 Dic, como en producción). En producción el portal sale de la conexión
// con HubSpot; en el prototipo es un marcador. 0-2 = empresas, 0-3 = negocios.
const HUBSPOT_PORTAL_PLACEHOLDER = '0';
export const hubspotCompanyUrl = (companyId: string) =>
  `https://app.hubspot.com/contacts/${HUBSPOT_PORTAL_PLACEHOLDER}/record/0-2/${encodeURIComponent(companyId)}`;
export const hubspotDealRecordUrl = (dealId: string) =>
  `https://app.hubspot.com/contacts/${HUBSPOT_PORTAL_PLACEHOLDER}/record/0-3/${encodeURIComponent(dealId)}`;

export const generateSimulatedDealId = (serviceName: string): string => {
  counter += 1;
  const hash = Math.floor(10000 + Math.random() * 90000);
  return `hs-deal-${hash}`;
};

/**
 * Negocios que ya existen en HubSpot para una empresa (16 Dic 2026, §37.15). Caso real: 3T Medical, donde
 * Comercial creó el negocio en HubSpot antes que en ECO y lo dejó sin valores. En producción salen de la API
 * de HubSpot (negocios asociados a la empresa); aquí son de ejemplo.
 */
export interface HubSpotCompanyDeal {
  id: string;
  companyId: string;
  name: string;
  stage: HubSpotDealStage;
  amount?: number;
  ownerName?: string;
  createdAt: string; // ISO
}

export const HUBSPOT_SIMULATED_DEALS: HubSpotCompanyDeal[] = [
  { id: 'hs-deal-70114', companyId: 'hs-comp-danone', name: 'Danone - Ecommerce Bonafont', stage: 'Reunión presentación UHURA y captura de necesidad', ownerName: 'Luisa Fernanda Urazán', createdAt: '2026-12-02T15:00:00-05:00' },
  { id: 'hs-deal-70388', companyId: 'hs-comp-danone', name: 'Danone - Pauta Q1 2027', stage: 'Cita programada', amount: 18000000, ownerName: 'Catalina Tejada', createdAt: '2026-12-10T10:30:00-05:00' },
  { id: 'hs-deal-69021', companyId: 'hs-comp-danone', name: 'Danone - Landing Navidad 2025', stage: 'Cierre perdido', amount: 6000000, ownerName: 'Catalina Tejada', createdAt: '2025-11-03T09:00:00-05:00' },
  { id: 'hs-deal-70452', companyId: 'hs-comp-bambu', name: 'Bambú BPO - Campaña LinkedIn B2B', stage: 'Elaboración de propuesta y cotización', ownerName: 'Catalina Tejada', createdAt: '2026-12-12T11:00:00-05:00' }
];

/** Negocios abiertos de la empresa en HubSpot (sin «Cierre ganado», «Cierre perdido» ni «enviado a facturación»). */
export const getOpenHubspotDealsForCompany = (companyId?: string | null): HubSpotCompanyDeal[] => {
  if (!companyId) return [];
  return HUBSPOT_SIMULATED_DEALS.filter(
    (d) => d.companyId === companyId && d.stage !== 'Cierre perdido' && !isWonHubSpotStage(d.stage)
  );
};

/** La etapa más avanzada entre la que trae el negocio y «Elaboración de propuesta y cotización». */
export const stageAtLeastInitial = (stage: HubSpotDealStage): HubSpotDealStage => {
  const order = HUBSPOT_STAGES.map((s) => s.stage);
  return order.indexOf(stage) < order.indexOf(HUBSPOT_INITIAL_STAGE) ? HUBSPOT_INITIAL_STAGE : stage;
};
