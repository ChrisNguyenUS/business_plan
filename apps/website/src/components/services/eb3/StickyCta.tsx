"use client";

import { useEffect, useState } from "react";
import { BTN_TEAL } from "./ui";

/** Phone-only button beside the site's contact button. Shows once the hero is
 *  gone and hides while the form is on screen. */
export default function StickyCta({ label }: { label: string }) {
  const [shown, setShown] = useState(false);

  useEffect(() => {
    const targets = ["eb3-hero", "eb3-check"].flatMap((id) => document.getElementById(id) ?? []);
    const visible = new Set<Element>();
    const observer = new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (e.isIntersecting) visible.add(e.target);
        else visible.delete(e.target);
      }
      setShown(visible.size === 0);
    });
    targets.forEach((t) => observer.observe(t));
    return () => observer.disconnect();
  }, []);

  return (
    <a
      href="#eb3-check"
      inert={!shown}
      className={`${BTN_TEAL} fixed bottom-5 left-5 right-24 z-30 h-14 shadow-xl transition-[opacity,translate] duration-200 sm:hidden ${shown ? "" : "translate-y-4 opacity-0"}`}
    >
      {label}
    </a>
  );
}
