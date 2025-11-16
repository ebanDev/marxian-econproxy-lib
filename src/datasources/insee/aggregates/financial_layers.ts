import type { EconomicDataPoint, EconomicSeries } from '../../../types';
import { buildProductiveWages, type ProductiveWagesOptions } from './productive_wages';
import { buildEBEProductive } from './ebe_productive';
import { buildEBETotalS11 } from './ebe_total_s11';

export interface FinancialAppropriationOptions extends ProductiveWagesOptions {}
export interface FinancialLayersExplanation {
  name: string;
  description: string;
  methodology: {
    indicators: string[];
    calculation: string;
    layers: Record<string, string>;
  };
  configuration: Record<string, unknown>;
  dataRequirements: {
    stoIndicators: string[];
    frequency: 'annual';
    filters: Record<string, string>;
  };
  notes: string[];
}

interface FinancialLayerMaps {
  dividends: Map<number, number>;
  rents: Map<number, number>;
  interestReceived: Map<number, number>;
  otherRent: Map<number, number>;
  interestPaidHouseholds: Map<number, number>;
  interestPaidSNF: Map<number, number>;
  financialServices: Map<number, number>;
}

interface BuildFinancialLayersArgs {
  branches: EconomicSeries;
  agregats: EconomicSeries;
  conso: EconomicSeries;
  options?: FinancialAppropriationOptions;
}

export function buildFinancialAppropriationLayers({
  branches,
  agregats,
  conso,
  options
}: BuildFinancialLayersArgs): EconomicSeries {
  const wagesSeries = buildProductiveWages(branches, agregats, options);
  const ebeSeries = buildEBEProductive(branches, { includeCommunication: options?.includeCommunication });
  const ebeFallbackBranches = buildTotalS11EBEFromBranches(branches);
  const ebeFallbackAggregates = buildEBETotalS11(agregats);

  const wagesMap = seriesToYearMap(wagesSeries);
  const ebeMap = mergeSurplusMaps(
    seriesToYearMap(ebeSeries),
    seriesToYearMap(ebeFallbackBranches),
    seriesToYearMap(ebeFallbackAggregates)
  );
  const financialMaps = buildFinancialLayerMaps(agregats, conso, wagesMap);

  const years = Array.from(wagesMap.keys()).sort((a, b) => a - b);
  const data = years.map((year) => {
    const wages = wagesMap.get(year) ?? 0;
    const ebe = ebeMap.get(year) ?? 0;
    const eSimple = wages > 0 ? ebe / wages : 0;

    const dividends = financialMaps.dividends.get(year) ?? 0;
    const rents = financialMaps.rents.get(year) ?? 0;
    const interestReceived = financialMaps.interestReceived.get(year) ?? 0;
    const otherRent = financialMaps.otherRent.get(year) ?? 0;
    const interestPaidSNF = financialMaps.interestPaidSNF.get(year) ?? 0;
    const interestPaidHouseholds = financialMaps.interestPaidHouseholds.get(year) ?? 0;
    const financialServices = financialMaps.financialServices.get(year) ?? 0;

    const productionTotal = dividends + rents + interestReceived + otherRent + interestPaidSNF;
    const circulationTotal = interestPaidHouseholds + financialServices;
    const eExtended = eSimple + productionTotal + circulationTotal;

    return {
      value: eExtended,
      date: new Date(`${year}`),
      frequency: 'annual' as const,
      unit: 'ratio',
      metadata: {
        wages,
        surplusValue: ebe,
        e_simple: eSimple,
        productionClaims: {
          ratio: productionTotal,
          dividends,
          rents,
          interestReceived,
          otherRent,
          interestPaidSNF,
        },
        circulationClaims: {
          ratio: circulationTotal,
          interestPaidHouseholds,
          financialServices,
        },
        e_extended: eExtended,
        options: {
          includeCommunication: options?.includeCommunication ?? true,
          includeMixedIncome: options?.includeMixedIncome ?? true,
          alpha: options?.includeMixedIncome === false ? 0 : options?.alpha ?? 0.6,
        },
      },
    } satisfies EconomicDataPoint;
  });

  return {
    id: 'insee_exploitation_extended',
    name: 'INSEE Extended Exploitation Rate (e**)',
    description: 'Rate of surplus value extended with financial revendications (production and circulation layers).',
    source: 'INSEE MELoDI',
    frequency: 'annual',
    unit: 'ratio',
    data,
    lastUpdated: new Date(),
    tags: ['exploitation', 'financial', 'layers', 'insee'],
  };
}

