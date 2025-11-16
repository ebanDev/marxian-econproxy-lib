/**
 * EconProxy Library - TypeScript library for economic data proxy and Marxian analysis
 * 
 * This library provides a pluggable framework for:
 * - Fetching economic data from various national statistical sources
 * - Transforming and processing economic time series
 * - Calculating Marxian economic categories and exploitation rates
 * 
 * @packageDocumentation
 */

import { EconProxy } from './core/EconProxy';
import { configureLogger } from './utils/logger';

// Core types and interfaces
export * from './types';

// Core classes
export { EconProxy } from './core/EconProxy';

// Data sources
export { BaseDataSource } from './datasources/BaseDataSource';
export { INSEEMelodiDataSource } from './datasources/INSEEMelodiDataSource';

// Primitive Marxian transformers (data-source agnostic interfaces)
export type { 
  ProductiveBranchesWagesInterface, 
  ProductiveBranchesSurplusValueInterface,
  DataSourceCapabilities,
  DataSourceWithCapabilities 
} from './transformers/interfaces';

// INSEE MELoDI datasource aggregates are exposed via getAggregate


// Utilities
export { logger } from './utils/logger';

/**
 * Create a new EconProxy instance with default configuration
 */
export function createEconProxy(config?: Partial<{
  dataSources: Array<{
    id: string;
    name: string;
    baseUrl: string;
    apiKey?: string;
    type?: string;
  }>;
  cacheEnabled: boolean;
  cacheTTL: number;
  defaultFrequency: 'annual' | 'quarterly' | 'monthly' | 'daily';
  logLevel: 'debug' | 'info' | 'warn' | 'error';
}>): EconProxy {
  const defaultConfig = {
    dataSources: [
      {
        id: 'insee_melodi',
        name: 'INSEE MELoDI',
        baseUrl: 'https://api.insee.fr/melodi/file',
        apiKey: undefined
      }
    ],
    cacheEnabled: true,
    cacheTTL: 3600, // 1 hour
    defaultFrequency: 'annual' as const,
    logLevel: 'info' as const
  };

  const finalConfig = { ...defaultConfig, ...config } as any;
  // configure global logger once from provided level
  configureLogger(finalConfig.logLevel);

  return new EconProxy(finalConfig as any);
}

/**
 * Example usage:
 * 
 * ```typescript
 * import { createEconProxy } from 'econproxy-lib';
 * 
 * const proxy = createEconProxy({
 *   dataSources: [
 *     {
 *       id: 'insee_melodi',
 *       name: 'INSEE MELoDI',
 *       baseUrl: 'https://api.insee.fr/melodi/file',
 *       apiKey: 'your-api-key'
 *     }
 *   ]
 * });
 * 
 * // Initialize data sources
 * proxy.initializeDataSources();
 * 
 * // Fetch economic data
 * const ebeData = await proxy.fetchData('insee_melodi', 'DD_CNA_BRANCHES_B2G');
 * const wagesData = await proxy.fetchData('insee_melodi', 'DD_CNA_BRANCHES_D1');
 * 
 * // Calculate Marxian exploitation rate
 * const marxianData = proxy.calculateMarxianData(ebeData, wagesData);
 * 
 * console.log('Rate of surplus value:', marxianData.map(d => ({ 
 *   year: d.year, 
 *   rate: d.rateOfSurplusValue 
 * })));
 * ```
 */
