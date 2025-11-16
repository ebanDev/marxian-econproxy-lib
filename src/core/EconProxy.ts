import type { 
  DataSource, 
  DataSourceConfig, 
  EconProxyConfig,
  CacheProvider,
  ProgressCallback
} from '../types';
import type { EconomicSeries } from '../types';
import { BaseDataSource } from '../datasources/BaseDataSource';
import { INSEEMelodiDataSource } from '../datasources/INSEEMelodiDataSource';
import { logger } from '../utils/logger';

export class EconProxy {
  private dataSources: Map<string, DataSource> = new Map();
  private cache: CacheProvider | null = null;
  private config: EconProxyConfig;

  constructor(config: EconProxyConfig) {
    this.config = config;
    this.initializeDataSources();
    logger.info(`EconProxy initialized with ${config.dataSources.length} data sources`);
  }

  /**
   * Register a data source
   */
  registerDataSource(dataSource: DataSource): void {
    this.dataSources.set(dataSource.config.id, dataSource);
    logger.info(`Registered data source: ${dataSource.config.name}`);
  }

  /**
   * Get available data sources
   */
  getAvailableDataSources(): string[] {
    return Array.from(this.dataSources.keys());
  }

  /**
   * Fetch economic data from a specific data source
   */
  async fetchData(
    dataSourceId: string, 
    seriesId: string, 
    startDate?: Date, 
    endDate?: Date
  ): Promise<EconomicSeries> {
    const dataSource = this.dataSources.get(dataSourceId);
    if (!dataSource) {
      throw new Error(`Data source '${dataSourceId}' not found`);
    }

    const cacheKey = this.generateCacheKey(dataSourceId, seriesId, startDate, endDate);
    
    if (this.cache && this.config.cacheEnabled) {
      const cached = await this.cache.get<EconomicSeries>(cacheKey);
      if (cached) {
        logger.debug(`Cache hit for ${cacheKey}`);
        return cached;
      }
    }

    logger.debug(`Fetching data from ${dataSourceId} for series ${seriesId}`);
    const data = await dataSource.fetchData(seriesId, startDate, endDate);
    
    if (this.cache && this.config.cacheEnabled) {
      await this.cache.set(cacheKey, data, this.config.cacheTTL);
    }

    return data;
  }

  /**
   * Fetch multiple series from multiple data sources
   */
  async fetchMultipleData(
    requests: { dataSourceId: string; seriesId: string; startDate?: Date; endDate?: Date }[],
    progressCallback?: ProgressCallback
  ): Promise<EconomicSeries[]> {
    const total = requests.length;
    let completed = 0;
    const tasks = requests.map((req, index) =>
      this
        .fetchData(req.dataSourceId, req.seriesId, req.startDate, req.endDate)
        .then((data) => {
          completed += 1;
          progressCallback?.({ current: completed, total, message: `Fetched ${completed}/${total} series` });
          return { index, data } as const;
        })
        .catch((error) => {
          logger.error(`Failed to fetch data for ${req.dataSourceId}/${req.seriesId}:`, error);
          completed += 1;
          progressCallback?.({ current: completed, total, message: `Fetched ${completed}/${total} series (with errors)` });
          return { index, data: null as unknown as EconomicSeries };
        })
    );

    const settled = await Promise.all(tasks);
    // Preserve request order and drop nulls
    return settled
      .sort((a, b) => a.index - b.index)
      .map((x) => x.data)
      .filter(Boolean) as EconomicSeries[];
  }

  /**
   * Get available series from a data source
   */
  async getAvailableSeries(dataSourceId: string): Promise<any[]> {
    const dataSource = this.dataSources.get(dataSourceId);
    if (!dataSource) {
      throw new Error(`Data source '${dataSourceId}' not found`);
    }

    return await dataSource.getAvailableSeries();
  }

  /**
   * List aggregates supported by a data source
   */
  async listAggregates(dataSourceId: string) {
    const ds = this.dataSources.get(dataSourceId) as any;
    if (!ds) throw new Error(`Data source '${dataSourceId}' not found`);
    if (typeof ds.listAggregates !== 'function') return [];
    return ds.listAggregates();
  }

