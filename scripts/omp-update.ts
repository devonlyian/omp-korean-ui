// Runs the omp update loop for .github/workflows/omp-update.yml.
//   start   Opens an issue for a newer omp release and assigns it to Copilot; `--rehearse` opens
//           one for the installed omp whose pull request closes instead of merging.
//   drive   Moves the Copilot pull request for the open update issue one step: request the gate
//           (as a workflow output), merge once it passes, or hand off to a human. `--wait <seconds>`
//           keeps polling that long while the update waits for Copilot.
//   record  Posts a gate result and merges on success; a failure goes back to Copilot until the
//           attempt limit.
// State lives in hidden markers on pull request comments, so every run starts from GitHub alone.
import { appendFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { type PackageJson, type Snapshot, catalogAt, git, ompPackages, readJsonAt, root, snapshotPath } from "./omp-data";

type Actor = "bot" | "user";
interface Labels { nodes: { name: string }[] }
interface Comment { body: string; createdAt: string; authorAssociation: string; author: { login: string } | null }
interface Issue { number: number; title: string; createdAt: string; labels: Labels }
interface PullRequest {
  number: number; title: string; body: string; isDraft: boolean; isCrossRepository: boolean; headRefName: string; headRefOid: string; baseRefOid: string;
  labels: Labels; closingIssuesReferences: { nodes: { number: number }[] }; comments: { nodes: Comment[] };
}
interface Update { issue: Issue; omp: string; pr?: PullRequest; rehearsal: boolean }
interface Marker { kind: string; sha: string; at: number }

const repo = process.env.GITHUB_REPOSITORY ?? "";
const [owner, name] = repo.split("/");
const runUrl = process.env.RUN_URL ?? "";
const updateLabel = "omp-update";
const handOffLabel = "needs-human";
// A rehearsal runs the whole loop for the installed omp and closes the pull request instead of merging.
const rehearsalLabel = "omp-update-rehearsal";
const maxGateFailures = 3;
const stallMs = 3 * 60 * 60_000;
const pollMs = 30_000;

async function run(cmd: string[], env: Record<string, string> = {}, input?: string): Promise<string> {
  const proc = Bun.spawn(cmd, {
    cwd: root, env: { ...process.env, ...env }, stdin: input === undefined ? "ignore" : new Blob([input]), stdout: "pipe", stderr: "pipe",
  });
  const [out, err, status] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text(), proc.exited]);
  if (status !== 0) throw new Error(`${cmd.slice(0, 3).join(" ")} exited ${status}: ${err.trim() || out.trim()}`);
  return out;
}

// The bot token covers repository writes; Copilot only takes assignments and @copilot comments
// from a user.
function gh(actor: Actor, args: string[], input?: string): Promise<string> {
  const token = actor === "bot" ? process.env.GITHUB_TOKEN : process.env.COPILOT_PAT;
  if (!token) throw new Error(actor === "bot" ? "GITHUB_TOKEN is not set" : "The COPILOT_PAT secret is not set");
  return run(["gh", ...args], { GH_TOKEN: token }, input);
}

async function graphql<T>(actor: Actor, query: string, variables: Record<string, unknown>): Promise<T> {
  const out = await gh(actor, ["api", "graphql", "--input", "-"], JSON.stringify({ query, variables }));
  const result = JSON.parse(out) as { data: T; errors?: { message: string }[] };
  if (result.errors?.length) throw new Error(result.errors.map(error => error.message).join("; "));
  return result.data;
}

async function comment(actor: Actor, number: number, body: string): Promise<void> {
  await gh(actor, ["api", "-X", "POST", `repos/${repo}/issues/${number}/comments`, "--input", "-"], JSON.stringify({ body }));
}

const marker = (kind: string, sha: string) => `<!-- omp-update:${kind} ${sha} -->`;

function markers(comments: readonly Comment[]): Marker[] {
  const found: Marker[] = [];
  for (const { body, createdAt, authorAssociation, author } of comments) {
    if (author?.login !== "github-actions" && !["OWNER", "MEMBER", "COLLABORATOR"].includes(authorAssociation)) continue;
    for (const match of body.matchAll(/<!-- omp-update:([a-z-]+) ([0-9a-f]{40}) -->/gu)) {
      found.push({ kind: match[1]!, sha: match[2]!, at: Date.parse(createdAt) });
    }
  }
  return found;
}

