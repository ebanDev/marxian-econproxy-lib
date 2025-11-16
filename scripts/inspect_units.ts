import { createEconProxy } from "../src";

async function main() {
  const proxy = createEconProxy({
    cacheEnabled: true,
    cacheTTL: 3600,
  });
  const branches = await proxy.fetchData("insee_melodi", "DD_CNA_BRANCHES");
  const targetYear = 2024;
  const sampleD1 = branches.data.find(
    (point) =>
      point.metadata?.STO === "D1" &&
      point.metadata?.REF_SECTOR === "S11" &&
      point.metadata?.UNIT_MEASURE === "XDC" &&
      point.metadata?.PRICES === "V" &&
      point.date.getFullYear() === targetYear,
  );
  const sampleB2G = branches.data.find(
    (point) =>
      (point.metadata?.STO === "B2G" || point.metadata?.STO === "B2A3G") &&
      point.metadata?.REF_SECTOR === "S11" &&
      point.metadata?.UNIT_MEASURE === "XDC" &&
      point.metadata?.PRICES === "V" &&
      point.date.getFullYear() === targetYear,
  );
  console.log("D1 sample", {
    value: sampleD1?.value,
    unitMult: sampleD1?.metadata?.UNIT_MULT,
    unitMeasure: sampleD1?.metadata?.UNIT_MEASURE,
    activity: sampleD1?.metadata?.ACTIVITY,
    naf: sampleD1?.metadata?.NAF2008,
    sector: sampleD1?.metadata?.REF_SECTOR,
  });
  console.log("B2G sample", {
    value: sampleB2G?.value,
    unitMult: sampleB2G?.metadata?.UNIT_MULT,
    unitMeasure: sampleB2G?.metadata?.UNIT_MEASURE,
    activity: sampleB2G?.metadata?.ACTIVITY,
    naf: sampleB2G?.metadata?.NAF2008,
    sector: sampleB2G?.metadata?.REF_SECTOR,
  });

  const detailedD1 = branches.data.find(
    (point) =>
      point.metadata?.STO === "D1" &&
      point.metadata?.REF_SECTOR === "S11" &&
      point.metadata?.UNIT_MEASURE === "XDC" &&
      point.metadata?.PRICES === "V" &&
      point.date.getFullYear() === targetYear &&
      point.metadata?.ACTIVITY &&
      point.metadata.ACTIVITY !== "_T",
  );

  console.log("Detailed D1", {
    value: detailedD1?.value,
    unitMult: detailedD1?.metadata?.UNIT_MULT,
    unitMeasure: detailedD1?.metadata?.UNIT_MEASURE,
    activity: detailedD1?.metadata?.ACTIVITY,
    naf: detailedD1?.metadata?.NAF2008,
    sector: detailedD1?.metadata?.REF_SECTOR,
  });

  const anyActivity = branches.data.find(
    (point) => point.metadata?.ACTIVITY && point.metadata.ACTIVITY !== "_T",
  );
  console.log("Any non-total activity sample", {
    sto: anyActivity?.metadata?.STO,
    activity: anyActivity?.metadata?.ACTIVITY,
    naf: anyActivity?.metadata?.NAF2008,
    sector: anyActivity?.metadata?.REF_SECTOR,
    unit: anyActivity?.metadata?.UNIT_MEASURE,
    prices: anyActivity?.metadata?.PRICES,
    year: anyActivity?.date.getFullYear(),
  });

  const anyNAF = branches.data.find((point) => point.metadata?.NAF2008);
  console.log("Any NAF2008 sample", {
    sto: anyNAF?.metadata?.STO,
    naf: anyNAF?.metadata?.NAF2008,
    sector: anyNAF?.metadata?.REF_SECTOR,
    unit: anyNAF?.metadata?.UNIT_MEASURE,
    prices: anyNAF?.metadata?.PRICES,
    year: anyNAF?.date.getFullYear(),
  });
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
