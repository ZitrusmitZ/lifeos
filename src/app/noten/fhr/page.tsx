import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { FhrSimulator } from "@/components/fhr-simulator";
import { PageHeader } from "@/components/page-header";
import { WidgetSkeleton } from "@/components/widget-card";
import { db } from "@/lib/db";
import { fhrSemesters, parseAssume } from "@/lib/fhr";
import { listFhrCourses } from "@/lib/fhr-store";
import { getSettings } from "@/lib/settings";

export const metadata: Metadata = { title: "Fachhochschulreife" };

async function Content({ searchParams }: { searchParams: Promise<{ a?: string }> }) {
  await connection();
  const { a } = await searchParams;
  const courses = listFhrCourses(db());
  if (!courses.length) return <p className="rounded-[20px] bg-card p-4 text-subhead text-muted-foreground">Noch keine Kurse – erst unter Noten anlegen.</p>;
  return <FhrSimulator courses={courses} semesters={fhrSemesters(getSettings(db()).fhr.firstSemester)} initialAssume={parseAssume(a)} />;
}

export default function FhrPage(props: PageProps<"/noten/fhr">) {
  return (
    <div className="space-y-6">
      <PageHeader title="Fachhochschulreife" back={{ href: "/noten", label: "Noten" }} />
      <Suspense fallback={<WidgetSkeleton lines={10} />}>
        <Content searchParams={props.searchParams as Promise<{ a?: string }>} />
      </Suspense>
    </div>
  );
}