async function ensureLabels(): Promise<void> {
  await gh("bot", ["label", "create", updateLabel, "-R", repo, "--force", "--color", "1d76db", "--description", "Automated omp release support"]);
  await gh("bot", ["label", "create", handOffLabel, "-R", repo, "--force", "--color", "d93f0b", "--description", "The omp update loop stopped"]);
  await gh("bot", ["label", "create", rehearsalLabel, "-R", repo, "--force", "--color", "c5def5", "--description", "omp update loop test; closes instead of merging"]);
}

async function start(rehearse: boolean): Promise<boolean> {
  const open = JSON.parse(await gh("bot", ["issue", "list", "-R", repo, "--label", updateLabel, "--state", "open", "--json", "number"])) as { number: number }[];
  if (open.length > 0) {
    console.log(`#${open[0]!.number} is still open.`);
    return true;
  }

  const pkg = (await readJsonAt<PackageJson>(undefined, "package.json"))!;
  const current = pkg.devDependencies["@oh-my-pi/pi-coding-agent"]!;
  let target = current;
  if (!rehearse) {
    const response = await fetch("https://registry.npmjs.org/@oh-my-pi/pi-coding-agent/latest");
    if (!response.ok) throw new Error(`npm registry answered ${response.status}`);
    target = (await response.json() as { version: string }).version;
    if (Bun.semver.order(target, current) <= 0) {
      console.log(`omp ${current} is the latest release.`);
      return false;
    }
  }

  const title = `Support omp ${target}`;
  if (!rehearse) {
    const earlier = (JSON.parse(await gh("bot", [
      "issue", "list", "-R", repo, "--label", updateLabel, "--state", "all", "--search", `"${title}" in:title`, "--json", "number,title",
    ])) as { number: number; title: string }[]).find(issue => issue.title === title);
    if (earlier) {
      console.log(`#${earlier.number} already covers omp ${target}.`);
      return false;
    }
  }

  const install = ompPackages.map(pkg => `${pkg}@${target}`);
  await run(rehearse ? ["bun", "install", "--frozen-lockfile"] : ["bun", "add", "--dev", "--exact", ...install]);
  const report = await run(["bun", "scripts/omp-sync.ts", "report"]);
  // Issue bodies stop at 65,536 characters.
  const shown = report.length > 50_000 ? `${report.slice(0, 50_000)}\n\n…보고서가 잘렸습니다. \`bun scripts/omp-sync.ts report\`로 전체를 확인하세요.` : report;
  const steps = rehearse ? [
    `**리허설**입니다. omp는 이미 ${current}이므로 번역과 의존성은 바꾸지 말고 package.json의 \`version\`만 patch만큼 올려 PR을 여세요.`,
    `\`bun scripts/omp-sync.ts check --base origin/main --omp ${target}\`과 \`.github/copilot-instructions.md\`의 테스트가 통과해야 합니다.`,
    "PR 본문에 변경 요약을 쓰고 이 이슈를 닫도록 연결합니다.",
    "",
    "이 PR은 자동 검증을 통과해도 머지되지 않고 닫힙니다.",
  ] : [
    `omp ${current} → ${target} 지원 작업입니다. \`.github/copilot-instructions.md\`의 "omp updates" 절차를 따르세요.`,
    "",
    `1. \`bun add --dev --exact ${install.join(" ")}\``,
    "2. 아래 보고서의 항목을 모두 반영하고 `bun scripts/omp-sync.ts snapshot`을 실행합니다.",
    "3. README의 omp 버전을 바꾸고 package.json의 `version`을 patch만큼 올립니다.",
    `4. \`bun scripts/omp-sync.ts check --base origin/main --omp ${target}\`과 절차의 테스트가 통과해야 합니다.`,
    "5. PR 본문에 변경 요약을 쓰고 이 이슈를 닫도록 연결합니다. 머지 커밋 메시지는 변경 내용에서 자동으로 만듭니다.",
    "",
    "PR은 자동 검증을 통과하면 자동으로 머지됩니다.",
  ];
  const body = [...steps, "", "## omp-sync report", "", shown].join("\n");

  await ensureLabels();
  const { repository } = await graphql<{
    repository: {
      id: string; label: { id: string } | null; rehearsal: { id: string } | null;
      suggestedActors: { nodes: { login: string; id?: string }[] };
    };
  }>("user", `query($owner: String!, $name: String!, $label: String!, $rehearsal: String!) {
    repository(owner: $owner, name: $name) {
      id
      label(name: $label) { id }
      rehearsal: label(name: $rehearsal) { id }
      suggestedActors(capabilities: [CAN_BE_ASSIGNED], first: 20) { nodes { login ... on Bot { id } } }
    }
  }`, { owner, name, label: updateLabel, rehearsal: rehearsalLabel });
  const copilot = repository.suggestedActors.nodes.find(actor => actor.login === "copilot-swe-agent");
  if (!copilot?.id) throw new Error("Copilot cloud agent cannot be assigned in this repository");
  const { createIssue } = await graphql<{ createIssue: { issue: { number: number; url: string } } }>("user", `mutation(
    $repo: ID!, $title: String!, $body: String!, $assignee: ID!, $labels: [ID!], $instructions: String!
  ) {
    createIssue(input: {
      repositoryId: $repo, title: $title, body: $body, assigneeIds: [$assignee], labelIds: $labels,
      agentAssignment: { targetRepositoryId: $repo, baseRef: "main", customInstructions: $instructions }
    }) { issue { number url } }
  }`, {
    repo: repository.id, title, body, assignee: copilot.id,
    labels: [repository.label, rehearse ? repository.rehearsal : null].flatMap(label => label ? [label.id] : []),
    instructions: "Follow the omp updates procedure in .github/copilot-instructions.md and handle every item in the issue's report. Match the tone and length of the existing Korean copy and stay within the settings screen limits it names.",
  });
  console.log(`Assigned ${createIssue.issue.url} to Copilot.`);
  return true;
}

