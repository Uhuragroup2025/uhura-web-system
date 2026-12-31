import { NewBusinessOpportunity } from '../types';

const EXAMPLE_ID = 'opp-ejemplo-1';
const EXAMPLE_QUOTE_ID = 'quote-ejemplo-1';
const AT = '2026-12-28T10:00:00-05:00';
const activity = (n: number, deliverable: string, title: string, role: string, hours: number) => ({
  id: `act-ejemplo-${n}`, quoteDeliverableId: deliverable, title, roleId: role, roleName: role, estimatedHours: hours, order: n
});
const budgets = (deliverable: string, rows: [string, number][]) =>
  rows.map(([role, hours], i) => ({ id: `rb-${deliverable}-${i + 1}`, quoteDeliverableId: deliverable, roleId: role, roleName: role, quotedHours: hours }));

/**
 * Negocios iniciales de New Business. Solo uno, ficticio y ya cotizado, para probar las etapas de HubSpot sin
 * crear un negocio desde cero (§68, pedido de Pao, 30 Dic 2026). Al recargar vuelve a «Cotizado».
 */
export const INITIAL_NEW_BUSINESS_OPPORTUNITIES: NewBusinessOpportunity[] = [
  {
    id: EXAMPLE_ID,
    title: 'Tienda en línea',
    type: 'new_client',
    clientId: null,
    prospectAccountName: 'Cliente de ejemplo',
    leadUserId: 'u-2',
    leadUserIds: ['u-2'],
    leadUserName: 'Paola Monsalve',
    commercialOwner: 'Catalina Tejada, Ana María Giraldo',
    hubspotCompanyId: 'hs-comp-ejemplo',
    hubspotContactId: null,
    hubspotBriefNoteId: null,
    hubspotDealStage: null,
    briefSummary: 'Negocio ficticio para probar las etapas: el cliente pide una tienda en línea con su catálogo.',
    status: 'quoted',
    startConditions: {
      contractSignedRequired: true, contractSignedCompleted: false, downPaymentRequired: 'required', downPaymentPercentage: 50,
      downPaymentReceived: false, fiscalDocsRequiredBeforeBilling: true, fiscalDocsCompleted: false, onboardingCompleted: false
    },
    quotes: [
      {
        id: EXAMPLE_QUOTE_ID,
        opportunityId: EXAMPLE_ID,
        versionLabel: 'V1 - Alcance Base',
        order: 1,
        status: 'draft',
        totalHoursRollup: 60,
        estimatedWeeks: 6,
        externalFinanceSheetUrl: 'https://docs.google.com/spreadsheets/d/ejemplo',
        marginPercent: 35,
        deliverables: [
          {
            id: 'del-ejemplo-1', quoteId: EXAMPLE_QUOTE_ID, name: 'Diseño de la tienda', order: 1, totalHoursRollup: 24,
            roleBudgets: budgets('del-ejemplo-1', [['Digital Designer', 24]]),
            backlogItems: [
              activity(1, 'del-ejemplo-1', 'Diseño de las pantallas', 'Digital Designer', 16),
              activity(2, 'del-ejemplo-1', 'Ajustes de diseño', 'Digital Designer', 8)
            ]
          },
          {
            id: 'del-ejemplo-2', quoteId: EXAMPLE_QUOTE_ID, name: 'Montaje de la tienda', order: 2, totalHoursRollup: 36,
            roleBudgets: budgets('del-ejemplo-2', [['Front-End Dev', 36]]),
            backlogItems: [
              activity(3, 'del-ejemplo-2', 'Montaje del catálogo', 'Front-End Dev', 28),
              activity(4, 'del-ejemplo-2', 'Pruebas y salida', 'Front-End Dev', 8)
            ]
          }
        ],
        commercialStructure: [
          {
            serviceId: 'svc-ejemplo-1',
            serviceName: 'Tienda en línea',
            modality: 'fixed_project',
            weeksRef: 6,
            totalValue: 12000000,
            deliverableIds: ['del-ejemplo-1', 'del-ejemplo-2'],
            hubspotDealId: 'hs-deal-ejemplo-1',
            hubspotDealName: 'Tienda en línea — Cliente de ejemplo',
            hubspotDealStage: 'Elaboración de propuesta y cotización',
            hubspotSyncedValue: 12000000,
            hubspotSyncedCurrency: 'COP',
            hubspotLastSyncedAt: AT
          }
        ],
        createdAt: AT,
        updatedAt: AT
      }
    ],
    createdAt: AT,
    updatedAt: AT
  }
];
