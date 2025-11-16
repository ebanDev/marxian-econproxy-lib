import type { DataSourceConfig, AvailableSeries, EconomicSeries, EconomicDataPoint } from '../types';
import { BaseDataSource } from './BaseDataSource';
import { logger } from '../utils/logger';
import { unzip, strFromU8 } from 'fflate';
import JSZip from 'jszip';
import { buildProductiveWages, explainProductiveWages } from './insee/aggregates/productive_wages';
import { buildEBEProductive, explainProductiveEBE } from './insee/aggregates/ebe_productive';
import { buildEBETotalS11, explainEBETotalS11 } from './insee/aggregates/ebe_total_s11';
import { buildFinancialAppropriationLayers, buildTotalS11EBEFromBranches, explainFinancialAppropriationLayers } from './insee/aggregates/financial_layers';
import { mkdir } from 'fs/promises';

export interface INSEEMelodiConfig extends DataSourceConfig {
  cacheDir?: string;
}

export class INSEEMelodiDataSource extends BaseDataSource {
  private readonly baseUrl = 'https://api.insee.fr/melodi/file';
  private readonly cacheDir: string;

  constructor(config: INSEEMelodiConfig) {
    super(config);
    this.cacheDir = config.cacheDir || './.cache';
  }

  protected async fetchSeriesRaw(seriesId: string): Promise<any> {
    const cacheFile = `${this.cacheDir}/${seriesId}_CSV_FR.csv`;
    
    try {
      // Check if we have a cached version
      if (await this.fileExists(cacheFile)) {
        const cachedData = await this.loadFromCache(cacheFile);
        if (cachedData) {
          logger.debug(`Loading cached data for ${seriesId}`);
          return cachedData;
        }
      }

      // Fetch real data from INSEE MELoDI API
      logger.info(`Fetching real data for ${seriesId} from INSEE MELoDI API`);
      
      const csvData = await this.fetchRealCsvData(seriesId);
      
      // Cache the data for future use
      try {
        await this.saveToCache(cacheFile, csvData);
        logger.debug(`Cached real data for ${seriesId}`);
      } catch (cacheError) {
        logger.warn(`Failed to cache data for ${seriesId}:`, cacheError);
      }
      
      return {
        data: csvData,
        seriesId,
        timestamp: new Date()
      };
    } catch (error) {
      logger.error(`Error fetching series ${seriesId}:`, error);
      throw error;
    }
  }

  public async fetchAvailableSeriesRaw(): Promise<any[]> {
    // Return the datasets used in the Python script
    return [
      {
        id: 'DD_CNA_AGREGATS',
        name: 'Comptes nationaux agrégats',
        description: 'Agrégats des comptes nationaux',
        frequency: 'annual',
        unit: 'XDC'
      },
      {
        id: 'DD_CNA_BRANCHES',
        name: 'Comptes nationaux branches',
        description: 'Comptes nationaux par branches économiques',
        frequency: 'annual',
        unit: 'XDC'
      },
      {
        id: 'DD_CNA_CONSO_MENAGES_PRODUITS',
        name: 'Consommation des ménages par produits',
        description: 'Consommation finale des ménages',
        frequency: 'annual',
        unit: 'XDC'
      }
    ];
  }

  protected mapAvailableSeries(rawSeries: any): AvailableSeries {
    return {
      id: rawSeries.id,
      name: rawSeries.name,
      description: rawSeries.description,
      frequency: rawSeries.frequency as 'annual' | 'quarterly' | 'monthly' | 'daily',
      unit: rawSeries.unit,
      startDate: new Date('2000-01-01'),
      endDate: new Date(),
      tags: []
    };
  }

  public async mapSeriesData(rawData: any, seriesId: string): Promise<EconomicSeries> {
    // Handle both direct CSV data and cached objects
    let csvData: string;
    
    if (typeof rawData === 'string') {
      csvData = rawData;
    } else if (rawData?.data) {
      csvData = rawData.data;
    } else {
      throw new Error('Invalid raw data format - expected string or object with data property');
    }
    
    return this.parseCsvData(csvData, seriesId);
  }

