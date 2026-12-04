import { createFileRoute } from "@tanstack/react-router";
import { handleSupportAttachmentRequest } from "@/lib/support-attachment-access";

export const Route = createFileRoute("/api/support-attachments/$attachmentId")({
  server: {
    handlers: {
      GET: ({ request, params }) =>
        handleSupportAttachmentRequest(request, params.attachmentId),
    },
  },
});
