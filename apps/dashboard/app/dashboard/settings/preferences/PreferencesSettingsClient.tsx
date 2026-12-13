"use client";

import { useFormSubmission } from "@/app/components/dashboard/settings/use-form-submission";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { saveDashboardPreferencesAction } from "@/app/dashboard/actions";
import {
  SettingsPageBody,
  SettingsPageHeader,
} from "@/app/components/dashboard/settings/SettingsPageHeader";
import {
  Field,
  FieldGroup,
  FormFeedback,
  Section,
  SettingsBtn,
  SettingsSelect,
  SettingsToggle,
} from "@/app/components/dashboard/settings/settings-ui";
import {
  dashboardPreferencesEqual,
  type DashboardPreferences,
  type DashboardTimeRangePreset,
} from "@/lib/dashboard-preferences-shared";

const TIME_RANGE_OPTIONS: { label: string; value: DashboardTimeRangePreset }[] = [
  { label: "Last 1 hour", value: "1h" },
  { label: "Last 24 hours", value: "24h" },
  { label: "Last 7 days", value: "7d" },
  { label: "Last 30 days", value: "30d" },
];

export function PreferencesSettingsClient({
  initialPreferences,
}: {
  initialPreferences: DashboardPreferences;
}) {
  const router = useRouter();
  const { pending, feedback, submit } = useFormSubmission();
  const [prefs, setPrefs] = useState(initialPreferences);
  const dirty = useMemo(
    () => !dashboardPreferencesEqual(prefs, initialPreferences),
    [prefs, initialPreferences]
  );

  function save() {
    void submit(async () => {
      const result = await saveDashboardPreferencesAction(prefs);
      if (!result.ok) return { kind: "error", message: result.error };
      setPrefs(result.preferences);
      router.refresh();
      return { kind: "success", message: "Preferences saved." };
    });
  }

  return (
    <>
      <SettingsPageHeader
        title="Preferences"
        description="Defaults for dashboards, lists, and exports."
        actions={
          <SettingsBtn variant="primary" disabled={!dirty || pending} onClick={save} aria-describedby={!dirty ? "no-settings-changes" : undefined}>
            {pending ? "Saving…" : "Save changes"}
          </SettingsBtn>
        }
      />
      <SettingsPageBody>
        {!dirty && !pending && <p id="no-settings-changes" className="text-sm text-muted-foreground">No unsaved changes.</p>}
        <FormFeedback feedback={feedback} />
        <Section title="Dashboard defaults">
          <FieldGroup>
            <Field label="Default time range">
              <SettingsSelect
                value={prefs.defaultTimeRange}
                onChange={(v) =>
                  setPrefs((current) => ({
                    ...current,
                    defaultTimeRange: v as DashboardTimeRangePreset,
                  }))
                }
                options={TIME_RANGE_OPTIONS}
              />
            </Field>
            <Field label="Compact table density">
              <SettingsToggle
                aria-label="Compact table density"
                on={prefs.compactTableDensity}
                onChange={() =>
                  setPrefs((current) => ({
                    ...current,
                    compactTableDensity: !current.compactTableDensity,
                  }))
                }
                label="Use tighter row spacing in lists"
              />
            </Field>
            <Field label="Show resolved issues">
              <SettingsToggle
                aria-label="Show resolved issues"
                on={prefs.showResolvedIssues}
                onChange={() =>
                  setPrefs((current) => ({
                    ...current,
                    showResolvedIssues: !current.showResolvedIssues,
                  }))
                }
                label="Include resolved error groups by default"
              />
            </Field>
          </FieldGroup>
        </Section>
        <Section title="Privacy">
          <FieldGroup>
            <Field label="Usage analytics">
              <SettingsToggle
                aria-label="Usage analytics"
                on={prefs.usageAnalytics}
                onChange={() =>
                  setPrefs((current) => ({
                    ...current,
                    usageAnalytics: !current.usageAnalytics,
                  }))
                }
                label="Help improve Telemetry Tracker with anonymous usage data"
              />
            </Field>
          </FieldGroup>
        </Section>
      </SettingsPageBody>
    </>
  );
}
