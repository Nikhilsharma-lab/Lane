import { intakeDraftScope } from "./intake-draft";

function memoryStorage() {
  const values = new Map<string, string>();

  return {
    getItem(key: string) {
      return values.get(key) ?? null;
    },
    setItem(key: string, value: string) {
      values.set(key, value);
    },
    removeItem(key: string) {
      values.delete(key);
    },
  };
}

const NOW = Date.UTC(2026, 6, 20, 12);
const DEFINITION_ID = "9b0d2c51-3c55-4b8e-9a51-8a3c0e0c2f10";
const SCOPE = intakeDraftScope("4b1448ae-913c-4d0d-a6f8-7a762be3e01f", "00c80f80-693d-49c1-a9dd-dff0cebd660b");

function source(title: string, description: string) {
  return {
    title,
    description,
    affectedPeople: "",
    desiredChange: "",
    observedEvidence: "",
    uncertainty: "",
    usefulLink: "",
  };
}

export { DEFINITION_ID, NOW, SCOPE, memoryStorage, source };