  private async parseCsvData(csvContent: string, seriesId: string): Promise<EconomicSeries> {
    const lines = csvContent.split('\n').filter(line => line.trim());
    if (lines.length < 2) {
      throw new Error('CSV file is empty or has insufficient data');
    }

    // Parse header
    const headerLine = lines[0] ?? '';
    logger.debug(`CSV header sample: ${headerLine.slice(0,200)}`);
    const delimiter = headerLine.includes(';') ? ';' : ',';
    const headers = headerLine.split(delimiter).map(h => h.replace(/^"|"$/g,'').trim().toUpperCase());
    const dataLines = lines.slice(1);

    // Find required columns
    const timePeriodIndex = headers.indexOf('TIME_PERIOD');
    const stoIndex = headers.indexOf('STO');
    const obsValueIndex = headers.indexOf('OBS_VALUE');
    const freqIndex = headers.indexOf('FREQ');

    if (timePeriodIndex === -1 || stoIndex === -1 || obsValueIndex === -1) {
      throw new Error('CSV file missing required columns (TIME_PERIOD, STO, OBS_VALUE)');
    }

    // Parse data and filter for annual frequency
    const dataPoints: EconomicDataPoint[] = [];
    const annualData = dataLines.filter(line => {
      const columns = line.split(delimiter);
      const val = (columns[freqIndex] ?? '').trim().replace(/^"|"$/g,'');
      return freqIndex === -1 || val === 'A';
    });

    for (const line of annualData) {
      const columns = line.split(delimiter);
      const timePeriod = (columns[timePeriodIndex] ?? '').trim().replace(/^"|"$/g,'');
      const sto = (columns[stoIndex] ?? '').trim().replace(/^"|"$/g,'');
      const obsValue = (columns[obsValueIndex] ?? '').trim().replace(/^"|"$/g,'');

      if (!timePeriod || !sto || !obsValue) continue;

      const value = parseFloat(obsValue);
      if (isNaN(value)) continue;

      const metadata: any = { STO: sto };
      
      // Add other metadata if available
      headers.forEach((header, index) => {
        if (index !== timePeriodIndex && index !== stoIndex && index !== obsValueIndex) {
          const value = (columns[index] ?? '').trim().replace(/^"|"$/g,'');
          if (value) {
            metadata[header] = value;
          }
        }
      });

      dataPoints.push({
        value,
        date: new Date(timePeriod),
        frequency: 'annual' as const,
        unit: 'XDC',
        metadata
      });
    }

    return {
      id: seriesId,
      name: seriesId,
      description: `INSEE MELoDI data for ${seriesId}`,
      source: 'INSEE MELoDI',
      frequency: 'annual' as const,
      unit: 'XDC',
      data: dataPoints.sort((a, b) => a.date.getTime() - b.date.getTime()),
      lastUpdated: new Date(),
      tags: ['insee', 'melodi', 'national_accounts']
    };
  }

  private async extractCsvFromZip(zipBuffer: ArrayBuffer): Promise<string> {
    // First try with fflate callback API
    try {
      const csv = await new Promise<string>((resolve, reject) => {
        const zipFile = new Uint8Array(zipBuffer);
        unzip(zipFile, (err, files) => {
          if (err) return reject(err);
          const names = Object.keys(files as Record<string, Uint8Array>);
          const pick = names.find(n => n.toLowerCase().endsWith('_data.csv'))
            || names.find(n => n.toLowerCase().endsWith('.csv'));
          if (!pick) return reject(new Error('No CSV in archive'));
          resolve(strFromU8((files as Record<string, Uint8Array>)[pick]!));
        });
      });
      return csv;
    } catch (e1) {
      logger.debug('fflate unzip failed, trying JSZip...', e1);
      // Fallback to JSZip (more tolerant)
      const zip = await JSZip.loadAsync(zipBuffer);
      const pickName = Object.keys(zip.files).find(n => n.toLowerCase().endsWith('_data.csv'))
        || Object.keys(zip.files).find(n => n.toLowerCase().endsWith('.csv'));
      if (!pickName) throw new Error('No CSV in archive');
      const file = zip.files[pickName];
      if (!file) throw new Error('CSV file missing in archive');
      const content = await file.async('string');
      return content;
    }
  }

