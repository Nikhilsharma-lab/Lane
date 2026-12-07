"use client";
// Adapted from licensed Arc Pro search-results (https://uiarc.dev).
// Arc Pro source is licensed for Lane, not for redistribution outside this app.

import { memo } from "react";
import { CalendarDays } from "lucide-react";
import { Button } from "@/components/arc/button/button";
import { Checkbox } from "@/components/arc/checkbox/checkbox";
import { preloadDateRangePicker } from "@/components/date-range-picker-lazy";
import { RadioGroup } from "@/components/arc/radio-group/radio-group";
import { plannedDay } from "@/lib/dates";
import { LabelDot } from "@/components/requests/request-labels";
import { statuses } from "@/components/requests/tasks/statuses";
import type { WorkspaceSearchFilters } from "@/lib/workspace-search";
import styles from "./workspace-search-pane.module.css";
import { CATEGORIES, countLabel, type Category, type Data } from "./workspace-search-results-model";
import { useLabelOptions } from "./use-workspace-search-results-labels";

type FacetProps = {
  data: Data | null;
  filters: WorkspaceSearchFilters;
  category: Category;
  onCategory: (category: Category) => void;
  onChange: (filters: WorkspaceSearchFilters) => void;
  onDates: () => void;
};

/** Memoised: counts come from the last server answer, so a keystroke re-renders no facet. */
const Facets = memo(function Facets({ data, filters, category, onCategory, onChange, onDates }: FacetProps) {
  const total = (value: Category) =>
    data ? (value === "all" ? data.requests.total + data.projects.total : data[value].total) : null;
  const TYPES = useLabelOptions();
  return (
    <div className={styles.facets}>
      <div className={styles.searchIn}>
        <RadioGroup
          label="Search in"
          value={category}
          onValueChange={(value) => onCategory(value as Category)}
          options={CATEGORIES.map((option) => {
            const count = total(option.value);
            return { ...option, description: count === null ? undefined : countLabel(count) };
          })}
        />
      </div>
      <fieldset className={styles.facetGroup}>
        <legend>Request status</legend>
        {statuses.map((status) => {
          const on = filters.statuses?.includes(status.value) ?? false;
          const count = data?.facets ? (data.facets.statuses[status.value] ?? 0) : undefined;
          return (
            <div className={styles.option} key={status.value}>
              <Checkbox
                label={status.label}
                checked={on}
                disabled={count === 0 && !on}
                onCheckedChange={(checked) =>
                  onChange({
                    ...filters,
                    statuses: checked
                      ? [...(filters.statuses ?? []), status.value]
                      : filters.statuses?.filter((value) => value !== status.value),
                  })
                }
              />
              <span className={styles.optionCount}>{count ?? ""}</span>
            </div>
          );
        })}
      </fieldset>
      <fieldset className={styles.facetGroup}>
        <legend>Labels</legend>
        {TYPES.map((type) => {
          const on = filters.types?.includes(type.value) ?? false;
          const count = data?.facets ? (data.facets.types[type.value] ?? 0) : undefined;
          return (
            <div className={styles.option} key={type.value}>
              <span data-option-lead="">
                <LabelDot colour={type.colour} />
              </span>
              <Checkbox
                label={type.label}
                checked={on}
                disabled={count === 0 && !on}
                onCheckedChange={(checked) =>
                  onChange({
                    ...filters,
                    types: checked
                      ? [...(filters.types ?? []), type.value]
                      : filters.types?.filter((value) => value !== type.value),
                  })
                }
              />
              <span className={styles.optionCount}>{count ?? ""}</span>
            </div>
          );
        })}
      </fieldset>
      <div className={styles.facetGroup}>
        <span className={styles.legend}>Created</span>
        <Button
          variant="secondary"
          size="sm"
          onClick={onDates}
          onPointerEnter={preloadDateRangePicker}
          onFocus={preloadDateRangePicker}
        >
          <CalendarDays aria-hidden="true" />
          {filters.createdFrom ? "Change dates" : "Any time"}
        </Button>
        {filters.createdFrom ? (
          <span className={styles.hint}>
            {plannedDay(filters.createdFrom)} to {plannedDay(filters.createdTo!)}
          </span>
        ) : null}
      </div>
    </div>
  );
});

export { Facets };
