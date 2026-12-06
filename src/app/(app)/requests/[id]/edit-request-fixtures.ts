import { requestEditSnapshot } from "@/lib/request-edit";
export const plan = {
  kind: "measurement" as const,
  version: 2 as const,
  primary: {
    key: "conversion" as const,
    name: "",
    unit: "percent" as const,
    current: 62,
    target: 75,
    noBaseline: false,
    check: "" as const,
  },
  measurement: {
    audience: "all" as const,
    platform: "web" as const,
    windowDays: 14 as const,
    exactDates: false,
    startDate: "",
    endDate: "",
  },
  guardrails: [
    {
      key: "support" as const,
      name: "",
      unit: "percent" as const,
      current: 4,
      noBaseline: false as const,
      operator: "at_most" as const,
      limit: 6,
    },
  ],
};
export const input = () => ({
  title: "Delivery costs appear late",
  description: "Customers leave when delivery costs appear at payment.",
  affectedPeople: "",
  desiredChange: "",
  observedEvidence: "",
  uncertainty: "",
  usefulLink: "",
  projectId: null,
  requestType: "improvement" as const,
  priority: "high" as const,
  expectedImpact: structuredClone(plan),
  reframedProblem: null as string | null,
  extractedSolution: null as string | null,
});
export const base = () => requestEditSnapshot(input());
