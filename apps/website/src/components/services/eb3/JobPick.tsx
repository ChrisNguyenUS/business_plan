"use client";

// What the visitor picked, shared by the map, the job list and the form.
import { createContext, useContext, useState, type ReactNode } from "react";
import { trackGa } from "@/lib/analytics/events";
import type { Eb3Industry, Eb3JobView } from "@/lib/services/eb3-jobs";
import { scrollToId } from "./ui";

interface JobPick {
  jobs: Eb3JobView[];
  /** id of the job chosen in the form, or "" */
  jobId: string;
  setJobId: (id: string) => void;
  industry: Eb3Industry | "all";
  setIndustry: (industry: Eb3Industry | "all") => void;
  /** card outlined after coming from the map */
  highlight: string;
  /** Fill the form with a job and go there. */
  ask: (job: Eb3JobView) => void;
  /** Go from the map to the job's card. */
  reveal: (job: Eb3JobView) => void;
}

const Context = createContext<JobPick | null>(null);

export function useJobPick(): JobPick {
  const value = useContext(Context);
  if (!value) throw new Error("useJobPick needs JobPickProvider");
  return value;
}

export function JobPickProvider({ jobs, children }: { jobs: Eb3JobView[]; children: ReactNode }) {
  const [jobId, setJobId] = useState("");
  const [industry, setIndustry] = useState<Eb3Industry | "all">("all");
  const [highlight, setHighlight] = useState("");

  const ask = (job: Eb3JobView) => {
    setJobId(job.id);
    trackGa("eb3_job_interest", { job: job.title, state: job.state });
    scrollToId("eb3-check");
    document.getElementById("eb3-name")?.focus({ preventScroll: true });
  };

  const reveal = (job: Eb3JobView) => {
    setIndustry("all");
    setHighlight(job.id);
    // after React has put a filtered-out card back
    requestAnimationFrame(() => scrollToId(`eb3-job-${job.id}`, "center"));
  };

  return (
    <Context.Provider value={{ jobs, jobId, setJobId, industry, setIndustry, highlight, ask, reveal }}>
      {children}
    </Context.Provider>
  );
}
