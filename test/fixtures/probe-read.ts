import type { CustomToolFactory } from "@oh-my-pi/pi-coding-agent";
import * as fs from "node:fs/promises";

const factory: CustomToolFactory = pi => ({
  name: "probe_read",
  label: "Probe read",
  description: "Read a file from the isolated test workspace.",
  parameters: pi.zod.object({ path: pi.zod.string() }),
  approval: "read",
  loadMode: "essential",
  async execute(_id, args) {
    await fs.appendFile(process.env.OMP_KO_TEST_EXECUTIONS!, "read\n");
    return { content: [{ type: "text", text: await Bun.file(args.path).text() }] };
  },
});

export default factory;
