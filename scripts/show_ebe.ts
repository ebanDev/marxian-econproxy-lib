import { createEconProxy } from "../src";

async function main() {
  const proxy = createEconProxy({ cacheEnabled: true });
  const ebe = await proxy.getAggregate("insee_melodi", "ebe_productive", { includeCommunication: true });
  const last = ebe.data.at(-1);
  console.log("Last point", last);
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
