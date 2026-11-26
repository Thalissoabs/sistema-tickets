import { z } from "zod";

export const attachmentUploadSchema = z.object({
  commentId: z.preprocess(
    (value) => (value === "" || value === undefined ? undefined : value),
    z.string().cuid().optional(),
  ),
});