  // Aggregates support
  override async listAggregates() {
    const list = [
      {
        id: 'productive_wages',
        name: 'Productive Wages (A–J)',
        description: 'Sum of D1 in productive sectors (A–H [+J optional]) plus alpha * mixed income (B3N, S14)',
        parameters: {
          includeCommunication: { description: 'Include sector J (Communication)', default: true },
          includeMixedIncome: { description: 'Include mixed income with alpha', default: true },
          alpha: { description: 'Share of mixed income counted as wages', default: 0.6 }
        },
        requiredSeries: ['DD_CNA_BRANCHES', 'DD_CNA_AGREGATS']
      },
      {
        id: 'ebe_productive',
        name: 'Productive EBE (A–J)',
        description: 'Sum of B2G (EBE) in productive sectors (A–H [+J optional]) for SNF (S11)',
        parameters: { includeCommunication: { description: 'Include sector J (Communication)', default: true } },
        requiredSeries: ['DD_CNA_BRANCHES']
      },
      {
        id: 'ebe_total_s11',
        name: 'EBE Total (S11)',
        description: 'B2G for S11 from aggregates (fallback if branch-level EBE by sector is unavailable)',
        parameters: {},
        requiredSeries: ['DD_CNA_AGREGATS']
      },
      {
        id: 'advanced_exploitation_layers',
        name: 'Extended exploitation layers (e + financial claims)',
        description: 'Returns e_simple plus financial revendications split between production (surplus) and circulation (wages).',
        parameters: {
          includeCommunication: { description: 'Include sector J (Communication)', default: true },
          includeMixedIncome: { description: 'Include mixed income with alpha', default: true },
          alpha: { description: 'Share of mixed income counted as wages', default: 0.6 }
        },
        requiredSeries: ['DD_CNA_BRANCHES', 'DD_CNA_AGREGATS', 'DD_CNA_CONSO_MENAGES_PRODUITS']
      }
    ];
    return list as any;
  }

  override async getAggregate(id: string, options?: Record<string, any>) {
    switch (id) {
      case 'productive_wages':
        return this.computeProductiveWages(options);
      case 'ebe_productive':
        return this.computeProductiveEBE(options);
      case 'ebe_total_s11':
        return this.computeEBETotalS11();
      case 'advanced_exploitation_layers':
        return this.computeAdvancedFinancialLayers(options);
      default:
        throw new Error(`Unknown aggregate '${id}'`);
    }
  }

  override async explainAggregate(id: string, options?: Record<string, any>) {
    switch (id) {
      case 'productive_wages': {
        return explainProductiveWages(options);
      }
      case 'ebe_productive': {
        return explainProductiveEBE(options);
      }
      case 'ebe_total_s11':
        return explainEBETotalS11();
      case 'advanced_exploitation_layers':
        return explainFinancialAppropriationLayers(options);
      default:
        throw new Error(`Unknown aggregate '${id}'`);
    }
  }

  private async computeProductiveWages(options?: Record<string, any>) {
    const branches = await this.fetchData('DD_CNA_BRANCHES');
    const agregats = await this.fetchData('DD_CNA_AGREGATS');
    return buildProductiveWages(branches, agregats, {
      includeCommunication: options?.includeCommunication,
      includeMixedIncome: options?.includeMixedIncome,
      alpha: options?.alpha,
    });
  }

  private async computeProductiveEBE(options?: Record<string, any>) {
    const branches = await this.fetchData('DD_CNA_BRANCHES');
    const built = buildEBEProductive(branches, { includeCommunication: options?.includeCommunication });
    if (built.data.length) return built;
    // Fallback 1: total S11 EBE from branches (ACTIVITY == _T)
    const fallbackBranches = buildTotalS11EBEFromBranches(branches);
    if (fallbackBranches.data.length) {
      return fallbackBranches;
    }
    // Fallback 2: aggregates S11 B2G if present
    const agregats = await this.fetchData('DD_CNA_AGREGATS');
    return buildEBETotalS11(agregats);
  }

  private async computeEBETotalS11() {
    const agregats = await this.fetchData('DD_CNA_AGREGATS');
    return buildEBETotalS11(agregats);
  }