async function findUpdate(): Promise<Update | undefined> {
  const { repository } = await graphql<{ repository: { issues: { nodes: Issue[] }; pullRequests: { nodes: PullRequest[] } } }>("bot", `query(
    $owner: String!, $name: String!, $label: String!
  ) {
    repository(owner: $owner, name: $name) {
      issues(labels: [$label], states: OPEN, first: 1, orderBy: { field: CREATED_AT, direction: ASC }) {
        nodes { number title createdAt labels(first: 20) { nodes { name } } }
      }
      pullRequests(states: OPEN, first: 30, orderBy: { field: CREATED_AT, direction: DESC }) {
        nodes {
          number title body isDraft isCrossRepository headRefName headRefOid baseRefOid
          labels(first: 20) { nodes { name } }
          closingIssuesReferences(first: 10) { nodes { number } }
          comments(last: 100) { nodes { body createdAt authorAssociation author { login } } }
        }
      }
    }
  }`, { owner, name, label: updateLabel });
  const issue = repository.issues.nodes[0];
  if (!issue) return undefined;
  const omp = /^Support omp (\S+)$/u.exec(issue.title)?.[1];
  if (!omp) throw new Error(`#${issue.number} has an unexpected title: ${issue.title}`);
  // An issue assigned with a user token gets a pull request authored by that user; Copilot's
  // branch prefix is what marks it. Only a branch in this repository qualifies: anyone can open a
  // fork pull request from a copilot/ branch that mentions the issue.
  const linked = new RegExp(`#${issue.number}\\b`, "u");
  const pr = repository.pullRequests.nodes.find(candidate => !candidate.isCrossRepository && candidate.headRefName.startsWith("copilot/") &&
    (candidate.closingIssuesReferences.nodes.some(ref => ref.number === issue.number) || linked.test(candidate.body)));
  return { issue, omp, pr, rehearsal: issue.labels.nodes.some(label => label.name === rehearsalLabel) };
}

async function copilotWorking(pr: PullRequest): Promise<boolean> {
  const events = (await gh("bot", [
    "api", "--paginate", `repos/${repo}/issues/${pr.number}/timeline`, "--jq", '.[] | (.event // "") | select(startswith("copilot_work"))',
  ])).split("\n").filter(Boolean);
  if (events.length > 0) return events.at(-1) === "copilot_work_started";
  // Without work events, Copilot marks a finished session by dropping [WIP] from the title.
  return pr.title.startsWith("[WIP]");
}

// Labels every target and explains on the last one, the pull request when there is one.
async function handOff(targets: readonly number[], reason: string): Promise<void> {
  for (const target of targets) {
    await gh("bot", ["api", "-X", "POST", `repos/${repo}/issues/${target}/labels`, "--input", "-"], JSON.stringify({ labels: [handOffLabel] }));
  }
  await comment("bot", targets.at(-1)!, `자동 처리를 멈췄습니다: ${reason}\n직접 고쳐 푸시한 뒤 이슈와 PR의 \`${handOffLabel}\` 라벨을 지우면 다시 진행합니다. ${runUrl}`);
}

const listed = (items: readonly string[]) => items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;