export function explainFinancialAppropriationLayers(
  options?: FinancialAppropriationOptions,
): FinancialLayersExplanation {
  const includeCommunication = options?.includeCommunication ?? true;
  const includeMixedIncome = options?.includeMixedIncome ?? true;
  const alpha = includeMixedIncome ? options?.alpha ?? 0.6 : 0;
  return {
    name: 'Extended Exploitation (financial layers)',
    description:
      'Adds dividends, rents, interest flows, and financial services to the simplified exploitation rate to capture financial appropriation of surplus and wages.',
    methodology: {
      indicators: ['B2G', 'D1', 'D4', 'D45', 'D41', 'D41R', 'D42/D421', 'P31/P3/P4'],
      calculation: 'e** = e_simple + (dividendes + loyers + intérêts reçus + résidu D4 + intérêts SNF) + (intérêts ménages + services financiers)',
      layers: {
        baseline: 'e_simple = B2G_{S11,productif} / Salaires_productifs',
        surplusClaims: 'Dividendes + loyers financiers + intérêts reçus + résidu D4 + intérêts versés par les SNF',
        salaryClaims: 'Intérêts versés par les ménages + services financiers marchands (K64–K66)',
      },
    },
    configuration: {
      includeCommunication,
      includeMixedIncome,
      alpha,
    },
    dataRequirements: {
      stoIndicators: ['B2G', 'D1', 'D4', 'D45', 'D41', 'D41R', 'D42', 'D421', 'P31', 'P3', 'P4'],
      frequency: 'annual',
      filters: { PRICES: 'V', UNIT_MEASURE: 'XDC' },
    },
    notes: [
      'All ratios are normalised by productive wages (salaires productifs).',
      'Dividendes utilisent D42 ou D421 selon disponibilité (compte courant).',
      'Loyers financiers (D45) et D4 résiduel s’appuient sur les contreparties disponibles pour S11.',
      'Les services financiers agrègent la consommation finale des ménages sur les produits K64-K66.',
    ],
  };
}

