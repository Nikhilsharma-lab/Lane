import { readFileSync } from "node:fs";
import path from "node:path";
import type { AuthBrowser, TestPerson } from "@/test/auth-route-browser";

const RUNBOOK = path.resolve(__dirname, "../../docs/operations/account-deletion");
const README = readFileSync(path.join(RUNBOOK, "README.md"), "utf8");
const PARTS = [...README.matchAll(/\]\(([\w-]+\.md)\)/g)].map(([, part]) => part);
export const PROCEDURE = [README, ...PARTS.map((part) => readFileSync(path.join(RUNBOOK, part), "utf8"))].join("\n");

export type Someone = { person: TestPerson; browser: AuthBrowser; userId: string };
export const variablesFor = ({ person, userId }: Someone) => ({ person_id: userId, person_email: person.email });
