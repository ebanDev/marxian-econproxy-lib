import type { DataSource, DataSourceConfig, EconomicSeries, AvailableSeries, DataSourceAggregates, AggregateInfo } from '../types';
import type { AggregateExplanation } from '../types';
import { EconProxyError } from '../types';
import { logger } from '../utils/logger';

export abstract class BaseDataSource implements DataSource, DataSourceAggregates {
  constructor(public config: DataSourceConfig) {}

  abstract fetchAvailableSeriesRaw(): Promise<any[]>;
  abstract mapSeriesData(rawData: any, seriesId: string): Promise<EconomicSeries>;

  async fetchData(seriesId: string, startDate?: Date, endDate?: Date): Promise<EconomicSeries> {
    try {
      logger.debug(`Fetching data for series ${seriesId} from ${this.config.name}`);
      
      const rawData = await this.fetchSeriesRaw(seriesId);
      const series = await this.mapSeriesData(rawData, seriesId);
      
      // Filter by date range if specified
      if (startDate || endDate) {
        series.data = series.data.filter(point => {
          const pointDate = new Date(point.date);
          return (!startDate || pointDate >= startDate) && (!endDate || pointDate <= endDate);
        });
      }
      
      logger.debug(`Successfully fetched ${series.data.length} data points for ${seriesId}`);
      return series;
    } catch (error) {
      logger.error(`Error fetching data for series ${seriesId}:`, error);
      throw new EconProxyError(
        `Failed to fetch data for series ${seriesId}: ${error instanceof Error ? error.message : 'Unknown error'}`,
        'DATA_SOURCE_ERROR',
        this.config.id
      );
    }
  }

  async getAvailableSeries(): Promise<AvailableSeries[]> {
    try {
      logger.debug(`Fetching available series from ${this.config.name}`);
      const rawSeries = await this.fetchAvailableSeriesRaw();
      const availableSeries = rawSeries.map(series => this.mapAvailableSeries(series));
      logger.debug(`Found ${availableSeries.length} available series`);
      return availableSeries;
    } catch (error) {
      logger.error(`Error fetching available series from ${this.config.name}:`, error);
      throw new EconProxyError(
        `Failed to fetch available series: ${error instanceof Error ? error.message : 'Unknown error'}`,
        'DATA_SOURCE_ERROR',
        this.config.id
      );
    }
  }

  async testConnection(): Promise<boolean> {
    try {
      logger.debug(`Testing connection to ${this.config.name}`);
      await this.testConnectionRaw();
      logger.debug(`Connection to ${this.config.name} successful`);
      return true;
    } catch (error) {
      logger.warn(`Connection test failed for ${this.config.name}:`, error);
      return false;
    }
  }

  protected abstract fetchSeriesRaw(seriesId: string): Promise<any>;
  protected abstract mapAvailableSeries(rawSeries: any): AvailableSeries;
  protected abstract testConnectionRaw(): Promise<void>;

  // Aggregates API (override in subclasses if supported)
  async listAggregates(): Promise<AggregateInfo[]> {
    return [];
  }

  async getAggregate(_id: string, _options?: Record<string, any>): Promise<EconomicSeries> {
    throw new Error('Aggregates not implemented for this data source');
  }

  async explainAggregate(_id: string, _options?: Record<string, any>): Promise<AggregateExplanation> {
    throw new Error('Aggregate explanation not implemented for this data source');
  }
}