function buildFinancialLayerMaps(
  agregats: EconomicSeries,
  conso: EconomicSeries,
  wagesMap: Map<number, number>
): FinancialLayerMaps {
  const dividendCode = detectDividendCode(agregats);
  const aggregatesFilters = {
    prices: 'V',
    unit: 'XDC',
  } as const;

  const dividendsRaw = sumByYearWhere(agregats, (point) =>
    matchMetadata(point, aggregatesFilters) &&
    point.metadata?.REF_SECTOR === 'S11' &&
    point.metadata?.STO === dividendCode &&
    matchesAccountingEntry(point, 'C') &&
    matchesCounterpartArea(point, ['W0', 'W2'])
  );

  const rentsRaw = sumByYearWhere(agregats, (point) =>
    matchMetadata(point, aggregatesFilters) &&
    point.metadata?.REF_SECTOR === 'S11' &&
    point.metadata?.STO === 'D45' &&
    matchesAccountingEntry(point, 'C') &&
    matchesCounterpartSector(point, ['S12', 'S14', 'S2'])
  );

  let interestReceivedRaw = sumByYearWhere(agregats, (point) =>
    matchMetadata(point, aggregatesFilters) &&
    point.metadata?.REF_SECTOR === 'S11' &&
    point.metadata?.STO === 'D41R' &&
    matchesAccountingEntry(point, 'C') &&
    matchesCounterpartSector(point, ['S12', 'S14', 'S2'])
  );

  if (interestReceivedRaw.size === 0) {
    interestReceivedRaw = sumByYearWhere(agregats, (point) =>
      matchMetadata(point, aggregatesFilters) &&
      point.metadata?.REF_SECTOR === 'S11' &&
      point.metadata?.STO === 'D41' &&
      matchesAccountingEntry(point, 'C') &&
      matchesCounterpartSector(point, ['S12', 'S14', 'S2'])
    );
  }

  const d4TotalRaw = sumByYearWhere(agregats, (point) =>
    matchMetadata(point, aggregatesFilters) &&
    point.metadata?.REF_SECTOR === 'S11' &&
    point.metadata?.STO === 'D4' &&
    matchesAccountingEntry(point, 'C') &&
    matchesCounterpartSector(point, ['S12', 'S14', 'S2'])
  );

  const interestPaidHouseholdsRaw = sumByYearWhere(agregats, (point) =>
    matchMetadata(point, aggregatesFilters) &&
    point.metadata?.REF_SECTOR === 'S14' &&
    point.metadata?.STO === 'D41' &&
    matchesAccountingEntry(point, 'D')
  );

  const interestPaidSNFRaw = sumByYearWhere(agregats, (point) =>
    matchMetadata(point, aggregatesFilters) &&
    point.metadata?.REF_SECTOR === 'S11' &&
    point.metadata?.STO === 'D41' &&
    matchesAccountingEntry(point, 'D')
  );

  const servicesRaw = sumByYearWhere(conso, (point) => {
    const meta = point.metadata || {};
    if (meta.FREQ !== 'A' || meta.PRICES !== 'V' || meta.UNIT_MEASURE !== 'XDC') return false;
    if (!['S14B', 'S14', 'S14_S15'].includes(meta.REF_SECTOR || '')) return false;
    if (!['P31', 'P3', 'P4'].includes(meta.STO || '')) return false;
    const product = (meta.PRODUCT || '').toUpperCase();
    const regex = /(?:^|_)K(?:64|65|66)\b|^CPA_K(?:64|65|66)\b|^138G_K(?:64|65|66)\b/;
    return regex.test(product);
  });

  const dividends = toRatioMap(dividendsRaw, wagesMap);
  const rents = toRatioMap(rentsRaw, wagesMap);
  const interestReceived = toRatioMap(interestReceivedRaw, wagesMap);
  const d4Total = toRatioMap(d4TotalRaw, wagesMap);
  const interestPaidHouseholds = toRatioMap(interestPaidHouseholdsRaw, wagesMap);
  const interestPaidSNF = toRatioMap(interestPaidSNFRaw, wagesMap);
  const financialServices = toRatioMap(servicesRaw, wagesMap);

  const otherRent = new Map<number, number>();
  const years = new Set<number>([
    ...dividends.keys(),
    ...rents.keys(),
    ...interestReceived.keys(),
    ...d4Total.keys(),
  ]);

  years.forEach((year) => {
    const residual = (d4Total.get(year) ?? 0) - ((dividends.get(year) ?? 0) + (rents.get(year) ?? 0) + (interestReceived.get(year) ?? 0));
    otherRent.set(year, Math.max(residual, 0));
  });

  return {
    dividends,
    rents,
    interestReceived,
    otherRent,
    interestPaidHouseholds,
    interestPaidSNF,
    financialServices,
  };
}

function detectDividendCode(agregats: EconomicSeries): string {
  const codes = new Set<string>();
  agregats.data.forEach((point) => {
    if (point.metadata?.STO) {
      codes.add(point.metadata.STO);
    }
  });
  return codes.has('D42') ? 'D42' : 'D421';
}

function matchMetadata(point: EconomicDataPoint, filters: { prices: string; unit: string }): boolean {
  return (
    point.metadata?.PRICES === filters.prices &&
    point.metadata?.UNIT_MEASURE === filters.unit
  );
}

function matchesCounterpartArea(point: EconomicDataPoint, allowed: string[]): boolean {
  if (!allowed.length) return true;
  const area = point.metadata?.COUNTERPART_AREA;
  if (!area) return false;
  return allowed.includes(area);
}

