import type { EconomicSeries } from '../../../types';

export interface ProductiveWagesOptions {
  includeCommunication?: boolean;
  includeMixedIncome?: boolean;
  alpha?: number;
}

export interface ProductiveWagesExplanation {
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

export function buildProductiveWages(
  branches: EconomicSeries,
  agregats: EconomicSeries,
  opts: ProductiveWagesOptions = {}
): EconomicSeries {
  const includeCommunication = opts.includeCommunication ?? true;
  const includeMixedIncome = opts.includeMixedIncome ?? true;
  const alpha = includeMixedIncome ? (opts.alpha ?? 0.6) : 0;

  const core = includeCommunication ? ['A','B','C','D','E','F','G','H','J'] : ['A','B','C','D','E','F','G','H'];

  const wagesByYear = new Map<number, number>();
  let foundByActivity = false;
  for (const p of branches.data) {
    if (p.metadata?.STO !== 'D1') continue;
    if (p.metadata?.PRICES !== 'V' || p.metadata?.UNIT_MEASURE !== 'XDC' || p.metadata?.REF_SECTOR !== 'S11') continue;
    const activity = String(p.metadata?.ACTIVITY ?? '');
    if (activity && activity !== '_T') {
      const code = activity.charAt(0);
      if (!core.includes(code)) continue;
      const y = p.date.getFullYear();
      wagesByYear.set(y, (wagesByYear.get(y) || 0) + p.value);
      foundByActivity = true;
    }
  }
  // Fallback like main.py: if no by-activity data, use total S11 wages (ACTIVITY == _T)
  if (!foundByActivity) {
    for (const p of branches.data) {
      if (p.metadata?.STO !== 'D1') continue;
      if (p.metadata?.PRICES !== 'V' || p.metadata?.UNIT_MEASURE !== 'XDC' || p.metadata?.REF_SECTOR !== 'S11') continue;
      // drop activity filter entirely
      const y = p.date.getFullYear();
      wagesByYear.set(y, (wagesByYear.get(y) || 0) + p.value);
    }
  }

  const mixedByYear = new Map<number, number>();
  if (includeMixedIncome) {
    for (const p of agregats.data) {
      if (p.metadata?.STO !== 'B3N') continue;
      if (p.metadata?.PRICES !== 'V' || p.metadata?.UNIT_MEASURE !== 'XDC' || p.metadata?.REF_SECTOR !== 'S14') continue;
      const y = p.date.getFullYear();
      mixedByYear.set(y, (mixedByYear.get(y) || 0) + p.value);
    }
  }

  const years = Array.from(new Set([...wagesByYear.keys(), ...mixedByYear.keys()])).sort((a,b)=>a-b);
  const data = years.map((y) => ({
    value: (wagesByYear.get(y) || 0) + alpha * (mixedByYear.get(y) || 0),
    date: new Date(String(y)),
    frequency: 'annual' as const,
    unit: 'XDC',
    metadata: { wages: wagesByYear.get(y) || 0, mixedIncome: mixedByYear.get(y) || 0, alpha, includeCommunication, includeMixedIncome }
  }));

  return {
    id: 'insee_productive_wages',
    name: 'INSEE Productive Wages',
    description: 'D1 in productive sectors A–H (+J) plus alpha * B3N (S14)',
    source: 'INSEE MELoDI',
    frequency: 'annual',
    unit: 'XDC',
    data,
    lastUpdated: new Date(),
    tags: ['productive','wages','insee','melodi']
  };
}

export function explainProductiveWages(
  options?: ProductiveWagesOptions,
): ProductiveWagesExplanation {
  const includeCommunication = options?.includeCommunication ?? true;
  const includeMixedIncome = options?.includeMixedIncome ?? true;
  const alpha = includeMixedIncome ? options?.alpha ?? 0.6 : 0;
  const sectors = (includeCommunication
    ? ['A','B','C','D','E','F','G','H','J']
    : ['A','B','C','D','E','F','G','H']).map((c) => `A38_${c}`);
  return {
    name: 'Productive Wages (INSEE)',
    description:
      'Sum of D1 wages in productive sectors (A–H [+J]) for S11 with PRICES=V and UNIT=XDC, plus alpha times B3N (S14).',
    methodology: {
      indicators: ['D1 (wages, S11)', 'B3N (mixed income, S14)'],
      calculation: 'v = ∑ D1_{S11,productive} + α × B3N_{S14}',
      sectors,
    },
    configuration: {
      includeCommunication,
      includeMixedIncome,
      alpha,
    },
    dataRequirements: {
      sectorCodes: sectors,
      stoIndicators: ['D1', 'B3N'],
      frequency: 'annual',
      filters: { PRICES: 'V', UNIT_MEASURE: 'XDC' },
    },
    notes: [
      'When D1 by activity is unavailable, falls back to S11 total.',
      'Alpha typically ranges 0.5–0.7; default 0.6.',
    ],
  };
}
