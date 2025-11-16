import type { EconomicSeries } from '../../../types';

export interface EBETotalS11Explanation {
  name: string;
  description: string;
  methodology: {
    indicators: string[];
    calculation: string;
    sectors: string[];
  };
  dataRequirements: {
    stoIndicators: string[];
    frequency: 'annual';
    filters: Record<string, string>;
  };
  notes: string[];
}

export function buildEBETotalS11(agregats: EconomicSeries): EconomicSeries {
  const stoPriority: Array<'B2G' | 'B2A3G'> = ['B2G', 'B2A3G'];
  let selectedSto: 'B2G' | 'B2A3G' | null = null;
  let byYear: Map<number, number> = new Map();

  for (const sto of stoPriority) {
    const aggregated = collectTotalS11(agregats, sto);
    if (aggregated.size > 0) {
      selectedSto = sto;
      byYear = aggregated;
      break;
    }
  }

  const years = Array.from(byYear.keys()).sort((a,b)=>a-b);
  const data = years.map(y => ({
    value: byYear.get(y) || 0,
    date: new Date(String(y)),
    frequency: 'annual' as const,
    unit: 'XDC',
    metadata: { indicator: selectedSto ?? 'B2G' }
  }));
  return {
    id: 'insee_ebe_total_s11',
    name: 'INSEE EBE Total S11',
    description: 'B2G (EBE) for S11 (or S1 if S11 not available)',
    source: 'INSEE MELoDI',
    frequency: 'annual',
    unit: 'XDC',
    data,
    lastUpdated: new Date(),
    tags: ['ebe','s11','aggregate']
  };
}

export function explainEBETotalS11(): EBETotalS11Explanation {
  return {
    name: 'EBE Total S11 (INSEE)',
    description: 'B2G for S11 total (no sector split), PRICES=V, UNIT=XDC.',
    methodology: {
      indicators: ['B2G'],
      calculation: 's = B2G_{S11}',
      sectors: ['S11 total'],
    },
    dataRequirements: {
      stoIndicators: ['B2G', 'B2A3G'],
      frequency: 'annual',
      filters: { PRICES: 'V', UNIT_MEASURE: 'XDC', REF_SECTOR: 'S11' },
    },
    notes: ['Used as a fallback when sector breakdown is missing.'],
  };
}

function collectTotalS11(agregats: EconomicSeries, sto: 'B2G' | 'B2A3G'): Map<number, number> {
  const totals = new Map<number, number>();
  for (const point of agregats.data) {
    if (point.metadata?.STO !== sto) continue;
    if (point.metadata?.PRICES !== 'V' || point.metadata?.UNIT_MEASURE !== 'XDC') continue;
    if (point.metadata?.REF_SECTOR !== 'S11') continue;
    const year = point.date.getFullYear();
    totals.set(year, (totals.get(year) || 0) + point.value);
  }
  return totals;
}
