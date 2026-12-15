import { QueryClient } from "@tanstack/react-query";
import { createRouter, rootRouteId } from "@tanstack/react-router";
import { describe, expect, it } from "vitest";

import { routeTree } from "@/routeTree.gen";

// Match routes without running loaders or rendering: loaders may need a server or
// network the test run lacks, and jsdom never loads the stylesheets React waits on.
describe("App routing", () => {
  const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });

  it.each([
    ["/", "/"],
    ["/diagnose", "/diagnose"],
    ["/login", "/login"],
    ["/account", "/account"],
    ["/chat", "/chat"],
    ["/farms", "/farms/"],
    ["/farms/abc", "/farms/$farmId"],
    ["/analysis/abc/def", "/analysis/$farmId/$analysisId"],
  ])("matches a page for %s", (path, routeId) => {
    const matches = router.matchRoutes(path);
    expect(matches.at(-1)?.routeId).not.toBe(rootRouteId);
    expect(matches.at(-1)?.routeId).toBe(routeId);
  });
});
