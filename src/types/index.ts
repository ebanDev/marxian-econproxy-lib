/**
 * Core type definitions for the econproxy library
 */

// Basic economic data types
export interface EconomicDataPoint {
  value: number;
  date: Date;
  frequency: 'annual' | 'quarterly' | 'monthly' | 'daily';
  unit?: string;
  metadata?: Record<string, any>;
}

export interface EconomicSeries {
  id: string;
  name: string;
  description?: string;
  source: string;
  frequency: 'annual' | 'quarterly' | 'monthly' | 'daily';
  unit: string;
  data: EconomicDataPoint[];
  lastUpdated: Date;
  tags?: string[];
}

// Data source interface
export interface DataSourceConfig {
  id: string;
  name: string;
  baseUrl: string;
  apiKey?: string;
  rateLimit?: number;
  metadata?: Record<string, any>;
  // Optional explicit type to choose a concrete implementation
  type?: string;
}

export interface DataSource {
  config: DataSourceConfig;
  fetchData(seriesId: string, startDate?: Date, endDate?: Date): Promise<EconomicSeries>;
  getAvailableSeries(): Promise<AvailableSeries[]>;
  testConnection(): Promise<boolean>;
}

export interface AggregateInfo {
  id: string;
  name: string;
  description?: string;
  parameters?: Record<string, { description?: string; default?: any }>;
  requiredSeries: string[];
}

export interface DataSourceAggregates {
  listAggregates(): Promise<AggregateInfo[]>;
  getAggregate(id: string, options?: Record<string, any>): Promise<EconomicSeries>;
  explainAggregate?(id: string, options?: Record<string, any>): Promise<AggregateExplanation>;
}

export interface AggregateExplanation {
  name: string;
  description: string;
  methodology: {
    indicators?: string[];
    calculation: string;
    sectors?: string[];
  };
  configuration?: Record<string, any>;
  dataRequirements: {
    sectorCodes?: string[];
    stoIndicators: string[];
    frequency: 'annual' | 'quarterly' | 'monthly' | 'daily';
    filters?: Record<string, any>;
  };
  notes: string[];
}

export interface AvailableSeries {
  id: string;
  name: string;
  description?: string;
  frequency: 'annual' | 'quarterly' | 'monthly' | 'daily';
  unit: string;
  startDate: Date;
  endDate: Date;
  tags?: string[];
}

// Marxian economic categories
export interface MarxianCategory {
  name: string;
  description: string;
  calculationMethod: string;
  requiredDataSeries: string[];
}

export interface MarxianEconomicData {
  year: number;
  // Core Marxian categories
  constantCapital: number;      // c - means of production
  variableCapital: number;      // v - labor power
  surplusValue: number;         // s - unpaid labor
  
  // Derived categories
  totalCapital: number;         // C = c + v
  rateOfSurplusValue: number;   // s/v - rate of exploitation
  rateOfProfit: number;         // s/(c+v) - profit rate
  organicComposition: number;   // c/v - technical composition
  
  // Additional economic indicators
  wages: number;
  profits: number;
  investment: number;
  consumption: number;
  
  // Metadata
  sourceData: Record<string, number>;
  qualityScore: number;
  notes?: string;
}

// Data transformation
export interface DataTransformer {
  id: string;
  name: string;
  description: string;
  transform(data: EconomicSeries[], parameters?: Record<string, any>): EconomicSeries;
}

// Analysis results
export interface AnalysisResult {
  id: string;
  timestamp: Date;
  inputSeries: string[];
  parameters: Record<string, any>;
  results: Record<string, any>;
  metadata?: Record<string, any>;
}

// Configuration
export interface EconProxyConfig {
  dataSources: DataSourceConfig[];
  transformers?: string[];
  cacheEnabled: boolean;
  cacheTTL: number; // in seconds
  defaultFrequency: 'annual' | 'quarterly' | 'monthly' | 'daily';
  logLevel: 'debug' | 'info' | 'warn' | 'error';
}

// Error handling
export class EconProxyError extends Error {
  constructor(
    message: string,
    public code: string,
    public source?: string
  ) {
    super(message);
    this.name = 'EconProxyError';
  }
}

export type ErrorCode = 
  | 'DATA_SOURCE_ERROR'
  | 'TRANSFORMATION_ERROR'
  | 'INVALID_CONFIG'
  | 'MARXIAN_CALCULATION_ERROR'
  | 'CACHE_ERROR'
  | 'NETWORK_ERROR';

// Cache interface
export interface CacheProvider {
  get<T>(key: string): Promise<T | null>;
  set<T>(key: string, value: T, ttl?: number): Promise<void>;
  delete(key: string): Promise<boolean>;
  clear(): Promise<void>;
  has(key: string): Promise<boolean>;
}

// Progress callback for long operations
export type ProgressCallback = (progress: {
  current: number;
  total: number;
  message?: string;
}) => void;
