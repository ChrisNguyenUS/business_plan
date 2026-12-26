"use client";

// What the visitor picked, shared by the job list, the family counter and the form.
import { createContext, useContext, useState, type ReactNode } from "react";
import { trackGa } from "@/lib/analytics/events";
import type { Eb3JobView } from "@/lib/services/eb3-jobs";
import { scrollToId } from "./ui";

interface JobPick {
  jobs: Eb3JobView[];
  /** id of the job chosen in the form, or "" */
  jobId: string;
  setJobId: (id: string) => void;
  /** people coming along; "" until the visitor sets it, here or in the form */
  companions: number | "";
  setCompanions: (n: number | "") => void;
  /** Fill the form with a job and go there. */
  ask: (job: Eb3JobView) => void;
}

const Context = createContext<JobPick | null>(null);

export function useJobPick(): JobPick {
  const value = useContext(Context);
  if (!value) throw new Error("useJobPick needs JobPickProvider");
  return value;
}

export function JobPickProvider({ jobs, children }: { jobs: Eb3JobView[]; children: ReactNode }) {
  const [jobId, setJobId] = useState("");
  const [companions, setCompanions] = useState<number | "">("");

  const ask = (job: Eb3JobView) => {
    setJobId(job.id);
    trackGa("eb3_job_interest", { job: job.title, state: job.states.join(",") });
    scrollToId("eb3-check");
    document.getElementById("eb3-name")?.focus({ preventScroll: true });
  };

  return (
    <Context.Provider value={{ jobs, jobId, setJobId, companions, setCompanions, ask }}>
      {children}
    </Context.Provider>
  );
}