// Writes the squash commit in the style of earlier releases from what the pull request changed,
// reading its data files through git without running its code.
async function commitMessage(pr: PullRequest, omp: string): Promise<{ subject: string; body: string }> {
  const [base, head] = [pr.baseRefOid, pr.headRefOid];
  if (await git("fetch", "--no-tags", "--quiet", "origin", base, head) === undefined) throw new Error(`Cannot fetch ${base} and ${head}`);
  const [before, after, oldCatalog, newCatalog, oldPackage, newPackage] = await Promise.all([
    readJsonAt<Snapshot>(base, snapshotPath), readJsonAt<Snapshot>(head, snapshotPath), catalogAt(base), catalogAt(head),
    readJsonAt<PackageJson>(base, "package.json"), readJsonAt<PackageJson>(head, "package.json"),
  ]);
  const label = (id: string) => after?.settings[id]?.label ?? id;
  const lines: string[] = [];
  const added = Object.keys(newCatalog).filter(id => !oldCatalog[id]);
  if (added.length > 0) lines.push(`- Translate the new ${listed(added.map(label))} setting${added.length > 1 ? "s" : ""}.`);
  const choices = Object.keys(newCatalog).filter(id => oldCatalog[id] &&
    Object.keys(newCatalog[id]!.options ?? {}).some(value => !oldCatalog[id]!.options?.[value]));
  if (choices.length > 0) lines.push(`- Translate the new choices for ${listed(choices.map(label))}.`);
  if (before && after) {
    const reworded = Object.keys(after.settings).filter(id => {
      const [old, now] = [before.settings[id], after.settings[id]!];
      if (!old || !oldCatalog[id]) return false;
      if (old.label !== now.label || old.description !== now.description || old.warning !== now.warning) return true;
      return Object.entries(now.options ?? {}).some(([value, option]) =>
        old.options?.[value] !== undefined && JSON.stringify(old.options[value]) !== JSON.stringify(option));
    });
    if (reworded.length > 0) lines.push(`- Match the revised wording for ${listed(reworded.map(label))}.`);
  }
  const settingLines = lines.length;
  // Snapshots taken before slash commands were recorded have no `slash`.
  const changed = before?.slash && after?.slash ? Object.keys(after.slash).filter(name => before.slash[name] !== after.slash[name]) : [];
  // A new command brings its subcommands; name only the command.
  const commands = changed.filter(name => !name.includes(" ") || !changed.includes(name.split(" ")[0]!));
  if (commands.length > 0) {
    const subcommands = commands.filter(name => name.includes(" ")).length;
    const plural = commands.length > 1 ? "s" : "";
    const kind = subcommands === 0 ? `command${plural}` : subcommands === commands.length ? `subcommand${plural}` : "commands and subcommands";
    lines.push(`- Translate the ${listed(commands)} ${kind}.`);
  }
  const dependency = "@oh-my-pi/pi-coding-agent";
  const version = newPackage?.version ?? "";
  lines.push(oldPackage?.devDependencies[dependency] === newPackage?.devDependencies[dependency]
    ? `- Release ${version}.`
    : `- Update dev dependencies to omp ${omp} and release ${version}.`);
  const scope = [settingLines > 0 ? "settings" : "", commands.length > 0 ? "commands" : ""].filter(Boolean).join(" and ");
  return { subject: scope ? `feat: support omp ${omp} ${scope} in Korean` : `feat: support omp ${omp}`, body: lines.join("\n") };
}

async function merge({ issue, omp, pr, rehearsal }: Required<Update>): Promise<void> {
  if (pr.isDraft) await gh("bot", ["pr", "ready", String(pr.number), "-R", repo]);
  const { subject, body } = await commitMessage(pr, omp);
  if (rehearsal) {
    await comment("bot", pr.number, `리허설이라 머지하지 않고 닫습니다. 실제 업데이트였다면 이 커밋으로 squash 머지했습니다.\n\n~~~text\n${subject}\n\n${body}\n~~~`);
    await gh("bot", ["pr", "close", String(pr.number), "-R", repo, "--delete-branch"]);
    await gh("bot", ["issue", "close", String(issue.number), "-R", repo, "--reason", "not planned"]);
    return console.log(`Closed rehearsal #${pr.number}.`);
  }
  await gh("bot", [
    "pr", "merge", String(pr.number), "-R", repo, "--squash", "--delete-branch", "--match-head-commit", pr.headRefOid,
    "--subject", subject, "--body", body,
  ]);
  // Closing keywords do not reliably close the issue on a bot merge, and an open issue blocks the next update.
  await gh("bot", ["issue", "close", String(issue.number), "-R", repo, "--reason", "completed"]);
  console.log(`Merged #${pr.number} for omp ${omp}.`);
}