function matchesCounterpartSector(point: EconomicDataPoint, allowed: string[]): boolean {
  if (!allowed.length) return true;
  const sector = point.metadata?.COUNTERPART_SECTOR;
  if (!sector) return true;
  return allowed.includes(sector);
}

function matchesAccountingEntry(point: EconomicDataPoint, entry: 'C' | 'D'): boolean {
  const value = point.metadata?.ACCOUNTING_ENTRY;
  if (!value) return true;
  return value === entry;
}

function sumByYearWhere(series: EconomicSeries, predicate: (point: EconomicDataPoint) => boolean): Map<number, number> {
  const totals = new Map<number, number>();
  for (const point of series.data) {
    if (!predicate(point)) continue;
    const year = point.date instanceof Date ? point.date.getFullYear() : new Date(point.date).getFullYear();
    totals.set(year, (totals.get(year) ?? 0) + point.value);
  }
  return totals;
}

function seriesToYearMap(series: EconomicSeries): Map<number, number> {
  const totals = new Map<number, number>();
  series.data.forEach((point) => {
    const year = point.date instanceof Date ? point.date.getFullYear() : new Date(point.date).getFullYear();
    totals.set(year, (totals.get(year) ?? 0) + point.value);
  });
  return totals;
}

function toRatioMap(values: Map<number, number>, denominator: Map<number, number>): Map<number, number> {
  const ratios = new Map<number, number>();
  values.forEach((value, year) => {
    const base = denominator.get(year) ?? 0;
    ratios.set(year, base > 0 ? value / base : 0);
  });
  return ratios;
}

function mergeSurplusMaps(
  primary: Map<number, number>,
  secondary: Map<number, number>,
  tertiary: Map<number, number>
): Map<number, number> {
  const merged = new Map<number, number>();
  const years = new Set<number>([...primary.keys(), ...secondary.keys(), ...tertiary.keys()]);
  years.forEach((year) => {
    const value = primary.get(year) ?? secondary.get(year) ?? tertiary.get(year);
    if (typeof value === 'number') {
      merged.set(year, value);
    }
  });
  return merged;
}

export function buildTotalS11EBEFromBranches(branches: EconomicSeries): EconomicSeries {
  const stoPriority: Array<'B2G' | 'B2A3G'> = ['B2G', 'B2A3G'];
  let selectedSto: 'B2G' | 'B2A3G' | null = null;
  let totals: Map<number, number> = new Map();

  for (const sto of stoPriority) {
    const aggregated = collectBranchTotalEBE(branches, sto);
    if (aggregated.size > 0) {
      selectedSto = sto;
      totals = aggregated;
      break;
    }
  }

  const data: EconomicDataPoint[] = Array.from(totals.keys())
    .sort((a, b) => a - b)
    .map((year) => ({
      value: totals.get(year) ?? 0,
      date: new Date(`${year}`),
      frequency: 'annual' as const,
      unit: 'XDC',
      metadata: { indicator: selectedSto ?? 'B2G' }
    }));

  return {
    id: 'insee_ebe_total_s11_from_branches',
    name: 'INSEE EBE Total S11 (branches)',
    description: 'B2G/B2A3G totals for S11 when productive split missing',
    source: 'INSEE MELoDI',
    frequency: 'annual',
    unit: 'XDC',
    data,
    lastUpdated: new Date(),
    tags: ['ebe', 's11', 'fallback']
  };
}

function collectBranchTotalEBE(
  branches: EconomicSeries,
  sto: 'B2G' | 'B2A3G'
): Map<number, number> {
  const totals = new Map<number, number>();
  for (const point of branches.data) {
    if (point.metadata?.STO !== sto) continue;
    if (point.metadata?.PRICES !== 'V' || point.metadata?.UNIT_MEASURE !== 'XDC') continue;
    if (point.metadata?.REF_SECTOR !== 'S11') continue;
    const activity = point.metadata?.ACTIVITY ?? '_T';
    if (activity && activity !== '_T') continue;
    const year = point.date instanceof Date ? point.date.getFullYear() : new Date(point.date).getFullYear();
    totals.set(year, (totals.get(year) ?? 0) + point.value);
  }
  return totals;
}
