"use client";

import { useEffect, useState } from "react";
import { useQueryClient } from "@/components/providers/Query";
import { bookDetailQuery } from "@/lib/api/browser";
import type { BookDetail } from "@/lib/sanho/types";

/**
 * A book page's own book's detail, as the server read it, put into the
 * browser's query cache as this renders: the detail stream shows it in the
 * server's HTML, and the browser doesn't fetch it again. Without it (the API
 * failed), the page renders without the detail and the browser tries.
 */
export function BookDetailSeed({ bookId, detail }: { bookId: number; detail: BookDetail | null }) {
  const client = useQueryClient();
  useState(() => {
    const { queryKey } = bookDetailQuery(bookId);
    if (detail) client.setData(queryKey, detail, { silent: true });
    else client.setFailed(queryKey, new Error("The server had no detail for this book"), { silent: true });
    return null;
  });
  useEffect(() => {
    const query = bookDetailQuery(bookId);
    if (detail) client.setData(query.queryKey, detail);
    else client.fetch(query).catch(() => {});
  }, [client, bookId, detail]);
  return null;
}
