import type { EconomicSeries } from '../../../types';

export interface EBEProductiveOptions { includeCommunication?: boolean }

export interface EBEProductiveExplanation {
  name: string;
  description: string;
  methodology: {
    indicators: string[];
    calculation: string;
    sectors: string[];
  };
  configuration: Record<string, unknown>;
  dataRequirements: {
    sectorCodes: string[];
    stoIndicators: string[];
    frequency: 'annual';
    filters: Record<string, string>;
  };
  notes: string[];
}

export function buildEBEProductive(branches: EconomicSeries, opts: EBEProductiveOptions = {}): EconomicSeries {
  const includeCommunication = opts.includeCommunication ?? true;
  const core = includeCommunication ? ['A','B','C','D','E','F','G','H','J'] : ['A','B','C','D','E','F','G','H'];

  const stoPriority: Array<'B2G' | 'B2A3G'> = ['B2G', 'B2A3G'];
  let selectedSto: 'B2G' | 'B2A3G' | null = null;
  let ebeByYear: Map<number, number> = new Map();

  for (const sto of stoPriority) {
    const aggregated = collectProductiveEBE(branches, sto, core);
    if (aggregated.size > 0) {
      selectedSto = sto;
      ebeByYear = aggregated;
      break;
    }
  }

  const years = Array.from(ebeByYear.keys()).sort((a,b)=>a-b);
  const data = years.map((y) => ({
    value: ebeByYear.get(y) || 0,
    date: new Date(String(y)),
    frequency: 'annual' as const,
    unit: 'XDC',
    metadata: { includeCommunication, indicator: selectedSto ?? 'B2G' }
  }));
  return {
    id: 'insee_productive_ebe',
    name: 'INSEE Productive EBE',
    description: 'B2G (or B2A3G) for productive sectors A–H (+J) and S11',
    source: 'INSEE MELoDI',
    frequency: 'annual',
    unit: 'XDC',
    data,
    lastUpdated: new Date(),
    tags: ['ebe','productive']
  };
}

export function explainProductiveEBE(options?: EBEProductiveOptions): EBEProductiveExplanation {
  const includeCommunication = options?.includeCommunication ?? true;
  const sectors = (includeCommunication
    ? ['A','B','C','D','E','F','G','H','J']
    : ['A','B','C','D','E','F','G','H']).map((c) => `A38_${c}`);

  return {
    name: 'Productive EBE (INSEE)',
    description:
      'Sum of B2G (or B2A3G) for productive sectors (A–H [+J]) in S11 with PRICES=V and UNIT=XDC.',
    methodology: {
      indicators: ['B2G', 'B2A3G'],
      calculation: 's = ∑ B2G_{S11,productive}',
      sectors,
    },
    configuration: { includeCommunication },
    dataRequirements: {
      sectorCodes: sectors,
      stoIndicators: ['B2G', 'B2A3G'],
      frequency: 'annual',
      filters: { PRICES: 'V', UNIT_MEASURE: 'XDC', REF_SECTOR: 'S11' },
    },
    notes: [
      'Tries B2G first; falls back to B2A3G when unavailable.',
      'If no by-activity data exists, datasource falls back to totals from branches or aggregates.',
    ],
  };
}

function collectProductiveEBE(
  branches: EconomicSeries,
  sto: 'B2G' | 'B2A3G',
  core: string[]
): Map<number, number> {
  const totals = new Map<number, number>();
  for (const point of branches.data) {
    if (point.metadata?.STO !== sto) continue;
    if (point.metadata?.PRICES !== 'V' || point.metadata?.UNIT_MEASURE !== 'XDC' || point.metadata?.REF_SECTOR !== 'S11') continue;
    const activity = String(point.metadata?.ACTIVITY ?? '');
    const code = activity.charAt(0);
    if (!core.includes(code)) continue;
    const year = point.date.getFullYear();
    totals.set(year, (totals.get(year) || 0) + point.value);
  }
  return totals;
}

