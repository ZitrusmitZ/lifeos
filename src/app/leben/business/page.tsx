import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AddApplicationSheet, ApplicationItem, TodoList } from "@/components/leben/business";
import { PageHeader } from "@/components/page-header";
import { WidgetCard, WidgetSkeleton } from "@/components/widget-card";
import { WebwerkWidget } from "@/components/widgets/webwerk-widget";
import { currentDay, loadCareer } from "@/integrations/loaders";
import { APP_STATUS_LABEL, CAREER_MILESTONES, type AppStatus } from "@/lib/career";
import { formatDayLong } from "@/lib/time";
import { PROJECT_LABEL, PROJECTS, type Project } from "@/lib/todos";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Praktikum & Business" };

const PIPELINE: AppStatus[] = ["idee", "beworben", "gespraech", "zusage"];

async function Content({ searchParams }: { searchParams: Promise<{ p?: string }> }) {
  const requested = (await searchParams).p;
  const project: Project = (PROJECTS as readonly string[]).includes(requested ?? "") ? (requested as Project) : "praktikum";
  const [{ apps, summary, todos, openTodos }, today] = await Promise.all([loadCareer(), currentDay()]);
  const projectTodos = todos.filter((t) => t.project === project);

  return (
    <div className="space-y-6">
      {/* Segmentierte Auswahl als Links, damit das Projekt in der URL steht */}
      <nav className="grid max-w-md grid-cols-4 rounded-[9px] bg-muted p-[2px]" aria-label="Projekt">
        {PROJECTS.map((p) => (
          <Link
            key={p}
            href={`/leben/business?p=${p}`}
            aria-current={p === project ? "page" : undefined}
            className={cn(
              "flex min-h-8 items-center justify-center gap-1 rounded-[7px] text-footnote font-medium text-foreground/80",
              p === project && "bg-card text-foreground shadow-[0_3px_8px_rgb(0_0_0/0.12),0_3px_1px_rgb(0_0_0/0.04)] dark:bg-elevated",
            )}
          >
            {PROJECT_LABEL[p]}
            {openTodos[p] ? <span className="text-caption2 text-muted-foreground tabular-nums">{openTodos[p]}</span> : null}
          </Link>
        ))}
      </nav>

      {project === "praktikum" ? (
        <>
          <section className="space-y-3 rounded-[20px] bg-card p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-2 text-footnote">
                {PIPELINE.map((s) => (
                  <span key={s} className="rounded-full bg-muted px-2.5 py-1 tabular-nums">
                    {APP_STATUS_LABEL[s]} <b>{summary.counts[s]}</b>
                  </span>
                ))}
              </div>
              <AddApplicationSheet />
            </div>
            <ol className="space-y-1 text-subhead">
              {CAREER_MILESTONES.map((m) => (
                <li key={m.day} className={cn("flex gap-2", m.day < today ? "text-muted-foreground line-through" : m === summary.nextMilestone ? "font-semibold" : "")}>
                  <span className="w-14 shrink-0 tabular-nums">{m.day.slice(8)}.{m.day.slice(5, 7)}.</span>
                  {m.label}
                </li>
              ))}
            </ol>
            <p className="text-footnote text-muted-foreground">
              Für die volle Fachhochschulreife muss das Staatliche Schulamt das Praktikum anerkennen. Vor jeder Zusage dort nachfragen – das Abzeichen auf jeder Firma
              merkt es sich (antippen zum Ändern).
            </p>
          </section>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
            {PIPELINE.map((s) => {
              const list = apps.filter((a) => a.status === s);
              return (
                <section key={s}>
                  <h2 className="mb-2 px-1 text-subhead font-semibold">
                    {APP_STATUS_LABEL[s]} <span className="text-muted-foreground tabular-nums">{list.length}</span>
                  </h2>
                  {list.length ? (
                    <ul className="overflow-hidden rounded-[16px] bg-card ios-inset-rows [--inset:16px]">
                      {list.map((a) => (
                        <li key={a.id}>
                          <ApplicationItem a={a} today={today} />
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="rounded-[16px] bg-card/60 px-4 py-3 text-footnote text-muted-foreground">Leer</p>
                  )}
                </section>
              );
            })}
          </div>
          <p className="px-1 text-footnote text-muted-foreground">Nach rechts wischen = nächster Schritt, nach links = Absage.</p>
          {summary.counts.absage ? (
            <details className="rounded-[16px] bg-card px-4 py-2">
              <summary className="flex min-h-11 cursor-pointer items-center text-subhead text-tint-text">Absagen ({summary.counts.absage})</summary>
              <ul className="ios-inset-rows -mx-4 [--inset:16px]">
                {apps
                  .filter((a) => a.status === "absage")
                  .map((a) => (
                    <li key={a.id}>
                      <ApplicationItem a={a} today={today} />
                    </li>
                  ))}
              </ul>
            </details>
          ) : null}
        </>
      ) : null}

      {project === "webwerk" ? <WebwerkWidget /> : null}

      <WidgetCard title={`Todos · ${PROJECT_LABEL[project]}`} footer={summary.nextMilestone && project === "praktikum" ? `Nächster Meilenstein: ${formatDayLong(summary.nextMilestone.day)}` : undefined}>
        <TodoList key={project} project={project} todos={projectTodos} today={today} />
      </WidgetCard>
    </div>
  );
}

export default function BusinessPage(props: PageProps<"/leben/business">) {
  return (
    <div className="space-y-6">
      <PageHeader title="Praktikum & Business" back={{ href: "/leben", label: "Leben" }} />
      <Suspense fallback={<WidgetSkeleton lines={8} />}>
        <Content searchParams={props.searchParams as Promise<{ p?: string }>} />
      </Suspense>
    </div>
  );
}
