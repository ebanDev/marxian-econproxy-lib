import type { EconomicSeries, EconomicDataPoint } from '../types';

/**
 * Data-source agnostic interface for productive branches wages calculation
 */
export interface ProductiveBranchesWagesInterface {
  /**
   * Calculate productive wages from series (simplified version)
   * @param wagesSeries Series containing wages data
   * @param mixedIncomeSeries Series containing mixed income data (optional)
   * @returns Economic series with productive wages
   */
  calculateFromSeries(
    wagesSeries: EconomicSeries,
    mixedIncomeSeries?: EconomicSeries
  ): EconomicSeries;

  /**
   * Update configuration
   */
  updateConfig(newConfig: Partial<any>): void;

  /**
   * Get current configuration
   */
  getConfig(): any;

  /**
   * Explain how this indicator was constructed
   * Provides transparency for scientific use
   */
  explain(): {
    name: string;
    description: string;
    methodology: {
      sectors: string[];
      indicators: string[];
      calculation: string;
      alphaCoefficient?: number;
      mixedIncomeTreatment?: string;
    };
    configuration: any;
    dataRequirements: {
      sectorCodes: string[];
      stoIndicators: string[];
      frequency: string;
    };
    notes: string[];
  };
}

/**
 * Data-source agnostic interface for productive branches surplus value calculation
 */
export interface ProductiveBranchesSurplusValueInterface {
  /**
   * Calculate productive surplus value from raw branch data
   * @param branchData Economic series with sector codes and STO indicators
   * @returns Economic series with productive surplus value
   */
  calculate(branchData: EconomicSeries): EconomicSeries;

  /**
   * Calculate productive surplus value from series (simplified version)
   * @param ebeSeries Series containing EBE (Excédent Brut d'Exploitation) data
   * @returns Economic series with productive surplus value
   */
  calculateFromSeries(ebeSeries: EconomicSeries): EconomicSeries;

  /**
   * Update configuration
   */
  updateConfig(newConfig: Partial<any>): void;

  /**
   * Get current configuration
   */
  getConfig(): any;

  /**
   * Explain how this indicator was constructed
   * Provides transparency for scientific use
   */
  explain(): {
    name: string;
    description: string;
    methodology: {
      sectors: string[];
      indicators: string[];
      calculation: string;
    };
    configuration: any;
    dataRequirements: {
      sectorCodes: string[];
      stoIndicators: string[];
      frequency: string;
    };
    notes: string[];
  };
}

/**
 * Data source capability information
 */
export interface DataSourceCapabilities {
  /** Supported economic indicators */
  indicators: string[];
  /** Supported sector classifications */
  sectorCodes: string[];
  /** Supported frequency types */
  frequencies: ('annual' | 'quarterly' | 'monthly' | 'daily')[];
  /** Available date range */
  dateRange: {
    start: Date;
    end: Date;
  };
  /** Data quality information */
  quality: {
    coverage: number; // 0-1
    timeliness: number; // 0-1
    accuracy: number; // 0-1
  };
  /** Notes about data source specific characteristics */
  notes: string[];
}

/**
 * Data source interface with capabilities
 */
export interface DataSourceWithCapabilities {
  /** Get data source capabilities */
  getCapabilities(): Promise<DataSourceCapabilities>;
  
  /** Get available series with metadata */
  getAvailableSeriesWithMetadata(): Promise<Array<{
    id: string;
    name: string;
    description: string;
    indicator: string;
    sectorCode: string;
    frequency: 'annual' | 'quarterly' | 'monthly' | 'daily';
    dateRange: { start: Date; end: Date };
    unit: string;
    qualityScore: number;
  }>>;
}
