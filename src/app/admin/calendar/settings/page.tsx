import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { ApproverSettings } from "@/components/admin/calendar/ApproverSettings";
import { requireAdmin } from "@/lib/auth";
import { adminNames, loadClients } from "@/lib/calendar-data";
import { STUDIO_TZ_LABEL } from "@/lib/calendar-time";

export const metadata: Metadata = { title: "Calendar settings" };

export default async function CalendarSettingsPage() {
  await requireAdmin();
  const [{ clients, ready }, admins] = await Promise.all([loadClients(), adminNames()]);

  return (
    <main className="max-w-3xl">
      <Link href="/admin/calendar" className="inline-flex items-center gap-1 text-sm font-semibold text-slate-500 hover:text-ink max-sm:-my-2.5 max-sm:py-2.5">
        <ChevronLeft className="size-4" /> Calendar
      </Link>
      <h1 className="mt-1 font-display text-[2.125rem] uppercase leading-none text-ink sm:text-5xl">Calendar settings</h1>

      {!ready && <p className="mt-4 rounded-2xl bg-ochre-soft px-4 py-3 text-sm text-ochre">The calendar&rsquo;s database update hasn&rsquo;t run yet, so nothing here can save.</p>}

      <section className="mt-6">
        <h2 className="font-display text-3xl uppercase leading-none text-ink">Who approves</h2>
        <p className="mt-1 text-sm text-slate-500">
          Add the people who must say yes before a client&rsquo;s post can be Approved. Studio names ({admins.join(", ")}) approve from the calendar. Anyone else approves from the client&rsquo;s calendar link. Leave a client empty to skip this step.
        </p>
        <ApproverSettings clients={clients} admins={admins} />
      </section>

      <p className="mt-8 text-sm text-slate-500">
        Client names and colors live in{" "}
        <Link href="/admin/clients" className="font-semibold text-ink underline underline-offset-2">
          Clients
        </Link>
        . Calendar times are {STUDIO_TZ_LABEL}.
      </p>
    </main>
  );
}
