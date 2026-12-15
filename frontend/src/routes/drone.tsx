import { createFileRoute, redirect } from "@tanstack/react-router";

import { FIELD_VIEW_URL } from "@/lib/links";

// Field view moved to its own site; old /drone links and bookmarks go there.
export const Route = createFileRoute("/drone")({
  beforeLoad: () => {
    throw redirect({ href: FIELD_VIEW_URL });
  },
});
