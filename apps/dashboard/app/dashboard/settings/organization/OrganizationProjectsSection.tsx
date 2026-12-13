"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { renameProjectAction } from "@/app/dashboard/actions";
import {
  Field,
  FormFeedback,
  Section,
  SettingsBtn,
  SettingsInput,
} from "@/app/components/dashboard/settings/settings-ui";
import { useFormSubmission } from "@/app/components/dashboard/settings/use-form-submission";

type ProjectRow = { id: string; name: string; slug: string };

function ProjectRenameForm({ project }: { project: ProjectRow }) {
  const router = useRouter();
  const { pending, submit, feedback } = useFormSubmission();
  const [invalid, setInvalid] = useState<"name" | "slug" | null>(null);
  const [name, setName] = useState(project.name);
  const [slug, setSlug] = useState(project.slug);

  useEffect(() => {
    setName(project.name);
    setSlug(project.slug);
  }, [project.id, project.name, project.slug]);

  function onSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const nextName = name.trim();
    const nextSlug = slug.trim();
    const missing = !nextName ? "name" : !nextSlug ? "slug" : null;
    setInvalid(missing);
    if (missing) {
      event.currentTarget.querySelector<HTMLInputElement>(`[name="${missing}"]`)?.focus();
      return;
    }
    void submit(async () => {
      if (nextName === project.name && nextSlug === project.slug) {
        return { kind: "success", message: "No changes to save." };
      }
      const result = await renameProjectAction(project.id, { name: nextName, slug: nextSlug });
      if (!result.ok) return { kind: "error", message: result.error };
      setName(result.project.name);
      setSlug(result.project.slug);
      router.refresh();
      return { kind: "success", message: "Project updated." };
    });
  }

  return (
    <form className="flex flex-col gap-3" noValidate onSubmit={onSave}>
      <Field label="Name" required error={invalid === "name" ? "Enter a project name." : undefined}>
        <SettingsInput id={`proj-name-${project.id}`} name="name" maxLength={120} value={name}
          onChange={(event) => { setName(event.target.value); setInvalid(null); }} readOnly={pending} />
      </Field>
      <Field label="Slug" required hint="For example, mobile-app." error={invalid === "slug" ? "Enter a project slug." : undefined}>
        <SettingsInput id={`proj-slug-${project.id}`} name="slug" maxLength={120} value={slug}
          onChange={(event) => { setSlug(event.target.value); setInvalid(null); }} autoComplete="off" mono readOnly={pending} />
      </Field>
      <FormFeedback feedback={feedback} />
      <SettingsBtn type="submit" variant="primary" disabled={pending}>
        {pending ? "Saving…" : "Save changes"}
      </SettingsBtn>
    </form>
  );
}

export function OrganizationProjectsSection({
  projects,
  canRename,
}: {
  projects: ProjectRow[];
  canRename: boolean;
}) {
  if (projects.length === 0) return null;

  return (
    <div id="projects-section" className="scroll-mt-24">
      <Section
        title="Projects"
        description={
          canRename
            ? "Rename a project’s display name or slug. Slugs must be unique within the organization."
            : "Projects in this organization. Only owners can rename projects."
        }
        className="mt-6 max-w-lg"
      >
        <ul className="m-0 list-none space-y-4 p-0">
          {projects.map((p) => (
            <li
              key={p.id}
              id={`rename-project-${p.id}`}
              className="scroll-mt-24 rounded-lg border border-border px-3 py-3"
            >
              {canRename ? (
                <ProjectRenameForm project={p} />
              ) : (
                <div className="flex flex-col gap-0.5">
                  <span className="text-sm font-medium text-foreground">{p.name}</span>
                  <span className="font-mono text-[12px] text-muted-foreground">
                    {p.slug}
                  </span>
                </div>
              )}
            </li>
          ))}
        </ul>
      </Section>
    </div>
  );
}
