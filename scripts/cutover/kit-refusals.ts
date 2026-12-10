// kit.test.ts's refusals (#411): what the kit is given and the refusal it must answer, with nothing touched. A
// fixture beside the test, not a test file of its own, so the refusals share kit.test.ts's one scratch database
// (#428). Moved from kit.test.ts (#540). Placeholders in capitals stand for values the test fills in from it.

// Made-up values in the shapes Supabase gives. None of them is real, and none may be printed.
const STAGING = "jznepeqghjixcrpuddym";
const PRODUCTION = "tcfwabpoiydvfqxhtkur";
export const SECRET = "made-up-hosted-password-411";
const pooler = (ref: string, port = 5432) =>
  `postgresql://postgres.${ref}:${SECRET}@aws-0-ap-northeast-1.pooler.supabase.com:${port}/postgres`;
const jwt = (claims: object) =>
  ["e30", Buffer.from(JSON.stringify(claims)).toString("base64url"), "made-up-signature-411"].join(".");

export const REFUSALS = [
  {
    refusal: "production's database named as staging",
    args: ["state", "staging"],
    clipboard: [pooler(PRODUCTION)],
    message: /That is Lane production's database/,
  },
  {
    refusal: "staging's direct connection named as production",
    args: ["state", "production"],
    clipboard: [`postgresql://postgres:${SECRET}@db.${STAGING}.supabase.co:5432/postgres`],
    message: /That is Lane Staging's database/,
  },
  {
    refusal: "the transaction pooler",
    args: ["state", "staging"],
    clipboard: [pooler(STAGING, 6543)],
    message: /transaction pooler/,
  },
  {
    refusal: "a project that is neither",
    args: ["state", "staging"],
    clipboard: [pooler("abcdefghijklmnopqrst")],
    message: /isn't Lane Staging's database/,
  },
  {
    refusal: "a local database for staging",
    args: ["state", "staging"],
    clipboard: ["LOCAL_REHEARSAL"],
    message: /isn't Lane Staging's database/,
  },
  {
    refusal: "the shared local test database as a rehearsal",
    args: ["state", "rehearsal", "--folder", "FOLDER"],
    clipboard: ["LOCAL_LANE_TEST"],
    message: /throwaway local database named lane_rehearsal_/,
  },
  {
    refusal: "a local database that isn't a rehearsal one",
    args: ["state", "rehearsal", "--folder", "FOLDER"],
    clipboard: ["LOCAL_POSTGRES"],
    message: /throwaway local database named lane_rehearsal_/,
  },
  {
    refusal: "an empty connection string",
    args: ["state", "staging"],
    clipboard: ["  \n"],
    message: /no connection string/,
  },
  {
    refusal: "the [YOUR-PASSWORD] placeholder",
    args: ["state", "staging"],
    clipboard: [
      `postgresql://postgres.${STAGING}:[YOUR-PASSWORD]@aws-0-ap-northeast-1.pooler.supabase.com:5432/postgres`,
    ],
    message: /placeholder/,
  },
  {
    refusal: "production's storage key for staging",
    args: ["state", "staging"],
    clipboard: [pooler(STAGING), jwt({ iss: "supabase", ref: PRODUCTION, role: "service_role" })],
    message: /That is Lane production's storage key/,
  },
  {
    refusal: "a publishable key for storage",
    args: ["state", "staging"],
    clipboard: [pooler(STAGING), "sb_publishable_made_up_411"],
    message: /isn't Lane Staging's Supabase secret key/,
  },
  {
    refusal: "a placeholder storage key",
    args: ["state", "staging"],
    clipboard: [pooler(STAGING), "[YOUR-SECRET-KEY]"],
    message: /placeholder/,
  },
  {
    refusal: "a rehearsal folder that isn't a throwaway one",
    args: ["state", "rehearsal", "--folder", "OTHER_FOLDER"],
    clipboard: [],
    message: /throwaway one named lane_rehearsal_/,
  },
  {
    refusal: "nothing copied before the input closed",
    args: ["state", "rehearsal", "--folder", "FOLDER"],
    clipboard: [],
    message: /input closed/,
  },
  // Five characters can't be told from ordinary text, so they couldn't be kept out of what the kit prints.
  {
    refusal: "a password too short to redact",
    args: ["state", "rehearsal", "--folder", "FOLDER"],
    clipboard: ["SHORT_PASSWORD"],
    message: /shorter than 6 characters/,
  },
];
