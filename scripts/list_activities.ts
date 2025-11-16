import { createEconProxy } from "../src";

async function main() {
  const proxy = createEconProxy({
    cacheEnabled: true,
  });
  const branches = await proxy.fetchData("insee_melodi", "DD_CNA_BRANCHES");
  const years = [2024, 2020, 2015, 2010, 2000];
  for (const targetYear of years) {
    const activities = new Set<string>();
    for (const point of branches.data) {
      if (
        point.metadata?.REF_SECTOR === "S11" &&
        point.metadata?.UNIT_MEASURE === "XDC" &&
        point.metadata?.PRICES === "V" &&
        point.date.getFullYear() === targetYear &&
        (point.metadata?.STO === "B2G" || point.metadata?.STO === "D1") &&
        point.metadata?.ACTIVITY
      ) {
        activities.add(point.metadata.ACTIVITY);
      }
    }
    console.log("Activities for", targetYear, [...activities].sort());
  }

  const samples: Array<{ year: number; activity: string; sto: string; value: number }> = [];
  for (const point of branches.data) {
    if (
      point.metadata?.REF_SECTOR === "S11" &&
      point.metadata?.UNIT_MEASURE === "XDC" &&
      point.metadata?.PRICES === "V" &&
      (point.metadata?.STO === "B2G" || point.metadata?.STO === "D1") &&
      point.metadata?.ACTIVITY &&
      point.metadata.ACTIVITY !== "_T"
    ) {
      samples.push({
        year: point.date.getFullYear(),
        activity: point.metadata.ACTIVITY,
        sto: point.metadata.STO!,
        value: point.value,
      });
      if (samples.length >= 10) break;
    }
  }
  console.log("First samples", samples);
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