// Moves the update one step; true while it waits for Copilot.
async function step(): Promise<boolean> {
  const update = await findUpdate();
  if (!update) {
    console.log("No open omp update.");
    return false;
  }
  const { issue, omp, pr } = update;
  if (issue.labels.nodes.some(label => label.name === handOffLabel)) {
    console.log(`#${issue.number} is handed off.`);
    return false;
  }
  if (!pr) {
    if (Date.now() - Date.parse(issue.createdAt) < 2 * stallMs) {
      console.log(`#${issue.number}: waiting for Copilot to open a pull request.`);
      return true;
    }
    await handOff([issue.number], "Copilot이 PR을 열지 않았습니다.");
    return false;
  }
  if (pr.labels.nodes.some(label => label.name === handOffLabel)) {
    console.log(`#${pr.number} is handed off.`);
    return false;
  }
  if (await copilotWorking(pr)) {
    console.log(`#${pr.number}: Copilot is working.`);
    return true;
  }

  const sha = pr.headRefOid;
  const seen = markers(pr.comments.nodes);
  const latest = (kind: string) => seen.findLast(entry => entry.kind === kind && entry.sha === sha);

  const failed = latest("gate-fail");
  if (failed) {
    if (Date.now() - failed.at < stallMs) {
      console.log(`#${pr.number}: waiting for Copilot to fix ${sha}.`);
      return true;
    }
    await handOff([issue.number, pr.number], "검증 실패 뒤 Copilot이 새 커밋을 올리지 않았습니다.");
    return false;
  }
  if (!latest("gate-pass")) {
    const output = process.env.GITHUB_OUTPUT;
    if (!output) throw new Error("GITHUB_OUTPUT is not set");
    await appendFile(output, `gate=true\npr=${pr.number}\nsha=${sha}\nbase=${pr.baseRefOid}\nomp=${omp}\n`);
    console.log(`#${pr.number}: checking ${sha}.`);
    return false;
  }
  // The gate passed but the merge did not finish in that run.
  await merge({ ...update, pr });
  return false;
}

// Scheduled runs come hours apart, so a run waits out a Copilot session of a few minutes and
// gates its pull request itself instead of leaving it to the next run.
async function drive(waitMs: number): Promise<void> {
  const deadline = Date.now() + waitMs;
  while (await step() && Date.now() + pollMs < deadline) await Bun.sleep(pollMs);
}

async function record(number: number, sha: string, result: string, logPath: string | undefined): Promise<void> {
  const update = await findUpdate();
  const pr = update?.pr;
  if (!update || pr?.number !== number || pr.headRefOid !== sha) return console.log(`#${number} moved past ${sha}; the next run checks it again.`);
  if (result === "success") {
    await comment("bot", number, `${marker("gate-pass", sha)}\n자동 검증을 통과했습니다. ${runUrl}`);
    return merge({ ...update, pr });
  }
  const failures = markers(pr.comments.nodes).filter(entry => entry.kind === "gate-fail").length + 1;
  if (failures >= maxGateFailures) {
    await comment("bot", number, `${marker("gate-fail", sha)}\n자동 검증이 ${failures}번 실패했습니다. ${runUrl}`);
    return handOff([update.issue.number, number], `자동 검증이 ${failures}번 실패했습니다.`);
  }
  const log = logPath && await Bun.file(logPath).exists() ? (await Bun.file(logPath).text()).trimEnd().split("\n").slice(-80).join("\n") : "(로그 없음)";
  await comment("user", number, [
    `@copilot 자동 검증이 실패했습니다 (${failures}/${maxGateFailures}). 아래 로그와 ${runUrl} 를 보고 고쳐 주세요.`,
    "",
    "~~~text",
    log,
    "~~~",
    marker("gate-fail", sha),
  ].join("\n"));
}

const { values, positionals } = parseArgs({
  args: Bun.argv.slice(2), allowPositionals: true,
  options: {
    pr: { type: "string" }, sha: { type: "string" }, result: { type: "string" }, log: { type: "string" }, rehearse: { type: "boolean" },
    wait: { type: "string" },
  },
});
if (!owner || !name) throw new Error("GITHUB_REPOSITORY must be owner/name");
switch (positionals[0]) {
  case "start":
    if (await start(values.rehearse === true) && process.env.GITHUB_OUTPUT) {
      await appendFile(process.env.GITHUB_OUTPUT, "drive=true\n");
    }
    break;
  case "drive": await drive(Number(values.wait ?? 0) * 1000); break;
  case "record":
    if (!values.pr || !values.sha || !values.result) throw new Error("record needs --pr, --sha and --result");
    await record(Number(values.pr), values.sha, values.result, values.log);
    break;
  default:
    console.error("usage: bun scripts/omp-update.ts <start|drive|record>");
    process.exit(2);
}
