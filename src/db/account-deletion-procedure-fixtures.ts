import { readFileSync } from "node:fs";
import path from "node:path";
import type { AuthBrowser, TestPerson } from "@/test/auth-route-browser";

export const PROCEDURE = readFileSync(path.resolve(__dirname, "../../docs/operations/account-deletion.md"), "utf8");

export type Someone = { person: TestPerson; browser: AuthBrowser; userId: string };
export const variablesFor = ({ person, userId }: Someone) => ({ person_id: userId, person_email: person.email });
