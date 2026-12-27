"use client";

import { useSyncExternalStore, type ComponentProps } from "react";
import Link from "next/link";
import { hrefOnEb3Host, isEb3Host } from "@/lib/seo/eb3-host";

const subscribe = () => () => {};

/**
 * next/link for anything shown on the EB-3 page. On eb3.mannaos.com it points
 * back to the main site. Both addresses share one prerendered page, so the
 * switch happens right after hydration, not in the HTML.
 */
export default function SiteLink({ href, ...props }: Omit<ComponentProps<typeof Link>, "href"> & { href: string }) {
  const onEb3Host = useSyncExternalStore(subscribe, () => isEb3Host(window.location.host), () => false);
  return <Link href={onEb3Host ? hrefOnEb3Host(href) : href} {...props} />;
}
