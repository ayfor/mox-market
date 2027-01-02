"use client";

import dynamic from "next/dynamic";
import type { NotFoundViewProps } from "./not-found-view";

// Next renders the root not-found tree into every page's payload, so any
// client module it imports statically ships with every page. This wrapper is
// the only client reference in that tree; the view's chunk and CSS load only
// when a 404 renders it (server-rendered there, so no shift on hydration).

const NotFoundView = dynamic(() => import("./not-found-view"));

export function NotFoundLazy(props: NotFoundViewProps) {
  return <NotFoundView {...props} />;
}
