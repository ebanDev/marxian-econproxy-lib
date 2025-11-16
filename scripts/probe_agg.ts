import { createEconProxy } from "../src";

async function main() {
  const proxy = createEconProxy({ cacheEnabled: true });
  const agregats = await proxy.fetchData("insee_melodi", "DD_CNA_AGREGATS");
  const targetYear = 2024;
  const codes = ["D45", "D41R", "D4", "D42", "D41"] as const;
  for (const code of codes) {
    const matches = agregats.data.filter(
      (point) =>
        point.metadata?.STO === code &&
        point.metadata?.REF_SECTOR === "S11" &&
        point.metadata?.PRICES === "V" &&
        point.metadata?.UNIT_MEASURE === "XDC" &&
        point.date.getFullYear() === targetYear,
    );
    console.log(code, matches.length, matches.slice(0, 3));
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