  /**
   * Compute an aggregate using the data source implementation
   */
  async getAggregate(dataSourceId: string, id: string, options?: Record<string, any>) {
    const ds = this.dataSources.get(dataSourceId) as any;
    if (!ds) throw new Error(`Data source '${dataSourceId}' not found`);
    if (typeof ds.getAggregate !== 'function') throw new Error('Aggregates not implemented for this data source');
    return ds.getAggregate(id, options);
  }

  /**
   * Explain how an aggregate is constructed
   */
  async explainAggregate(dataSourceId: string, id: string, options?: Record<string, any>) {
    const ds = this.dataSources.get(dataSourceId) as any;
    if (!ds) throw new Error(`Data source '${dataSourceId}' not found`);
    if (typeof ds.explainAggregate !== 'function') throw new Error('Aggregate explanation not implemented for this data source');
    return ds.explainAggregate(id, options);
  }

  /**
   * Test connection to a data source
   */
  async testConnection(dataSourceId: string): Promise<boolean> {
    const dataSource = this.dataSources.get(dataSourceId);
    if (!dataSource) {
      throw new Error(`Data source '${dataSourceId}' not found`);
    }

    return await dataSource.testConnection();
  }

  /**
   * Set cache provider
   */
  setCache(cache: CacheProvider): void {
    this.cache = cache;
    logger.info('Cache provider set');
  }

  /**
   * Get current configuration
   */
  getConfig(): EconProxyConfig {
    return { ...this.config };
  }

  /**
   * Update configuration
   */
  updateConfig(newConfig: Partial<EconProxyConfig>): void {
    this.config = { ...this.config, ...newConfig };
    logger.info('Configuration updated');
  }

  /**
   * Initialize default data sources from configuration
   */
  initializeDataSources(): void {
    this.config.dataSources.forEach(sourceConfig => {
      let dataSource: DataSource;

      // Prefer an explicit type if provided, fall back to id
      const kind = (sourceConfig as any).type || sourceConfig.id;
      switch (kind) {
        case 'insee_melodi':
          dataSource = new INSEEMelodiDataSource(sourceConfig as any);
          break;
        default:
          // For other data sources, you would create specific implementations
          class GenericDataSource extends BaseDataSource {
            async fetchAvailableSeriesRaw(): Promise<any[]> {
              return [];
            }
            async mapSeriesData(rawData: any, seriesId: string): Promise<any> {
              throw new Error('Not implemented');
            }
            protected async testConnectionRaw(): Promise<void> {
              throw new Error('Not implemented');
            }
            protected async fetchSeriesRaw(seriesId: string): Promise<any> {
              throw new Error('Not implemented');
            }
            protected mapAvailableSeries(rawSeries: any): import('../types').AvailableSeries {
              throw new Error('Not implemented');
            }
          }
          dataSource = new GenericDataSource(sourceConfig);
      }

      this.registerDataSource(dataSource);
    });
  }

  /**
   * Generate cache key for data requests
   */
  private generateCacheKey(
    dataSourceId: string, 
    seriesId: string, 
    startDate?: Date, 
    endDate?: Date
  ): string {
    const start = startDate ? startDate.toISOString().split('T')[0] : 'all';
    const end = endDate ? endDate.toISOString().split('T')[0] : 'all';
    return `data:${dataSourceId}:${seriesId}:${start}:${end}`;
  }

  /**
   * Create a simple in-memory cache provider
   */
  static createMemoryCache(): CacheProvider {
    const cache = new Map<string, { value: any; expiry: number }>();

    return {
      async get<T>(key: string): Promise<T | null> {
        const item = cache.get(key);
        if (!item) return null;
        
        if (Date.now() > item.expiry) {
          cache.delete(key);
          return null;
        }
        
        return item.value as T;
      },

      async set<T>(key: string, value: T, ttl = 3600): Promise<void> {
        cache.set(key, {
          value,
          expiry: Date.now() + (ttl * 1000)
        });
      },

      async delete(key: string): Promise<boolean> {
        return cache.delete(key);
      },

      async clear(): Promise<void> {
        cache.clear();
      },

      async has(key: string): Promise<boolean> {
        const item = cache.get(key);
        if (!item) return false;
        
        if (Date.now() > item.expiry) {
          cache.delete(key);
          return false;
        }
        
        return true;
      }
    };
  }
}