  private async computeAdvancedFinancialLayers(options?: Record<string, any>) {
    const [branches, agregats, conso] = await Promise.all([
      this.fetchData('DD_CNA_BRANCHES'),
      this.fetchData('DD_CNA_AGREGATS'),
      this.fetchData('DD_CNA_CONSO_MENAGES_PRODUITS')
    ]);

    return buildFinancialAppropriationLayers({
      branches,
      agregats,
      conso,
      options
    });
  }

  protected async testConnectionRaw(): Promise<void> {
    const url = `${this.baseUrl}/DD_CNA_AGREGATS/DD_CNA_AGREGATS_CSV_FR`;
    try {
      let response = await fetch(url, {
        method: 'HEAD',
        headers: {
          ...(this.config.apiKey && { 'Authorization': `Bearer ${this.config.apiKey}` })
        }
      });
      if (!response.ok) {
        // Fallback: try a tiny GET with range to avoid full download
        response = await fetch(url, {
          method: 'GET',
          headers: {
            'Range': 'bytes=0-64',
            ...(this.config.apiKey && { 'Authorization': `Bearer ${this.config.apiKey}` })
          }
        });
      }
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }
    } catch (error) {
      throw new Error(`Connection test failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  private async fileExists(path: string): Promise<boolean> {
    try {
      const file = Bun.file(path);
      // Bun.file().exists() is sync in recent versions; also handle as Promise<boolean>
      const exists = typeof (file as any).exists === 'function'
        ? await (file as any).exists()
        : await file.exists();
      return !!exists;
    } catch {
      return false;
    }
  }

  private async loadFromCache(filePath: string): Promise<any> {
    try {
      const file = await Bun.file(filePath);
      const content = await file.text();
      return {
        data: content,
        cached: true,
        file: filePath
      };
    } catch (error) {
      logger.error(`Failed to load cache file ${filePath}:`, error);
      return null;
    }
  }

  private async saveToCache(filePath: string, content: string): Promise<void> {
    try {
      // Ensure cache directory exists
      const dirIndex = filePath.lastIndexOf('/');
      if (dirIndex > 0) {
        const dir = filePath.substring(0, dirIndex);
        await mkdir(dir, { recursive: true });
      }
      await Bun.write(filePath, content);
      logger.debug(`Saved to cache: ${filePath}`);
    } catch (error) {
      logger.error(`Failed to save cache file ${filePath}:`, error);
    }
  }

  /**
   * Fetch real CSV data from INSEE MELoDI API
   * Based on the Python implementation in main.py
   */
  private async fetchRealCsvData(seriesId: string): Promise<string> {
    try {
      // Construct the API URL following the pattern from main.py
      const url = `${this.baseUrl}/${seriesId}/${seriesId}_CSV_FR`;
      
      logger.info(`Fetching data from ${url}`);
      
      // Make the HTTP request - match Python implementation exactly
      const response = await fetch(url);
      
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }
      
      // Get the response as ArrayBuffer
      const arrayBuffer = await response.arrayBuffer();
      
      // Check if it's a ZIP file by looking at the magic bytes
      const uint8Array = new Uint8Array(arrayBuffer);
      const isZip = uint8Array.length >= 4 && 
                   uint8Array[0] === 0x50 && uint8Array[1] === 0x4B && 
                   uint8Array[2] === 0x03 && uint8Array[3] === 0x04;
      
      let csvContent: string;
      
      if (isZip) {
        // Extract CSV from ZIP
        try {
          csvContent = await this.extractCsvFromZip(arrayBuffer);
        } catch (e) {
          // As a fallback, try decoding to text directly
          const decoder = new TextDecoder('utf-8');
          const text = decoder.decode(uint8Array);
          if (!text.includes('TIME_PERIOD')) {
            throw e;
          }
          csvContent = text;
        }
        logger.info(`Extracted CSV from ZIP for ${seriesId}`);
      } else {
        // If it's not a ZIP, try to parse as direct CSV
        const decoder = new TextDecoder('utf-8');
        csvContent = decoder.decode(uint8Array);
        logger.info(`Direct CSV response for ${seriesId}`);
      }
      
      logger.info(`Successfully fetched ${seriesId} - ${csvContent.length} characters`);
      return csvContent;
      
    } catch (error) {
      logger.error(`Failed to fetch real data for ${seriesId}:`, error);
      throw new Error(`Failed to fetch real INSEE MELoDI data: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }
}
