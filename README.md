# Marxian EconProxy Library

A TypeScript library for proxying national economic data sources and providing primitives for Marxian economic analysis. Built with performance in mind using Bun.

## Overview

Marxian EconProxy provides a pluggable framework for:

- **Data Source Abstraction**: Connect to various national statistical offices (INSEE, Eurostat, etc.)
- **Data Transformation**: Clean, aggregate, and transform economic time series
- **Marxian Analysis Primitives**: Building blocks for calculating exploitation rates and other Marxian categories

## Features

- ✅ Strong TypeScript typing throughout
- ✅ Pluggable data source architecture
- ✅ Performance-optimized with Bun
- ✅ Primitive transformers for Marxian categories
- ✅ Caching and rate limiting
- ✅ Comprehensive error handling

## Installation

```bash
bun install marxian-econproxy-lib
```

## Quick Start

```typescript
import { createEconProxy } from 'econproxy-lib';

// Create proxy instance
const proxy = createEconProxy({
  dataSources: [
    {
      id: 'insee_melodi',
      name: 'INSEE MELoDI',
      baseUrl: 'https://api.insee.fr/melodi/file',
      apiKey: process.env.INSEE_API_KEY
    }
  ]
});

// Initialize data sources
proxy.initializeDataSources();

// Example: use the INSEE-specific wages transformer
// See examples/ directory for full flows
```

## Core Concepts

### Primitive Transformers

Instead of built-in Marxian calculations, Marxian EconProxy provides configurable primitives:

#### `ProductiveBranchesWages`
Calculates wages from productive branches (A38_A to A38_J)

```typescript
const wagesTransformer = new ProductiveBranchesWages({
  includeCommunication: true,    // Include A38_J (communication)
  includeMixedIncome: true,      // Include mixed income
  alpha: 0.6                     // Alpha coefficient for mixed income
});
```

#### `ProductiveBranchesSurplusValue`
Calculates surplus value from productive branches (EBE)

```typescript
const surplusValueTransformer = new ProductiveBranchesSurplusValue({
  includeCommunication: true     // Include A38_J (communication)
});
```

#### `advanced_exploitation_layers`
Returns the extended exploitation rate (e**) by layering financial revendications on top of the simplified rate of exploitation.

```typescript
const eExtended = await proxy.getAggregate('insee_melodi', 'advanced_exploitation_layers', {
  includeCommunication: true,
  includeMixedIncome: true,
  alpha: 0.6
});

const latest = eExtended.data.at(-1);
console.log('e_simple:', latest?.metadata?.e_simple);
console.log('Production claims:', latest?.metadata?.productionClaims);
console.log('Circulation claims:', latest?.metadata?.circulationClaims);
```

Metadata for each point includes:

- `productionClaims`: Dividends, rents, interest received, residual D4 and SNF interest (claims on surplus)
- `circulationClaims`: Household interest paid and financial services (claims on wages)
- `e_simple`, `e_extended`, `wages`, `surplusValue`

### Configuration Options

Each transformer is highly configurable:

- **Sector Inclusion**: Choose which economic sectors to include
- **Alpha Coefficients**: Adjust mixed income calculations
- **Data Filtering**: Apply custom filters and transformations

## Data Sources

### INSEE MELoDI
```typescript
{
  id: 'insee_melodi',
  name: 'INSEE MELoDI',
  baseUrl: 'https://api.insee.fr/melodi/file',
  apiKey: 'your-api-key'
}
```

### Adding Custom Data Sources

```typescript
import { BaseDataSource } from 'marxian-econproxy-lib';

class CustomDataSource extends BaseDataSource {
  async fetchAvailableSeriesRaw(): Promise<any[]> {
    // Implement data source specific logic
  }
  
  async mapSeriesData(rawData: any, seriesId: string): Promise<EconomicSeries> {
    // Implement data mapping logic
  }
  
  protected async testConnectionRaw(): Promise<void> {
    // Implement connection test
  }
}
```

## Examples

See the `examples/` directory for complete examples:

- **[Simplified Exploitation Rate](examples/exploitation-rate-simple.ts)**: Fetches productive wages/EBE and prints the classic s/v series
- **[Advanced Exploitation Layers](examples/exploitation-rate-advanced.ts)**: Computes e vs e** with production/circulation financial claims and exports a CSV artifact

## API Reference

### Marxian EconProxy
Main class for managing data sources and transformations.

### ProductiveBranchesWages
```typescript
class ProductiveBranchesWages {
  constructor(config: ProductiveBranchesWagesConfig)
  calculate(branchData: EconomicSeries): EconomicSeries
  calculateFromSeries(wagesSeries: EconomicSeries, mixedIncomeSeries?: EconomicSeries): EconomicSeries
  updateConfig(newConfig: Partial<ProductiveBranchesWagesConfig>): void
  getConfig(): ProductiveBranchesWagesConfig
}
```

### ProductiveBranchesSurplusValue
```typescript
class ProductiveBranchesSurplusValue {
  constructor(config: ProductiveBranchesSurplusValueConfig)
  calculate(branchData: EconomicSeries): EconomicSeries
  calculateFromSeries(ebeSeries: EconomicSeries): EconomicSeries
  updateConfig(newConfig: Partial<ProductiveBranchesSurplusValueConfig>): void
  getConfig(): ProductiveBranchesSurplusValueConfig
}
```

## Development

### Building
```bash
bun x tsc -p tsconfig.json
```

### Testing
```bash
bun test
```

### Running Examples
```bash
bun run examples/exploitation-rate-simple.ts
# or
bun run examples/exploitation-rate-advanced.ts
```

## Architecture

```
src/
├── core/                 # Core Marxian EconProxy class for data source management
├── datasources/          # Data source implementations
│   ├── BaseDataSource.ts # Abstract base class
│   ├── INSEEMelodiDataSource.ts # INSEE MELoDI implementation
│   └── melodi/          # INSEE-specific transformers
│       └── ProductiveBranchesWages.ts
├── transformers/         # Data-source agnostic interfaces
│   └── interfaces.ts     # Type definitions for transformers
├── types/               # Core type definitions
├── utils/               # Utility functions (logger)
└── index.ts             # Main exports
```

### Key Design Principles

1. **Separation of Concerns**: Data source management separate from transformation logic
2. **Data-Source Agnostic Interfaces**: Clean interfaces that work with any data source
3. **Pluggable Architecture**: Easy to add new data sources and transformers
4. **Full Transparency**: Every transformer provides complete methodological documentation
5. **Performance Optimized**: Built with Bun and efficient caching

## Contributing

1. Fork the repository
2. Create a feature branch
3. Add tests for new functionality
4. Ensure all tests pass
5. Submit a pull request

## License

MIT

## Inspiration

This library was inspired by the Python script in the repository that calculates French exploitation rates using INSEE MELoDI data. The TypeScript implementation provides a more modular and extensible framework for similar analyses.
